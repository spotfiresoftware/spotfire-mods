/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateTrajectory, expandCommand, graderTargets, lastMatchingCall, replayArguments } from "../src/evaluator.js";
import { loadTask } from "../src/parser.js";
import { describeRoles, readRoles, resolveRoles, rolesOf } from "../src/roles.js";
import { matchValue } from "../src/evaluator.js";
import type { AgentRunResult, EvalTask, TrajectoryEntry, TrajectoryLog } from "../src/types.js";
import { tempDir } from "./helpers.js";

const START = {
    scripts: [{ id: "add-calculated-column" }] as { id: string; description?: string }[],
    readOnlyScripts: [{ id: "describe-table" }],
    skills: [{ id: "calculated-columns" }]
};

const FINAL = {
    scripts: [...START.scripts, { id: "z-add-page" }, { id: "a-add-chart" }],
    readOnlyScripts: [...START.readOnlyScripts, { id: "margin-check" }],
    skills: [...START.skills, { id: "margins" }]
};

test("roles are the scripts and skills the agent added, by kind and sorted by id", () => {
    assert.deepEqual(rolesOf(FINAL, START), {
        readOnly: ["margin-check"],
        action: ["a-add-chart", "z-add-page"],
        skills: ["margins"],
        assertion: [],
        scripts: ["add-calculated-column", "z-add-page", "a-add-chart", "describe-table", "margin-check"],
        verificationOnly: []
    });
    assert.equal(
        describeRoles(rolesOf(FINAL, START)),
        "read-only scripts: margin-check; action scripts: a-add-chart, z-add-page; skills: margins"
    );
});

test("a run from before readOnlyScripts, with readOnly: true under scripts, has the same roles", () => {
    const legacy = (m: typeof FINAL) => ({
        scripts: [...m.readOnlyScripts.map((s) => ({ ...s, readOnly: true })), ...m.scripts],
        skills: m.skills
    });
    const roles = rolesOf(legacy(FINAL), legacy(START));
    assert.deepEqual([roles.readOnly, roles.action], [["margin-check"], ["a-add-chart", "z-add-page"]]);
});

test("scripts whose description keeps them from users are marked verification-only", () => {
    const final = {
        scripts: [
            ...START.scripts,
            { id: "show-ranking", description: "Builds the ranking page. Running it again rebuilds the page." },
            { id: "assert-rerun", description: "For verification only, never run it for a user: runs the screen twice." },
            { id: "probe", description: "Test-only probe of the marking." }
        ]
    };
    assert.deepEqual(rolesOf(final, START).verificationOnly, ["assert-rerun", "probe"]);
});

test("role placeholders resolve to one id, or explain why not", () => {
    const roles = rolesOf(FINAL, START);
    const errors = new Set<string>();
    const resolved = resolveRoles(
        { a: "{script:readOnly}", b: ["{script:action:2}", "{skill}"], c: "x {script:action:1} y" },
        roles,
        errors
    );
    assert.deepEqual(resolved, { a: "margin-check", b: ["z-add-page", "margins"], c: "x a-add-chart y" });
    assert.equal(errors.size, 0);

    resolveRoles("{script:action}", roles, errors);
    resolveRoles("{script:action:3}", roles, errors);
    resolveRoles("{skill}", rolesOf(START, START), errors);
    assert.deepEqual([...errors], [
        "{script:action}: the agent added 2 action scripts: a-add-chart, z-add-page, one expected",
        "{script:action:3}: the agent added 2 action scripts: a-add-chart, z-add-page",
        "{skill}: the agent added no skill, one expected"
    ]);
});

test("{scripts:kind} lists every added script of that kind, and the in matcher takes any of them", () => {
    const roles = rolesOf(FINAL, START);
    const errors = new Set<string>();
    assert.equal(resolveRoles("{scripts:action}", roles, errors), "a-add-chart,z-add-page");
    assert.equal(resolveRoles("{scripts:readOnly}", roles, errors), "margin-check");
    assert.equal(errors.size, 0);
    resolveRoles("{scripts:readOnly}", rolesOf(START, START), errors);
    assert.deepEqual([...errors], ["{scripts:readOnly}: the agent added no read-only script, at least one expected"]);

    const call = { scriptId: "z-add-page" };
    assert.ok(matchValue(call, { path: "scriptId", in: "a-add-chart,z-add-page" }).ok);
    const other = matchValue(call, { path: "scriptId", in: "a-add-chart" });
    assert.equal(other.ok, false);
    assert.equal(other.message, "scriptId: expected one of a-add-chart, got z-add-page");
});

test("an unreadable manifest fails every role placeholder", async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, "mod-manifest.json"), "{ not json");
    const roles = await readRoles(dir, dir);
    assert.match(roles.error!, /cannot read the agent's mod-manifest.json/);
    const errors = new Set<string>();
    assert.equal(resolveRoles("{skill}", roles, errors), "{skill}");
    assert.equal(errors.size, 1);
    assert.equal(resolveRoles("no placeholder", roles, errors), "no placeholder");
});

function call(seq: number, tool: string, args: unknown): TrajectoryEntry {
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
        isError: false,
        rpcError: null
    };
}

function trajectory(calls: TrajectoryEntry[]): TrajectoryLog {
    return {
        upstreamUrl: "",
        startedAt: "",
        stoppedAt: "",
        initializeSeen: true,
        listedTools: null,
        calls,
        methodCounts: {},
        httpErrors: []
    };
}

const AGENT: AgentRunResult = {
    adapter: "mock",
    exitCode: 0,
    timedOut: false,
    durationMs: 10,
    usage: null,
    fileReads: [],
    searches: [],
    shellCommands: [],
    transcriptPath: null,
    isolationChecks: [],
    infraErrors: []
};

function task(requiredTools: EvalTask["expectedTrajectory"]["requiredTools"]): EvalTask {
    return {
        id: "t",
        kind: "targeted",
        targets: [],
        prompt: "",
        startingRepoSnapshot: "/snap",
        setup: [],
        expectedTrajectory: { mustReadFiles: [], requiredTools, forbiddenTools: [], ordering: [] },
        verification: { commands: [], mcpChecks: [] },
        judge: null,
        sourcePath: "/tasks/t.yaml",
        sourceSha256: ""
    };
}

test("trajectory expectations match the agent's scripts by role", () => {
    const roles = rolesOf(FINAL, START);
    const t = task([
        { name: "run_verification", argsMatch: [{ path: "scriptId", equals: "{script:readOnly}" }] },
        { name: "run_verification", argsMatch: [{ path: "scriptId", equals: "{script:action}" }] },
        { name: "run_verification", argsMatch: [{ path: "scriptId", equals: "{script:action:2}" }] }
    ]);
    const checks = evaluateTrajectory(t, trajectory([call(1, "run_verification", { scriptId: "margin-check" })]), AGENT, roles);
    const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
    assert.equal(byId["tier1.required.run_verification"]!.status, "pass");
    assert.equal(byId["tier1.required.run_verification#2"]!.status, "fail");
    assert.match(byId["tier1.required.run_verification#2"]!.message, /added 2 action scripts: a-add-chart, z-add-page, one expected/);
    assert.equal(byId["tier1.required.run_verification#3"]!.status, "fail");
    assert.match(byId["tier1.required.run_verification#3"]!.message, /0 matching call/);

    const unknown = evaluateTrajectory(t, trajectory([]), AGENT);
    assert.match(unknown[1]!.message, /the agent's scripts are not known/);
});

test("the replayed call is the agent's last matching one that got a response", () => {
    const failed = { ...call(3, "run_verification", { scriptId: "margin-check", arguments: { level: 3 } }), rpcError: { code: 1, message: "x" } };
    const tr = trajectory([
        call(1, "run_verification", { scriptId: "margin-check", arguments: { level: 1 } }),
        call(2, "run_verification", { scriptId: "margin-check", arguments: { level: 2 } }),
        failed,
        call(4, "run_verification", { scriptId: "other" })
    ]);
    assert.equal(lastMatchingCall(tr, "run_verification", [{ path: "scriptId", equals: "margin-check" }])!.seq, 2);
    assert.equal(lastMatchingCall(tr, "run_verification", [{ path: "scriptId", equals: "nope" }]), undefined);
    assert.equal(lastMatchingCall(tr, "run_verification", [])!.seq, 4);
});

test("commands get {snapshotDir}", () => {
    assert.equal(
        expandCommand('node "{taskDir}/x.mjs" --snapshot "{snapshotDir}"', task([])),
        `node "${path.dirname("/tasks/t.yaml")}/x.mjs" --snapshot "/snap"`
    );
});

test("parses replayAgentCall and rejects it with arguments", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    const body = (extra: string) => `
id: t
kind: targeted
prompt: p
startingRepoSnapshot: ./snapshot
verification:
  mcpChecks:
    - name: figures
      replayAgentCall:
        tool: run_verification
        match: [{ path: scriptId, equals: "{script:readOnly}" }]
${extra}      expect: [{ path: json.Passed, equals: true }]
      expectLive: [{ path: json.Script.Result, contains: "42" }]
`;
    await writeFile(path.join(dir, "ok.yaml"), body(""));
    const t = await loadTask(path.join(dir, "ok.yaml"));
    const check = t.verification.mcpChecks[0]!;
    assert.equal(check.tool, "run_verification");
    assert.deepEqual(check.replayAgentCall, { match: [{ path: "scriptId", equals: "{script:readOnly}", contains: undefined, matches: undefined }] });
    await writeFile(path.join(dir, "bad.yaml"), body("      arguments: { scriptId: x }\n"));
    await assert.rejects(loadTask(path.join(dir, "bad.yaml")), /not allowed with replayAgentCall/);
});

test("a grader with the task's own arguments runs on the script they name, whether or not the agent ran it", async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, "snapshot"));
    await writeFile(path.join(dir, "g.ts"), "export function grade() {}");
    const body = (args: string) => `
id: t
kind: targeted
prompt: p
startingRepoSnapshot: ./snapshot
verification:
  mcpChecks:
    - name: tiles
      tool: run_verification
      arguments: ${args}
      grader: { file: g.ts }
      expect: [{ path: json.Passed, equals: true }]
`;
    await writeFile(path.join(dir, "ok.yaml"), body('{ scriptId: show-drivers, arguments: { table: "{table:Sales}" } }'));
    const check = (await loadTask(path.join(dir, "ok.yaml"))).verification.mcpChecks[0]!;
    assert.equal(check.grader?.file, path.join(dir, "g.ts"));
    assert.equal(check.replayAgentCall, undefined);
    const noCalls = { upstreamUrl: "", startedAt: "", stoppedAt: "", initializeSeen: true, listedTools: null, calls: [], methodCounts: {}, httpErrors: [] };
    assert.deepEqual(graderTargets(noCalls, check, { readOnly: [], action: [], skills: [], assertion: [] }), ["show-drivers"]);
    await writeFile(path.join(dir, "bad.yaml"), body("{ arguments: {} }"));
    await assert.rejects(loadTask(path.join(dir, "bad.yaml")), /needs the script to run in arguments\.scriptId/);
});

const SKILL_CHECK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../tasks/checks/skill.mjs");

function runCheck(cwd: string, ...args: string[]): { code: number; out: string } {
    try {
        return { code: 0, out: execFileSync(process.execPath, [SKILL_CHECK, ...args], { cwd, encoding: "utf8", stdio: "pipe" }) };
    } catch (e) {
        const err = e as { status: number; stdout: string; stderr: string };
        return { code: err.status, out: err.stdout + err.stderr };
    }
}

test("skill.mjs finds the scripts and the skill the agent added", async () => {
    const dir = await tempDir();
    const snap = path.join(dir, "snap");
    const ws = path.join(dir, "ws");
    await mkdir(snap);
    await mkdir(path.join(ws, "skills", "margins"), { recursive: true });
    await writeFile(path.join(snap, "mod-manifest.json"), JSON.stringify(START));
    await writeFile(path.join(ws, "mod-manifest.json"), JSON.stringify({ ...FINAL, files: ["skills/margins/SKILL.md"] }));
    await writeFile(path.join(ws, "skills", "margins", "SKILL.md"), "Run margin-check.");

    assert.equal(runCheck(ws, "added-scripts", "--snapshot", snap, "--read-only", "1", "--action", "2+").code, 0);
    assert.equal(runCheck(ws, "added-scripts", "--snapshot", snap, "--ignore", "a-add-chart", "--action", "1").code, 0);
    assert.equal(runCheck(ws, "added-scripts", "--snapshot", snap, "--ignore", "", "--action", "2").code, 0);
    const wrong = runCheck(ws, "added-scripts", "--snapshot", snap, "--read-only", "2", "--action", "1");
    assert.equal(wrong.code, 1);
    assert.match(wrong.out, /added 1 read-only script\(s\) \(margin-check\), expected 2; the agent added 2 action script\(s\)/);

    const skill = runCheck(ws, "skill", "--added", "--snapshot", snap, "--mentions", "margin-check");
    assert.equal(skill.code, 0, skill.out);
    assert.match(skill.out, /skill: margins/);
    // A list ({scripts:action}) passes when the skill names at least one of them.
    assert.equal(runCheck(ws, "skill", "margins", "--mentions", "a-add-chart,margin-check").code, 0);
    const neither = runCheck(ws, "skill", "margins", "--mentions", "a-add-chart,z-add-page");
    assert.equal(neither.code, 1);
    assert.match(neither.out, /does not name the scripts a-add-chart, z-add-page/);
    // A name wrapped across lines in the markdown still counts as named.
    await writeFile(
        path.join(ws, "mod-manifest.json"),
        JSON.stringify({ ...FINAL, scripts: [...START.scripts, { id: "add-page", name: "Add region sales comparison page" }], files: ["skills/margins/SKILL.md"] })
    );
    await writeFile(path.join(ws, "skills", "margins", "SKILL.md"), "Run **Add region sales\r\ncomparison page** now.");
    assert.equal(runCheck(ws, "skill", "margins", "--mentions", "add-page").code, 0);
    const none = runCheck(snap, "skill", "--added", "--snapshot", snap);
    assert.equal(none.code, 1);
    assert.match(none.out, /added 0 skills, one expected/);
});

test("a script used only as an assertion in run_verification is the agent's test, not a role", () => {
    const calls = [
        { arguments: { scriptId: "z-add-page", assertionScriptId: "a-add-chart" } },
        { arguments: { scriptId: "margin-check" } }
    ];
    const roles = rolesOf(FINAL, START, calls);
    assert.deepEqual(roles.action, ["z-add-page"]);
    assert.deepEqual(roles.assertion, ["a-add-chart"]);
    assert.equal(resolveRoles("{script:action}|{assertionScripts}", roles), "z-add-page|a-add-chart");
    assert.match(describeRoles(roles), /assertion scripts \(its own tests\): a-add-chart/);
    // Run as a script too: then it is a role.
    assert.deepEqual(rolesOf(FINAL, START, [...calls, { arguments: { scriptId: "a-add-chart" } }]).assertion, []);
    assert.equal(resolveRoles("[{assertionScripts}]", rolesOf(FINAL, START)), "[]");
});

test("the replay drops render and an assertion script the final mod no longer has", () => {
    const roles = rolesOf(FINAL, START);
    assert.deepEqual(
        replayArguments({ scriptId: "z-add-page", render: true, assertionScriptId: "gone", assertionArguments: {} }, roles),
        { scriptId: "z-add-page" }
    );
    assert.deepEqual(
        replayArguments({ scriptId: "z-add-page", assertionScriptId: "a-add-chart", assertionArguments: { n: 1 } }, roles),
        { scriptId: "z-add-page", assertionScriptId: "a-add-chart", assertionArguments: { n: 1 } }
    );
});
