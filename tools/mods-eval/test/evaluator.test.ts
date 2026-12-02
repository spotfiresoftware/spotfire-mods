/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { assertionError, callCheck, computeMetrics, evaluateTrajectory, expandCommand, getPath, matchValue, outcomeOf, refusedArguments } from "../src/evaluator.js";
import { resolvePlaceholders } from "../src/placeholders.js";
import type { AgentRunResult, EvalTask, TrajectoryEntry, TrajectoryLog } from "../src/types.js";

function call(seq: number, tool: string, args: unknown = {}, isError = false): TrajectoryEntry {
    return {
        seq,
        sessionId: "s",
        requestId: seq,
        tool,
        arguments: args,
        requestAt: "",
        responseAt: "",
        durationMs: 1,
        result: {},
        isError,
        rpcError: null
    };
}

function trajectory(calls: TrajectoryEntry[], listedTools: string[] | null = ["inspect", "run_verification", "deploy"]): TrajectoryLog {
    return {
        upstreamUrl: "",
        startedAt: "",
        stoppedAt: "",
        initializeSeen: true,
        listedTools,
        calls,
        methodCounts: {},
        httpErrors: []
    };
}

function agent(overrides: Partial<AgentRunResult> = {}): AgentRunResult {
    return {
        adapter: "mock",
        exitCode: 0,
        timedOut: false,
        durationMs: 10,
        usage: null,
        fileReads: ["docs/spotfire-api/pitfalls.md", "src/index.ts"],
        searches: [],
        shellCommands: ["npx tsc", "npm run build", "ls"],
        transcriptPath: null,
        isolationChecks: [],
        infraErrors: [],
        ...overrides
    };
}

function task(exp: Partial<EvalTask["expectedTrajectory"]>): EvalTask {
    return {
        id: "t",
        kind: "targeted",
        targets: [],
        prompt: "",
        startingRepoSnapshot: "",
        setup: [],
        expectedTrajectory: { mustReadFiles: [], requiredTools: [], forbiddenTools: [], ordering: [], ...exp },
        verification: { commands: [], mcpChecks: [] },
        judge: null,
        sourcePath: "",
        sourceSha256: ""
    };
}

const statusOf = (checks: { id: string; status: string }[]) => Object.fromEntries(checks.map((c) => [c.id, c.status]));

test("tier 1: required tools with argument matching, forbidden tools and ordering", () => {
    const t = task({
        requiredTools: [
            { name: "run_verification", argsMatch: [{ path: "scriptId", equals: "a" }] },
            { name: "run_verification", minCalls: 3 }
        ],
        forbiddenTools: ["deploy"],
        ordering: [
            { before: "inspect", after: "run_verification" },
            { before: "run_verification", after: "inspect" }
        ]
    });
    const checks = evaluateTrajectory(
        t,
        trajectory([call(1, "inspect"), call(2, "run_verification", { scriptId: "a" }), call(3, "run_verification")]),
        agent()
    );
    assert.deepEqual(statusOf(checks), {
        "tier1.agent.exit": "pass",
        "tier1.required.run_verification": "pass",
        "tier1.required.run_verification#2": "fail",
        "tier1.forbidden.deploy": "pass",
        "tier1.order.inspect<run_verification": "pass",
        "tier1.order.run_verification<inspect": "fail"
    });
    const second = checks.find((c) => c.id === "tier1.required.run_verification#2")!;
    assert.match(second.message, /2 matching call\(s\).*3 required/);
});

test("tier 1: a tool the server does not offer is a config error, not an agent failure", () => {
    const checks = evaluateTrajectory(task({ requiredTools: [{ name: "inspekt" }] }), trajectory([]), agent());
    const c = checks.find((x) => x.id === "tier1.required.inspekt")!;
    assert.equal(c.status, "error");
    assert.equal(c.errorKind, "config");
    assert.equal(outcomeOf(checks, []), "config-error");

    // A relay nobody paired lists no tools at all: the agent never reached Spotfire, which is its outcome.
    const unpaired = evaluateTrajectory(task({ requiredTools: [{ name: "run_verification" }] }), trajectory([], []), agent());
    assert.equal(unpaired.find((x) => x.id === "tier1.required.run_verification")!.status, "fail");
    assert.equal(outcomeOf(unpaired, []), "fail");
});

test("tier 1: file reads are skipped, not passed, when the adapter cannot report them", () => {
    const t = task({ mustReadFiles: ["docs/spotfire-api/pitfalls.md", "docs/spotfire-api/overview.md"] });
    assert.deepEqual(
        evaluateTrajectory(t, trajectory([]), agent()).slice(1).map((c) => c.status),
        ["pass", "fail"]
    );
    const unknown = evaluateTrajectory(t, trajectory([]), agent({ fileReads: null }));
    assert.deepEqual(unknown.slice(1).map((c) => c.status), ["skipped", "skipped"]);
    assert.equal(outcomeOf(unknown, []), "incomplete");
});

test("tier 1: a timed-out agent fails", () => {
    const checks = evaluateTrajectory(task({}), trajectory([]), agent({ exitCode: null, timedOut: true }));
    assert.equal(checks[0]!.status, "fail");
    assert.equal(outcomeOf(checks, []), "fail");
});

test("outcome: infra errors win over everything", () => {
    assert.equal(outcomeOf([], ["proxy failed"]), "infra-error");
    assert.equal(
        outcomeOf([{ tier: 2, id: "x", status: "error", errorKind: "infra", message: "" }], []),
        "infra-error"
    );
    assert.equal(outcomeOf([{ tier: 1, id: "x", status: "pass", message: "" }], []), "pass");
});

test("{taskDir} in a command becomes the task file's folder", () => {
    const t = { ...task({}), sourcePath: path.join(path.resolve("/repo/tasks/targeted"), "a.yaml") };
    assert.equal(
        expandCommand('node "{taskDir}/../checks/x.mjs"', t),
        `node "${path.resolve("/repo/tasks/targeted")}/../checks/x.mjs"`
    );
});

test("tier 1: resultMatch on the last matching call lets the agent fix and retry", () => {
    const ok = { content: [{ type: "text", text: "rows: 3" }], isError: false };
    const bad = { content: [{ type: "text", text: "Missing argument(s): dataTable" }], isError: true };
    const withResult = (seq: number, args: unknown, result: unknown): TrajectoryEntry => ({
        ...call(seq, "run_verification", args, (result as { isError: boolean }).isError),
        result
    });
    const expectation = (which: "any" | "last") =>
        task({
            requiredTools: [
                {
                    name: "run_verification",
                    argsMatch: [{ path: "scriptId", equals: "s1" }],
                    resultMatch: [{ path: "isError", equals: false }],
                    which
                }
            ]
        });
    const failThenFix = trajectory([
        withResult(1, { scriptId: "s1" }, bad),
        withResult(2, { scriptId: "other" }, bad),
        withResult(3, { scriptId: "s1" }, ok)
    ]);
    const fixThenBreak = trajectory([withResult(1, { scriptId: "s1" }, ok), withResult(2, { scriptId: "s1" }, bad)]);
    const status = (t: EvalTask, tr: TrajectoryLog) =>
        evaluateTrajectory(t, tr, agent()).find((c) => c.id === "tier1.required.run_verification")!;

    assert.equal(status(expectation("last"), failThenFix).status, "pass");
    assert.equal(status(expectation("any"), failThenFix).status, "pass");
    const broken = status(expectation("last"), fixThenBreak);
    assert.equal(broken.status, "fail");
    assert.match(broken.message, /last one \(#2\) did not: isError: expected false.*Missing argument/);
    assert.equal(status(expectation("any"), fixThenBreak).status, "pass");

    const rpcError = trajectory([{ ...call(1, "run_verification", { scriptId: "s1" }), result: null, rpcError: { code: -32602, message: "bad params" } }]);
    assert.match(status(expectation("last"), rpcError).message, /isError: not present.*error: bad params/);
});

test("tier 1: maxCalls flags an agent that keeps retrying", () => {
    const t = task({ requiredTools: [{ name: "run_verification", maxCalls: 2 }] });
    const three = trajectory([1, 2, 3].map((n) => call(n, "run_verification")));
    const check = evaluateTrajectory(t, three, agent()).find((c) => c.id === "tier1.required.run_verification")!;
    assert.equal(check.status, "fail");
    assert.match(check.message, /3 matching call\(s\).*at most 2 allowed/);
});

test("value matching on dot paths", () => {
    const result = { content: [{ type: "text", text: "rows: 12" }], isError: false };
    assert.deepEqual(getPath(result, "content.0.type"), { found: true, value: "text" });
    assert.equal(getPath(result, "content.5").found, false);
    assert.ok(matchValue(result, { path: "isError", equals: false }).ok);
    assert.ok(matchValue(result, { path: "content.0.text", matches: "rows: \\d+" }).ok);
    assert.ok(matchValue(result, { path: "content", contains: "rows" }).ok);
    assert.equal(matchValue(result, { path: "missing", equals: 1 }).ok, false);
    assert.equal(matchValue(result, { path: "isError", equals: true }).ok, false);
});

test("the json segment reads a tool result's text, as live Spotfire returns its results", () => {
    const passed = { content: [{ type: "text", text: '{"Passed":true,"Script":{"Error":null}}' }], isError: false };
    const refused = { content: [{ type: "text", text: '{"Error":"bad_arguments","Detail":"no table"}' }], isError: false };
    assert.ok(matchValue(passed, { path: "json.Passed", equals: true }).ok);
    assert.deepEqual(getPath(passed, "json.Script.Error"), { found: true, value: null });
    assert.deepEqual(getPath(passed, "content.0.text.json.Passed"), { found: true, value: true });
    const failed = matchValue(refused, { path: "json.Passed", equals: true });
    assert.equal(failed.ok, false);
    assert.match(failed.message, /json\.Passed: not present/);
    assert.equal(getPath({ content: [{ type: "text", text: "not json" }] }, "json").found, false);
    // A real key named json wins.
    assert.deepEqual(getPath({ json: { a: 1 } }, "json.a"), { found: true, value: 1 });
});

test("placeholders resolve to the run's table addresses and dev server; unknown ones are reported", () => {
    const vars = { tables: { Sales: "/Data/Tables[c94b2cc1]" }, devServerUrl: "http://127.0.0.1:8090/" };
    const missing = new Set<string>();
    const resolved = resolvePlaceholders(
        { a: "{table:Sales}", b: ["x {devServerUrl} y", 3, null], c: { d: "{table:Orders}" }, e: "[$]\\{[^}]+\\}" },
        vars,
        missing
    );
    assert.deepEqual(resolved, {
        a: "/Data/Tables[c94b2cc1]",
        b: ["x http://127.0.0.1:8090/ y", 3, null],
        c: { d: "{table:Orders}" },
        e: "[$]\\{[^}]+\\}"
    });
    assert.deepEqual([...missing], ["{table:Orders}"]);
});

test("metrics count failed calls per tool, build attempts and knowledge reads", () => {
    const m = computeMetrics(
        trajectory([call(1, "run_verification", {}, true), call(2, "run_verification"), call(3, "inspect")]),
        agent({ usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 10, cacheCreationTokens: null, costUsd: 0.1, aiUnits: null, turns: 4 } })
    );
    assert.deepEqual(m.toolCalls, { run_verification: { calls: 2, failed: 1 }, inspect: { calls: 1, failed: 0 } });
    assert.equal(m.failedMcpCalls, 1);
    assert.equal(m.buildAttempts, 2);
    assert.equal(m.totalTokens, 160);
    assert.deepEqual(m.knowledgeFilesRead, ["docs/spotfire-api/pitfalls.md"]);
    assert.equal(computeMetrics(trajectory([]), agent({ shellCommands: null, fileReads: null })).buildAttempts, null);
});

test("a grader's failure message is the error its assertion threw", () => {
    const result = (assertion: unknown) => ({ content: [{ type: "text", text: JSON.stringify({ Passed: false, Assertion: assertion }) }] });
    assert.equal(assertionError(result({ Error: "Error: running it again added: pages 2 -> 3" })), "Error: running it again added: pages 2 -> 3");
    assert.equal(assertionError(result({ Error: null })), null);
    assert.equal(assertionError(result(null)), null);
    assert.equal(assertionError({ content: [{ type: "text", text: "not json" }] }), null);
});

test("a replay Spotfire refuses for its arguments is told apart from a failed run", () => {
    const refused = { content: [{ type: "text", text: '{"Error":"bad_arguments","Detail":"`dealId` is missing: text."}' }] };
    assert.equal(refusedArguments(refused), "`dealId` is missing: text.");
    assert.equal(refusedArguments({ content: [{ type: "text", text: '{"Passed":false,"Script":{"Error":"boom"}}' }] }), null);
    assert.equal(refusedArguments({ content: [{ type: "text", text: "not json" }] }), null);
});

test("a check refused because the manifest changed loads the mod again and retries once", async () => {
    const text = (o: unknown) => ({ content: [{ type: "text", text: JSON.stringify(o) }] });
    const calls: string[] = [];
    let changed = true;
    const client = {
        callTool: async (tool: string) => {
            calls.push(tool);
            if (tool === "connect_mod") {
                changed = false;
                return text({ Connected: true });
            }
            return changed ? text({ Error: "manifest_changed" }) : text({ Passed: true });
        }
    };
    const result = await callCheck(client, "run_verification", {}, "http://127.0.0.1:8090/");
    assert.deepEqual(calls, ["run_verification", "connect_mod", "run_verification"]);
    assert.ok(matchValue(result, { path: "json.Passed", equals: true }).ok);
    // Without the dev server's address there is nothing to reconnect to: the refusal stands.
    changed = true;
    calls.length = 0;
    await callCheck(client, "run_verification", {}, null);
    assert.deepEqual(calls, ["run_verification"]);
});