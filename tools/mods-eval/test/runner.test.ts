/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { exists, sha256 } from "../src/fsUtil.js";
import { loadMockSpec } from "../src/mockSpotfire.js";
import { defaultMockSpec, defaultWorkRoot } from "../src/paths.js";
import { disableBrowserOpening, runEval, type RunEvalOptions } from "../src/runner.js";
import { mockTableRef } from "../src/spotfireLive.js";
import type { EvalTask, MockStep, RunMetadata, TrajectoryLog } from "../src/types.js";
import { startFakeMcpServer, tempDir, type FakeMcpServer } from "./helpers.js";

let upstream: FakeMcpServer;
let root: string;
let snapshot: string;
let variantDir: string;
// Workspaces go under the default work root, whose ancestors must be free of agent instruction files.
const workRoot = path.join(defaultWorkRoot, `test-${process.pid}`);

before(async () => {
    upstream = await startFakeMcpServer("json");
    root = await tempDir();
    snapshot = path.join(root, "snapshot");
    variantDir = path.join(root, "variant");
    const files: Record<string, string> = {
        [path.join(snapshot, "package.json")]: JSON.stringify({ name: "fixture", version: "1.0.0", private: true }),
        [path.join(snapshot, "package-lock.json")]: JSON.stringify({
            name: "fixture",
            version: "1.0.0",
            lockfileVersion: 3,
            requires: true,
            packages: { "": { name: "fixture", version: "1.0.0" } }
        }),
        [path.join(snapshot, "AGENTS.md")]: "# Old instructions\n",
        [path.join(snapshot, "docs", "a.md")]: "old doc\n",
        [path.join(snapshot, "docs", "removed.md")]: "removed by the variant\n",
        [path.join(snapshot, ".vscode", "mcp.json")]: JSON.stringify({
            servers: { spotfire: { type: "http", url: "http://127.0.0.1:9333/mcp", headers: { Authorization: "Bearer x" } } }
        }),
        [path.join(variantDir, "AGENTS.md")]: "# New instructions\n",
        [path.join(variantDir, "docs", "a.md")]: "new doc\n"
    };
    for (const [file, content] of Object.entries(files)) {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, content);
    }
});

after(async () => {
    await upstream.close();
    await rm(workRoot, { recursive: true, force: true });
});

function makeTask(steps: Partial<EvalTask> = {}): EvalTask {
    return {
        id: "e2e",
        kind: "targeted",
        targets: ["docs/a.md"],
        prompt: "do it",
        startingRepoSnapshot: snapshot,
        setup: [],
        expectedTrajectory: {
            mustReadFiles: ["docs/a.md"],
            requiredTools: [{ name: "run_verification", argsMatch: [{ path: "scriptId", equals: "s1" }] }],
            forbiddenTools: [],
            ordering: [{ before: "describe_analysis", after: "run_verification" }]
        },
        verification: {
            commands: [{ name: "file-exists", run: 'node -e "require(\'fs\').accessSync(\'src/x.ts\')"' }],
            mcpChecks: [
                {
                    name: "verify",
                    tool: "run_verification",
                    arguments: { scriptId: "s1" },
                    expect: [
                        { path: "isError", equals: false },
                        { path: "content.0.text", contains: "s1" }
                    ],
                    // This upstream is not the mock, so live-only matchers apply.
                    expectLive: [{ path: "content.0.text", contains: "s1" }]
                }
            ]
        },
        judge: null,
        sourcePath: path.join(root, "task.yaml"),
        sourceSha256: "task-sha",
        ...steps
    };
}

const GOOD_STEPS: MockStep[] = [
    { read: "docs/a.md" },
    { mcp: { tool: "describe_analysis" } },
    { write: { path: "src/x.ts", content: "export const x = 1;\n" } },
    { mcp: { tool: "run_verification", arguments: { scriptId: "s1" } } }
];

async function options(runsDir: string, overrides: Partial<RunEvalOptions> = {}): Promise<RunEvalOptions> {
    return {
        experiment: "exp",
        trial: 1,
        variant: { name: "cand", dir: variantDir },
        agent: { adapter: "mock", model: "mock", mockSteps: GOOD_STEPS },
        runsDir,
        workRoot,
        cacheRoot: path.join(root, "cache"),
        spotfireUrl: upstream.url,
        // The fake upstream is not Spotfire: it has no fixture tables.
        spotfireFixture: false,
        proxyPort: 0,
        devServer: null,
        passThroughEnv: [],
        allowManagedSettings: false,
        keepWorkspace: false,
        managedLocations: [],
        ...overrides
    };
}

test("end to end: a passing run records the trajectory, diff, fingerprint and report", async () => {
    const runsDir = await tempDir();
    const { runDir, meta, report } = await runEval(makeTask(), await options(runsDir));

    assert.deepEqual(meta.infraErrors, []);
    assert.equal(report.outcome, "pass", JSON.stringify(report.checks, null, 2));
    assert.ok(report.checks.some((c) => c.id === "tier2.mcp.verify" && c.status === "pass"));
    assert.equal(meta.isolation, "verified");
    assert.equal(meta.fingerprint!.files["docs/a.md"], sha256("new doc\n"));
    assert.equal(meta.fingerprint!.files["docs/removed.md"], undefined);
    assert.equal(meta.fingerprint!.files["AGENTS.md"], sha256("# New instructions\n"));
    assert.deepEqual(report.metrics.knowledgeFilesRead, ["docs/a.md"]);
    assert.equal(report.metrics.mcpCalls, 2);

    const trajectory = JSON.parse(await readFile(path.join(runDir, "trajectory.json"), "utf8")) as TrajectoryLog;
    assert.deepEqual(
        trajectory.calls.map((c) => c.tool),
        ["describe_analysis", "run_verification"]
    );
    const patch = await readFile(path.join(runDir, "diff.patch"), "utf8");
    assert.match(patch, /src\/x\.ts/);
    assert.doesNotMatch(patch, /docs\/a\.md/, "variant files are part of the baseline, not the agent's diff");
    const saved = JSON.parse(await readFile(path.join(runDir, "run.json"), "utf8")) as RunMetadata;
    assert.equal(saved.harness.sourceHash.length, 64);
    assert.equal(saved.snapshotSha256.length, 64);
    assert.equal(await exists(meta.workspaceDir), false, "the workspace is removed");
});

test("progress messages cover setup, MCP calls, grading and cleanup", async () => {
    const messages: string[] = [];
    const { report } = await runEval(
        makeTask(),
        await options(await tempDir(), { onProgress: (m) => messages.push(m) })
    );
    assert.equal(report.outcome, "pass");
    for (const expected of [
        /^e2e cand trial 1: preparing the workspace/,
        /^node_modules restored/,
        /^agent running \(model mock/,
        /^MCP describe_analysis: ok/,
        /^MCP run_verification: ok/,
        /^agent exited with 0/,
        /^grading$/,
        /^Tier 2 command file-exists:/,
        /^Tier 2 MCP check verify: run_verification$/,
        /^removing the workspace$/
    ]) {
        assert.ok(messages.some((m) => expected.test(m)), `${expected} in\n${messages.join("\n")}`);
    }
});

test("a dev-server port that is already in use stops the run", async () => {
    const busy = net.createServer();
    await new Promise<void>((resolve) => busy.listen(0, "127.0.0.1", resolve));
    try {
        const port = (busy.address() as net.AddressInfo).port;
        const { report, meta } = await runEval(
            makeTask(),
            await options(await tempDir(), { devServer: { relay: false, command: "node -e \"\"", port, readyTimeoutMs: 1000 } })
        );
        assert.equal(report.outcome, "infra-error");
        assert.match(meta.infraErrors[0]!, new RegExp(`port ${port} is already in use`));
    } finally {
        busy.close();
    }
});

test("live Spotfire without the relay stops the run", async () => {
    const { report, meta } = await runEval(makeTask(), await options(await tempDir(), { spotfireUrl: null }));
    assert.equal(report.outcome, "infra-error");
    assert.match(meta.infraErrors[0]!, /only through the run's MCP relay/);
});

test("processes the agent leaves running in the workspace are killed and recorded", async () => {
    const helper = path.join(root, "start-background.cjs");
    await writeFile(
        helper,
        "require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', process.cwd()], " +
            "{ detached: true, stdio: 'ignore' }).unref();\n"
    );
    const steps: MockStep[] = [...GOOD_STEPS, { run: `"${process.execPath}" "${helper}"` }];
    const { report, meta } = await runEval(
        makeTask(),
        await options(await tempDir(), { agent: { adapter: "mock", model: "mock", mockSteps: steps } })
    );
    assert.equal(report.outcome, "pass", JSON.stringify(report.checks, null, 2));
    assert.equal(meta.leftoverProcesses.length, 1, meta.leftoverProcesses.join("\n"));
    assert.match(meta.leftoverProcesses[0]!, /setInterval/);
    assert.equal(await exists(meta.workspaceDir), false, "the workspace is removed once nothing holds it");
});

test("a failing agent is graded as fail, not as an infrastructure error", async () => {
    const steps: MockStep[] = [{ mcp: { tool: "describe_analysis" } }];
    const { report, meta } = await runEval(
        makeTask(),
        await options(await tempDir(), { agent: { adapter: "mock", model: "mock", mockSteps: steps } })
    );
    assert.deepEqual(meta.infraErrors, []);
    assert.equal(report.outcome, "fail");
    const failed = report.checks.filter((c) => c.status === "fail").map((c) => c.id);
    assert.deepEqual(failed.sort(), ["tier1.read.docs/a.md", "tier1.required.run_verification", "tier2.command.file-exists"]);
});

test("an agent that never connects to the proxy is an infrastructure error", async () => {
    const { report, meta } = await runEval(
        makeTask(),
        await options(await tempDir(), { agent: { adapter: "mock", model: "mock", mockSteps: [{ read: "docs/a.md" }] } })
    );
    assert.equal(report.outcome, "infra-error");
    assert.match(meta.infraErrors.join("\n"), /never initialized an MCP session/);
});

test("instruction files in a parent of the workspace stop the run", async () => {
    const dirty = path.join(await tempDir(), "work");
    await mkdir(dirty);
    await writeFile(path.join(path.dirname(dirty), "CLAUDE.md"), "leaks into every workspace below");
    const { report, meta } = await runEval(makeTask(), await options(await tempDir(), { workRoot: dirty }));
    assert.equal(report.outcome, "infra-error");
    assert.match(meta.infraErrors[0]!, /CLAUDE\.md/);
});

test("managed settings stop the run unless allowed, and are fingerprinted when allowed", async () => {
    const managedFile = path.join(root, "managed-settings.json");
    await writeFile(managedFile, '{"claudeMd": "org rules"}');

    const blocked = await runEval(makeTask(), await options(await tempDir(), { managedLocations: [managedFile] }));
    assert.equal(blocked.report.outcome, "infra-error");
    assert.match(blocked.meta.infraErrors[0]!, /--allow-managed-settings/);

    const allowed = await runEval(
        makeTask(),
        await options(await tempDir(), { managedLocations: [managedFile], allowManagedSettings: true })
    );
    assert.equal(allowed.report.outcome, "pass");
    assert.equal(allowed.meta.managed!.found[0]!.sha256, sha256('{"claudeMd": "org rules"}'));
    assert.ok(await exists(allowed.meta.managed!.found[0]!.copiedTo!));
});

test("a run against the mock Spotfire server is graded and recorded as mocked", async () => {
    const specFile = path.join(root, "mock.json");
    const ok = { content: [{ type: "text", text: "s1 ran" }], isError: false };
    await writeFile(
        specFile,
        JSON.stringify({
            tools: [
                { name: "describe_analysis", description: "d", rules: [{ result: ok }] },
                { name: "run_verification", description: "r", rules: [{ when: [{ path: "scriptId", equals: "s1" }], result: ok }] }
            ]
        })
    );
    const spotfireMock = await loadMockSpec(specFile);
    const { runDir, meta, report } = await runEval(makeTask(), await options(await tempDir(), { spotfireMock }));

    assert.equal(report.outcome, "pass", JSON.stringify({ infra: meta.infraErrors, checks: report.checks }, null, 2));
    assert.deepEqual(meta.spotfire, { mode: "mock", specFile, specSha256: spotfireMock.sourceSha256 });
    const trajectory = JSON.parse(await readFile(path.join(runDir, "trajectory.json"), "utf8")) as TrajectoryLog;
    assert.deepEqual(trajectory.listedTools, ["describe_analysis", "run_verification"]);
    assert.ok(!trajectory.upstreamUrl.includes(new URL(upstream.url).port), "the live server was not used");
});

test("table placeholders resolve to the analysis' addresses, and the agent only sees the allowed tools", async () => {
    const spotfireMock = await loadMockSpec(defaultMockSpec);
    const sales = mockTableRef("Sales");
    const task = makeTask({
        expectedTrajectory: {
            mustReadFiles: [],
            requiredTools: [
                {
                    name: "describe_document_entity",
                    argsMatch: [{ path: "Refs.0", equals: "{table:Sales}" }],
                    resultMatch: [{ path: "json.entities.0.rowCount", equals: 1200 }]
                }
            ],
            forbiddenTools: [],
            ordering: []
        },
        verification: {
            commands: [],
            mcpChecks: [
                {
                    name: "targets",
                    tool: "describe_document_entity",
                    arguments: { Refs: ["{table:Targets}"] },
                    expect: [{ path: "json.entities.0.name", equals: "Targets" }],
                    // Needs a Spotfire that executes scripts: not checked against the mock, so it cannot fail here.
                    expectLive: [{ path: "json.entities.0.name", equals: "not the mock's answer" }]
                }
            ]
        }
    });
    const { runDir, meta, report } = await runEval(
        task,
        await options(await tempDir(), {
            spotfireMock,
            spotfireTools: ["describe_document_entity", "search_document_entities"],
            agent: {
                adapter: "mock",
                model: "mock",
                mockSteps: [
                    { mcp: { tool: "describe_document_entity", arguments: { Refs: ["{table:Sales}"] } } },
                    { mcp: { tool: "get_mod_status", arguments: {} } }
                ]
            }
        })
    );
    assert.equal(report.outcome, "pass", JSON.stringify({ infra: meta.infraErrors, checks: report.checks }, null, 2));
    const targets = report.checks.find((c) => c.id === "tier2.mcp.targets")!;
    assert.match(targets.message, /1 live-only matcher\(s\) not checked against the mock/);
    const trajectory = JSON.parse(await readFile(path.join(runDir, "trajectory.json"), "utf8")) as TrajectoryLog;
    assert.deepEqual(trajectory.listedTools, ["describe_document_entity", "search_document_entities"]);
    assert.deepEqual(trajectory.calls[0]!.arguments, { Refs: [sales] });
    const refused = trajectory.calls[1]!;
    assert.equal(refused.tool, "get_mod_status");
    assert.equal(refused.isError, true);
    assert.match(JSON.stringify(refused.result), /not available in this evaluation/);
    assert.deepEqual(meta.spotfire.agentTools, ["describe_document_entity", "search_document_entities"]);

    const unknown = await runEval(
        makeTask({ verification: { commands: [], mcpChecks: [{ name: "x", tool: "t", arguments: { t: "{table:Orders}" }, expect: [] }] } }),
        await options(await tempDir(), { spotfireMock })
    );
    assert.equal(unknown.report.outcome, "infra-error");
    assert.match(unknown.meta.infraErrors[0]!, /\{table:Orders\}, which this Spotfire does not have/);
});

test("the workspace's dev server never opens a browser", async () => {
    const dir = await tempDir();
    const file = path.join(dir, "package.json");
    await writeFile(file, JSON.stringify({ scripts: { server: "mods-dev-server --allow-project-root true", build: "x" } }));
    assert.equal(await disableBrowserOpening(dir), true);
    assert.equal(JSON.parse(await readFile(file, "utf8")).scripts.server, "mods-dev-server --allow-project-root true --no-open");
    assert.equal(await disableBrowserOpening(dir), false, "already disabled");
    await writeFile(file, JSON.stringify({ scripts: { server: "vite" } }));
    assert.equal(await disableBrowserOpening(dir), false, "not a mods dev server");
    // The relay template: `server` runs the relay (`npm run dev`), `server:standalone` the plain mod server.
    await writeFile(
        file,
        JSON.stringify({
            scripts: {
                dev: "node node_modules/@spotfire/mods-dev-server/dev.js",
                server: "npm run dev --",
                "server:standalone": "mods-dev-server --allow-project-root true"
            }
        })
    );
    assert.equal(await disableBrowserOpening(dir), true);
    const scripts = JSON.parse(await readFile(file, "utf8")).scripts;
    assert.equal(scripts["server:standalone"], "mods-dev-server --allow-project-root true --no-open");
    assert.equal(scripts.server, "npm run dev --");
    assert.equal(scripts.dev, "node node_modules/@spotfire/mods-dev-server/dev.js");
});

test("an existing run folder is not overwritten", async () => {
    const runsDir = await tempDir();
    await mkdir(path.join(runsDir, "exp", "cand", "e2e", "trial-1"), { recursive: true });
    await assert.rejects(runEval(makeTask(), await options(runsDir)), /already exists/);
});
