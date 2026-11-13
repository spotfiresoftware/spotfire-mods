/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { tail } from "./fsUtil.js";
import { McpClient } from "./mcpClient.js";
import { runShell } from "./proc.js";
import type {
    AgentRunResult,
    CheckResult,
    EvalTask,
    McpCheck,
    Outcome,
    RunMetrics,
    TrajectoryEntry,
    TrajectoryLog,
    ValueMatcher
} from "./types.js";
import { isKnowledgePath } from "./workspace.js";
import { type AgentRoles, describeRoles, readRoles, resolveRoles, usesRoles } from "./roles.js";

export interface EvaluationInput {
    task: EvalTask;
    trajectory: TrajectoryLog;
    agent: AgentRunResult;
    workspaceDir: string;
    runDir: string;
    env: NodeJS.ProcessEnv;
    /** The Spotfire the checks call; `mock` when it is the mock, which does not execute scripts. */
    upstream: { url: string; token?: string; mock?: boolean };
    progress?: (message: string) => void;
}

const BUILD_COMMAND = /\b(tsc|npm\s+run\s+build|mods-sdk\s+build)\b/;

export async function evaluate(input: EvaluationInput): Promise<{ checks: CheckResult[]; metrics: RunMetrics }> {
    const roles = await readRoles(
        input.workspaceDir,
        input.task.startingRepoSnapshot,
        input.trajectory.calls.filter((c) => c.tool === "run_verification")
    );
    await writeFile(path.join(input.runDir, "roles.json"), JSON.stringify(roles, null, 2));
    input.progress?.(`added by the agent: ${describeRoles(roles)}`);
    const checks = [...evaluateTrajectory(input.task, input.trajectory, input.agent, roles)];
    checks.push(...(await runVerificationCommands(input, roles)));
    checks.push(...(await runMcpChecks(input, roles)));
    return { checks, metrics: computeMetrics(input.trajectory, input.agent, input.workspaceDir) };
}

/**
 * `roles` resolves `{script:readOnly}` and the other role placeholders; an expectation whose placeholder has no single
 * script fails with the reason.
 */
export function evaluateTrajectory(
    task: EvalTask,
    trajectory: TrajectoryLog,
    agent: AgentRunResult,
    roles?: AgentRoles
): CheckResult[] {
    const checks: CheckResult[] = [];
    const exp = task.expectedTrajectory;
    const listed = trajectory.listedTools;
    const finished = agent.exitCode === 0 && !agent.timedOut;
    checks.push({
        tier: 1,
        id: "tier1.agent.exit",
        status: finished ? "pass" : "fail",
        message: agent.timedOut ? "the agent timed out" : `the agent exited with ${agent.exitCode}`
    });
    const unknownTool = (name: string, id: string): CheckResult | null =>
        listed !== null && !listed.includes(name)
            ? {
                  tier: 1,
                  id,
                  status: "error",
                  errorKind: "config",
                  message: `the task names tool "${name}", which the server does not offer (tools/list: ${listed.join(", ")})`
              }
            : null;

    const seen = new Map<string, number>();
    for (const unresolved of exp.requiredTools) {
        // Several expectations on one tool, e.g. one per script, get distinct ids.
        const n = (seen.get(unresolved.name) ?? 0) + 1;
        seen.set(unresolved.name, n);
        const id = `tier1.required.${unresolved.name}${n > 1 ? `#${n}` : ""}`;
        const configError = unknownTool(unresolved.name, id);
        if (configError) {
            checks.push(configError);
            continue;
        }
        const roleErrors = new Set<string>();
        const req = withRoles(unresolved, roles, roleErrors);
        if (roleErrors.size > 0) {
            checks.push({ tier: 1, id, status: "fail", message: [...roleErrors].join("; ") });
            continue;
        }
        const min = req.minCalls ?? 1;
        const calls = trajectory.calls.filter((c) => c.tool === req.name);
        const matching = calls.filter((c) => (req.argsMatch ?? []).every((m) => matchValue(c.arguments, m).ok));
        const counted =
            `${matching.length} matching call(s) of ${req.name}` +
            (calls.length !== matching.length ? ` (${calls.length} call(s) in total)` : "");
        let status: CheckResult["status"] = "pass";
        let message = `${counted}, ${min} required`;
        if (matching.length < min) {
            status = "fail";
        } else if (req.maxCalls !== undefined && matching.length > req.maxCalls) {
            status = "fail";
            message = `${counted}, at most ${req.maxCalls} allowed`;
        } else if ((req.resultMatch ?? []).length > 0) {
            // A call that got a JSON-RPC error has no result, so its matchers fail.
            const resultFailures = (c: TrajectoryEntry) =>
                req.resultMatch!.map((m) => matchValue(c.result, m)).filter((r) => !r.ok);
            if (req.which === "last") {
                const last = matching[matching.length - 1]!;
                const failures = resultFailures(last);
                status = failures.length === 0 ? "pass" : "fail";
                message =
                    failures.length === 0
                        ? `${counted}; the last one (#${last.seq}) returned the expected result`
                        : `${counted}; the last one (#${last.seq}) did not: ${failures.map((f) => f.message).join("; ")}${resultText(last)}`;
            } else {
                const good = matching.filter((c) => resultFailures(c).length === 0);
                status = good.length >= min ? "pass" : "fail";
                message = `${counted}; ${good.length} returned the expected result, ${min} required`;
                if (good.length < min && matching.length > 0) {
                    const last = matching[matching.length - 1]!;
                    message += ` (last: ${resultFailures(last).map((f) => f.message).join("; ")}${resultText(last)})`;
                }
            }
        }
        checks.push({ tier: 1, id, status, message });
    }

    for (const name of exp.forbiddenTools) {
        const n = trajectory.calls.filter((c) => c.tool === name).length;
        checks.push({
            tier: 1,
            id: `tier1.forbidden.${name}`,
            status: n === 0 ? "pass" : "fail",
            message: n === 0 ? `${name} was not called` : `${name} was called ${n} time(s)`
        });
    }

    for (const rule of exp.ordering) {
        const id = `tier1.order.${rule.before}<${rule.after}`;
        const configError = unknownTool(rule.before, id) ?? unknownTool(rule.after, id);
        if (configError) {
            checks.push(configError);
            continue;
        }
        const first = (tool: string): TrajectoryEntry | undefined => trajectory.calls.find((c) => c.tool === tool);
        const before = first(rule.before);
        const after = first(rule.after);
        const ok = !after || (before !== undefined && before.seq < after.seq);
        checks.push({
            tier: 1,
            id,
            status: ok ? "pass" : "fail",
            message: !after
                ? `${rule.after} was not called`
                : ok
                  ? `first ${rule.before} (#${before!.seq}) before first ${rule.after} (#${after.seq})`
                  : `${rule.after} (#${after.seq}) was called ${before ? `before ${rule.before} (#${before.seq})` : `without ${rule.before}`}`
        });
    }

    for (const file of exp.mustReadFiles) {
        const id = `tier1.read.${file}`;
        if (agent.fileReads === null) {
            checks.push({ tier: 1, id, status: "skipped", message: `the ${agent.adapter} adapter cannot report file reads` });
            continue;
        }
        const read = agent.fileReads.some((r) => samePath(r, file));
        checks.push({ tier: 1, id, status: read ? "pass" : "fail", message: read ? `${file} was read` : `${file} was not read` });
    }
    return checks;
}

/** The first text content of a call's result or its JSON-RPC error, to show why it did not match. */
function resultText(c: TrajectoryEntry): string {
    if (c.rpcError) {
        return ` [error: ${tail(c.rpcError.message, 200)}]`;
    }
    const text = getPath(c.result, "content.0.text");
    return text.found ? ` [${tail(String(text.value), 200)}]` : "";
}

async function runVerificationCommands(input: EvaluationInput, roles: AgentRoles): Promise<CheckResult[]> {
    const checks: CheckResult[] = [];
    for (const [i, cmd] of input.task.verification.commands.entries()) {
        const logFile = path.join(input.runDir, `verify-${i + 1}-${cmd.name.replace(/[^A-Za-z0-9._-]+/g, "_")}.log`);
        const roleErrors = new Set<string>();
        const run = resolveRoles(expandCommand(cmd.run, input.task), roles, roleErrors);
        if (roleErrors.size > 0) {
            checks.push({ tier: 2, id: `tier2.command.${cmd.name}`, status: "fail", message: [...roleErrors].join("; ") });
            continue;
        }
        input.progress?.(`Tier 2 command ${cmd.name}: ${run}`);
        const result = await runShell(run, {
            cwd: path.resolve(input.workspaceDir, cmd.cwd ?? "."),
            env: input.env,
            timeoutMs: cmd.timeoutMs ?? 5 * 60_000
        });
        await writeFile(logFile, `$ ${run}\n${result.stdout}\n${result.stderr}`);
        const expected = cmd.expectExitCode ?? 0;
        const ok = !result.timedOut && result.exitCode === expected;
        checks.push({
            tier: 2,
            id: `tier2.command.${cmd.name}`,
            status: ok ? "pass" : "fail",
            message: ok
                ? `exit ${result.exitCode}`
                : `${result.timedOut ? "timed out" : `exit ${result.exitCode}, expected ${expected}`}: ${tail(
                      (result.stdout + "\n" + result.stderr).trim(),
                      1500
                  )}`
        });
    }
    return checks;
}

async function runMcpChecks(input: EvaluationInput, roles: AgentRoles): Promise<CheckResult[]> {
    const specs = input.task.verification.mcpChecks;
    if (specs.length === 0) {
        return [];
    }
    const checks: CheckResult[] = [];
    const client = new McpClient(input.upstream.url, { token: input.upstream.token, clientName: "mods-eval-verifier" });
    try {
        await client.initialize();
    } catch (e) {
        return specs.map((s) => ({
            tier: 2,
            id: `tier2.mcp.${s.name}`,
            status: "error",
            errorKind: "infra",
            message: `cannot connect to Spotfire at ${input.upstream.url}: ${(e as Error).message}`
        }));
    }
    try {
        for (const unresolved of specs) {
            const id = `tier2.mcp.${unresolved.name}`;
            const roleErrors = new Set<string>();
            const spec = resolveRoles(unresolved, roles, roleErrors);
            if (roleErrors.size > 0) {
                checks.push({ tier: 2, id, status: "fail", message: [...roleErrors].join("; ") });
                continue;
            }
            const live = spec.expectLive ?? [];
            const matchers = input.upstream.mock ? spec.expect : [...spec.expect, ...live];
            const unchecked =
                input.upstream.mock && live.length > 0
                    ? ` (${live.length} live-only matcher(s) not checked against the mock)`
                    : "";
            // Each attempt is one set of arguments: the task's, or a call of the agent's to replay.
            let attempts: { args: Record<string, unknown>; label: string }[] = [{ args: spec.arguments, label: "" }];
            if (spec.replayAgentCall) {
                const agentCalls = replayCandidates(input.trajectory, spec, roles);
                if (agentCalls.length === 0) {
                    checks.push({ tier: 2, id, status: "fail", message: noReplayMessage(spec) });
                    continue;
                }
                attempts = agentCalls.map((c) => ({ args: c.args, label: ` (the agent's call #${c.seq} replayed)` }));
            }
            let outcome: { status: "pass" | "fail"; message: string } | null = null;
            for (const attempt of attempts) {
                let result: unknown;
                input.progress?.(`Tier 2 MCP check ${spec.name}: ${spec.tool}${attempt.label}`);
                try {
                    result = await client.callTool(spec.tool, attempt.args);
                } catch (e) {
                    outcome = { status: "fail", message: `${spec.tool} failed: ${(e as Error).message}${attempt.label}` };
                    continue;
                }
                const matched = matchResult(result, matchers);
                // The passing result, or the newest one when none passes.
                if (matched.ok || outcome === null) {
                    await writeFile(path.join(input.runDir, `mcp-check-${spec.name}.json`), JSON.stringify(result, null, 2));
                }
                const tried = attempts.length > 1 ? `; ${attempts.length} of the agent's calls tried` : "";
                outcome = {
                    status: matched.ok ? "pass" : "fail",
                    message: (matched.ok ? `${spec.tool} matched` : matched.message) + attempt.label + (matched.ok ? "" : tried) + unchecked
                };
                if (matched.ok) {
                    break;
                }
            }
            checks.push({ tier: 2, id, ...outcome! });
        }
    } finally {
        await client.close();
    }
    return checks;
}

/**
 * The arguments of the agent's call, for the replay: without `render` (an image the check doesn't read), and without
 * an assertion script that is no longer in the agent's mod, e.g. one it removed when it finished.
 */
export function replayArguments(raw: unknown, roles: AgentRoles): Record<string, unknown> {
    const args = { ...((raw ?? {}) as Record<string, unknown>) };
    delete args.render;
    const assertion = args.assertionScriptId;
    if (typeof assertion === "string" && roles.scripts && !roles.scripts.includes(assertion)) {
        delete args.assertionScriptId;
        delete args.assertionArguments;
    }
    return args;
}

/** How many of the agent's calls `which: any` replays at most, newest first. */
export const MAX_REPLAYS = 5;

/**
 * The agent's calls to replay for a check: the last one that matches, or with `which: any` up to MAX_REPLAYS of them
 * with distinct arguments, newest first.
 */
export function replayCandidates(
    trajectory: TrajectoryLog,
    spec: McpCheck,
    roles: AgentRoles
): { seq: number; args: Record<string, unknown>; call: TrajectoryEntry }[] {
    const replay = spec.replayAgentCall!;
    const calls = trajectory.calls
        .filter((c) => c.tool === spec.tool && !c.rpcError && replay.match.every((m) => matchValue(c.arguments, m).ok))
        .reverse();
    const out: { seq: number; args: Record<string, unknown>; call: TrajectoryEntry }[] = [];
    const seen = new Set<string>();
    for (const c of calls) {
        const args = replayArguments(c.arguments, roles);
        const key = JSON.stringify(args);
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        out.push({ seq: c.seq, args, call: c });
        if (replay.which !== "any" || out.length >= MAX_REPLAYS) {
            break;
        }
    }
    return out;
}

export function noReplayMessage(spec: McpCheck): string {
    const wanted = spec.replayAgentCall!.match.map(describeMatcher).join(", ");
    return `the agent made no ${spec.tool} call${wanted ? ` with ${wanted}` : ""} to replay`;
}

export function matchResult(result: unknown, matchers: ValueMatcher[]): { ok: boolean; message: string } {
    const failures = matchers.map((m) => matchValue(result, m)).filter((r) => !r.ok);
    return { ok: failures.length === 0, message: failures.map((f) => f.message).join("; ") };
}

/** The agent's last call of `tool` whose arguments match, that got a response. */
export function lastMatchingCall(trajectory: TrajectoryLog, tool: string, match: ValueMatcher[]): TrajectoryEntry | undefined {
    return trajectory.calls
        .filter((c) => c.tool === tool && !c.rpcError && match.every((m) => matchValue(c.arguments, m).ok))
        .at(-1);
}

function describeMatcher(m: ValueMatcher): string {
    const value = m.equals !== undefined ? JSON.stringify(m.equals) : m.contains !== undefined ? `~${JSON.stringify(m.contains)}` : `/${m.matches}/`;
    return `${m.path} ${value}`;
}

function withRoles<T>(value: T, roles: AgentRoles | undefined, errors: Set<string>): T {
    if (!usesRoles(value)) {
        return value;
    }
    return resolveRoles(value, roles ?? { readOnly: [], action: [], skills: [], error: "the agent's scripts are not known" }, errors);
}

/**
 * Replaces `{taskDir}` with the folder of the task file, so tasks can run check scripts stored next to them, and
 * `{snapshotDir}` with the starting project, so checks can tell what the agent added.
 */
export function expandCommand(run: string, task: EvalTask): string {
    return run.replaceAll("{taskDir}", path.dirname(task.sourcePath)).replaceAll("{snapshotDir}", task.startingRepoSnapshot);
}

/** `workspaceDir` measures the knowledge read; without it (the workspace is gone) that metric is null. */
export function computeMetrics(trajectory: TrajectoryLog, agent: AgentRunResult, workspaceDir?: string): RunMetrics {
    const toolCalls: RunMetrics["toolCalls"] = {};
    let failed = 0;
    for (const c of trajectory.calls) {
        const t = (toolCalls[c.tool] ??= { calls: 0, failed: 0 });
        t.calls++;
        if (c.isError || c.rpcError || c.responseAt === null) {
            t.failed++;
            failed++;
        }
    }
    const u = agent.usage;
    const total = u && (u.inputTokens !== null || u.outputTokens !== null)
        ? (u.inputTokens ?? 0) + (u.outputTokens ?? 0) + (u.cacheReadTokens ?? 0) + (u.cacheCreationTokens ?? 0)
        : null;
    const knowledgeRead = agent.fileReads ? agent.fileReads.filter(isKnowledgePath) : null;
    return {
        durationMs: agent.durationMs,
        inputTokens: u?.inputTokens ?? null,
        outputTokens: u?.outputTokens ?? null,
        totalTokens: total,
        costUsd: u?.costUsd ?? null,
        aiUnits: u?.aiUnits ?? null,
        turns: u?.turns ?? null,
        mcpCalls: trajectory.calls.length,
        failedMcpCalls: failed,
        toolCalls,
        buildAttempts: agent.shellCommands ? agent.shellCommands.filter((c) => BUILD_COMMAND.test(c)).length : null,
        knowledgeFilesRead: knowledgeRead,
        knowledgeTokensRead: knowledgeRead && workspaceDir ? estimateTokensOf(knowledgeRead, workspaceDir) : null,
        apiNameErrors: agent.apiNameErrors ?? null,
        models: u?.models ?? null,
        thinkingTokens: u?.thinkingTokens ?? null,
        subagentsSpawned: u?.subagentsSpawned ?? null,
        subagentsByType: u?.subagentsByType ?? null
    };
}

/** Estimated tokens (4 characters each) of the files, relative to `dir`; files that no longer exist count 0. */
function estimateTokensOf(files: string[], dir: string): number {
    let bytes = 0;
    for (const f of files) {
        try {
            bytes += statSync(path.resolve(dir, f)).size;
        } catch {
            // Deleted by the agent, or a folder.
        }
    }
    return Math.round(bytes / 4);
}

export function outcomeOf(checks: CheckResult[], infraErrors: string[]): Outcome {
    if (infraErrors.length > 0 || checks.some((c) => c.status === "error" && c.errorKind === "infra")) {
        return "infra-error";
    }
    if (checks.some((c) => c.status === "error")) {
        return "config-error";
    }
    if (checks.some((c) => c.status === "fail")) {
        return "fail";
    }
    return checks.some((c) => c.status === "skipped") ? "incomplete" : "pass";
}

export function matchValue(root: unknown, m: ValueMatcher): { ok: boolean; message: string } {
    const { found, value } = getPath(root, m.path);
    if (!found) {
        return { ok: false, message: `${m.path}: not present` };
    }
    const text = typeof value === "string" ? value : JSON.stringify(value);
    if (m.equals !== undefined && !isDeepStrictEqual(value, m.equals)) {
        return { ok: false, message: `${m.path}: expected ${JSON.stringify(m.equals)}, got ${tail(text, 200)}` };
    }
    if (m.in !== undefined && !m.in.split(",").includes(text)) {
        return { ok: false, message: `${m.path}: expected one of ${m.in}, got ${tail(text, 200)}` };
    }
    if (m.contains !== undefined && !text.includes(m.contains)) {
        return { ok: false, message: `${m.path}: does not contain ${JSON.stringify(m.contains)}` };
    }
    if (m.matches !== undefined && !new RegExp(m.matches).test(text)) {
        return { ok: false, message: `${m.path}: does not match /${m.matches}/` };
    }
    return { ok: true, message: `${m.path}: ok` };
}

/**
 * Resolves a dot path; numeric segments index arrays. An empty path is the root. The segment `json` parses a string,
 * or the first text content of a tool result, as JSON: `json.Passed` reads Spotfire's `{"Passed": true, ...}`.
 */
export function getPath(root: unknown, p: string): { found: boolean; value: unknown } {
    let value = root;
    for (const segment of p === "" ? [] : p.split(".")) {
        if (segment === "json" && !(typeof value === "object" && value !== null && segment in value)) {
            const parsed = parseJsonText(value);
            if (parsed === undefined) {
                return { found: false, value: undefined };
            }
            value = parsed;
        } else if (Array.isArray(value) && /^\d+$/.test(segment) && Number(segment) < value.length) {
            value = value[Number(segment)];
        } else if (typeof value === "object" && value !== null && segment in value) {
            value = (value as Record<string, unknown>)[segment];
        } else {
            return { found: false, value: undefined };
        }
    }
    return { found: true, value };
}

function parseJsonText(value: unknown): unknown {
    let text: unknown = value;
    if (typeof value === "object" && value !== null && Array.isArray((value as { content?: unknown }).content)) {
        text = ((value as { content: { type?: string; text?: unknown }[] }).content.find((c) => c?.type === "text") ?? {}).text;
    }
    if (typeof text !== "string") {
        return undefined;
    }
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

function samePath(a: string, b: string): boolean {
    const norm = (p: string) => {
        const n = p.replace(/\\/g, "/").replace(/^\.\//, "");
        return process.platform === "win32" ? n.toLowerCase() : n;
    };
    return norm(a) === norm(b);
}
