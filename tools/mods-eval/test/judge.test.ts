/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import {
    buildPrompt,
    judgeExperiment,
    parseAnswer,
    parseClaudeJudgeOutput,
    tally,
    type JudgeBackend,
    type JudgeReply,
    type JudgeRequest,
    type Judgment
} from "../src/judge.js";
import { loadTask } from "../src/parser.js";
import type { RubricCriterion } from "../src/types.js";
import { tempDir } from "./helpers.js";

const RUBRIC: RubricCriterion[] = [
    { id: "sorted", text: "Bars are sorted.", critical: true },
    { id: "described", text: "The script is described.", critical: false }
];

const reply = (verdicts: Record<string, boolean>, extra: Partial<JudgeReply> = {}): JudgeReply => ({
    answer: { criteria: Object.entries(verdicts).map(([id, pass]) => ({ id, pass, evidence: `${id} evidence` })) },
    raw: "{}",
    modelsUsed: ["judge-model"],
    costUsd: 0.01,
    error: null,
    ...extra
});

const base = {
    taskId: "t",
    variant: "v",
    trial: 1,
    judgeVersion: "1",
    model: "judge-model",
    votes: 3,
    key: { rubricSha256: "r", referenceSha256: "f", systemSha256: "s" },
    judgedAt: ""
};

test("parseAnswer requires every criterion exactly once with a boolean verdict", () => {
    assert.ok("answers" in parseAnswer(reply({ sorted: true, described: false }).answer, RUBRIC));
    assert.match(
        (parseAnswer({ criteria: [{ id: "sorted", pass: true }] }, RUBRIC) as { error: string }).error,
        /not answered: described/
    );
    assert.match(
        (parseAnswer({ criteria: [{ id: "x", pass: true }] }, RUBRIC) as { error: string }).error,
        /unknown criterion x/
    );
    assert.match(
        (parseAnswer({ criteria: [{ id: "sorted", pass: "yes" }] }, RUBRIC) as { error: string }).error,
        /invalid criterion entry/
    );
    assert.match(
        (
            parseAnswer(
                {
                    criteria: [
                        { id: "sorted", pass: true },
                        { id: "sorted", pass: false }
                    ]
                },
                RUBRIC
            ) as { error: string }
        ).error,
        /answered twice/
    );
    assert.match((parseAnswer("text", RUBRIC) as { error: string }).error, /no criteria list/);
});

test("tally takes the majority per criterion; a failed critical criterion fails the judgment", () => {
    const j = tally(base, RUBRIC, [
        reply({ sorted: true, described: false }),
        reply({ sorted: false, described: false }),
        reply({ sorted: true, described: true })
    ]);
    assert.equal(j.outcome, "pass");
    assert.equal(j.message, "all critical criteria passed; failed: described");
    const sorted = j.criteria.find((c) => c.id === "sorted")!;
    assert.deepEqual(sorted.votes, ["pass", "fail", "pass"]);
    assert.equal(sorted.verdict, "pass");
    assert.equal(sorted.split, true);
    assert.equal(j.costUsd, 0.03);

    const failed = tally({ ...base, votes: 1 }, RUBRIC, [reply({ sorted: false, described: true })]);
    assert.equal(failed.outcome, "fail");
    assert.equal(failed.message, "failed critical criteria: sorted");
});

test("tally reports an error when a vote is invalid or answered by another model", () => {
    const invalid = tally({ ...base, votes: 2 }, RUBRIC, [
        reply({ sorted: true, described: true }),
        reply({ sorted: true })
    ]);
    assert.equal(invalid.outcome, "error");
    assert.match(invalid.message, /vote 2: criteria not answered: described/);

    const otherModel = tally({ ...base, votes: 1 }, RUBRIC, [
        reply({ sorted: true, described: true }, { modelsUsed: ["other"] })
    ]);
    assert.equal(otherModel.outcome, "error");
    assert.match(otherModel.message, /answered by other, not the pinned judge-model/);

    const backendError = tally({ ...base, votes: 1 }, RUBRIC, [reply({}, { answer: null, error: "login failed" })]);
    assert.equal(backendError.outcome, "error");
    assert.match(backendError.message, /vote 1: login failed/);
});

test("parseClaudeJudgeOutput reads structured_output, falls back to JSON in result, and reports errors", () => {
    const structured = parseClaudeJudgeOutput(
        JSON.stringify({
            type: "result",
            structured_output: { criteria: [] },
            modelUsage: { m1: {} },
            total_cost_usd: 0.2
        })
    );
    assert.deepEqual(structured.answer, { criteria: [] });
    assert.deepEqual(structured.modelsUsed, ["m1"]);
    assert.equal(structured.costUsd, 0.2);

    const fenced = parseClaudeJudgeOutput(JSON.stringify({ result: '```json\n{"criteria":[]}\n```' }));
    assert.deepEqual(fenced.answer, { criteria: [] });
    assert.equal(fenced.modelsUsed, null);

    assert.match(
        parseClaudeJudgeOutput(JSON.stringify({ is_error: true, result: "quota" })).error!,
        /the judge failed: quota/
    );
    assert.match(parseClaudeJudgeOutput("not json").error!, /not JSON/);
    assert.match(parseClaudeJudgeOutput(JSON.stringify({ result: "prose" })).error!, /the answer is not JSON/);
});

/** An experiment folder with one run of a task that has a rubric and a reference. */
async function experiment(): Promise<{ dir: string; trialDir: string; taskFile: string }> {
    const root = await tempDir();
    await mkdir(path.join(root, "snapshot"));
    await mkdir(path.join(root, "references", "t", "src"), { recursive: true });
    await writeFile(path.join(root, "references", "t", "src", "x.ts"), "bar.SortedBars = true;\n");
    const taskFile = path.join(root, "t.yaml");
    const taskText = `id: t
kind: targeted
prompt: Rank the bars.
startingRepoSnapshot: snapshot
judge:
  reference: references/t
  rubric:
    - { id: sorted, text: Bars are sorted., critical: true }
    - { id: described, text: The script is described. }
`;
    await writeFile(taskFile, taskText);
    const dir = path.join(root, "runs", "exp");
    const trialDir = path.join(dir, "v", "t", "trial-1");
    await mkdir(path.join(trialDir, "final-files", "src"), { recursive: true });
    await mkdir(path.join(dir, "inputs", "tasks"), { recursive: true });
    await writeFile(path.join(dir, "inputs", "tasks", "t.yaml"), taskText);
    await writeFile(path.join(trialDir, "final-files", "src", "x.ts"), "bar.Title = 'Ranked';\n");
    await writeFile(path.join(trialDir, "diff.patch"), "diff --git a/src/x.ts b/src/x.ts\n+bar.Title = 'Ranked';\n");
    await writeFile(
        path.join(trialDir, "trajectory.json"),
        JSON.stringify({
            calls: [
                {
                    seq: 1,
                    tool: "run_verification",
                    arguments: { scriptId: "x" },
                    isError: false,
                    rpcError: null,
                    result: { content: [{ text: "ok" }] }
                }
            ]
        })
    );
    const { createHash } = await import("node:crypto");
    await writeFile(
        path.join(trialDir, "run.json"),
        JSON.stringify({
            taskId: "t",
            taskFile,
            taskSha256: createHash("sha256").update(taskText).digest("hex"),
            variant: { name: "v" },
            trial: 1
        })
    );
    await writeFile(path.join(trialDir, "report.json"), JSON.stringify({ outcome: "pass" }));
    return { dir, trialDir, taskFile };
}

function fakeBackend(verdicts: Record<string, boolean>): { backend: JudgeBackend; requests: JudgeRequest[] } {
    const requests: JudgeRequest[] = [];
    return {
        requests,
        backend: async (req) => {
            requests.push(req);
            return reply(verdicts);
        }
    };
}

test("judgeExperiment shows the judge the task, rubric, reference and the agent's files, and writes judge.json", async () => {
    const { dir, trialDir } = await experiment();
    const fake = fakeBackend({ sorted: false, described: true });
    const workRoot = path.join(path.dirname(dir), "work");
    const results = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: false,
        backend: fake.backend,
        workRoot
    });
    assert.equal(results.length, 1);
    assert.equal(results[0]!.outcome, "fail");
    const prompt = fake.requests[0]!.prompt;
    for (const part of [
        "Rank the bars.",
        "`sorted` (critical): Bars are sorted.",
        "bar.SortedBars = true;",
        "bar.Title = 'Ranked';",
        "#1 run_verification"
    ]) {
        assert.ok(prompt.includes(part), `prompt lacks ${part}`);
    }
    assert.match(fake.requests[0]!.system, /never executed/);
    assert.deepEqual(
        (
            fake.requests[0]!.schema as {
                properties: { criteria: { items: { properties: { id: { enum: string[] } } } } };
            }
        ).properties.criteria.items.properties.id.enum,
        ["sorted", "described"]
    );
    const saved: Judgment = JSON.parse(await readFile(path.join(trialDir, "judge.json"), "utf8"));
    assert.equal(saved.outcome, "fail");
    assert.match(saved.key.referenceSha256, /^[0-9a-f]{64}$/);

    // An up-to-date judgment is reused, unless --rejudge.
    const again = fakeBackend({ sorted: true, described: true });
    await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: false,
        backend: again.backend,
        workRoot
    });
    assert.equal(again.requests.length, 0);
    const rejudged = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: true,
        backend: again.backend,
        workRoot
    });
    assert.equal(rejudged[0]!.outcome, "pass");
    // Another model makes the judgment out of date.
    await judgeExperiment({
        experimentDir: dir,
        config: { model: "other-judge", votes: 1 },
        rejudge: false,
        backend: again.backend,
        workRoot
    });
    assert.equal(again.requests.length, 2);
});

test("an invalid answer is asked again once", async () => {
    const { dir } = await experiment();
    let calls = 0;
    const backend: JudgeBackend = async () =>
        ++calls === 1 ? reply({ sorted: true }) : reply({ sorted: true, described: true });
    const [j] = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: true,
        backend,
        workRoot: path.join(path.dirname(dir), "work")
    });
    assert.equal(calls, 2);
    assert.equal(j!.outcome, "pass");
});

test("refuses to judge when the task's prompt changed since the run, but not for a rubric change", async () => {
    const { dir, taskFile } = await experiment();
    const workRoot = path.join(path.dirname(dir), "work");
    const text = await readFile(taskFile, "utf8");
    await writeFile(taskFile, text.replace("The script is described.", "The script and parameters are described."));
    const rubricChanged = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: true,
        backend: fakeBackend({ sorted: true, described: true }).backend,
        workRoot
    });
    assert.equal(rubricChanged[0]!.outcome, "pass");

    await writeFile(taskFile, text.replace("Rank the bars.", "Sort the bars."));
    const promptChanged = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: true,
        backend: fakeBackend({ sorted: true, described: true }).backend,
        workRoot
    });
    assert.equal(promptChanged[0]!.outcome, "error");
    assert.match(promptChanged[0]!.message, /prompt changed since the run/);

    // The mock agent never reads the prompt, so its runs can still be judged.
    const runFile = path.join(path.dirname(dir), "exp", "v", "t", "trial-1", "run.json");
    const meta = JSON.parse(await readFile(runFile, "utf8"));
    await writeFile(runFile, JSON.stringify({ ...meta, agent: { adapter: "mock" } }));
    const mockRun = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: true,
        backend: fakeBackend({ sorted: true, described: true }).backend,
        workRoot
    });
    assert.equal(mockRun[0]!.outcome, "pass");
});

test("skips runs that did not reach grading", async () => {
    const { dir, trialDir } = await experiment();
    await writeFile(path.join(trialDir, "report.json"), JSON.stringify({ outcome: "infra-error" }));
    const fake = fakeBackend({ sorted: true, described: true });
    const [j] = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: false,
        backend: fake.backend,
        workRoot: path.join(path.dirname(dir), "work")
    });
    assert.equal(j!.outcome, "skipped");
    assert.equal(fake.requests.length, 0);
});

test("judges a run that reached grading even when a regrade turned a check into an error", async () => {
    const { dir, trialDir } = await experiment();
    const report = JSON.parse(await readFile(path.join(trialDir, "report.json"), "utf8"));
    await writeFile(
        path.join(trialDir, "report.json"),
        JSON.stringify({ ...report, outcome: "config-error", regraded: { outcomeBefore: "pass", changed: [] } })
    );
    const [j] = await judgeExperiment({
        experimentDir: dir,
        config: { model: "judge-model", votes: 1 },
        rejudge: false,
        backend: fakeBackend({ sorted: true, described: true }).backend,
        workRoot: path.join(path.dirname(dir), "work")
    });
    assert.equal(j!.outcome, "pass");
});

test("tells the judge whether the agent's scripts ran in live Spotfire or only against the mock", async () => {
    const { dir, trialDir } = await experiment();
    const runFile = path.join(trialDir, "run.json");
    const judge = async () => {
        const fake = fakeBackend({ sorted: true, described: true });
        await judgeExperiment({
            experimentDir: dir,
            config: { model: "judge-model", votes: 1 },
            rejudge: true,
            backend: fake.backend,
            workRoot: path.join(path.dirname(dir), "work")
        });
        return fake.requests[0]!.system;
    };
    assert.match(await judge(), /was a mock/);
    const meta = JSON.parse(await readFile(runFile, "utf8"));
    await writeFile(runFile, JSON.stringify({ ...meta, spotfire: { mode: "live" } }));
    const live = await judge();
    assert.match(live, /used live Spotfire/);
    assert.doesNotMatch(live, /was a mock/);
});
test("buildPrompt shows the judge the conversation with the user and the agent's final message", async () => {
    const { trialDir, taskFile } = await experiment();
    const task = await loadTask(taskFile);
    const runFile = path.join(trialDir, "run.json");
    const meta = JSON.parse(await readFile(runFile, "utf8"));

    const none = await buildPrompt(task, trialDir);
    assert.ok(none.includes("# The conversation with the user\n\nNo conversation recorded."), none);
    assert.ok(none.indexOf("# The conversation with the user") < none.indexOf("# Spotfire MCP calls the agent made"));

    const turn = { turn: 1, reason: "other", outcome: "answered from underperforming", atMs: 1, factIds: ["underperforming"] };
    await writeFile(
        runFile,
        JSON.stringify({
            ...meta,
            agentRelay: {
                turns: [{ ...turn, excerpt: "Which assets count as underperforming?", reply: "Below 80% of the type curve. Continue." }],
                lastAgentMessage: "x".repeat(5000) + "Done: the page lists 3 underperforming assets."
            }
        })
    );
    const prompt = await buildPrompt(task, trialDir);
    for (const part of [
        "## User turn 1 (other)",
        "Which assets count as underperforming?",
        "Below 80% of the type curve. Continue.",
        "The agent's final message:",
        "Done: the page lists 3 underperforming assets."
    ]) {
        assert.ok(prompt.includes(part), `prompt lacks ${part}`);
    }
    assert.ok(!prompt.includes("x".repeat(3001)), "the final message is bounded");

    // Without a simulated user, the final message comes from the transcript (Claude Code stream-json here).
    await writeFile(runFile, JSON.stringify(meta));
    const event = (text: string, parent: string | null = null) =>
        JSON.stringify({ type: "assistant", parent_tool_use_id: parent, message: { content: [{ type: "text", text }] } });
    await writeFile(
        path.join(trialDir, "agent-stdout.jsonl"),
        [event("Working on it."), event("Final: all checks passed."), event("subagent says hi", "toolu_1")].join("\n") + "\n"
    );
    const fromTranscript = await buildPrompt(task, trialDir);
    assert.ok(fromTranscript.includes("no simulated user"), fromTranscript);
    assert.ok(fromTranscript.includes("```text\nFinal: all checks passed.\n```"));
    assert.ok(!fromTranscript.includes("subagent says hi"));
});
