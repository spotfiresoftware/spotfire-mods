/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { claudeLogin } from "./agents/claudeCode.js";
import { resolveCliBin } from "./agents/cliBin.js";
import { exists, hashTree, listFiles, sha256, tail } from "./fsUtil.js";
import { loadTask } from "./parser.js";
import { SUPERSEDED_DIR, defaultWorkRoot } from "./paths.js";
import { runProcess } from "./proc.js";
import { createSealedEnv, findAncestorMarkers } from "./sealedEnv.js";
import { type AgentRoles, describeRoles, readRoles } from "./roles.js";
import type { EvalReport, EvalTask, JudgeConfig, RubricCriterion, RunMetadata, TrajectoryLog } from "./types.js";

/** Bump when the judge's instructions or the way materials are presented change; judgments of different versions are not comparable. */
export const JUDGE_VERSION = "4";

const WHAT_RAN = {
    mock: `The code was never executed in Spotfire. The Spotfire MCP server the agent used was a mock that only checks that \
the mod loads, that the script is in the manifest and that its arguments are valid, so a successful verification call \
says nothing about whether the script does the right thing.`,
    live: `The agent used live Spotfire: its verification calls ran its scripts in an analysis with the task's data, and \
Spotfire undid what they changed. A successful call shows that a script ran without an error on those inputs, not that \
it does what a criterion asks.`
};

export function systemPrompt(mode: "mock" | "live"): string {
    return `You grade code that a coding agent wrote for a Spotfire action mod: TypeScript scripts that use the \
Spotfire Action Mods API (a .NET API under a TypeScript surface), declared in mod-manifest.json.

${WHAT_RAN[mode]} Comments, log messages and the agent's own claims are not evidence either: grade only what the code \
does.

For each criterion, decide pass or fail from the agent's final files:
- Pass only when the code that runs satisfies the criterion. Code that is unreachable, commented out, or undone by later \
code does not count.
- The reference solution shows one correct way. Another way passes when it uses real API members and achieves the same \
effect. Do not fail code for style, naming or structure that the criterion does not ask about.
- When the criterion depends on an API member, judge whether the member exists and does what the criterion needs; the \
reference solution uses real members.
- Before failing a criterion because something is missing (a file, a manifest entry, a function), search all of the \
agent's final files for it; the materials are long.
- Give evidence for every verdict: quote the deciding code with its file, or say what is missing.

Answer every criterion exactly once.`;
}

const MAX_FILE_CHARS = 40_000;
const MAX_DIFF_CHARS = 40_000;
const MAX_RESULT_CHARS = 600;

export interface JudgeRequest {
    system: string;
    prompt: string;
    /** JSON schema of the expected answer. */
    schema: object;
    model: string;
    /** An empty folder the backend may use, outside any folder with agent instruction files. */
    workDir: string;
}

export interface JudgeReply {
    /** The parsed answer, or null when the backend failed. */
    answer: unknown;
    /** Raw output, saved for inspection. */
    raw: string;
    /** Models the backend reports having used; null when unknown. */
    modelsUsed: string[] | null;
    costUsd: number | null;
    error: string | null;
}

export type JudgeBackend = (req: JudgeRequest) => Promise<JudgeReply>;

export interface CriterionJudgment {
    id: string;
    critical: boolean;
    verdict: "pass" | "fail";
    votes: ("pass" | "fail")[];
    /** The votes disagreed. */
    split: boolean;
    evidence: string[];
}

export interface Judgment {
    taskId: string;
    variant: string;
    trial: number;
    /** `skipped`: nothing to judge (no rubric, or the run did not reach grading). `error`: the judge failed. */
    outcome: "pass" | "fail" | "error" | "skipped";
    message: string;
    judgeVersion: string;
    model: string;
    votes: number;
    /** Identifies what the judge was asked; judgments with different keys are not comparable. */
    key: { rubricSha256: string; referenceSha256: string; systemSha256: string };
    criteria: CriterionJudgment[];
    modelsUsed: string[];
    costUsd: number | null;
    judgedAt: string;
}

export interface JudgeRunOptions {
    experimentDir: string;
    config: JudgeConfig;
    variant?: string;
    task?: string;
    /** Judge again even when a judgment with the same key exists. */
    rejudge: boolean;
    backend: JudgeBackend;
    workRoot?: string;
    /** Judge only this trial folder (e.g. right after its run finished). */
    trialDir?: string;
    onJudged?: (j: Judgment, trialDir: string) => void;
}

/** Judges every trial of an experiment that has a rubric; writes `judge.json` into each trial folder. */
export async function judgeExperiment(opts: JudgeRunOptions): Promise<Judgment[]> {
    const results: Judgment[] = [];
    const taskCache = new Map<string, EvalTask | Error>();
    if (opts.trialDir) {
        if (await exists(path.join(opts.trialDir, "report.json"))) {
            const judgment = await judgeTrial(opts.trialDir, opts, taskCache);
            results.push(judgment);
            opts.onJudged?.(judgment, opts.trialDir);
        }
        return results;
    }
    for (const variant of await subdirs(opts.experimentDir)) {
        if (variant === "inputs" || variant === "report" || variant === SUPERSEDED_DIR || (opts.variant && variant !== opts.variant)) {
            continue;
        }
        for (const taskId of await subdirs(path.join(opts.experimentDir, variant))) {
            if (opts.task && taskId !== opts.task) {
                continue;
            }
            for (const trial of await subdirs(path.join(opts.experimentDir, variant, taskId))) {
                const trialDir = path.join(opts.experimentDir, variant, taskId, trial);
                if (!(await exists(path.join(trialDir, "report.json")))) {
                    continue;
                }
                const judgment = await judgeTrial(trialDir, opts, taskCache);
                results.push(judgment);
                opts.onJudged?.(judgment, trialDir);
            }
        }
    }
    return results;
}

async function judgeTrial(
    trialDir: string,
    opts: JudgeRunOptions,
    taskCache: Map<string, EvalTask | Error>
): Promise<Judgment> {
    const meta: RunMetadata = JSON.parse(await readFile(path.join(trialDir, "run.json"), "utf8"));
    const report: EvalReport = JSON.parse(await readFile(path.join(trialDir, "report.json"), "utf8"));
    const system = systemPrompt(meta.spotfire?.mode === "live" ? "live" : "mock");
    const base = {
        taskId: meta.taskId,
        variant: meta.variant.name,
        trial: meta.trial,
        judgeVersion: JUDGE_VERSION,
        model: opts.config.model,
        votes: opts.config.votes,
        key: { rubricSha256: "", referenceSha256: "", systemSha256: sha256(system) },
        criteria: [],
        modelsUsed: [],
        costUsd: null,
        judgedAt: new Date().toISOString()
    };
    const finish = async (j: Judgment): Promise<Judgment> => {
        await writeFile(path.join(trialDir, "judge.json"), JSON.stringify(j, null, 2));
        return j;
    };

    // A run that reached grading has final files to judge, even when a regrade later turned a check into an error.
    const graded = (outcome: string | undefined) => outcome !== undefined && outcome !== "infra-error" && outcome !== "config-error";
    const regradedFrom = (report as { regraded?: { outcomeBefore?: string } }).regraded?.outcomeBefore;
    if (!graded(report.outcome) && !graded(regradedFrom)) {
        return { ...base, outcome: "skipped", message: `the run ended with ${report.outcome}; nothing to judge` };
    }
    if (!taskCache.has(meta.taskFile)) {
        taskCache.set(meta.taskFile, await loadTask(meta.taskFile).catch((e: Error) => e));
    }
    const task = taskCache.get(meta.taskFile)!;
    if (task instanceof Error) {
        return finish({
            ...base,
            outcome: "error",
            message: `cannot load the task file ${meta.taskFile}: ${task.message}`
        });
    }
    if (!task.judge || task.judge.rubric.length === 0) {
        return { ...base, outcome: "skipped", message: "the task has no judge rubric" };
    }
    // The mock agent follows its script and never reads the prompt, so a changed prompt does not invalidate its runs.
    const promptProblem = meta.agent?.adapter === "mock" ? null : await promptChanged(task, meta, opts.experimentDir);
    if (promptProblem) {
        return finish({ ...base, outcome: "error", message: promptProblem });
    }
    const key = {
        rubricSha256: sha256(JSON.stringify(task.judge.rubric)),
        referenceSha256: task.judge.reference ? await hashTree(task.judge.reference) : "none",
        systemSha256: base.key.systemSha256
    };
    const previousFile = path.join(trialDir, "judge.json");
    if (!opts.rejudge && (await exists(previousFile))) {
        const previous: Judgment = JSON.parse(await readFile(previousFile, "utf8"));
        if (
            (previous.outcome === "pass" || previous.outcome === "fail") &&
            previous.judgeVersion === JUDGE_VERSION &&
            previous.model === opts.config.model &&
            previous.votes === opts.config.votes &&
            JSON.stringify(previous.key) === JSON.stringify(key)
        ) {
            return previous;
        }
    }

    const prompt = await buildPrompt(task, trialDir);
    const schema = answerSchema(task.judge.rubric);
    const workRoot = opts.workRoot ?? defaultWorkRoot;
    await mkdir(workRoot, { recursive: true });
    const replies: JudgeReply[] = [];
    for (let i = 0; i < opts.config.votes; i++) {
        // An invalid answer is asked again once.
        for (let attempt = 1; attempt <= 2; attempt++) {
            const workDir = await mkdtemp(path.join(workRoot, `judge-${meta.taskId}-`));
            let reply: JudgeReply;
            try {
                reply = await opts.backend({
                    system,
                    prompt,
                    schema,
                    model: opts.config.model,
                    workDir
                });
            } finally {
                await rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }).catch(() => {});
            }
            await writeFile(path.join(trialDir, `judge-raw-${i + 1}${attempt > 1 ? `-retry` : ""}.txt`), reply.raw);
            const valid = !reply.error && !("error" in parseAnswer(reply.answer, task.judge.rubric));
            if (valid || attempt === 2) {
                replies.push(reply);
                break;
            }
        }
    }
    await writeFile(path.join(trialDir, "judge-prompt.md"), `# System\n\n${system}\n\n# Prompt\n\n${prompt}`);
    return finish(tally({ ...base, key }, task.judge.rubric, replies));
}

/** Combines the votes; a criterion passes when more than half of the valid votes pass it. */
export function tally(
    base: Omit<Judgment, "outcome" | "message" | "criteria" | "modelsUsed" | "costUsd">,
    rubric: RubricCriterion[],
    replies: JudgeReply[]
): Judgment {
    const problems: string[] = [];
    const answers: Map<string, { pass: boolean; evidence: string }>[] = [];
    for (const [i, reply] of replies.entries()) {
        const parsed = reply.error ? { error: reply.error } : parseAnswer(reply.answer, rubric);
        if ("error" in parsed) {
            problems.push(`vote ${i + 1}: ${parsed.error}`);
        } else if (reply.modelsUsed && !reply.modelsUsed.includes(base.model)) {
            problems.push(`vote ${i + 1}: answered by ${reply.modelsUsed.join(", ")}, not the pinned ${base.model}`);
        } else {
            answers.push(parsed.answers);
        }
    }
    const modelsUsed = [...new Set(replies.flatMap((r) => r.modelsUsed ?? []))].sort();
    const costs = replies.map((r) => r.costUsd).filter((c): c is number => c !== null);
    const costUsd = costs.length > 0 ? costs.reduce((a, b) => a + b, 0) : null;
    // Every requested vote must count, or a judge failure could change the majority.
    if (answers.length < base.votes) {
        return {
            ...base,
            outcome: "error",
            message: problems.join("; ") || "no valid answer",
            criteria: [],
            modelsUsed,
            costUsd
        };
    }
    const criteria: CriterionJudgment[] = rubric.map((c) => {
        const votes = answers.map((a) => (a.get(c.id)!.pass ? "pass" : "fail") as "pass" | "fail");
        const passes = votes.filter((v) => v === "pass").length;
        return {
            id: c.id,
            critical: c.critical,
            verdict: passes * 2 > votes.length ? "pass" : "fail",
            votes,
            split: passes > 0 && passes < votes.length,
            evidence: answers.map((a) => a.get(c.id)!.evidence)
        };
    });
    const failedCritical = criteria.filter((c) => c.critical && c.verdict === "fail").map((c) => c.id);
    const failedOther = criteria.filter((c) => !c.critical && c.verdict === "fail").map((c) => c.id);
    return {
        ...base,
        outcome: failedCritical.length > 0 ? "fail" : "pass",
        message:
            failedCritical.length > 0
                ? `failed critical criteria: ${failedCritical.join(", ")}` +
                  (failedOther.length > 0 ? `; also failed: ${failedOther.join(", ")}` : "")
                : failedOther.length > 0
                  ? `all critical criteria passed; failed: ${failedOther.join(", ")}`
                  : "all criteria passed",
        criteria,
        modelsUsed,
        costUsd
    };
}

/** Validates one answer: every criterion exactly once, with a boolean verdict and evidence. */
export function parseAnswer(
    answer: unknown,
    rubric: RubricCriterion[]
): { answers: Map<string, { pass: boolean; evidence: string }> } | { error: string } {
    const list = (answer as { criteria?: unknown } | null)?.criteria;
    if (!Array.isArray(list)) {
        return { error: "the answer has no criteria list" };
    }
    const answers = new Map<string, { pass: boolean; evidence: string }>();
    for (const item of list) {
        const o = (item ?? {}) as { id?: unknown; pass?: unknown; evidence?: unknown };
        if (typeof o.id !== "string" || typeof o.pass !== "boolean") {
            return { error: `invalid criterion entry ${tail(JSON.stringify(item), 200)}` };
        }
        if (!rubric.some((c) => c.id === o.id)) {
            return { error: `unknown criterion ${o.id}` };
        }
        if (answers.has(o.id)) {
            return { error: `criterion ${o.id} answered twice` };
        }
        answers.set(o.id, { pass: o.pass, evidence: typeof o.evidence === "string" ? o.evidence : "" });
    }
    const missing = rubric.filter((c) => !answers.has(c.id)).map((c) => c.id);
    return missing.length > 0 ? { error: `criteria not answered: ${missing.join(", ")}` } : { answers };
}

export function answerSchema(rubric: RubricCriterion[]): object {
    return {
        type: "object",
        properties: {
            criteria: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", enum: rubric.map((c) => c.id) },
                        pass: { type: "boolean" },
                        evidence: { type: "string" }
                    },
                    required: ["id", "pass", "evidence"],
                    additionalProperties: false
                }
            }
        },
        required: ["criteria"],
        additionalProperties: false
    };
}

/** The materials for one trial: the task, the criteria, the reference, and what the agent left. */
export async function buildPrompt(task: EvalTask, trialDir: string): Promise<string> {
    const judge = task.judge!;
    const parts: string[] = [];
    parts.push("# The request the agent was given", "", task.prompt.trim(), "");
    parts.push("# Criteria", "");
    for (const c of judge.rubric) {
        parts.push(`- \`${c.id}\`${c.critical ? " (critical)" : ""}: ${c.text.trim()}`);
    }
    parts.push("");
    const roles = await rolesForJudge(task, trialDir);
    if (roles) {
        parts.push(
            "# What the agent added to the mod",
            "",
            "Criteria may name the agent's scripts and skill by role: \"the read-only script\" runs on a snapshot and " +
                "returns a result to Spotfire's AI; \"the action script\" changes the analysis; \"the skill\" is the " +
                "instructions for Spotfire's AI. Compared with the starting project, the agent added:",
            "",
            `- ${describeRoles(roles).split("; ").join("\n- ")}`,
            ""
        );
    }
    if (judge.reference) {
        parts.push("# Reference solution", "", "Files of one correct solution, not shown to the agent.", "");
        parts.push(...(await fileBlocks(judge.reference)));
    }
    const finalDir = path.join(trialDir, "final-files");
    parts.push("# The agent's final files", "");
    if (await exists(finalDir)) {
        parts.push("Every file the agent added or changed, and mod-manifest.json, as they were when it finished.", "");
        parts.push(...(await fileBlocks(finalDir)));
    } else {
        parts.push("Not recorded for this run; use the diff below.", "");
    }
    const diffFile = path.join(trialDir, "diff.patch");
    if (await exists(diffFile)) {
        const diff = (await readFile(diffFile, "utf8")).replace(
            /^diff --git a\/env\.d\.ts[\s\S]*?(?=^diff --git |(?![\s\S]))/m,
            ""
        );
        parts.push("# The agent's changes as a diff against the starting project", "");
        parts.push("```diff", tail(diff, MAX_DIFF_CHARS), "```", "");
    }
    parts.push("# The conversation with the user", "");
    parts.push(...(await conversationSummary(trialDir)), "");
    parts.push("# Spotfire MCP calls the agent made", "");
    parts.push(...(await mcpCallSummary(trialDir)), "");
    return parts.join("\n");
}

/** How much of the agent's message before a user turn, and of its final message, the judge sees. */
const MAX_TURN_EXCERPT_CHARS = 1500;
const MAX_FINAL_MESSAGE_CHARS = 3000;

/**
 * The simulated user's turns (run.json `agentRelay.turns`) and the agent's final message: the one the user last read
 * (`agentRelay.lastAgentMessage`), else the last main-agent text in `agent-stdout.jsonl`.
 */
async function conversationSummary(trialDir: string): Promise<string[]> {
    let relay: RunMetadata["agentRelay"] = null;
    try {
        relay = (JSON.parse(await readFile(path.join(trialDir, "run.json"), "utf8")) as RunMetadata).agentRelay ?? null;
    } catch {
        // No run.json: nothing recorded.
    }
    const turns = relay?.turns ?? [];
    const final = relay?.lastAgentMessage?.trim() || (await lastAssistantText(path.join(trialDir, "agent-stdout.jsonl")));
    if (turns.length === 0 && !final) {
        return ["No conversation recorded."];
    }
    const out: string[] = [
        "What the person who asked (a simulated user) told the agent when it ended a turn, for context: it shows what " +
            "the user asked for or answered. The agent's own claims here are not evidence.",
        ""
    ];
    if (!relay) {
        out.push("The run had no simulated user: the agent worked from the request alone.", "");
    } else if (turns.length === 0) {
        out.push("The agent asked the user nothing.", "");
    }
    for (const t of turns) {
        out.push(`## User turn ${t.turn} (${t.reason})`, "", "The end of the agent's message:", "");
        out.push(...textBlock(tail(t.excerpt.trim(), MAX_TURN_EXCERPT_CHARS)), "", "The user's reply:", "");
        out.push(...textBlock(t.reply), "");
    }
    out.push("The agent's final message:", "");
    out.push(...(final ? textBlock(tail(final, MAX_FINAL_MESSAGE_CHARS)) : ["Not recorded."]));
    return out;
}

function textBlock(text: string): string[] {
    const fence = text.includes("```") ? "````" : "```";
    return [`${fence}text`, text, fence];
}

/** The last text of the main agent (not a subagent) in a Claude Code stream-json or Copilot CLI JSONL transcript. */
export async function lastAssistantText(file: string): Promise<string> {
    let text: string;
    try {
        text = await readFile(file, "utf8");
    } catch {
        return "";
    }
    let last = "";
    for (const line of text.split("\n")) {
        if (!line.trim().startsWith("{")) {
            continue;
        }
        let event: Record<string, unknown>;
        try {
            event = JSON.parse(line);
        } catch {
            continue;
        }
        let found = "";
        if (event.type === "assistant" && (event.parent_tool_use_id === null || event.parent_tool_use_id === undefined)) {
            const content = (event.message as { content?: unknown } | undefined)?.content;
            found = (Array.isArray(content) ? content : [])
                .filter((b) => b?.type === "text" && typeof b.text === "string")
                .map((b) => b.text as string)
                .join("\n");
        } else if (event.type === "assistant.message") {
            const data = (event.data ?? {}) as { content?: unknown; parentToolCallId?: unknown };
            if (typeof data.content === "string" && !data.parentToolCallId) {
                found = data.content;
            }
        }
        if (found.trim()) {
            last = found.trim();
        }
    }
    return last;
}

/** The roles recorded at grading (roles.json), or found from the final files; null for runs without either. */
async function rolesForJudge(task: EvalTask, trialDir: string): Promise<AgentRoles | null> {
    try {
        return JSON.parse(await readFile(path.join(trialDir, "roles.json"), "utf8")) as AgentRoles;
    } catch {
        // Graded before roles.json existed.
    }
    const finalDir = path.join(trialDir, "final-files");
    if (!(await exists(path.join(finalDir, "mod-manifest.json")))) {
        return null;
    }
    let calls: TrajectoryLog["calls"] = [];
    try {
        calls = (JSON.parse(await readFile(path.join(trialDir, "trajectory.json"), "utf8")) as TrajectoryLog).calls;
    } catch {
        // No trajectory: assertion scripts count as action scripts.
    }
    return readRoles(finalDir, task.startingRepoSnapshot, calls.filter((c) => c.tool === "run_verification"));
}

async function fileBlocks(root: string): Promise<string[]> {
    const out: string[] = [];
    for (const rel of await listFiles(root)) {
        const text = await readFile(path.join(root, rel), "utf8");
        const fence = text.includes("```") ? "````" : "```";
        out.push(`## ${rel}`, "", `${fence}${languageOf(rel)}`, tail(text, MAX_FILE_CHARS), fence, "");
    }
    return out;
}

function languageOf(rel: string): string {
    const ext = path.extname(rel).toLowerCase();
    return { ".ts": "ts", ".js": "js", ".json": "json", ".md": "md", ".yaml": "yaml", ".yml": "yaml" }[ext] ?? "";
}

async function mcpCallSummary(trialDir: string): Promise<string[]> {
    const file = path.join(trialDir, "trajectory.json");
    if (!(await exists(file))) {
        return ["No trajectory recorded."];
    }
    const trajectory: TrajectoryLog = JSON.parse(await readFile(file, "utf8"));
    if (trajectory.calls.length === 0) {
        return ["None."];
    }
    return trajectory.calls.map((c) => {
        const content = (c.result as { content?: { text?: unknown }[] } | null)?.content;
        const text = Array.isArray(content) && typeof content[0]?.text === "string" ? content[0].text : "";
        const status = c.rpcError ? `protocol error: ${c.rpcError.message}` : c.isError ? "error" : "ok";
        return `- #${c.seq} ${c.tool} ${JSON.stringify(c.arguments)} -> ${status}${text ? `: ${tail(text, MAX_RESULT_CHARS)}` : ""}`;
    });
}

/** The judge reads the task file as it is now; the prompt the agent saw must not have changed since the run. */
async function promptChanged(task: EvalTask, meta: RunMetadata, experimentDir: string): Promise<string | null> {
    if (task.sourceSha256 === meta.taskSha256) {
        return null;
    }
    const archived = path.join(experimentDir, "inputs", "tasks", `${meta.taskId}${path.extname(meta.taskFile)}`);
    if (!(await exists(archived))) {
        return `the task file changed since the run, and its copy ${archived} is missing to check the prompt`;
    }
    const text = await readFile(archived, "utf8");
    const data = (archived.toLowerCase().endsWith(".json") ? JSON.parse(text) : YAML.parse(text)) as {
        prompt?: unknown;
    };
    return data?.prompt === task.prompt
        ? null
        : "the task's prompt changed since the run, so the rubric may not match what the agent was asked";
}

async function subdirs(dir: string): Promise<string[]> {
    if (!(await exists(dir))) {
        return [];
    }
    return (await readdir(dir, { withFileTypes: true }))
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
}

/** Reads the judge settings recorded with an experiment's runs. */
export async function recordedJudgeConfig(experimentDir: string): Promise<JudgeConfig | null> {
    const file = path.join(experimentDir, "inputs", "judge.json");
    return (await exists(file)) ? (JSON.parse(await readFile(file, "utf8")) as JudgeConfig) : null;
}

/**
 * Asks the pinned Claude Code CLI, with no tools, no MCP servers and a fresh home folder, so it logs in the
 * same way as the claude-code adapter (Anthropic API key or Google Vertex AI).
 */
export const claudeCodeJudge: JudgeBackend = async (req) => {
    const fail = (error: string, raw = ""): JudgeReply => ({
        answer: null,
        raw,
        modelsUsed: null,
        costUsd: null,
        error
    });
    const login = claudeLogin();
    if (login.problems.length > 0) {
        return fail(`Claude Code login: ${login.problems.join("; ")}`);
    }
    const markers = await findAncestorMarkers(req.workDir);
    if (markers.length > 0) {
        return fail(`agent instruction files in a parent folder of ${req.workDir}: ${markers.join(", ")}`);
    }
    const bin = await resolveCliBin("@anthropic-ai/claude-code", "claude");
    const sealed = await createSealedEnv(req.workDir);
    const cwd = path.join(req.workDir, "cwd");
    await mkdir(cwd, { recursive: true });
    const args = [
        "-p",
        "--output-format",
        "json",
        "--tools",
        "",
        "--model",
        req.model,
        "--system-prompt",
        req.system,
        "--json-schema",
        JSON.stringify(req.schema),
        "--setting-sources",
        "project",
        ...(login.settings ? ["--settings", JSON.stringify(login.settings)] : []),
        "--strict-mcp-config",
        "--no-session-persistence"
    ];
    const result = await runProcess(bin.command, [...bin.prefixArgs, ...args], {
        cwd,
        env: { ...sealed.env, ...login.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", DISABLE_AUTOUPDATER: "1" },
        input: req.prompt,
        timeoutMs: 10 * 60_000
    });
    const raw = result.stdout + (result.stderr ? `\n--- stderr ---\n${result.stderr}` : "");
    if (result.spawnError) {
        return fail(`could not start claude: ${result.spawnError}`, raw);
    }
    if (result.timedOut) {
        return fail("the judge timed out", raw);
    }
    return parseClaudeJudgeOutput(result.stdout, raw);
};

/** Parses `claude -p --output-format json` output; the answer is in `structured_output`, or else in `result`. */
export function parseClaudeJudgeOutput(stdout: string, raw = stdout): JudgeReply {
    let out: Record<string, unknown>;
    try {
        out = JSON.parse(stdout.trim());
    } catch {
        return { answer: null, raw, modelsUsed: null, costUsd: null, error: `not JSON: ${tail(stdout.trim(), 300)}` };
    }
    const modelUsage = out.modelUsage;
    const modelsUsed =
        modelUsage && typeof modelUsage === "object" ? Object.keys(modelUsage as Record<string, unknown>).sort() : null;
    const costUsd = typeof out.total_cost_usd === "number" ? out.total_cost_usd : null;
    if (out.is_error === true) {
        return {
            answer: null,
            raw,
            modelsUsed,
            costUsd,
            error: `the judge failed: ${tail(String(out.result ?? ""), 300)}`
        };
    }
    let answer: unknown = out.structured_output ?? null;
    if (answer === null && typeof out.result === "string") {
        const text = out.result.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
        try {
            answer = JSON.parse(text);
        } catch {
            return { answer: null, raw, modelsUsed, costUsd, error: `the answer is not JSON: ${tail(text, 300)}` };
        }
    }
    return { answer, raw, modelsUsed, costUsd, error: null };
}
