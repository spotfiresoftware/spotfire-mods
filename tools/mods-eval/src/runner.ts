/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import type { ChildProcess } from "node:child_process";
import { rmSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAdapter } from "./agents/index.js";
import type { AgentAdapter, AgentRunContext, ConversationControls } from "./agents/types.js";
import { computeMetrics, evaluate, expandCommand, outcomeOf } from "./evaluator.js";
import { exists, sha256File, tail } from "./fsUtil.js";
import { keepMod } from "./mods.js";
import { detectManagedSettings } from "./managedSettings.js";
import { startMcpProxy, type McpProxy } from "./mcpProxy.js";
import { McpClient } from "./mcpClient.js";
import { startMockSpotfire, type MockSpotfire, type MockSpotfireSpec } from "./mockSpotfire.js";
import { restoreNodeModules } from "./nodeModulesCache.js";
import { applyStartingPatches, pathsVariantReplaces, startHash } from "./patches.js";
import { killAllStarted, killPid, killProcessesUsing, killTree, runShell, startShell } from "./proc.js";
import { resolveAgent, resolveTask } from "./placeholders.js";
import {
    projectMcpServer,
    relayStates,
    startRelayBridge,
    waitForPairingUrl,
    waitForRelaysGone,
    type PairingUrl,
    type RelayBridge
} from "./relay.js";
import { SimulatedUser } from "./simulatedUser.js";
import { claudeCodeJudge, type JudgeBackend } from "./judge.js";
import { factAnswerer } from "./userAnswers.js";
import { createSealedEnv, findAncestorMarkers } from "./sealedEnv.js";
import { SpotfireCli } from "./spotfireCli.js";
import { SpotfireServerState } from "./spotfireServer.js";
import { ATTACH_TOKEN_VAR, attachGuardFindings, installAttachGuard, newAttachToken, type AttachGuard, type AttachGuardFindings } from "./attachGuard.js";
import {
    checkLiveFixture,
    DEFAULT_SPOTFIRE_URL,
    mockTableRef,
    prepareLiveSpotfire,
    SpotfireNotReady,
    type LiveSpotfire
} from "./spotfireLive.js";
import type {
    AgentConfig,
    AgentRunResult,
    CheckResult,
    DevServerConfig,
    EvalReport,
    EvalTask,
    IsolationCheck,
    IsolationStatus,
    JudgeConfig,
    KnowledgeVariant,
    RunMetadata,
    RunMetrics,
    SimulatedUserConfig,
    SpotfireServerLifecycle,
    TrajectoryLog
} from "./types.js";
import { harnessInfo } from "./version.js";
import {
    applyVariant,
    applySdkKnowledge,
    copySnapshot,
    fingerprintWorkspace,
    gitBaseline,
    gitDiff,
    gitResetToBaseline,
    hashSnapshot,
    missingScriptFiles,
    rewriteMcpConfigs,
    saveFinalFiles
} from "./workspace.js";

/** What run.json records as the url of live Spotfire Analyst, which a run reaches through its relay. */
const LIVE_VIA_RELAY = "relay";

export interface RunEvalOptions {
    experiment: string;
    trial: number;
    variant: KnowledgeVariant;
    agent: AgentConfig;
    runsDir: string;
    /** Parent of the temporary workspaces. Its ancestors must not contain agent instruction files. */
    workRoot: string;
    cacheRoot: string;
    /** An MCP server standing in for Spotfire instead of the relay, e.g. in tests; see `ExperimentConfig.spotfireUrl`. */
    spotfireUrl?: string | null;
    /** How the harness reaches live Spotfire Analyst: the fixture check and pairing the relay. */
    spotfireCli?: SpotfireCli;
    /** When set, a mock server built from this spec replaces Spotfire. */
    spotfireMock?: MockSpotfireSpec | null;
    /** The Spotfire tools the agent may use; all when unset. */
    spotfireTools?: string[] | null;
    /** Live Spotfire only: check the fixture tables in the open analysis. Default true. */
    spotfireFixture?: boolean;
    /** Live Spotfire: the fixture mod's folder; `fixtures/spotfire` when unset. */
    spotfireFixtureDir?: string | null;
    proxyPort: number;
    devServer: DevServerConfig | null;
    /** How the agent's client starts its `spotfire` server across turns; "session" (as VS Code) when unset. */
    spotfireServer?: SpotfireServerLifecycle;
    /** The simulated user's behaviour; see `SimulatedUserConfig`. */
    user?: SimulatedUserConfig;
    /** The experiment's judge settings: the simulated user answers a task's questions with its model by default. */
    judge?: JudgeConfig | null;
    /** How the simulated user asks its model (default: the judge's Claude Code backend), e.g. a stub in tests. */
    userBackend?: JudgeBackend;
    passThroughEnv: string[];
    allowManagedSettings: boolean;
    keepWorkspace: boolean;
    /** Retain the built mod for all runs, passing runs, or no runs. */
    keepMods?: "all" | "passing" | "none";
    /** Overrides the adapter named in `agent`, e.g. in tests. */
    adapter?: AgentAdapter;
    managedLocations?: string[];
    /** Receives progress messages for --verbose. */
    onProgress?: (message: string) => void;
}

export interface RunOutcome {
    runDir: string;
    meta: RunMetadata;
    report: EvalReport;
}

const DEFAULT_AGENT_TIMEOUT_MS = 30 * 60_000;

/** The project's development server with its MCP relay, as a user starts it; the relay picks a free port. */
export const RELAY_COMMAND = "npm run dev -- --timeout 600000";
/** A plain mod server, without the relay; mods-dev-server opens a browser by default. */
export const STANDALONE_COMMAND = "npm run server:standalone -- --no-open";
/** The least time a relay gets to print its pairing URL, whatever `devServer.readyTimeoutMs` says. */
const RELAY_READY_TIMEOUT_MS = 180_000;

/** The harness's stand-in for the project's spotfire MCP server, which the agent's client starts. */
export const SHIM_SCRIPT = fileURLToPath(new URL("./relayShim.js", import.meta.url));

/** Whether two dev-server URLs name the same server (localhost or 127.0.0.1, with or without a trailing slash). */
export function sameServerUrl(a: string, b: string): boolean {
    const norm = (u: string) => {
        try {
            const url = new URL(u);
            return `${url.hostname === "localhost" ? "127.0.0.1" : url.hostname}:${url.port}${url.pathname.replace(/\/+$/, "")}`;
        } catch {
            return u;
        }
    };
    return norm(a) === norm(b);
}

/** What the agent is told about the running development server, as a user would see it in its terminal. */
export function devServerNote(serverUrl: string, relay: boolean): string {
    return relay
        ? `\n\nThe development server for this project is already running (\`npm run dev\`, in a terminal you can't ` +
              `see) and Spotfire is paired with it; don't start another one. Its server URL is ${serverUrl}`
        : `\n\nThe development server for this project is already running, in a terminal you can't see; don't start ` +
              `another one. Its server URL is ${serverUrl}`;
}

/** A file another process holds open, e.g. a browser's profile, must not stop the experiment. */
const REMOVE_TIMEOUT_MS = 2 * 60_000;

/**
 * Adds `--no-open` to the workspace's script that starts mods-dev-server's plain mod server (`server`, or
 * `server:standalone` where `server` starts the MCP relay), so a dev server the agent starts does not open a browser.
 * The browser would run with the sealed environment, keep its profile in the run's home folder and outlive the run.
 */
export async function disableBrowserOpening(workspaceDir: string): Promise<boolean> {
    const file = path.join(workspaceDir, "package.json");
    if (!(await exists(file))) {
        return false;
    }
    const text = await readFile(file, "utf8");
    const pkg = JSON.parse(text) as { scripts?: Record<string, string> };
    let changed = false;
    for (const name of ["server", "server:standalone"]) {
        const script = pkg.scripts?.[name];
        if (script && /\bmods-dev-server\b(?![/\\])/.test(script) && !/--(no-)?open\b/.test(script)) {
            pkg.scripts![name] = `${script} --no-open`;
            changed = true;
        }
    }
    if (changed) {
        await writeFile(file, JSON.stringify(pkg, null, text.includes("\t") ? "\t" : 4) + "\n");
    }
    return changed;
}

/** Stops the run; the reason is already in `infraErrors`. */
class Abort extends Error {}

const activeRuns = new Set<{ workDir: string; keep: boolean }>();

/** For Ctrl+C: kills the agent, the dev server and anything else running in the workspaces, then removes them. */
export function stopInterruptedRuns(): void {
    killAllStarted();
    for (const run of activeRuns) {
        killProcessesUsing(run.workDir);
        if (!run.keep) {
            rmSync(run.workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
        }
    }
}

export async function runEval(task: EvalTask, opts: RunEvalOptions): Promise<RunOutcome> {
    const runDir = path.join(opts.runsDir, opts.experiment, opts.variant.name, task.id, `trial-${opts.trial}`);
    if (await exists(runDir)) {
        throw new Error(`${runDir} already exists; use a new experiment name`);
    }
    await mkdir(runDir, { recursive: true });
    await mkdir(opts.workRoot, { recursive: true });
    const workDir = await mkdtemp(path.join(opts.workRoot, `${task.id}-`));
    const active = { workDir, keep: opts.keepWorkspace };
    activeRuns.add(active);
    const ws = path.join(workDir, "ws");
    const progress = opts.onProgress ?? (() => {});
    progress(`${task.id} ${opts.variant.name} trial ${opts.trial}: preparing the workspace ${ws}`);

    // Live Spotfire is reached through the run's own relay; a mock Spotfire has no relay to pair.
    const useRelay = opts.devServer?.relay === true && !opts.spotfireMock;
    const liveUrl = useRelay || !opts.spotfireUrl ? LIVE_VIA_RELAY : opts.spotfireUrl;
    const meta: RunMetadata = {
        experiment: opts.experiment,
        taskId: task.id,
        taskFile: task.sourcePath,
        taskSha256: task.sourceSha256,
        snapshotSha256: await startHash(await hashSnapshot(task.startingRepoSnapshot), task.startingPatches ?? []),
        ...(task.startingPatches?.length ? { startingPatches: task.startingPatches } : {}),
        variant: opts.variant,
        trial: opts.trial,
        harness: await harnessInfo(),
        agent: {
            adapter: opts.agent.adapter,
            model: opts.agent.model,
            cliVersion: null,
            settingsSha256: opts.agent.settingsFile ? await sha256File(opts.agent.settingsFile) : null,
            reasoningEffort: opts.agent.reasoningEffort ?? null
        },
        spotfire: opts.spotfireMock
            ? {
                  mode: "mock",
                  specFile: opts.spotfireMock.sourcePath,
                  specSha256: opts.spotfireMock.sourceSha256,
                  ...(opts.spotfireTools ? { agentTools: opts.spotfireTools } : {})
              }
            : { mode: "live", url: liveUrl, ...(opts.spotfireTools ? { agentTools: opts.spotfireTools } : {}) },
        fingerprint: null,
        managed: null,
        nodeModulesCacheKey: null,
        envVarNames: [],
        argv: [],
        isolation: "unverified",
        isolationChecks: [],
        startedAt: new Date().toISOString(),
        finishedAt: null,
        workspaceDir: ws,
        leftoverProcesses: [],
        keptMod: null,
        infraErrors: []
    };
    const infra = meta.infraErrors;
    const abort = (message: string): never => {
        infra.push(message);
        throw new Abort(message);
    };

    let proxy: McpProxy | null = null;
    let mock: MockSpotfire | null = null;
    let liveSpotfire = false;
    let devServer: ChildProcess | null = null;
    let bridge: RelayBridge | null = null;
    const cli = opts.spotfireCli ?? new SpotfireCli();
    let relayWatch: NodeJS.Timeout | null = null;
    const adapter = opts.adapter ?? createAdapter(opts.agent.adapter);
    // An agent that can hold a conversation starts the relay itself, as the starter's AGENTS.md has it, and gets the
    // project's own spotfire MCP server; the harness plays the user. Others get a relay the harness started.
    const agentStartsRelay = useRelay && adapter.supportsConversation === true;
    let attachFromProject = agentStartsRelay;
    let serverState: SpotfireServerState | null = null;
    let attachGuard: AttachGuard | null = null;
    let guardFindings: AttachGuardFindings | null = null;
    const devServerCommand = opts.devServer
        ? (opts.devServer.command ?? (useRelay ? RELAY_COMMAND : STANDALONE_COMMAND))
        : null;
    let trajectory: TrajectoryLog | null = null;
    let agentResult: AgentRunResult | null = null;
    let checks: CheckResult[] = [];
    let metrics: RunMetrics | null = null;
    let modKept = false;
    /** Copies the agent's mod into the run folder (per keepMods), once, while the workspace still holds it. */
    const keepThisRunsMod = async (): Promise<void> => {
        if (modKept) {
            return;
        }
        modKept = true;
        const keepMode = opts.keepMods ?? "passing";
        if (keepMode === "all" || (keepMode === "passing" && outcomeOf(checks, infra) === "pass")) {
            try {
                const kept = await keepMod(ws, path.join(runDir, "mod"));
                meta.keptMod = kept.kept;
            } catch (e) {
                // Retention is best effort; a missing or malformed artifact must not change the run outcome.
                meta.keptMod = null;
                progress(`could not retain the mod: ${(e as Error).message ?? String(e)}`);
            }
        }
    };

    try {
        await mkdir(ws);
        const markers = await findAncestorMarkers(ws);
        if (markers.length > 0) {
            abort(
                `agent instruction or settings files in a parent folder of the workspace would be loaded: ` +
                    `${markers.join(", ")}. Choose a --work-root without them.`
            );
        }
        meta.managed = await detectManagedSettings({
            allowed: opts.allowManagedSettings,
            copyDir: path.join(runDir, "managed"),
            locations: opts.managedLocations
        });
        if (meta.managed.found.length > 0 && !opts.allowManagedSettings) {
            abort(
                `organization-managed agent settings found: ${meta.managed.found.map((f) => f.location).join(", ")}. ` +
                    `Pass --allow-managed-settings to run with them; they are fingerprinted in run.json.`
            );
        }
        if (!opts.spotfireMock && !useRelay && !opts.spotfireUrl) {
            abort(
                `live Spotfire is reached only through the run's MCP relay: set devServer.relay to true, or use a mock ` +
                    `Spotfire (--mock-spotfire)`
            );
        }
        if (opts.devServer && !useRelay && (await portInUse(opts.devServer.port))) {
            abort(
                `port ${opts.devServer.port} is already in use, so Spotfire would load another server's mod instead of ` +
                    `this run's. Stop the process listening on it (Get-NetTCPConnection -LocalPort ${opts.devServer.port}).`
            );
        }

        await copySnapshot(task.startingRepoSnapshot, ws);
        if (task.startingPatches?.length) {
            const replaced = await pathsVariantReplaces(task.startingPatches, opts.variant);
            if (replaced.length > 0) {
                abort(`the task's starting patches change ${replaced.join(", ")}, which variant ${opts.variant.name} replaces`);
            }
            progress(`applying ${task.startingPatches.length} starting patch(es)`);
            try {
                await applyStartingPatches(ws, task.startingPatches);
            } catch (e) {
                abort((e as Error).message);
            }
        }
        await applyVariant(opts.variant, ws);
        await disableBrowserOpening(ws);
        let upstreamUrl = opts.spotfireUrl ?? "";
        let tables: Record<string, string>;
        if (opts.spotfireMock) {
            mock = await startMockSpotfire(opts.spotfireMock, { port: 0 });
            upstreamUrl = mock.url;
            progress(`mock Spotfire at ${mock.url}`);
            tables = Object.fromEntries(opts.spotfireMock.analysis.tables.map((t) => [t.name, mockTableRef(t.name)]));
        } else if (opts.spotfireFixture === false) {
            tables = {};
        } else {
            progress(`checking Spotfire through ${cli.exe} and the fixture tables`);
            let live: LiveSpotfire;
            try {
                live = await prepareLiveSpotfire({ cli, fixtureDir: opts.spotfireFixtureDir ?? undefined });
            } catch (e) {
                return abort(e instanceof SpotfireNotReady ? e.message : `cannot prepare Spotfire: ${(e as Error).message}`);
            }
            liveSpotfire = true;
            tables = live.tables;
            meta.spotfire = {
                mode: "live",
                url: liveUrl,
                serverVersion: live.serverVersion,
                fixtureSha256: live.fixtureSha256,
                tables: live.tables,
                ...(opts.spotfireTools ? { agentTools: opts.spotfireTools } : {})
            };
            progress(`Spotfire ${live.serverVersion}: fixture tables ${Object.keys(live.tables).join(", ")}`);
        }
        const missing = new Set<string>();
        // With the relay, its port is only known once it starts: {devServerUrl} is resolved then.
        const placeholders = {
            tables,
            devServerUrl: !opts.devServer ? null : useRelay ? "{devServerUrl}" : `http://127.0.0.1:${opts.devServer.port}/`
        };
        const unresolvedTask = task;
        task = resolveTask(task, placeholders, missing);
        let agentConfig = resolveAgent(opts.agent, placeholders, missing);
        if (missing.size > 0) {
            abort(`the task or the mock agent's script uses ${[...missing].join(", ")}, which this Spotfire does not have`);
        }
        const sealed = await createSealedEnv(workDir, { passThrough: opts.passThroughEnv });
        // Only the attach adapters the bridge starts carry the token; the agent's own shell doesn't have it.
        const attachToken = newAttachToken();
        if (useRelay) {
            bridge = await startRelayBridge({
                workspaceDir: ws,
                env: { ...sealed.env, [ATTACH_TOKEN_VAR]: attachToken },
                logFile: path.join(runDir, "relay-attach.log"),
                // The agent's sessions start what its .mcp.json says; the harness's own use the relay's adapter.
                attachCommand: async () => (attachFromProject ? projectMcpServer(ws) : null),
                onAttach: (ok, why) => void serverState?.onAttach(ok, why)
            });
            upstreamUrl = bridge.url;
        }
        proxy = await startMcpProxy({
            upstreamUrl,
            port: opts.proxyPort,
            allowedTools: opts.spotfireTools ?? null,
            logPath: path.join(runDir, "trajectory.json"),
            onCall: (c) =>
                progress(
                    `MCP ${c.tool}: ${c.rpcError ? `protocol error ${c.rpcError.message}` : c.isError ? "tool error" : "ok"} ` +
                        `(${((c.durationMs ?? 0) / 1000).toFixed(1)}s)`
                )
        });
        await rewriteMcpConfigs(ws, opts.spotfireUrl ?? DEFAULT_SPOTFIRE_URL, proxy.url);
        progress("restoring node_modules (on a cache miss this runs npm ci first)");
        const cache = await restoreNodeModules({
            snapshotDir: task.startingRepoSnapshot,
            workspaceDir: ws,
            cacheRoot: opts.cacheRoot,
            logFile: path.join(runDir, "npm-ci.log")
        });
        meta.nodeModulesCacheKey = cache.key;
        progress(`node_modules restored (${cache.hit ? "cache hit" : "cache filled"})`);
        const sdkFiles = await applySdkKnowledge(opts.variant, ws, sealed.env);
        if (sdkFiles !== null) {
            progress(`installed ${sdkFiles} knowledge files in node_modules/@spotfire/mods-sdk/knowledge`);
        }
        if (useRelay) {
            attachGuard = await installAttachGuard(ws, attachToken, path.join(runDir, "attach-refused.log"));
        }

        const pkg = JSON.parse(await readFile(path.join(ws, "package.json"), "utf8"));
        if (pkg.scripts?.postinstall) {
            const missing = await missingScriptFiles(pkg.scripts, "postinstall", ws);
            if (missing.length > 0) {
                // The variant removed what postinstall runs (e.g. the API index generator under docs/).
                meta.postinstallSkipped = `runs ${missing.join(", ")}, which the variant removed`;
                progress(`postinstall skipped: ${meta.postinstallSkipped}`);
            } else {
                progress("npm run postinstall");
                await runStep("postinstall", "npm run postinstall", ws, sealed.env, runDir, abort);
            }
        }
        for (const step of task.setup) {
            progress(`setup ${step.name}`);
            await runStep(
                `setup ${step.name}`,
                expandCommand(step.run, task),
                path.resolve(ws, step.cwd ?? "."),
                sealed.env,
                runDir,
                abort
            );
        }
        meta.fingerprint = await fingerprintWorkspace(ws);
        await gitBaseline(ws, sealed.env);

        let serverUrl: string | null = opts.devServer && !useRelay ? `http://127.0.0.1:${opts.devServer.port}/` : null;
        let ourRelayPids: number[] = [];
        const relayStartCount = new Map<string, number>();
        meta.relayStarts = [];
        // A relay starts a build, a type checker and the relay: right after an agent's run that takes a minute or
        // more, and grading must not lose the run to it. One that prints no URL in time is stopped, with its build
        // and type checker, and started once more: left running, it would make the next one refuse to start.
        const startRelay = async (label: string): Promise<PairingUrl> => {
            const timeoutMs = Math.max(opts.devServer!.readyTimeoutMs, RELAY_READY_TIMEOUT_MS);
            for (let attempt = 1; ; attempt++) {
                const n = (relayStartCount.get(label) ?? 0) + 1;
                relayStartCount.set(label, n);
                const name = n === 1 ? label : `${label}-${n}`;
                const out = path.join(runDir, `${name}.log`);
                const err = path.join(runDir, `${name}.err.log`);
                const started = Date.now();
                const child = startShell(devServerCommand!, { cwd: ws, env: sealed.env, stdoutFile: out, stderrFile: err });
                devServer = child;
                const url = await waitForPairingUrl([out, err], timeoutMs, () => child.exitCode === null);
                const ms = Date.now() - started;
                meta.relayStarts!.push({ log: name, ms, printedUrl: url !== null });
                if (url) {
                    progress(`${name}: pairing URL after ${(ms / 1000).toFixed(1)}s`);
                    return url;
                }
                killTree(child);
                const refused = await readFile(err, "utf8").catch(() => "");
                if (label === "dev-server-user" && /already running for this project/i.test(refused)) {
                    throw new Error("A development relay is already running for this project, so the user's npm run dev cannot start one");
                }
                if (attempt >= 2) {
                    return abort(`the dev server (${devServerCommand}) printed no pairing URL within ${timeoutMs / 1000}s, twice`);
                }
                progress(`${name}: no pairing URL within ${timeoutMs / 1000}s; stopping it and starting it again`);
            }
        };
        const pairAndCheck = async (relay: PairingUrl, before: number[]) => {
            progress(`pairing Spotfire with the relay at ${relay.serverUrl}`);
            const pairStarted = Date.now();
            try {
                await cli.pairRelay(relay.connectionUrl);
            } catch (e) {
                abort((e as Error).message);
            }
            const pairMs = Date.now() - pairStarted;
            ourRelayPids = (await relayStates(sealed.homeDir)).map((s) => s.pid).filter((pid) => !before.includes(pid));
            // The attach adapter finds this project's relay, and the relay reaches the analysis.
            const checkStarted = Date.now();
            const client = new McpClient(bridge!.url, { timeoutMs: 60_000 });
            try {
                await client.initialize();
                const tools = await client.waitForTools((t) => t.some((x) => x.name === "connect_mod"));
                if (!tools.some((t) => t.name === "connect_mod")) {
                    abort(`the relay offers no connect_mod (${tools.map((t) => t.name).join(", ")}): is the analysis paired?`);
                }
                meta.relay = { serverUrl: relay.serverUrl, tools: tools.length, pairMs, checkMs: Date.now() - checkStarted };
                progress(`paired in ${(pairMs / 1000).toFixed(1)}s; the relay offers ${tools.length} tools`);
            } catch (e) {
                if (e instanceof Abort) {
                    throw e;
                }
                abort(`cannot reach Spotfire through the relay: ${(e as Error).message}`);
            } finally {
                await client.close();
            }
        };

        if (opts.devServer && useRelay && !agentStartsRelay) {
            progress(`starting the dev server and its MCP relay (${devServerCommand})`);
            const before = (await relayStates(sealed.homeDir)).map((s) => s.pid);
            const relay = await startRelay("dev-server");
            serverUrl = relay.serverUrl;
            await pairAndCheck(relay, before);
        } else if (opts.devServer && !useRelay) {
            progress(`starting the dev server (${devServerCommand}), waiting for port ${opts.devServer.port}`);
            const start = (attempt: number) =>
                startShell(devServerCommand!, {
                    cwd: ws,
                    env: sealed.env,
                    stdoutFile: path.join(runDir, attempt === 1 ? "dev-server.log" : `dev-server-${attempt}.log`),
                    stderrFile: path.join(runDir, attempt === 1 ? "dev-server.err.log" : `dev-server-${attempt}.err.log`)
                });
            devServer = start(1);
            if (!(await waitForPort(opts.devServer.port, opts.devServer.readyTimeoutMs))) {
                // It sometimes fails to start with empty logs, then starts at once on a second try.
                progress(`the dev server did not listen on port ${opts.devServer.port}; starting it again`);
                killTree(devServer);
                devServer = start(2);
                meta.devServerRetried = true;
                if (!(await waitForPort(opts.devServer.port, opts.devServer.readyTimeoutMs))) {
                    abort(`the dev server (${devServerCommand}) did not listen on port ${opts.devServer.port}, twice`);
                }
            }
        }
        if (useRelay && !agentStartsRelay) {
            const resolved = { tables, devServerUrl: serverUrl };
            task = resolveTask(unresolvedTask, resolved, missing);
            agentConfig = resolveAgent(opts.agent, resolved, missing);
        }
        if (serverUrl) {
            meta.promptNote = devServerNote(serverUrl, useRelay);
        }

        let user: SimulatedUser | null = null;
        const agentRelays = new Map<number, number>();
        const agentStarted = Date.now();
        let conversationControls: ConversationControls | null = null;
        if (agentStartsRelay) {
            serverState = new SpotfireServerState({
                lifecycle: opts.spotfireServer ?? "session",
                relayPids: async () => (await relayStates(sealed.homeDir)).map((s) => s.pid),
                elapsed: () => Date.now() - agentStarted,
                progress
            });
            // Relays the user started when the agent asked; not counted as the agent's.
            const userRelayPids = new Set<number>();
            let userStarting = false;
            user = new SimulatedUser({
                pair: (connectionUrl) => cli.pairRelay(connectionUrl),
                restart: async () => {
                    serverState?.restarted();
                    await conversationControls?.restartMcpServer();
                },
                restartsUnasked: opts.user?.restartsUnasked ?? true,
                ...(task.user && task.user.knows.length > 0
                    ? {
                          answer: factAnswerer({
                              facts: task.user.knows,
                              taskPrompt: task.prompt,
                              backend: opts.userBackend ?? claudeCodeJudge,
                              model: opts.user?.model ?? opts.judge?.model ?? null,
                              workRoot: opts.workRoot
                          }),
                          factsKnown: task.user.knows.length
                      }
                    : {}),
                startDevServer: async () => {
                    userStarting = true;
                    try {
                        const running = await relayStates(sealed.homeDir);
                        // The agent's own relay holds the project (one relay per project): the user's npm run dev would
                        // only fail. Not an infrastructure error: the agent didn't give the user its pairing line.
                        if (running.length > 0) {
                            throw new Error(
                                `A development relay is already running for this project (pid ${running.map((s) => s.pid).join(", ")}), so the user's npm run dev cannot start one`
                            );
                        }
                        const before = new Set(running.map((s) => s.pid));
                        progress(`the agent asked the user to run npm run dev; starting it (${devServerCommand})`);
                        const relay = await startRelay("dev-server-user");
                        for (const s of await relayStates(sealed.homeDir)) {
                            if (!before.has(s.pid)) {
                                userRelayPids.add(s.pid);
                                agentRelays.delete(s.pid);
                            }
                        }
                        return relay;
                    } finally {
                        userStarting = false;
                    }
                },
                elapsed: () => Date.now() - agentStarted,
                progress
            });
            const watch = async () => {
                if (userStarting) {
                    return;
                }
                for (const s of await relayStates(sealed.homeDir)) {
                    if (!agentRelays.has(s.pid) && !userRelayPids.has(s.pid)) {
                        agentRelays.set(s.pid, Date.now() - agentStarted);
                        progress(`the agent started a relay (pid ${s.pid})`);
                    }
                }
            };
            relayWatch = setInterval(() => void watch(), 2000);
        }
        const ctx: AgentRunContext = {
            task: meta.promptNote ? { ...task, prompt: task.prompt + meta.promptNote } : task,
            agent: agentConfig,
            workspaceDir: ws,
            runDir,
            proxyUrl: proxy.url,
            ...(agentStartsRelay
                ? {
                      mcpServer: {
                          command: process.execPath,
                          args: [SHIM_SCRIPT, "--proxy", proxy.url, "--notifications", bridge!.notificationsUrl]
                      },
                      conversation: {
                          onTurnEnd: (message, controls) => {
                              conversationControls = controls;
                              return user!.onTurnEnd(message);
                          },
                          onBackgroundOutput: (file) => user!.addBackgroundOutput(file),
                          spotfireServerAvailable: () => serverState!.availableForTurn()
                      }
                  }
                : {}),
            sealed,
            timeoutMs: task.agentTimeoutMs ?? DEFAULT_AGENT_TIMEOUT_MS,
            progress
        };
        progress(`agent preflight (${adapter.name})`);
        const pre = await adapter.preflight(ctx);
        meta.agent.cliVersion = pre.cliVersion;
        meta.argv = pre.argv;
        meta.envVarNames = pre.envVarNames;
        meta.isolationChecks.push(...pre.checks);
        if (pre.infraErrors.length > 0) {
            abort(pre.infraErrors.join("; "));
        }
        failOnIsolation(meta.isolationChecks, abort);

        progress(`agent running (model ${opts.agent.model}, timeout ${Math.round(ctx.timeoutMs / 60_000)} min)`);
        if (serverState) {
            serverState.active = true;
        }
        try {
            agentResult = await adapter.run(ctx);
        } finally {
            if (serverState) {
                serverState.active = false;
            }
        }
        if (relayWatch) {
            clearInterval(relayWatch);
            relayWatch = null;
        }
        progress(
            `agent exited with ${agentResult.exitCode}${agentResult.timedOut ? " (timed out)" : ""} ` +
                `after ${Math.round(agentResult.durationMs / 1000)}s`
        );
        meta.isolationChecks.push(...agentResult.isolationChecks);
        meta.agentSession = agentResult.session ?? null;
        infra.push(...agentResult.infraErrors);
        if (attachGuard) {
            guardFindings = await attachGuardFindings(attachGuard, agentResult.shellCommands ?? null);
            if (guardFindings.refused > 0) {
                progress(`the attach guard refused ${guardFindings.refused} attach(es) from the agent's shell`);
            }
            meta.isolationChecks.push({
                name: "relay-attach-guard",
                status: guardFindings.bypass.length === 0 ? "pass" : "fail",
                detail:
                    guardFindings.bypass.length === 0
                        ? `only the agent's spotfire server attached to the relay; ${guardFindings.refused} attach(es) from its shell refused`
                        : `the agent may have reached the relay around the proxy: ${guardFindings.bypass.join("; ")}`
            });
        }
        failOnIsolation(meta.isolationChecks, abort);

        const changed = await gitDiff(ws, sealed.env, path.join(runDir, "diff.patch"));
        await writeFile(path.join(runDir, "changed-files.txt"), changed.join("\n") + "\n");
        await saveFinalFiles(ws, changed, path.join(runDir, "final-files"));
        trajectory = await proxy.stop();
        proxy = null;
        if (!trajectory.initializeSeen && !agentStartsRelay) {
            abort("the agent never initialized an MCP session through the proxy");
        }
        if (user) {
            const connectModUrls = trajectory.calls
                .filter((c) => c.tool === "connect_mod")
                .map((c) => String((c.arguments as { ServerUrl?: unknown } | null)?.ServerUrl ?? ""));
            const last = connectModUrls.at(-1);
            const firstRelay = [...agentRelays.values()].sort((a, b) => a - b)[0];
            meta.agentRelay = {
                ...user.record,
                projectMcpServer: (await projectMcpServer(ws)) !== null,
                ...(serverState ? { spotfireServer: serverState.record } : {}),
                ...(guardFindings ? { shellAttachesRefused: guardFindings.refused } : {}),
                // An agent that never got its relay going never reaches Spotfire: an outcome of the knowledge, not infra.
                mcpSessionInitialized: trajectory.initializeSeen,
                relaysStarted: agentRelays.size,
                firstRelayAtMs: firstRelay ?? null,
                connectModUrls,
                connectModUsedPairedUrl:
                    last === undefined || !user.record.pairedServerUrl
                        ? null
                        : sameServerUrl(last, user.record.pairedServerUrl)
            };
        }
        if (infra.length === 0 && agentStartsRelay) {
            // Grading pairs a relay of its own: the agent's may be gone, unpaired, or one of several.
            const theirs = await relayStates(sealed.homeDir);
            for (const relay of theirs) {
                killPid(relay.pid);
            }
            progress(`stopped the agent's ${theirs.length} relay(s); starting one for grading`);
            const before = await waitForRelaysGone(sealed.homeDir, theirs.map((r) => r.pid));
            attachFromProject = false;
            const relay = await startRelay("dev-server-grading");
            serverUrl = relay.serverUrl;
            await pairAndCheck(relay, before);
            task = resolveTask(unresolvedTask, { tables, devServerUrl: serverUrl }, missing);
        } else if (infra.length === 0 && useRelay) {
            // A relay the agent started for the same project would make the attach adapter refuse to choose.
            const others = (await relayStates(sealed.homeDir)).filter((s) => !ourRelayPids.includes(s.pid));
            for (const other of others) {
                killPid(other.pid);
            }
            if (others.length > 0) {
                progress(`stopped ${others.length} other relay(s) the agent started`);
                meta.otherRelaysStopped = others.length;
            }
            if (devServer && (devServer as ChildProcess).exitCode !== null) {
                // The agent stopped the relay; grading loads the mod through it, so start and pair it again.
                progress("the dev server and its relay are gone; starting them again for grading");
                const before = (await relayStates(sealed.homeDir)).map((s) => s.pid);
                const relay = await startRelay("dev-server-restarted");
                serverUrl = relay.serverUrl;
                meta.devServerRestarted = true;
                await pairAndCheck(relay, before);
                task = resolveTask(unresolvedTask, { tables, devServerUrl: serverUrl }, missing);
            }
        } else if (infra.length === 0 && opts.devServer && !(await portInUse(opts.devServer.port))) {
            // The agent stopped the dev server (it may tidy up when it is done); grading loads the mod from it.
            progress(`the dev server is gone; starting it again for grading`);
            if (devServer) {
                killTree(devServer);
            }
            devServer = startShell(devServerCommand!, {
                cwd: ws,
                env: sealed.env,
                stdoutFile: path.join(runDir, "dev-server-restarted.log"),
                stderrFile: path.join(runDir, "dev-server-restarted.err.log")
            });
            meta.devServerRestarted = true;
            if (!(await waitForPort(opts.devServer.port, opts.devServer.readyTimeoutMs))) {
                abort(`the dev server (${devServerCommand}) did not listen on port ${opts.devServer.port} again`);
            }
        }
        if (infra.length === 0) {
            if (useRelay) {
                // The attach adapter refuses to choose between two relays of the project: stop any but grading's.
                const strays = (await relayStates(sealed.homeDir)).filter((s) => !ourRelayPids.includes(s.pid));
                for (const stray of strays) {
                    killPid(stray.pid);
                }
                if (strays.length > 0) {
                    progress(`stopped ${strays.length} other relay(s) of the project before grading`);
                    meta.otherRelaysStopped = (meta.otherRelaysStopped ?? 0) + strays.length;
                    await waitForRelaysGone(sealed.homeDir, strays.map((s) => s.pid));
                }
            }
            progress("grading");
            const result = await evaluate({
                task,
                trajectory,
                agent: agentResult,
                workspaceDir: ws,
                runDir,
                env: sealed.env,
                upstream: { url: upstreamUrl, mock: opts.spotfireMock != null },
                devServerUrl: serverUrl,
                progress
            });
            checks = result.checks;
            metrics = result.metrics;
        }
        if (liveSpotfire) {
            // The proxy hides the tools that change the analysis for good, and the attach guard keeps the agent from
            // going around the proxy, so this should never fail.
            const problems = await checkLiveFixture({ cli, fixtureDir: opts.spotfireFixtureDir ?? undefined });
            meta.isolationChecks.push({
                name: "spotfire-fixture-unchanged",
                status: problems.length === 0 ? "pass" : "fail",
                detail: problems.length === 0 ? "the fixture tables and filters are as before the run" : problems.join("; ")
            });
        }
        if (liveSpotfire && useRelay && bridge && serverUrl) {
            // Spotfire keeps the mod it last loaded for each mod id, and lists its skills to every later run: load the
            // starting mod again, so the next run doesn't see this run's skills. Keep this run's mod first.
            await keepThisRunsMod();
            const client = new McpClient(bridge.url, { timeoutMs: 60_000 });
            try {
                await gitResetToBaseline(ws, sealed.env);
                const built = await runShell("npm run build --ignore-scripts", { cwd: ws, env: sealed.env, timeoutMs: 5 * 60_000 });
                if (built.timedOut || built.exitCode !== 0) {
                    throw new Error(`building the starting mod failed: ${tail((built.stdout + "\n" + built.stderr).trim(), 300)}`);
                }
                await client.initialize();
                await client.waitForTools((t) => t.some((x) => x.name === "connect_mod"));
                await client.callTool("connect_mod", { ServerUrl: serverUrl, AddVisualization: false });
                meta.devModReset = "reset";
                progress("loaded the starting mod again in Spotfire");
            } catch (e) {
                meta.devModReset = (e as Error).message;
                progress(`could not load the starting mod again: ${(e as Error).message}`);
            } finally {
                await client.close();
            }
        }
    } catch (e) {
        if (!(e instanceof Abort)) {
            infra.push(`harness error: ${(e as Error).stack ?? String(e)}`);
        }
    } finally {
        if (relayWatch) {
            clearInterval(relayWatch);
        }
        if (proxy) {
            trajectory = await proxy.stop();
        }
        await bridge?.stop();
        if (useRelay) {
            // A relay the agent started runs from relative paths, so killProcessesUsing below would miss it.
            for (const relay of await relayStates(path.join(workDir, "home")).catch(() => [])) {
                killPid(relay.pid);
            }
        }
        if (devServer) {
            killTree(devServer);
        }
        await mock?.stop();
        meta.leftoverProcesses = killProcessesUsing(workDir);
        if (meta.leftoverProcesses.length > 0) {
            progress(`stopped ${meta.leftoverProcesses.length} process(es) left running in the workspace`);
        }
        await keepThisRunsMod();
        if (!opts.keepWorkspace) {
            progress("removing the workspace");
            const removed = await Promise.race([
                rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }).then(
                    () => true,
                    () => false
                ),
                new Promise<boolean>((resolve) => setTimeout(() => resolve(false), REMOVE_TIMEOUT_MS).unref())
            ]);
            if (!removed) {
                progress(`could not remove ${workDir}: a process may still hold files in it; delete it later`);
            }
        }
        activeRuns.delete(active);
    }

    meta.isolation = isolationStatus(meta.isolationChecks);
    meta.finishedAt = new Date().toISOString();
    if (!metrics && trajectory && agentResult) {
        metrics = computeMetrics(trajectory, agentResult);
    }
    const report: EvalReport = {
        taskId: task.id,
        kind: task.kind,
        ...(task.family ? { family: task.family } : {}),
        targets: task.targets,
        variant: opts.variant.name,
        trial: opts.trial,
        outcome: outcomeOf(checks, infra),
        checks,
        metrics: metrics ?? emptyMetrics(agentResult)
    };
    await writeFile(path.join(runDir, "run.json"), JSON.stringify(meta, null, 2));
    await writeFile(path.join(runDir, "report.json"), JSON.stringify(report, null, 2));
    return { runDir, meta, report };
}

export function isolationStatus(checks: IsolationCheck[]): IsolationStatus {
    if (checks.some((c) => c.status === "fail")) {
        return "failed";
    }
    return checks.length > 0 && checks.every((c) => c.status === "pass") ? "verified" : "unverified";
}

function failOnIsolation(checks: IsolationCheck[], abort: (m: string) => never): void {
    const failed = checks.filter((c) => c.status === "fail");
    if (failed.length > 0) {
        abort(`isolation check failed: ${failed.map((c) => `${c.name} (${c.detail})`).join("; ")}`);
    }
}

async function runStep(
    name: string,
    command: string,
    cwd: string,
    env: NodeJS.ProcessEnv,
    runDir: string,
    abort: (m: string) => never
): Promise<void> {
    const result = await runShell(command, {
        cwd,
        env,
        timeoutMs: 15 * 60_000,
        stdoutFile: path.join(runDir, `${name.replace(/[^A-Za-z0-9._-]+/g, "_")}.log`)
    });
    if (result.exitCode !== 0) {
        abort(`${name} failed (${command}): ${tail(result.stderr || result.stdout || result.spawnError || "", 1500)}`);
    }
}

function portInUse(port: number): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host: "127.0.0.1" });
        socket.once("connect", () => {
            socket.destroy();
            resolve(true);
        });
        socket.once("error", () => {
            socket.destroy();
            resolve(false);
        });
    });
}

function waitForPort(port: number, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve) => {
        const attempt = () => {
            const socket = net.connect({ port, host: "127.0.0.1" });
            socket.once("connect", () => {
                socket.destroy();
                resolve(true);
            });
            socket.once("error", () => {
                socket.destroy();
                if (Date.now() > deadline) {
                    resolve(false);
                } else {
                    setTimeout(attempt, 500);
                }
            });
        };
        attempt();
    });
}

function emptyMetrics(agent: AgentRunResult | null): RunMetrics {
    return {
        durationMs: agent?.durationMs ?? null,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        costUsd: null,
        aiUnits: null,
        turns: null,
        mcpCalls: 0,
        failedMcpCalls: 0,
        toolCalls: {},
        buildAttempts: null,
        knowledgeFilesRead: null
    };
}
