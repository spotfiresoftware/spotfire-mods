/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { compareRuns, loadRuns, type Comparison, type LoadedRun, type VariantStats } from "./compare.js";
import {
    CONTEXT_CATEGORIES,
    MAIN_AGENT,
    parseClaudeContext,
    summarizeContext,
    summarizeKnowledgeTargets,
    type ContextUsage
} from "./contextUsage.js";
import { parseCopilotContext } from "./copilotContext.js";
import { exists, toPosix } from "./fsUtil.js";
import { ValidationError } from "./parser.js";
import type { RunMetadata, TrajectoryLog } from "./types.js";
import { SUPERSEDED_DIR } from "./paths.js";

export interface ReportOptions {
    experimentDir: string;
    /** Variant to compare the others against; default: the first variant of the experiment. */
    baseline?: string;
    /** Compare even when the runs differ in ways that make them incomparable; the report says so. */
    force?: boolean;
    /**
     * Experiment folders whose runs without instruction files (e.g. a minimal variant run once for calibration) give
     * the start without instructions for tasks that have no such run in this experiment. Saved in the experiment
     * folder as start-reference.json, which later reports read when this is not given.
     */
    startReference?: string[];
}

/** Experiment folders with instruction-free runs, and their runs, for the start without instructions. */
export interface StartReference {
    dir: string;
    runs: LoadedRun[];
}

export const START_REFERENCE_FILE = "start-reference.json";

export interface ExperimentReport {
    dir: string;
    markdown: string;
    files: string[];
    comparisons: Comparison[];
}

/** Writes report/report.md and CSV tables for Spotfire into the experiment folder. */
export async function writeExperimentReport(opts: ReportOptions): Promise<ExperimentReport> {
    const experimentDir = path.resolve(opts.experimentDir);
    const variants = await variantOrder(experimentDir);
    if (variants.length === 0) {
        throw new ValidationError(experimentDir, ["no runs"]);
    }
    const runsByVariant = new Map<string, LoadedRun[]>();
    for (const v of variants) {
        runsByVariant.set(v, await loadRuns(experimentDir, v));
    }
    const baseline = opts.baseline ?? variants[0]!;
    if (!runsByVariant.has(baseline)) {
        throw new ValidationError(experimentDir, [`no variant ${baseline}; variants: ${variants.join(", ")}`]);
    }
    const comparisons = variants
        .filter((v) => v !== baseline)
        .map((candidate) =>
            compareRuns(runsByVariant.get(baseline)!, runsByVariant.get(candidate)!, {
                experimentDir,
                baseline,
                candidate,
                force: opts.force ?? false
            })
        );
    const runs = variants.flatMap((v) => runsByVariant.get(v)!).sort(byRun);

    const dir = path.join(experimentDir, "report");
    await mkdir(dir, { recursive: true });
    const references = await loadStartReferences(experimentDir, opts.startReference);
    const notes: string[] = [];
    const tables = await csvTables(experimentDir, runs, comparisons, { references, notes });
    const files: string[] = [];
    for (const [name, rows] of Object.entries(tables) as [TableName, Row[]][]) {
        const file = path.join(dir, `${name}.csv`);
        await writeFile(file, toCsv(rows, CSV_COLUMNS[name]));
        files.push(file);
    }
    const markdown = renderMarkdown(experimentDir, runs, variants, baseline, comparisons, Object.keys(tables), notes);
    const md = path.join(dir, "report.md");
    await writeFile(md, markdown);
    files.unshift(md);
    return { dir, markdown, files, comparisons };
}

/**
 * The start references given, saved to start-reference.json (paths relative to the experiment folder); or, when none
 * are given, those saved earlier. Each reference keeps only its runs without instruction files.
 */
async function loadStartReferences(experimentDir: string, given: string[] | undefined): Promise<StartReference[]> {
    const file = path.join(experimentDir, START_REFERENCE_FILE);
    let dirs: string[];
    if (given && given.length > 0) {
        dirs = given.map((d) => path.resolve(d));
        const saved = { experiments: dirs.map((d) => toPosix(path.relative(experimentDir, d))) };
        await writeFile(file, JSON.stringify(saved, null, 2) + "\n");
    } else if (await exists(file)) {
        const saved = JSON.parse(await readFile(file, "utf8")) as { experiments?: string[] };
        dirs = (saved.experiments ?? []).map((d) => path.resolve(experimentDir, d));
    } else {
        return [];
    }
    const references: StartReference[] = [];
    for (const dir of dirs) {
        if (!(await exists(dir))) {
            throw new ValidationError(file, [`start reference ${dir} does not exist`]);
        }
        const runs: LoadedRun[] = [];
        for (const v of await variantOrder(dir)) {
            runs.push(...(await loadRuns(dir, v)).filter(withoutInstructions));
        }
        references.push({ dir, runs });
    }
    return references;
}

/** A run whose workspace had no instruction files: no CLAUDE.md, AGENTS.md or .claude/. */
function withoutInstructions(r: LoadedRun): boolean {
    return !!r.meta.fingerprint && !Object.keys(r.meta.fingerprint.files).some((f) => INSTRUCTION_FILE.test(f));
}

/** Variant folders in the order the experiment file lists them, when recorded; otherwise alphabetical. */
async function variantOrder(experimentDir: string): Promise<string[]> {
    const dirs = (await readdir(experimentDir, { withFileTypes: true }))
        .filter((e) => e.isDirectory() && e.name !== "inputs" && e.name !== "report" && e.name !== SUPERSEDED_DIR)
        .map((e) => e.name)
        .sort();
    const summaryFile = path.join(experimentDir, "summary.json");
    if (await exists(summaryFile)) {
        const summary = JSON.parse(await readFile(summaryFile, "utf8")) as {
            runs?: { variant: string; trial: number }[];
        };
        const firstTrial = (summary.runs ?? []).filter((r) => r.trial === 1).map((r) => r.variant);
        const ordered = [...new Set(firstTrial)].filter((v) => dirs.includes(v));
        return [...ordered, ...dirs.filter((d) => !ordered.includes(d))];
    }
    return dirs;
}

const byRun = (a: LoadedRun, b: LoadedRun) =>
    a.meta.taskId.localeCompare(b.meta.taskId) ||
    a.meta.variant.name.localeCompare(b.meta.variant.name) ||
    a.meta.trial - b.meta.trial;

export function runId(r: LoadedRun): string {
    return `${r.meta.variant.name}/${r.meta.taskId}/trial-${r.meta.trial}`;
}

/** Passed Tiers 1–2 and, when judged, the judge. */
function passed(r: LoadedRun): boolean {
    return (
        r.report.outcome === "pass" &&
        (!r.judgment || r.judgment.outcome === "pass" || r.judgment.outcome === "skipped")
    );
}

type Row = Record<string, string | number | boolean | null | undefined>;

const RUN_KEY = ["experiment", "run_id", "task", "kind", "variant", "trial"] as const;

/**
 * The agent's cost (cost_usd) by where it went; they add up to cost_usd. Input cost goes to what the context held,
 * in proportion to its tokens in each request; output is the rest of cost_usd, split by thinking tokens.
 */
const COST_COLUMNS = [
    "cost_start_usd",
    "cost_instructions_usd",
    "cost_knowledge_usd",
    "cost_api_usd",
    "cost_tool_definitions_usd",
    "cost_spotfire_usd",
    "cost_shell_usd",
    "cost_own_files_usd",
    "cost_agent_context_usd",
    "cost_other_usd",
    "cost_output_usd",
    "cost_thinking_usd"
] as const;

const CATEGORY_COST_COLUMN = {
    knowledge: "cost_knowledge_usd",
    api: "cost_api_usd",
    toolDefinitions: "cost_tool_definitions_usd",
    spotfire: "cost_spotfire_usd",
    shell: "cost_shell_usd",
    ownFiles: "cost_own_files_usd",
    agentOutput: "cost_agent_context_usd",
    other: "cost_other_usd"
} as const;

/** Folder listings and searches of knowledge folders: tool calls whose knowledge target is a folder, not a file. */
function listings(ctx: ContextUsage, r: LoadedRun): number {
    const files = r.meta.fingerprint ? new Set(Object.keys(r.meta.fingerprint.files)) : null;
    const isFolder = (t: string) => (files ? !files.has(t) : !/\.[A-Za-z0-9]+$/.test(t));
    return new Set(ctx.reads.filter((x) => isFolder(x.target)).map((x) => `${x.requestIndex}\u0000${x.tool}\u0000${x.target}`)).size;
}

/** Files of the project that Claude Code puts into the first request's context. */
const INSTRUCTION_FILE = /^(AGENTS\.md|CLAUDE\.md|CLAUDE\.local\.md|\.claude\/)/;

/** Columns of each CSV table, so that a table without rows still has its header. */
export const CSV_COLUMNS = {
    runs: [
        ...RUN_KEY,
        "outcome",
        "judge_outcome",
        "passed",
        "failed_checks",
        "failed_critical_criteria",
        "isolation",
        "adapter",
        "model",
        "cli_version",
        "spotfire",
        "duration_s",
        "turns",
        "input_tokens",
        "output_tokens",
        "total_tokens",
        "cost_usd",
        "judge_cost_usd",
        "mcp_calls",
        "failed_mcp_calls",
        "build_attempts",
        "knowledge_files_read",
        "targets_read",
        "knowledge_tokens_read",
        "api_name_errors",
        "requests",
        "max_context_tokens",
        "requests_over_100k",
        "first_request_over_100k",
        "prompt_tokens",
        "prompt_tokens_over_100k",
        "knowledge_tokens_in_context",
        "knowledge_carried_tokens",
        "knowledge_carried_tokens_over_100k",
        "started_at",
        "finished_at",
        "run_dir",
        "kept_mod",
        "effort",
        "models",
        "main_model_cost_usd",
        "other_models_cost_usd",
        "thinking_tokens",
        "subagents_spawned",
        "subagent_types",
        "subagent_requests",
        "main_max_context_tokens",
        "subagent_knowledge_tokens_in_context",
        "regraded_checks",
        "outcome_before_regrade",
        "api_dts_lookups",
        "api_dts_tokens_in_context",
        ...COST_COLUMNS,
        "start_tokens",
        "instructions_tokens",
        "knowledge_listings",
        "subagent_input_cost_usd",
        "family",
        "subagent_gathered_tokens",
        "subagent_returned_tokens",
        "subagents_parallel",
        "subagent_models",
        "estimated_main_carried_tokens_saved",
        "user_turns",
        "user_turn_reasons",
        "user_turn_cap_hit",
        "agent_relays_started",
        "seconds_to_first_relay",
        "seconds_to_pair",
        "mcp_restarts",
        "agent_mcp_initialized",
        "seconds_to_user_dev_server",
        "connect_mod_used_relay_url",
        "relay_pair_seconds",
        "ended_with_skip_warning",
        "spotfire_server_lifecycle",
        "spotfire_server_failures",
        "turns_without_server",
        "restart_after_server_failure",
        "shell_attaches_refused",
        "user_facts_asked",
        "user_answer_errors"
    ],
    checks: [...RUN_KEY, "tier", "check", "status", "message", "regraded", "status_before_regrade"],
    criteria: [...RUN_KEY, "criterion", "critical", "verdict", "votes_pass", "votes", "split", "evidence"],
    "knowledge-reads": [
        ...RUN_KEY,
        "file",
        "folder",
        "is_target",
        "existed_at_start",
        "reads",
        "via",
        "partial_reads",
        "tokens_into_context",
        "first_request",
        "carried_tokens",
        "carried_tokens_over_100k",
        "agents"
    ],
    requests: [
        ...RUN_KEY,
        "request",
        "context_tokens",
        "input_tokens",
        "cache_read_tokens",
        "cache_write_tokens",
        "knowledge_tokens_in_context",
        "over_100k",
        "tools",
        "agent",
        "model",
        "start_tokens",
        "api_tokens_in_context",
        "tool_definition_tokens",
        "spotfire_tokens",
        "shell_tokens",
        "own_file_tokens",
        "agent_output_tokens",
        "other_tokens",
        "input_cost_usd"
    ],
    "api-lookups": [...RUN_KEY, "request", "agent", "tool", "target", "query", "command", "partial", "tokens_into_context"],
    "mcp-calls": [...RUN_KEY, "seq", "tool", "script_id", "arguments", "status", "duration_ms", "request_at"],
    comparison: [
        "experiment",
        "baseline",
        "candidate",
        "task",
        "kind",
        "delta",
        "baseline_passes",
        "baseline_trials",
        "candidate_passes",
        "candidate_trials",
        "baseline_pass_rate",
        "candidate_pass_rate",
        "baseline_tier_passes",
        "candidate_tier_passes",
        "baseline_judge_passes",
        "candidate_judge_passes",
        "baseline_trials_reading_targets",
        "candidate_trials_reading_targets",
        "baseline_median_tokens",
        "candidate_median_tokens",
        "baseline_median_duration_s",
        "candidate_median_duration_s",
        "baseline_median_knowledge_tokens_read",
        "candidate_median_knowledge_tokens_read",
        "baseline_median_api_name_errors",
        "candidate_median_api_name_errors",
        "baseline_mean_cost_usd",
        "candidate_mean_cost_usd",
        "baseline_median_cost_usd",
        "candidate_median_cost_usd",
        "baseline_mean_knowledge_cost_usd",
        "candidate_mean_knowledge_cost_usd",
        "baseline_mean_api_dts_lookups",
        "candidate_mean_api_dts_lookups",
        "baseline_mean_api_name_errors",
        "candidate_mean_api_name_errors",
        "baseline_mean_knowledge_listings",
        "candidate_mean_knowledge_listings",
        "baseline_median_user_turns",
        "candidate_median_user_turns",
        "baseline_median_seconds_to_pair",
        "candidate_median_seconds_to_pair",
        "comparable"
    ]
} as const satisfies Record<string, readonly string[]>;

type TableName = keyof typeof CSV_COLUMNS;

export async function csvTables(
    experimentDir: string,
    runs: LoadedRun[],
    comparisons: Comparison[],
    opts: { references?: StartReference[]; notes?: string[] } = {}
): Promise<Record<TableName, Row[]>> {
    const experiment = path.basename(experimentDir);
    const base = (r: LoadedRun): Row => ({
        experiment,
        run_id: runId(r),
        task: r.meta.taskId,
        kind: r.report.kind,
        variant: r.meta.variant.name,
        trial: r.meta.trial
    });

    const contexts = new Map<LoadedRun, ContextUsage>();
    for (const r of runs) {
        const usage = await loadContextUsage(experimentDir, r);
        if (usage) {
            contexts.set(r, usage);
        }
    }

    // Copilot CLI runs have reads and lookups but no context sizes per request: no summary of the context.
    const measured = (u: ContextUsage | null | undefined): u is ContextUsage => !!u && u.requests.length > 0;
    const summaries = new Map(runs.map((r) => [r, measured(contexts.get(r)) ? summarizeContext(contexts.get(r)!) : null]));
    // The start of a run without instruction files (CLAUDE.md, AGENTS.md, .claude/) on the same task: the rest of a
    // run's start is what its instruction files added. Runs of this experiment first; otherwise the start
    // references' runs with the same setup (model, agent CLI, Spotfire build and tools, disallowed tools).
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    const plainStart = new Map<string, number>();
    for (const task of new Set(runs.map((r) => r.meta.taskId))) {
        const starts = runs
            .filter((r) => r.meta.taskId === task && withoutInstructions(r) && summaries.get(r))
            .map((r) => summaries.get(r)!.startTokens);
        if (starts.length > 0) {
            plainStart.set(task, median(starts));
        }
    }
    // Everything that shapes the start besides the task and the instructions: the model and agent CLI (system prompt,
    // tool definitions, disallowed tools), and Spotfire (its server instructions and the tools the agent may use).
    const setup = (r: LoadedRun) => {
        const a = r.meta.agent;
        const s = r.meta.spotfire;
        const argv = r.meta.argv ?? [];
        const at = argv.indexOf("--disallowedTools");
        const disallowed = at >= 0 ? (argv[at + 1] ?? "") : "";
        const spotfire = !s
            ? "no Spotfire"
            : s.mode === "live"
              ? `Spotfire ${s.serverVersion ?? "?"}`
              : `mock Spotfire ${path.basename(s.specFile)} ${s.specSha256.slice(0, 8)}`;
        const tools = s?.agentTools ? [...s.agentTools].sort().join(",") : "?";
        const label = `${a.model}, CLI ${a.cliVersion ?? "?"}, ${spotfire}`;
        return { key: [label, tools, disallowed].join("|"), label };
    };
    for (const ref of opts.references ?? []) {
        const used: string[] = [];
        const mismatched = new Set<string>();
        for (const task of new Set(runs.map((r) => r.meta.taskId))) {
            if (plainStart.has(task)) {
                continue;
            }
            const setups = new Set(runs.filter((r) => r.meta.taskId === task).map((r) => setup(r).key));
            const labels = new Set(runs.filter((r) => r.meta.taskId === task).map((r) => setup(r).label));
            const starts: number[] = [];
            for (const r of ref.runs.filter((x) => x.meta.taskId === task)) {
                if (!setups.has(setup(r).key)) {
                    const { label } = setup(r);
                    mismatched.add(labels.has(label) ? `${label} with other Spotfire or disallowed tools` : label);
                    continue;
                }
                const usage = await loadContextUsage(ref.dir, r);
                if (measured(usage)) {
                    starts.push(summarizeContext(usage).startTokens);
                }
            }
            if (starts.length > 0) {
                plainStart.set(task, median(starts));
                used.push(task);
            }
        }
        const name = toPosix(path.relative(experimentDir, ref.dir));
        opts.notes?.push(
            `Start without instructions from \`${name}\` for ${used.length} task(s)${used.length ? `: ${used.join(", ")}` : ""}` +
                (mismatched.size ? `; its runs with another setup ignored (${[...mismatched].join("; ")})` : "")
        );
    }
    const missing = [...new Set(runs.map((r) => r.meta.taskId))].filter((t) => !plainStart.has(t));
    if (missing.length > 0) {
        opts.notes?.push(
            `No start without instructions for ${missing.join(", ")}: instructions_tokens and cost_instructions_usd are ` +
                "empty and the instructions' cost is in cost_start_usd. Run a variant without instruction files once and " +
                "pass its experiment with report --start-reference."
        );
    }
    const costs = (r: LoadedRun): Row => {
        const c = summaries.get(r);
        const m = r.report.metrics;
        const empty = Object.fromEntries([...COST_COLUMNS, "start_tokens", "instructions_tokens"].map((k) => [k, ""]));
        if (!c) {
            return empty;
        }
        const plain = plainStart.get(r.meta.taskId);
        const instructions = plain === undefined ? null : Math.max(0, c.startTokens - plain);
        const row: Row = { ...empty, start_tokens: c.startTokens, instructions_tokens: instructions ?? "" };
        if (!c.costBySource || c.inputCostUsd === null || m.costUsd === null) {
            return row;
        }
        const share = instructions !== null && c.startTokens > 0 ? instructions / c.startTokens : 0;
        row.cost_start_usd = usd(c.costBySource.start * (1 - share));
        row.cost_instructions_usd = instructions === null ? "" : usd(c.costBySource.start * share);
        for (const cat of CONTEXT_CATEGORIES) {
            row[CATEGORY_COST_COLUMN[cat]] = usd(c.costBySource[cat]);
        }
        const output = Math.max(0, m.costUsd - c.inputCostUsd);
        const thinking = m.outputTokens && m.thinkingTokens ? Math.min(1, m.thinkingTokens / m.outputTokens) : 0;
        row.cost_output_usd = usd(output * (1 - thinking));
        row.cost_thinking_usd = usd(output * thinking);
        return row;
    };

    const runRows = runs.map((r): Row => {
        const m = r.report.metrics;
        const c = summaries.get(r) ?? null;
        const ctx = contexts.get(r);
        const targets = r.report.targets.map((t) => t.split("#")[0]!);
        const reads = m.knowledgeFilesRead;
        return {
            ...base(r),
            outcome: r.report.outcome,
            judge_outcome: r.judgment?.outcome ?? "",
            passed: passed(r),
            failed_checks: r.report.checks.filter((c) => c.status !== "pass").length,
            failed_critical_criteria:
                r.judgment?.criteria.filter((c) => c.critical && c.verdict === "fail").length ?? "",
            isolation: r.meta.isolation,
            adapter: r.meta.agent.adapter,
            model: r.meta.agent.model,
            cli_version: r.meta.agent.cliVersion ?? "",
            spotfire: r.meta.spotfire?.mode ?? "",
            duration_s: m.durationMs === null ? "" : Math.round(m.durationMs / 100) / 10,
            turns: m.turns,
            input_tokens: m.inputTokens,
            output_tokens: m.outputTokens,
            total_tokens: m.totalTokens,
            cost_usd: m.costUsd === null ? "" : usd(m.costUsd),
            judge_cost_usd: r.judgment?.costUsd == null ? "" : usd(r.judgment.costUsd),
            mcp_calls: m.mcpCalls,
            failed_mcp_calls: m.failedMcpCalls,
            build_attempts: m.buildAttempts,
            knowledge_files_read: reads?.length ?? "",
            targets_read: reads && targets.length ? reads.filter((f) => targets.includes(f)).length : "",
            knowledge_tokens_read: m.knowledgeTokensRead ?? "",
            api_name_errors: m.apiNameErrors ?? "",
            requests: c?.requests ?? "",
            max_context_tokens: c?.maxContextTokens ?? "",
            requests_over_100k: c?.requestsOverThreshold ?? "",
            first_request_over_100k: c?.firstRequestOverThreshold ?? "",
            prompt_tokens: c?.promptTokens ?? "",
            prompt_tokens_over_100k: c?.promptTokensOverThreshold ?? "",
            knowledge_tokens_in_context: c?.knowledgeTokensInContext ?? "",
            knowledge_carried_tokens: c?.knowledgeCarriedTokens ?? "",
            knowledge_carried_tokens_over_100k: c?.knowledgeCarriedTokensOverThreshold ?? "",
            started_at: r.meta.startedAt,
            finished_at: r.meta.finishedAt ?? "",
            run_dir: toPosix(path.join(r.meta.variant.name, r.meta.taskId, `trial-${r.meta.trial}`)),
            kept_mod: r.meta.keptMod === "mod",
            effort: r.meta.agent.reasoningEffort ?? "",
            models: m.models ? Object.keys(m.models).sort().join(";") : "",
            main_model_cost_usd: m.models ? usd(m.models[r.meta.agent.model]?.costUsd ?? 0) : "",
            other_models_cost_usd: m.models
                ? usd(Object.entries(m.models).reduce((a, [k, v]) => a + (k === r.meta.agent.model ? 0 : v.costUsd), 0))
                : "",
            thinking_tokens: m.thinkingTokens ?? "",
            subagents_spawned: m.subagentsSpawned ?? "",
            subagent_types: m.subagentsByType
                ? Object.entries(m.subagentsByType)
                      .filter(([, n]) => n > 0)
                      .map(([k, n]) => `${k}:${n}`)
                      .sort()
                      .join(";")
                : "",
            subagent_requests: c?.subagentRequests ?? "",
            main_max_context_tokens: c?.mainMaxContextTokens ?? "",
            subagent_knowledge_tokens_in_context: c?.subagentKnowledgeTokensInContext ?? "",
            regraded_checks: r.report.regraded ? r.report.regraded.changed.length : "",
            outcome_before_regrade: r.report.regraded ? r.report.regraded.outcomeBefore ?? "" : "",
            api_dts_lookups: ctx ? ctx.apiLookups.length : "",
            api_dts_tokens_in_context: ctx ? ctx.apiLookups.reduce((a, l) => a + l.tokens, 0) : "",
            ...costs(r),
            knowledge_listings: ctx ? listings(ctx, r) : "",
            subagent_input_cost_usd: measured(ctx) && ctx.requests.every((q) => q.inputCostUsd !== null)
                ? usd(ctx.requests.filter((q) => q.agent !== MAIN_AGENT).reduce((a, q) => a + q.inputCostUsd!, 0))
                : "",
            family: r.report.family ?? "",
            subagent_gathered_tokens: c?.subagentGatheredTokens ?? "",
            subagent_returned_tokens: c?.subagentReturnedTokens ?? "",
            subagents_parallel: c ? c.subagentsParallel : "",
            subagent_models: c ? c.subagentModels.join(";") : "",
            estimated_main_carried_tokens_saved: c?.estimatedMainCarriedTokensSaved ?? "",
            ...agentRelayColumns(r.meta)
        };
    });

    const checkRows = runs.flatMap((r) =>
        r.report.checks.map((c): Row => {
            const regraded = r.report.regraded?.changed.find((x) => x.id === c.id);
            return {
                ...base(r),
                tier: c.tier,
                check: c.id,
                status: c.status,
                message: c.message,
                regraded: regraded !== undefined,
                status_before_regrade: regraded?.before ?? ""
            };
        })
    );

    const criteriaRows = runs.flatMap((r) =>
        (r.judgment?.criteria ?? []).map((c): Row => ({
            ...base(r),
            criterion: c.id,
            critical: c.critical,
            verdict: c.verdict,
            votes_pass: c.votes.filter((v) => v === "pass").length,
            votes: c.votes.length,
            split: c.split,
            evidence: c.evidence[0] ?? ""
        }))
    );

    const readRows = runs.flatMap((r) => {
        const targets = r.report.targets.map((t) => t.split("#")[0]!);
        const ctx = contexts.get(r);
        const perTarget = ctx ? summarizeKnowledgeTargets(ctx) : new Map();
        // The files the run read (report.json), plus the folders it searched or listed, from the transcript.
        const files = [...new Set([...(r.report.metrics.knowledgeFilesRead ?? []), ...perTarget.keys()])].sort();
        const starting = r.meta.fingerprint ? Object.keys(r.meta.fingerprint.files) : null;
        return files.map((file): Row => {
            const s = perTarget.get(file);
            return {
                ...base(r),
                file,
                folder: path.posix.dirname(file),
                is_target: targets.includes(file),
                existed_at_start: starting ? starting.some((f) => f === file || f.startsWith(file + "/")) : "",
                reads: s?.reads ?? (ctx ? 0 : ""),
                via: s ? [...s.via].sort().join(";") : "",
                partial_reads: s?.partialReads ?? (ctx ? 0 : ""),
                tokens_into_context: s ? Math.round(s.tokensIntoContext) : ctx ? 0 : "",
                first_request: s?.firstRequest ?? "",
                carried_tokens: !measured(ctx) ? "" : s ? Math.round(s.carriedTokens) : 0,
                carried_tokens_over_100k: !measured(ctx) ? "" : s ? Math.round(s.carriedTokensOverThreshold) : 0,
                agents: s ? [...s.agents].sort().join(";") : ""
            };
        });
    });

    const requestRows = runs.flatMap((r) =>
        (contexts.get(r)?.requests ?? []).map(
            (q): Row => ({
                ...base(r),
                request: q.index,
                context_tokens: q.contextTokens,
                input_tokens: q.inputTokens,
                cache_read_tokens: q.cacheReadTokens,
                cache_write_tokens: q.cacheWriteTokens,
                knowledge_tokens_in_context: q.knowledgeTokensInContext,
                over_100k: q.contextTokens > 100_000,
                tools: q.tools.join(";"),
                agent: q.agent,
                model: q.model ?? "",
                start_tokens: q.startTokens,
                api_tokens_in_context: Math.round(q.categoryTokens.api),
                tool_definition_tokens: Math.round(q.categoryTokens.toolDefinitions),
                spotfire_tokens: Math.round(q.categoryTokens.spotfire),
                shell_tokens: Math.round(q.categoryTokens.shell),
                own_file_tokens: Math.round(q.categoryTokens.ownFiles),
                agent_output_tokens: Math.round(q.categoryTokens.agentOutput),
                other_tokens: Math.round(q.categoryTokens.other),
                input_cost_usd: q.inputCostUsd === null ? "" : usd(q.inputCostUsd)
            })
        )
    );

    const mcpRows: Row[] = [];
    for (const r of runs) {
        const file = path.join(
            experimentDir,
            r.meta.variant.name,
            r.meta.taskId,
            `trial-${r.meta.trial}`,
            "trajectory.json"
        );
        if (!(await exists(file))) {
            continue;
        }
        const trajectory: TrajectoryLog = JSON.parse(await readFile(file, "utf8"));
        for (const c of trajectory.calls) {
            const args = (c.arguments ?? {}) as Record<string, unknown>;
            mcpRows.push({
                ...base(r),
                seq: c.seq,
                tool: c.tool,
                script_id: typeof args.scriptId === "string" ? args.scriptId : "",
                arguments: JSON.stringify(c.arguments ?? null),
                status: c.rpcError
                    ? "protocol-error"
                    : c.isError
                      ? "error"
                      : c.responseAt === null
                        ? "no-response"
                        : "ok",
                duration_ms: c.durationMs,
                request_at: c.requestAt
            });
        }
    }

    // Per task and variant: means over its runs of the runs.csv figures, for the comparison.
    const stats = new Map<string, Row[]>();
    for (const row of runRows) {
        const key = `${row.variant}\u0000${row.task}`;
        stats.set(key, [...(stats.get(key) ?? []), row]);
    }
    const agg = (variant: string, task: string, f: (row: Row) => unknown, how: "mean" | "median" = "mean"): number | "" => {
        const xs = (stats.get(`${variant}\u0000${task}`) ?? []).map(f).filter((x): x is number => typeof x === "number");
        if (xs.length === 0) {
            return "";
        }
        if (how === "median") {
            const s = [...xs].sort((a, b) => a - b);
            const m = Math.floor(s.length / 2);
            return usd(s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2);
        }
        return usd(xs.reduce((a, b) => a + b, 0) / xs.length);
    };
    const knowledgeCost = (row: Row) =>
        typeof row.cost_knowledge_usd === "number"
            ? row.cost_knowledge_usd + (typeof row.cost_instructions_usd === "number" ? row.cost_instructions_usd : 0)
            : "";
    const comparisonRows = comparisons.flatMap((c) =>
        c.tasks.map((t): Row => ({
            experiment,
            baseline: c.baseline,
            candidate: c.candidate,
            task: t.taskId,
            kind: t.kind,
            delta: t.delta,
            baseline_passes: t.baseline.passes,
            baseline_trials: t.baseline.trials,
            candidate_passes: t.candidate.passes,
            candidate_trials: t.candidate.trials,
            baseline_pass_rate: rate(t.baseline),
            candidate_pass_rate: rate(t.candidate),
            baseline_tier_passes: t.baseline.tierPasses,
            candidate_tier_passes: t.candidate.tierPasses,
            baseline_judge_passes: t.baseline.judge?.passes ?? "",
            candidate_judge_passes: t.candidate.judge?.passes ?? "",
            baseline_trials_reading_targets: t.baseline.trialsReadingTargets ?? "",
            candidate_trials_reading_targets: t.candidate.trialsReadingTargets ?? "",
            baseline_median_tokens: t.baseline.medians.totalTokens ?? "",
            candidate_median_tokens: t.candidate.medians.totalTokens ?? "",
            baseline_median_duration_s: seconds(t.baseline.medians.durationMs),
            candidate_median_duration_s: seconds(t.candidate.medians.durationMs),
            baseline_median_knowledge_tokens_read: t.baseline.medians.knowledgeTokensRead ?? "",
            candidate_median_knowledge_tokens_read: t.candidate.medians.knowledgeTokensRead ?? "",
            baseline_median_api_name_errors: t.baseline.medians.apiNameErrors ?? "",
            candidate_median_api_name_errors: t.candidate.medians.apiNameErrors ?? "",
            baseline_mean_cost_usd: agg(c.baseline, t.taskId, (r) => r.cost_usd),
            candidate_mean_cost_usd: agg(c.candidate, t.taskId, (r) => r.cost_usd),
            baseline_median_cost_usd: agg(c.baseline, t.taskId, (r) => r.cost_usd, "median"),
            candidate_median_cost_usd: agg(c.candidate, t.taskId, (r) => r.cost_usd, "median"),
            baseline_mean_knowledge_cost_usd: agg(c.baseline, t.taskId, knowledgeCost),
            candidate_mean_knowledge_cost_usd: agg(c.candidate, t.taskId, knowledgeCost),
            baseline_mean_api_dts_lookups: agg(c.baseline, t.taskId, (r) => r.api_dts_lookups),
            candidate_mean_api_dts_lookups: agg(c.candidate, t.taskId, (r) => r.api_dts_lookups),
            baseline_mean_api_name_errors: agg(c.baseline, t.taskId, (r) => r.api_name_errors),
            candidate_mean_api_name_errors: agg(c.candidate, t.taskId, (r) => r.api_name_errors),
            baseline_mean_knowledge_listings: agg(c.baseline, t.taskId, (r) => r.knowledge_listings),
            candidate_mean_knowledge_listings: agg(c.candidate, t.taskId, (r) => r.knowledge_listings),
            baseline_median_user_turns: agg(c.baseline, t.taskId, (r) => r.user_turns, "median"),
            candidate_median_user_turns: agg(c.candidate, t.taskId, (r) => r.user_turns, "median"),
            baseline_median_seconds_to_pair: agg(c.baseline, t.taskId, (r) => r.seconds_to_pair, "median"),
            candidate_median_seconds_to_pair: agg(c.candidate, t.taskId, (r) => r.seconds_to_pair, "median"),
            comparable: !c.refused
        }))
    );

    return {
        runs: runRows,
        checks: checkRows,
        criteria: criteriaRows,
        "knowledge-reads": readRows,
        requests: requestRows,
        "api-lookups": runs.flatMap((r) =>
            (contexts.get(r)?.apiLookups ?? []).map(
                (l): Row => ({
                    ...base(r),
                    request: l.requestIndex,
                    agent: l.agent,
                    tool: l.tool,
                    target: l.target,
                    query: l.query,
                    command: l.command,
                    partial: l.partial,
                    tokens_into_context: l.tokens
                })
            )
        ),
        "mcp-calls": mcpRows,
        comparison: comparisonRows
    };
}

/**
 * The run's context from its transcript: request by request for Claude Code; for Copilot CLI only its knowledge reads
 * and API lookups (no requests). Null for other agents.
 */
async function loadContextUsage(experimentDir: string, r: LoadedRun): Promise<ContextUsage | null> {
    const adapter = r.meta.agent.adapter;
    if (adapter !== "claude-code" && adapter !== "copilot-cli") {
        return null;
    }
    const file = path.join(experimentDir, r.meta.variant.name, r.meta.taskId, `trial-${r.meta.trial}`, "agent-stdout.jsonl");
    if (!(await exists(file))) {
        return null;
    }
    const startingFiles = r.meta.fingerprint ? new Set(Object.keys(r.meta.fingerprint.files)) : undefined;
    const text = await readFile(file, "utf8");
    return adapter === "claude-code"
        ? parseClaudeContext(text, r.meta.workspaceDir, startingFiles)
        : parseCopilotContext(text, r.meta.workspaceDir, startingFiles);
}

/** The run's relay columns: what the simulated user did when the agent started the relay itself. Empty otherwise. */
export function agentRelayColumns(meta: RunMetadata): Row {
    const a = meta.agentRelay;
    const server = a?.spotfireServer;
    const secs = (ms: number | null | undefined) => (ms === null || ms === undefined ? "" : Math.round(ms / 100) / 10);
    return {
        user_turns: a ? a.turns.length : "",
        user_turn_reasons: a ? a.turns.map((t) => t.reason).join(";") : "",
        user_turn_cap_hit: a ? a.capHit : "",
        agent_relays_started: a ? a.relaysStarted : "",
        seconds_to_first_relay: secs(a?.firstRelayAtMs),
        seconds_to_pair: secs(a?.pairedAtMs),
        mcp_restarts: a ? a.restarts : "",
        agent_mcp_initialized: a?.mcpSessionInitialized ?? "",
        seconds_to_user_dev_server: secs(a?.userStartedDevServerAtMs),
        connect_mod_used_relay_url: a?.connectModUsedPairedUrl ?? "",
        relay_pair_seconds: secs(meta.relay?.pairMs),
        ended_with_skip_warning: a?.endedWithSkipWarning ?? "",
        spotfire_server_lifecycle: server?.lifecycle ?? "",
        spotfire_server_failures: server ? server.failures.length : "",
        turns_without_server: server ? server.turnsWithoutServer : "",
        // Whether the user restarted the server (as the agent asked, or unasked) after it first failed.
        restart_after_server_failure:
            server && a
                ? server.failures.length > 0 &&
                  a.turns.some((t) => (t.reason === "restart" || t.reason === "pair+restart") && t.atMs >= server.failures[0]!.atMs)
                : "",
        shell_attaches_refused: a?.shellAttachesRefused ?? "",
        // Tasks with user.knows: the facts the user gave out of those it knows, e.g. "2 of 3" (not "2/3", a date to Excel).
        user_facts_asked: a?.factsAsked ? `${a.factsAsked.length} of ${a.factsKnown ?? "?"}` : "",
        user_answer_errors: a?.factsAsked ? (a.answerErrors?.length ?? 0) : ""
    };
}

const rate = (s: VariantStats) => (s.trials === 0 ? "" : Math.round((s.passes / s.trials) * 1000) / 1000);
const seconds = (ms: number | null | undefined) => (ms === null || ms === undefined ? "" : Math.round(ms / 100) / 10);
const usd = (v: number) => Math.round(v * 1e6) / 1e6;

/** RFC 4180 CSV with a header row and a UTF-8 byte order mark; line breaks inside values become spaces. */
export function toCsv(
    rows: Row[],
    columns: readonly string[] = [...new Set(rows.flatMap((r) => Object.keys(r)))]
): string {
    const cell = (v: Row[string]) => {
        if (v === null || v === undefined) {
            return "";
        }
        const s = String(v).replace(/[\r\n]+/g, " ");
        return /[",]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return (
        "\uFEFF" +
        [columns.join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))].join("\r\n") +
        "\r\n"
    );
}

function renderMarkdown(
    experimentDir: string,
    runs: LoadedRun[],
    variants: string[],
    baseline: string,
    comparisons: Comparison[],
    csvNames: string[],
    notes: string[] = []
): string {
    const L: string[] = [];
    const first = runs[0]!;
    const experiment = path.basename(experimentDir);
    const judged = runs.filter((r) => r.judgment && r.judgment.outcome !== "skipped");
    const judge = judged[0]?.judgment;
    const tasks = [...new Set(runs.map((r) => r.meta.taskId))];
    const kinds = (k: string) => new Set(runs.filter((r) => r.report.kind === k).map((r) => r.meta.taskId)).size;
    const outcomes = count(runs.map((r) => r.report.outcome));
    const trials = Math.max(...runs.map((r) => r.meta.trial));
    const cost = sum(runs.map((r) => r.report.metrics.costUsd)) + sum(runs.map((r) => r.judgment?.costUsd ?? null));
    const spotfire =
        first.meta.spotfire?.mode === "mock" ? `mock (${path.basename(first.meta.spotfire.specFile)})` : "live";

    L.push(`# Experiment ${experiment}`, "");
    L.push("| | |", "| --- | --- |");
    L.push(
        `| Agent | ${first.meta.agent.adapter} \`${first.meta.agent.model}\`${first.meta.agent.cliVersion ? `, CLI ${first.meta.agent.cliVersion}` : ""} |`
    );
    L.push(`| Judge | ${judge ? `\`${judge.model}\`, ${judge.votes} vote(s)` : "not judged"} |`);
    L.push(`| Spotfire | ${spotfire} |`);
    L.push(`| Variants | ${variants.map((v) => (v === baseline ? `**${v}** (baseline)` : v)).join(", ")} |`);
    L.push(`| Tasks | ${tasks.length}: ${kinds("targeted")} targeted, ${kinds("control")} control |`);
    L.push(`| Trials | ${trials} per task and variant |`);
    L.push(
        `| Runs | ${runs.length}: ${Object.entries(outcomes)
            .map(([o, n]) => `${n} ${o}`)
            .join(", ")} |`
    );
    L.push(`| Started | ${minIso(runs.map((r) => r.meta.startedAt))} |`);
    L.push(`| Cost | about $${cost.toFixed(2)} (agents${judged.length ? " and judge" : ""}) |`);
    L.push("");
    if (notes.length > 0) {
        L.push(...notes.flatMap((n, i) => (i > 0 ? [">", `> ${n}`] : [`> ${n}`])), "");
    }

    for (const c of comparisons) {
        L.push(`## ${c.baseline} → ${c.candidate}`, "");
        if (c.problems.length > 0) {
            L.push(
                `> **${c.refused ? "Not comparable" : "Compared despite"}:**`,
                ...c.problems.map((p) => `> - ${p}`),
                ""
            );
            if (c.refused) {
                continue;
            }
        }
        const tot = c.totals;
        L.push(
            `Targeted tasks: **${tot.targeted.better} better**, ${tot.targeted.worse} worse, ${tot.targeted.unchanged} unchanged. ` +
                `Control tasks: ${tot.control.better} better, ${tot.control.worse} worse, ${tot.control.unchanged} unchanged.`,
            ""
        );
        for (const kind of ["targeted", "control"] as const) {
            const rows = c.tasks.filter((t) => t.kind === kind);
            if (rows.length === 0) {
                continue;
            }
            L.push(`### ${kind === "targeted" ? "Targeted" : "Control"} tasks`, "");
            L.push(
                "| Task | Baseline | Candidate | Delta | Tiers 1–2 | Judge | Read targets | Knowledge read (tokens) | API name errors | Tokens (median) | Cost (mean) |"
            );
            L.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
            for (const t of rows) {
                const b = t.baseline;
                const d = t.candidate;
                L.push(
                    `| ${t.taskId} | ${b.passes}/${b.trials} | ${d.passes}/${d.trials} | ${deltaMark(t.delta)} | ` +
                        `${b.tierPasses}/${b.trials} → ${d.tierPasses}/${d.trials} | ` +
                        `${b.judge ? `${b.judge.passes}/${b.judge.judged}` : "–"} → ${d.judge ? `${d.judge.passes}/${d.judge.judged}` : "–"} | ` +
                        `${b.trialsReadingTargets ?? "–"} → ${d.trialsReadingTargets ?? "–"} | ` +
                        `${num(b.medians.knowledgeTokensRead)} → ${num(d.medians.knowledgeTokensRead)} | ` +
                        `${num(b.medians.apiNameErrors)} → ${num(d.medians.apiNameErrors)} | ` +
                        `${num(b.medians.totalTokens)} → ${num(d.medians.totalTokens)} | ` +
                        `${meanCost(runs, c.baseline, t.taskId)} → ${meanCost(runs, c.candidate, t.taskId)} |`
                );
            }
            L.push("");
        }
        const judgedTasks = c.tasks.filter((t) => t.baseline.judge || t.candidate.judge);
        if (judgedTasks.length > 0) {
            L.push("### Judge criteria", "", "Pass rate of each rubric criterion; **bold** criteria are critical.", "");
            L.push("| Task | Criterion | Baseline | Candidate |", "| --- | --- | --- | --- |");
            for (const t of judgedTasks) {
                const ids = [
                    ...new Set([
                        ...Object.keys(t.baseline.judge?.criteria ?? {}),
                        ...Object.keys(t.candidate.judge?.criteria ?? {})
                    ])
                ];
                for (const id of ids) {
                    const b = t.baseline.judge?.criteria[id];
                    const d = t.candidate.judge?.criteria[id];
                    const name = (b ?? d)!.critical ? `**${id}**` : id;
                    L.push(
                        `| ${t.taskId} | ${name} | ${b ? `${b.passes}/${b.judged}` : "–"} | ${d ? `${d.passes}/${d.judged}` : "–"} |`
                    );
                }
            }
            L.push("");
        }
        if (c.changedKnowledgeFiles.length > 0 || c.warnings.length > 0) {
            L.push(
                `Changed knowledge files: ${c.changedKnowledgeFiles.length}.` +
                    (c.candidateReadChangedShare === null
                        ? ""
                        : ` Candidate trials that read one: ${Math.round(c.candidateReadChangedShare * 100)}%.`)
            );
            L.push(...c.warnings.map((w) => `- ${w}`), "");
        }
    }

    const mods = runs.filter((r) => r.meta.keptMod === "mod" && passed(r));
    if (mods.length > 0) {
        L.push("## Mods to try", "", "These runs kept a loadable mod and passed the available grading:", "");
        for (const r of mods) {
            L.push(`- ${runId(r)}: \`npx mods-eval serve ${experimentDir} ${runId(r)} --unique-id\``);
        }
        L.push("");
    }

    const regraded = runs.filter((r) => r.report.regraded);
    if (regraded.length > 0) {
        const byCheck = new Map<string, { runs: number; changed: number }>();
        for (const r of regraded) {
            for (const c of r.report.regraded!.changed) {
                const s = byCheck.get(c.id) ?? { runs: 0, changed: 0 };
                s.runs++;
                s.changed += c.before !== c.after ? 1 : 0;
                byCheck.set(c.id, s);
            }
        }
        L.push(
            "## Regraded",
            "",
            `${regraded.length} run(s) were graded again with \`mods-eval regrade\` after their task files' checks changed, ` +
                "from what the runs recorded; their `report.json` lists the checks, and `report.before-regrade.json` keeps the original.",
            ""
        );
        for (const [id, s] of [...byCheck].sort()) {
            L.push(`- \`${id}\`: ${s.runs} run(s), ${s.changed} changed status`);
        }
        L.push("");
    }

    L.push("## Runs", "");
    L.push(
        "| Task | Variant | Trial | Outcome | Judge | Duration | Turns | Tokens | Cost | Knowledge read | API name errors |"
    );
    L.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const r of runs) {
        const m = r.report.metrics;
        L.push(
            `| ${r.meta.taskId} | ${r.meta.variant.name} | [${r.meta.trial}](${encodeURI(`../${runId(r)}/report.json`)}) | ${mark(r.report.outcome)} | ` +
                `${r.judgment ? mark(r.judgment.outcome) : "–"} | ${m.durationMs === null ? "–" : `${Math.round(m.durationMs / 1000)} s`} | ` +
                `${num(m.turns)} | ${num(m.totalTokens)} | ${m.costUsd === null ? "–" : `$${m.costUsd.toFixed(2)}`} | ` +
                `${num(m.knowledgeTokensRead)} | ${num(m.apiNameErrors)} |`
        );
    }
    L.push("");

    const failing = runs.filter(
        (r) =>
            r.report.checks.some((c) => c.status !== "pass") ||
            r.judgment?.criteria.some((c) => c.verdict === "fail") ||
            r.meta.infraErrors.length > 0
    );
    if (failing.length > 0) {
        L.push("## What failed", "");
        for (const r of failing) {
            L.push(`### ${runId(r)}`, "");
            for (const e of r.meta.infraErrors) {
                L.push(`- **infra:** ${clip(e)}`);
            }
            for (const c of r.report.checks.filter((c) => c.status !== "pass")) {
                L.push(`- **${c.status}** \`${c.id}\`: ${clip(c.message)}`);
            }
            for (const c of r.judgment?.criteria.filter((c) => c.verdict === "fail") ?? []) {
                L.push(`- **judge${c.critical ? ", critical" : ""}** \`${c.id}\`: ${clip(c.evidence[0] ?? "")}`);
            }
            L.push("");
        }
    }

    L.push(
        "## Data",
        "",
        "CSV tables for Spotfire or a spreadsheet, joined on `run_id` (`<variant>/<task>/trial-<n>`):",
        ""
    );
    const describe: Record<string, string> = {
        runs: "one row per run: outcome, judge outcome, metrics",
        checks: "one row per Tier 1 and Tier 2 check of each run",
        criteria: "one row per judge criterion of each run, with the evidence",
        "knowledge-reads":
            "one row per knowledge file or folder each run read: whether it is a target, how much of it entered the context, and how often it was sent again",
        requests: "one row per model request of each run: its context size and how much of it was knowledge",
        "mcp-calls": "one row per MCP call of each run",
        comparison: "one row per task and baseline–candidate pair"
    };
    for (const name of csvNames) {
        L.push(`- [${name}.csv](${name}.csv): ${describe[name] ?? ""}`);
    }
    L.push("");
    return L.join("\n");
}

function count(values: string[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const v of values) {
        out[v] = (out[v] ?? 0) + 1;
    }
    return out;
}

function sum(values: (number | null)[]): number {
    return values.reduce<number>((a, v) => a + (v ?? 0), 0);
}

function minIso(values: string[]): string {
    return values.filter(Boolean).sort()[0]?.replace("T", " ").slice(0, 16) ?? "–";
}

/** Mean agent cost per run of a variant on a task, e.g. "$0.45"; "–" when unknown. */
function meanCost(runs: LoadedRun[], variant: string, task: string): string {
    const xs = runs
        .filter((r) => r.meta.variant.name === variant && r.meta.taskId === task)
        .map((r) => r.report.metrics.costUsd)
        .filter((x): x is number => typeof x === "number");
    return xs.length === 0 ? "–" : `$${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2)}`;
}

function num(v: number | null | undefined): string {
    return v === null || v === undefined ? "–" : Math.round(v).toLocaleString("en-US");
}

function mark(outcome: string): string {
    return outcome === "pass"
        ? "✅ pass"
        : outcome === "fail"
          ? "❌ fail"
          : outcome === "skipped"
            ? "–"
            : `⚠️ ${outcome}`;
}

function deltaMark(delta: string): string {
    return delta === "better" ? "⬆️ better" : delta === "worse" ? "⬇️ worse" : "unchanged";
}

function clip(text: string, max = 400): string {
    const one = text.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
    return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}
