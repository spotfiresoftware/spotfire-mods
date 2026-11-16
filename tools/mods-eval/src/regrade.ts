/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Grades a finished experiment's runs again after their task files' checks changed, from what the runs recorded: the
// workspaces are gone, so nothing the agent did is run again. Only the checks whose definition changed are graded
// again; the others keep their results.
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import YAML from "yaml";
import {
    expandCommand,
    matchResult,
    noReplayMessage,
    outcomeOf,
    replayCandidates
} from "./evaluator.js";
import { exists, tail } from "./fsUtil.js";
import { loadTask } from "./parser.js";
import { SUPERSEDED_DIR } from "./paths.js";
import { resolvePlaceholders } from "./placeholders.js";
import { runShell } from "./proc.js";
import { type AgentRoles, readRoles, resolveRoles } from "./roles.js";
import type { CheckResult, EvalReport, EvalTask, McpCheck, RunMetadata, TrajectoryLog } from "./types.js";

/** Written into report.json by a regrade. */
export interface RegradeInfo {
    at: string;
    /** The check ids graded again, and how. */
    changed: { id: string; before: string; after: string; how: string }[];
    taskSha256: string;
    /** The Tier 1–2 outcome when the run was graded. */
    outcomeBefore: string;
}

export interface RegradeOptions {
    experimentDir: string;
    variant?: string;
    task?: string;
    /** Commands to run again even though their definition is unchanged, e.g. after a check script they run changed. */
    commands?: string[];
    env?: NodeJS.ProcessEnv;
    progress?: (message: string) => void;
}

export interface RegradeResult {
    runId: string;
    before: string;
    after: string;
    changed: RegradeInfo["changed"];
    skipped?: string;
}

export const ORIGINAL_REPORT = "report.before-regrade.json";

export async function regradeExperiment(opts: RegradeOptions): Promise<RegradeResult[]> {
    const results: RegradeResult[] = [];
    const tasks = new Map<string, EvalTask>();
    for (const variant of await subdirs(opts.experimentDir)) {
        if (["inputs", "report", SUPERSEDED_DIR].includes(variant) || (opts.variant && variant !== opts.variant)) {
            continue;
        }
        for (const taskId of await subdirs(path.join(opts.experimentDir, variant))) {
            if (opts.task && taskId !== opts.task) {
                continue;
            }
            for (const trial of await subdirs(path.join(opts.experimentDir, variant, taskId))) {
                const dir = path.join(opts.experimentDir, variant, taskId, trial);
                if (!(await exists(path.join(dir, "report.json"))) || !(await exists(path.join(dir, "run.json")))) {
                    continue;
                }
                const meta: RunMetadata = JSON.parse(await readFile(path.join(dir, "run.json"), "utf8"));
                if (!tasks.has(meta.taskFile)) {
                    tasks.set(meta.taskFile, await loadTask(meta.taskFile));
                }
                results.push(await regradeTrial(opts, dir, meta, tasks.get(meta.taskFile)!));
            }
        }
    }
    return results;
}

async function regradeTrial(opts: RegradeOptions, dir: string, meta: RunMetadata, task: EvalTask): Promise<RegradeResult> {
    const runId = `${meta.variant.name}/${meta.taskId}/trial-${meta.trial}`;
    const originalFile = path.join(dir, ORIGINAL_REPORT);
    const original: EvalReport = JSON.parse(
        await readFile((await exists(originalFile)) ? originalFile : path.join(dir, "report.json"), "utf8")
    );
    const archived = await archivedTask(opts.experimentDir, meta);
    if (!archived) {
        return { runId, before: original.outcome, after: original.outcome, changed: [], skipped: "the run's copy of its task file is missing" };
    }
    if (archived.prompt !== task.prompt) {
        return { runId, before: original.outcome, after: original.outcome, changed: [], skipped: "the task's prompt changed" };
    }
    const trajectory: TrajectoryLog = JSON.parse(await readFile(path.join(dir, "trajectory.json"), "utf8"));
    const roles = await rolesOf(dir, task, trajectory);
    const vars = {
        tables: meta.spotfire.mode === "live" ? (meta.spotfire.tables ?? {}) : {},
        devServerUrl: "http://127.0.0.1:8090/"
    };
    const checks: CheckResult[] = [...original.checks];
    const changed: RegradeInfo["changed"] = [];
    const replace = (id: string, status: CheckResult["status"], message: string, how: string) => {
        const i = checks.findIndex((c) => c.id === id);
        const before = i >= 0 ? checks[i]!.status : "absent";
        const check: CheckResult = { tier: 2, id, status, message: `${message} [regraded offline: ${how}]` };
        if (i >= 0) {
            checks[i] = check;
        } else {
            checks.push(check);
        }
        changed.push({ id, before, after: status, how });
    };

    const oldCommands = new Map((archived.verification?.commands ?? []).map((c) => [c.name, c.run]));
    for (const cmd of task.verification.commands) {
        const forced = opts.commands?.includes(cmd.name) ?? false;
        if (oldCommands.get(cmd.name) === cmd.run && !forced) {
            continue;
        }
        const id = `tier2.command.${cmd.name}`;
        const r = await runOnFinalFiles(dir, task, cmd.run, cmd.cwd, roles, opts.env);
        const ok = r.exitCode === (cmd.expectExitCode ?? 0);
        replace(
            id,
            ok ? "pass" : "fail",
            ok ? `exit ${r.exitCode}` : `exit ${r.exitCode}: ${tail(r.output, 1500)}`,
            forced ? "the command run again on the agent's final files (--commands)" : "the command run on the agent's final files"
        );
    }

    const oldChecks = new Map((archived.verification?.mcpChecks ?? []).map((c) => [c.name, c]));
    for (const unresolved of task.verification.mcpChecks) {
        const old = oldChecks.get(unresolved.name);
        if (old && isDeepStrictEqual(normalizeCheck(old), normalizeCheck(unresolved))) {
            continue;
        }
        const id = `tier2.mcp.${unresolved.name}`;
        const roleErrors = new Set<string>();
        const spec = resolveRoles(resolvePlaceholders(unresolved, vars), roles, roleErrors);
        if (roleErrors.size > 0) {
            replace(id, "fail", [...roleErrors].join("; "), "roles");
            continue;
        }
        const matchers = meta.spotfire.mode === "live" ? [...spec.expect, ...(spec.expectLive ?? [])] : spec.expect;
        if (spec.grader) {
            replace(id, "error", "a grader runs the agent's script again; run the task again live", "not possible");
            continue;
        }
        if (spec.replayAgentCall?.which === "each") {
            replace(id, "error", "`which: each` replays every script live; run the task again live", "not possible");
            continue;
        }
        if (spec.replayAgentCall) {
            const candidates = replayCandidates(trajectory, spec, roles);
            if (candidates.length === 0) {
                replace(id, "fail", noReplayMessage(spec), "the trajectory");
                continue;
            }
            // The newest candidate was replayed at grading; its live result is the saved one. Earlier ones are
            // matched against the result the agent got.
            const saved = await readJson(path.join(dir, `mcp-check-${spec.name}.json`));
            let passed: { seq: number; source: string } | null = null;
            let lastMessage = "";
            for (const [i, c] of candidates.entries()) {
                const results: { result: unknown; source: string }[] = [];
                if (i === 0 && saved !== undefined) {
                    results.push({ result: saved, source: "the replay at grading" });
                }
                results.push({ result: c.call.result, source: "the agent's own result" });
                for (const r of results) {
                    const m = matchResult(r.result, matchers);
                    if (m.ok) {
                        passed = { seq: c.seq, source: r.source };
                        break;
                    }
                    lastMessage ||= m.message;
                }
                if (passed) {
                    break;
                }
            }
            if (passed) {
                replace(id, "pass", `${spec.tool} matched (the agent's call #${passed.seq})`, passed.source);
            } else {
                replace(id, "fail", `${lastMessage}; ${candidates.length} of the agent's calls tried`, "the recorded results");
            }
            continue;
        }
        if (old && !isDeepStrictEqual(old.tool, unresolved.tool)) {
            replace(id, "error", "the check calls another tool now; run it again live", "not possible");
            continue;
        }
        if (old && !isDeepStrictEqual(old.arguments ?? {}, unresolved.arguments)) {
            replace(id, "error", "the check's arguments changed; run it again live", "not possible");
            continue;
        }
        const saved = await readJson(path.join(dir, `mcp-check-${spec.name}.json`));
        if (saved === undefined) {
            replace(id, "error", `no saved result of ${spec.tool}`, "not possible");
            continue;
        }
        const m = matchResult(saved, matchers);
        replace(id, m.ok ? "pass" : "fail", m.ok ? `${spec.tool} matched` : m.message, "the saved result");
    }

    const outcome = outcomeOf(checks, meta.infraErrors ?? []);
    if (changed.length > 0) {
        if (!(await exists(originalFile))) {
            await writeFile(originalFile, JSON.stringify(original, null, 2));
        }
        const regraded: RegradeInfo = {
            at: new Date().toISOString(),
            changed,
            taskSha256: task.sourceSha256,
            outcomeBefore: original.outcome
        };
        await writeFile(path.join(dir, "report.json"), JSON.stringify({ ...original, outcome, checks, regraded }, null, 2));
    }
    return { runId, before: original.outcome, after: outcome, changed };
}

/** Comparable form of a check: the parser fills in defaults the YAML may leave out. */
function normalizeCheck(c: Partial<McpCheck>): unknown {
    return JSON.parse(
        JSON.stringify({
            tool: c.replayAgentCall && (c.replayAgentCall as { tool?: string }).tool ? (c.replayAgentCall as { tool?: string }).tool : c.tool,
            arguments: c.replayAgentCall ? {} : (c.arguments ?? {}),
            replay: c.replayAgentCall ? { match: c.replayAgentCall.match, which: c.replayAgentCall.which ?? "last" } : null,
            expect: c.expect ?? [],
            expectLive: c.expectLive ?? []
        })
    );
}

interface ArchivedTask {
    prompt?: string;
    verification?: { commands?: { name: string; run: string }[]; mcpChecks?: McpCheck[] };
}

async function archivedTask(experimentDir: string, meta: RunMetadata): Promise<ArchivedTask | null> {
    const file = path.join(experimentDir, "inputs", "tasks", `${meta.taskId}${path.extname(meta.taskFile)}`);
    if (!(await exists(file))) {
        return null;
    }
    const text = await readFile(file, "utf8");
    return (file.toLowerCase().endsWith(".json") ? JSON.parse(text) : YAML.parse(text)) as ArchivedTask;
}

async function rolesOf(dir: string, task: EvalTask, trajectory: TrajectoryLog): Promise<AgentRoles> {
    const recorded = await readJson(path.join(dir, "roles.json"));
    if (recorded !== undefined) {
        return recorded as AgentRoles;
    }
    return readRoles(
        path.join(dir, "final-files"),
        task.startingRepoSnapshot,
        trajectory.calls.filter((c) => c.tool === "run_verification")
    );
}

/** Runs a command in a copy of the agent's final files: enough for checks that read the manifest and sources. */
async function runOnFinalFiles(
    dir: string,
    task: EvalTask,
    run: string,
    cwd: string | undefined,
    roles: AgentRoles,
    env?: NodeJS.ProcessEnv
): Promise<{ exitCode: number | null; output: string }> {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "mods-eval-regrade-"));
    try {
        await cp(path.join(dir, "final-files"), tmp, { recursive: true });
        const errors = new Set<string>();
        const command = resolveRoles(expandCommand(run, task), roles, errors);
        if (errors.size > 0) {
            return { exitCode: 1, output: [...errors].join("; ") };
        }
        const r = await runShell(command, { cwd: path.resolve(tmp, cwd ?? "."), env: env ?? process.env, timeoutMs: 120_000 });
        return { exitCode: r.exitCode, output: `${r.stdout}\n${r.stderr}`.trim() };
    } finally {
        await rm(tmp, { recursive: true, force: true });
    }
}

async function readJson(file: string): Promise<unknown> {
    try {
        return JSON.parse(await readFile(file, "utf8"));
    } catch {
        return undefined;
    }
}

async function subdirs(dir: string): Promise<string[]> {
    const { readdir } = await import("node:fs/promises");
    if (!(await exists(dir))) {
        return [];
    }
    return (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}
