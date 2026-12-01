#!/usr/bin/env node
/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import YAML from "yaml";
import { compareExperiment, formatComparison, type Comparison } from "./compare.js";
import { runExperiment } from "./experiment.js";
import { claudeCodeJudge, judgeExperiment, recordedJudgeConfig } from "./judge.js";
import { writeExperimentReport } from "./report.js";
import { analyzeKnowledge, formatKnowledgeStats, loadApiNames } from "./knowledgeStats.js";
import { exists } from "./fsUtil.js";
import { loadMockSpec, startMockSpotfire } from "./mockSpotfire.js";
import { keepRun, readKeptPrompt, readRunPrompt, runIdParts, serveModDirectory, uniqueModIdentity } from "./mods.js";
import { loadExperiment, parseExperiment, parseVariantArg, ValidationError } from "./parser.js";
import { defaultApiDts, defaultCacheRoot, defaultKeptModsDir, defaultMockSpec, defaultRunsDir, defaultWorkRoot } from "./paths.js";
import { followParentInterrupts, ignoreClosedOutput, reexecUnderRenamedNode } from "./renamedNode.js";
import { regradeExperiment } from "./regrade.js";
import { stopInterruptedRuns } from "./runner.js";
import { DEFAULT_SPOTFIRE_CLI, DEFAULT_SPOTFIRE_PID, SpotfireCli } from "./spotfireCli.js";
import type { ExperimentConfig, JudgeConfig, RunMetadata } from "./types.js";

const USAGE = `Usage:
  mods-eval run --config <experiment.yaml> [--judge] [--report] [options]
  mods-eval run <task-file-or-folder>... --agent <claude-code|copilot-cli|mock> --model <id> [options]
  mods-eval judge <experiment-dir> [--model <id>] [--votes <n>] [--variant <v>] [--task <id>] [--rejudge]
  mods-eval report <experiment-dir> [--baseline <variant>] [--force] [--start-reference <experiment-dir>]...
  mods-eval regrade <experiment-dir> [--variant <v>] [--task <id>] [--commands <name,...>]
  mods-eval knowledge <variant-dir>... [--api <api.d.ts>] [--top <n>] [--json]
  mods-eval compare <experiment-dir> --baseline <variant> --candidate <variant> [--force]
  mods-eval serve <experiment-dir> <run_id> [--port 8090] [--unique-id]
  mods-eval serve --dir <folder> [--port 8090]
  mods-eval keep <experiment-dir> <run_id>... [--to <dir>]
  mods-eval mock-spotfire [--spec <file>] [--port <port>]

Run options:
  --judge                    After the runs, judge them (judge.model from the config, or --judge-model)
  --judge-model <id>         Judge model; overrides judge.model in the config
  --report                   After the runs (and judging), compare the variants and write report/ (Markdown and CSV)
  --baseline <variant>       Baseline for --report (default: the first variant)
  --experiment <name>        Run folder name (default: <config name>-<timestamp>)
  --resume                   With --experiment: keep its runs that reached grading, run the others again
  --trials <n>               Trials per task and variant (default: from config, or 3)
  --knowledge <dir|name=dir> Knowledge variant folder; repeatable (ad-hoc runs)
  --mock-script <file>       Steps for the mock agent (YAML or JSON list)
  --settings-file <file>     Claude Code settings file passed with --settings (ad-hoc runs)
  --spotfire-cli <exe>       spotfire-cli.exe of Spotfire Analyst (default: SPOTFIRE_CLI, or spotfire-cli on the PATH)
  --spotfire-pid <pid>       The Spotfire Analyst client to use when several run (default: SPOTFIRE_PID)
  --spotfire-url <url>       An MCP server to use as Spotfire instead of the relay, e.g. a test server; overrides a mock
  --mock-spotfire <spec>     Use a mock Spotfire MCP server built from <spec> instead of a live one
  --spotfire-fixture <dir>   Live Spotfire: the fixture mod folder (default fixtures/spotfire), e.g. fixtures/ads
  --proxy-port <port>        Fixed port of the logging proxy (default 9334)
  --no-dev-server            Do not start "npm run server" in the workspace
  --runs-dir <dir>           Where results go (default: tools/mods-eval/runs)
  --work-root <dir>          Where workspaces go (default: ${defaultWorkRoot})
  --cache-root <dir>         node_modules cache (default: tools/mods-eval/.cache/node_modules)
  --keep-workspace           Keep the workspace after the run
  --keep-mods <all|passing|none> Retain built mods (default: passing)
  --allow-managed-settings   Run even if organization-managed agent settings are present
  -v, --verbose              Show the steps of each run as they happen: setup, the agent's tool calls, MCP calls, grading

Judge options:
  --model <id>               Judge model (default: judge.model recorded from the experiment file)
  --votes <n>                Judgments per trial; each criterion takes the majority (default: judge.votes, or 1)
  --variant <v>, --task <id> Judge only these runs
  --rejudge                  Judge again even when an up-to-date judge.json exists

Regrade:
  Grades finished runs again after their task files' checks changed, from what the runs recorded (the workspaces
  are gone): changed commands run on the agent's final files, changed MCP checks match the saved results and the
  agent's recorded calls. Unchanged checks keep their results; the original report.json is kept as
  report.before-regrade.json. A changed prompt stops it. --commands names commands to run again although their
  definition is unchanged, e.g. after a check script they call was fixed. Run report afterwards.

Report options:
  --baseline <variant>       Compare every other variant against this one (default: the first variant)
  --force                    Compare runs even when their setups differ
  --start-reference <dir>    An experiment with runs without instruction files (e.g. a minimal variant run once per
                             task for calibration): their start, on the same task and setup (model, CLI version,
                             Spotfire build and tools, disallowed tools), is the start without instructions where this
                             experiment has no such run, for instructions_tokens and cost_instructions_usd. Repeatable;
                             saved as start-reference.json and reused by later reports. run --report uses the
                             experiment file's startReference.
  Writes <experiment-dir>/report/report.md and CSV tables (runs, checks, criteria, knowledge-reads, requests,
  api-lookups, mcp-calls, comparison) keyed by run_id, for loading into Spotfire.
Environment:
  SPOTFIRE_CLI          spotfire-cli.exe of Spotfire Analyst (build/net48/DXPClient/spotfire-cli.exe of sf-engr-dxp)
  SPOTFIRE_PID          The Spotfire Analyst client to use when several run (spotfire-cli --pid)
  ANTHROPIC_BASE_URL, ANTHROPIC_CUSTOM_HEADERS, MODS_EVAL_API_KEY_HELPER
                        For --agent claude-code and the judge through an AI gateway (apiKeyHelper)
  ANTHROPIC_API_KEY     For --agent claude-code
  CLAUDE_CODE_USE_VERTEX=1, ANTHROPIC_VERTEX_PROJECT_ID, CLOUD_ML_REGION, GOOGLE_APPLICATION_CREDENTIALS
                        For --agent claude-code through Google Vertex AI instead of an API key
  COPILOT_GITHUB_TOKEN  For --agent copilot-cli, optional (without it: the copilot login account)

Exit codes: 0 all runs passed (and their judgments, with --judge), 1 a run or judgment failed or a run was incomplete,
2 configuration, infrastructure or judge error.`;

async function main(argv: string[]): Promise<number> {
    const [command, ...rest] = argv;
    if (command === "run") {
        // On Windows, under a renamed node.exe, so that an agent killing node.exe by name cannot stop the harness.
        const code = await reexecUnderRenamedNode(argv);
        if (code !== null) {
            return code;
        }
        ignoreClosedOutput();
        followParentInterrupts();
        return run(rest);
    }
    if (command === "judge") {
        return judge(rest);
    }
    if (command === "knowledge") {
        return knowledge(rest);
    }
    if (command === "report") {
        return report(rest);
    }
    if (command === "regrade") {
        return regrade(rest);
    }
    if (command === "compare") {
        return compare(rest);
    }
    if (command === "serve") {
        return serve(rest);
    }
    if (command === "keep") {
        return keep(rest);
    }
    if (command === "mock-spotfire") {
        return mockSpotfire(rest);
    }
    console.log(USAGE);
    return command === undefined || command === "--help" || command === "help" ? 0 : 2;
}

async function run(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            config: { type: "string" },
            experiment: { type: "string" },
            trials: { type: "string" },
            agent: { type: "string" },
            model: { type: "string" },
            "reasoning-effort": { type: "string" },
            knowledge: { type: "string", multiple: true },
            "mock-script": { type: "string" },
            "settings-file": { type: "string" },
            "spotfire-cli": { type: "string" },
            "spotfire-pid": { type: "string" },
            "spotfire-url": { type: "string" },
            "mock-spotfire": { type: "string" },
            "spotfire-fixture": { type: "string" },
            "proxy-port": { type: "string" },
            "no-dev-server": { type: "boolean", default: false },
            "runs-dir": { type: "string" },
            "work-root": { type: "string" },
            "cache-root": { type: "string" },
            "keep-workspace": { type: "boolean", default: false },
            "keep-mods": { type: "string" },
            resume: { type: "boolean", default: false },
            "allow-managed-settings": { type: "boolean", default: false },
            judge: { type: "boolean", default: false },
            "judge-model": { type: "string" },
            report: { type: "boolean", default: false },
            baseline: { type: "string" },
            verbose: { type: "boolean", short: "v", default: false }
        }
    });

    let config: ExperimentConfig;
    if (values.config) {
        if (positionals.length > 0) {
            throw new UsageError("give either --config or task files, not both");
        }
        config = await loadExperiment(values.config);
    } else {
        config = await adHocConfig(positionals, values);
    }
    if (values.trials) {
        config.trials = positiveInt(values.trials, "--trials");
    }
    if (values["proxy-port"]) {
        config.proxyPort = positiveInt(values["proxy-port"], "--proxy-port");
    }
    if (values["spotfire-url"]) {
        config.spotfireUrl = values["spotfire-url"];
        config.spotfireMock = null;
    }
    if (values["mock-spotfire"]) {
        config.spotfireMock = path.resolve(values["mock-spotfire"]);
    }
    if (values["spotfire-fixture"]) {
        config.spotfireFixtureDir = path.resolve(values["spotfire-fixture"]);
    }
    if (values["no-dev-server"]) {
        config.devServer = null;
    }
    if (values["keep-mods"]) {
        const mode = values["keep-mods"];
        if (mode !== "all" && mode !== "passing" && mode !== "none") {
            throw new UsageError("--keep-mods must be all, passing, or none");
        }
        config.keepMods = mode;
    }
    if (values["judge-model"]) {
        config.judge = { model: values["judge-model"], votes: config.judge?.votes ?? 1 };
    }
    // Checked before the runs, so a missing judge model does not surface after an hour of runs.
    if (values.judge && !config.judge?.model) {
        throw new UsageError("--judge needs a judge model: set judge.model in the experiment file, or pass --judge-model");
    }
    if (values.resume && !values.experiment) {
        throw new UsageError("--resume needs --experiment <name> of the experiment to continue");
    }
    if (values.baseline && !config.variants.some((v) => v.name === values.baseline)) {
        throw new UsageError(`--baseline ${values.baseline} is not a variant of the experiment`);
    }

    const experimentName = values.experiment ?? `${config.name}-${timestamp()}`;
    const runsDir = path.resolve(values["runs-dir"] ?? defaultRunsDir);
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
        process.once(signal, () => {
            console.error(`\n${signal}: stopping the agent and dev server, and removing the workspace`);
            stopInterruptedRuns();
            process.exit(130);
        });
    }
    const summary = await runExperiment(config, {
        experimentName,
        runsDir,
        workRoot: path.resolve(values["work-root"] ?? defaultWorkRoot),
        cacheRoot: path.resolve(values["cache-root"] ?? defaultCacheRoot),
        spotfireCli: new SpotfireCli(values["spotfire-cli"] ?? DEFAULT_SPOTFIRE_CLI, undefined, values["spotfire-pid"] ?? DEFAULT_SPOTFIRE_PID),
        allowManagedSettings: values["allow-managed-settings"],
        keepWorkspace: values["keep-workspace"],
        resume: values.resume,
        onRunKept: (r, outcome, i, total) =>
            console.log(`[${i + 1}/${total}] ${r.task.id} ${r.variant.name} trial ${r.trial}: ${outcome} (kept)`),
        onProgress: values.verbose
            ? (message) => console.log(`  ${new Date().toTimeString().slice(0, 8)} ${message}`)
            : undefined,
        onRunFinished: (r, i, total) => {
            console.log(
                `[${i + 1}/${total}] ${r.meta.taskId} ${r.meta.variant.name} trial ${r.meta.trial}: ${r.report.outcome}`
            );
            for (const e of r.meta.infraErrors) {
                console.log(`    infra: ${e.split("\n")[0]}`);
            }
            for (const c of r.report.checks.filter((c) => c.status !== "pass")) {
                console.log(`    ${c.status} ${c.id}: ${c.message.split("\n")[0]}`);
            }
        },
        // Judged as each run finishes, so judging doesn't wait for the end and outlast the login; the pass after the
        // runs judges only what is missing (e.g. a judgment that failed).
        afterRun: values.judge
            ? async (r) => {
                  await judgeAndPrint(path.join(runsDir, experimentName), config.judge!, {
                      trialDir: r.runDir,
                      quiet: true,
                      workRoot: values["work-root"] ? path.resolve(values["work-root"]) : undefined
                  }).catch((e: Error) => console.log(`    judge: ${e.message}`));
              }
            : undefined
    });
    console.log(`\nResults: ${summary.experimentDir}`);
    const outcomes = summary.runs.map((r) => r.outcome);
    let code = outcomes.some((o) => o === "infra-error" || o === "config-error") ? 2 : outcomes.every((o) => o === "pass") ? 0 : 1;
    if (summary.stopped) {
        console.error(`\nStopped early: ${summary.stopped}`);
        code = 2;
    }
    if (values.judge) {
        console.log("\nJudging");
        const judged = await judgeAndPrint(summary.experimentDir, config.judge!, {
            workRoot: values["work-root"] ? path.resolve(values["work-root"]) : undefined
        });
        if (judged.errors > 0) {
            code = 2;
        } else if (judged.failed > 0 && code === 0) {
            code = 1;
        }
    }
    if (values.report) {
        await reportAndPrint(summary.experimentDir, { baseline: values.baseline, startReference: config.startReference });
    }
    return code;
}

async function adHocConfig(
    positionals: string[],
    values: {
        agent?: string;
        model?: string;
        "reasoning-effort"?: string;
        knowledge?: string[];
        "mock-script"?: string;
        "settings-file"?: string;
    }
): Promise<ExperimentConfig> {
    if (positionals.length === 0) {
        throw new UsageError("give task files or folders, or --config");
    }
    const config = await parseExperiment(
        {
            name: "adhoc",
            tasks: positionals,
            variants: (values.knowledge ?? []).map(parseVariantArg),
            trials: 1,
            agent: {
                adapter: values.agent,
                model: values.model,
                reasoningEffort: values["reasoning-effort"],
                settingsFile: values["settings-file"],
                mockSteps: values["mock-script"] ? await readMockScript(values["mock-script"]) : undefined
            }
        },
        { file: "command line", base: process.cwd(), source: null, requireVariants: false }
    );
    if (config.variants.length === 0) {
        config.variants = [{ name: "snapshot", dir: process.cwd(), include: [] }];
    }
    return config;
}

/** Reads mock steps; a relative `copy.from` is relative to the script file. */
async function readMockScript(file: string): Promise<unknown> {
    const text = await readFile(file, "utf8");
    const steps: unknown = file.toLowerCase().endsWith(".json") ? JSON.parse(text) : YAML.parse(text);
    for (const step of Array.isArray(steps) ? steps : []) {
        const copy = (step as { copy?: { from?: unknown } } | null)?.copy;
        if (copy && typeof copy.from === "string") {
            copy.from = path.resolve(path.dirname(path.resolve(file)), copy.from);
        }
    }
    return steps;
}

async function compare(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            baseline: { type: "string" },
            candidate: { type: "string" },
            force: { type: "boolean", default: false }
        }
    });
    if (positionals.length !== 1 || !values.baseline || !values.candidate) {
        throw new UsageError("compare needs <experiment-dir> --baseline <variant> --candidate <variant>");
    }
    const comparison = await compareExperiment({
        experimentDir: path.resolve(positionals[0]!),
        baseline: values.baseline,
        candidate: values.candidate,
        force: values.force
    });
    console.log(formatComparison(comparison));
    return comparison.refused ? 2 : 0;
}

class UsageError extends Error {}

/** Measures the knowledge in variant folders: size, and code names that do not exist in the API. */
async function knowledge(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { api: { type: "string" }, top: { type: "string" }, json: { type: "boolean", default: false } }
    });
    if (positionals.length === 0) {
        throw new UsageError("knowledge needs one or more variant folders");
    }
    const api = path.resolve(values.api ?? defaultApiDts);
    if (!(await exists(api))) {
        throw new UsageError(`${api} not found; build the snapshot (npm run snapshot) or pass --api <api.d.ts>`);
    }
    const apiNames = await loadApiNames(api);
    const stats = [];
    for (const dir of positionals) {
        stats.push(await analyzeKnowledge(path.resolve(dir), apiNames));
    }
    console.log(values.json ? JSON.stringify(stats, null, 2) : formatKnowledgeStats(stats, { top: values.top ? positiveInt(values.top, "--top") : 10 }));
    return 0;
}

async function regrade(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { variant: { type: "string" }, task: { type: "string" }, commands: { type: "string" } }
    });
    if (positionals.length !== 1) {
        throw new UsageError("regrade needs <experiment-dir>");
    }
    const results = await regradeExperiment({
        experimentDir: path.resolve(positionals[0]!),
        variant: values.variant,
        task: values.task,
        commands: values.commands ? values.commands.split(",").map((c) => c.trim()).filter(Boolean) : undefined
    });
    let skipped = 0;
    for (const r of results) {
        if (r.skipped) {
            skipped++;
            console.log(`${r.runId}: skipped, ${r.skipped}`);
        } else if (r.changed.length > 0) {
            const moved = r.changed.filter((c) => c.before !== c.after);
            console.log(
                `${r.runId}: ${r.before} -> ${r.after}` +
                    (moved.length > 0 ? ` (${moved.map((c) => `${c.id} ${c.before}->${c.after}`).join(", ")})` : "")
            );
        }
    }
    const regraded = results.filter((r) => r.changed.length > 0);
    console.log(
        `\nRegraded ${regraded.length} of ${results.length} run(s): ` +
            `${regraded.filter((r) => r.before !== r.after).length} changed outcome; ${skipped} skipped. Run \`mods-eval report\` to update the report.`
    );
    return skipped > 0 ? 2 : 0;
}

async function judge(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            model: { type: "string" },
            votes: { type: "string" },
            variant: { type: "string" },
            task: { type: "string" },
            rejudge: { type: "boolean", default: false },
            "work-root": { type: "string" }
        }
    });
    if (positionals.length !== 1) {
        throw new UsageError("judge needs <experiment-dir>");
    }
    const experimentDir = path.resolve(positionals[0]!);
    const recorded = await recordedJudgeConfig(experimentDir);
    const model = values.model ?? recorded?.model;
    if (!model) {
        throw new UsageError(`no judge model: pass --model, or set judge.model in the experiment file before the run`);
    }
    if (model === "auto") {
        throw new UsageError("pin a judge model; `auto` lets the service pick a different model per judgment");
    }
    const votes = values.votes ? positiveInt(values.votes, "--votes") : (recorded?.votes ?? 1);
    const { errors } = await judgeAndPrint(experimentDir, { model, votes }, {
        variant: values.variant,
        task: values.task,
        rejudge: values.rejudge,
        workRoot: values["work-root"] ? path.resolve(values["work-root"]) : undefined
    });
    return errors > 0 ? 2 : 0;
}

/** Judges an experiment's runs, printing each judgment; returns the number of judge errors and failed judgments. */
async function judgeAndPrint(
    experimentDir: string,
    config: JudgeConfig,
    opts: { variant?: string; task?: string; rejudge?: boolean; workRoot?: string; trialDir?: string; quiet?: boolean }
): Promise<{ errors: number; failed: number }> {
    let errors = 0;
    const results = await judgeExperiment({
        experimentDir,
        config,
        variant: opts.variant,
        task: opts.task,
        rejudge: opts.rejudge ?? false,
        backend: claudeCodeJudge,
        workRoot: opts.workRoot,
        trialDir: opts.trialDir,
        onJudged: (j) => {
            if (j.outcome === "error") {
                errors++;
            }
            console.log(`${j.taskId} ${j.variant} trial ${j.trial}: ${j.outcome} (${j.message})`);
            for (const c of j.criteria.filter((c) => c.verdict === "fail" || c.split)) {
                console.log(`    ${c.verdict} ${c.id}${c.critical ? " (critical)" : ""}${c.split ? ` votes ${c.votes.join("/")}` : ""}: ${c.evidence[0] ?? ""}`);
            }
        }
    });
    const judged = results.filter((r) => r.outcome === "pass" || r.outcome === "fail");
    if (opts.quiet) {
        return { errors, failed: judged.filter((r) => r.outcome === "fail").length };
    }
    console.log(
        `\nJudged ${judged.length} trial(s) with ${config.model} (${config.votes} vote(s)): ` +
            `${judged.filter((r) => r.outcome === "pass").length} passed, ` +
            `${judged.filter((r) => r.outcome === "fail").length} failed, ${errors} error(s), ` +
            `${results.filter((r) => r.outcome === "skipped").length} skipped.`
    );
    return { errors, failed: judged.filter((r) => r.outcome === "fail").length };
}

/** Writes the Markdown report and CSV tables, and prints each comparison. */
async function reportAndPrint(
    experimentDir: string,
    opts: { baseline?: string; force?: boolean; startReference?: string[] }
): Promise<Comparison[]> {
    const report = await writeExperimentReport({
        experimentDir,
        baseline: opts.baseline,
        force: opts.force,
        startReference: opts.startReference
    });
    for (const c of report.comparisons) {
        console.log(formatComparison(c));
    }
    if (report.comparisons.length === 0) {
        console.log("\nOne variant only: nothing to compare.");
    }
    console.log(`\nReport: ${report.files[0]}`);
    console.log(`Data:   ${report.files.slice(1).map((f) => path.basename(f)).join(", ")} in ${report.dir}`);
    return report.comparisons;
}

/** Compares the variants of an experiment that already ran, and writes the report and CSV tables. */
async function report(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            baseline: { type: "string" },
            force: { type: "boolean", default: false },
            "start-reference": { type: "string", multiple: true }
        }
    });
    if (positionals.length !== 1) {
        throw new UsageError("report needs <experiment-dir>");
    }
    const comparisons = await reportAndPrint(path.resolve(positionals[0]!), {
        baseline: values.baseline,
        force: values.force,
        startReference: values["start-reference"]
    });
    return comparisons.some((c) => c.refused) ? 2 : 0;
}

/** Serves a retained mod until Ctrl+C. */
async function serve(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { dir: { type: "string" }, port: { type: "string" }, "unique-id": { type: "boolean", default: false } }
    });
    let directory: string;
    let identity: { id: string; name: string } | undefined;
    let prompt: string | null = null;
    let modId = "unknown";
    if (values.dir) {
        if (positionals.length > 0) throw new UsageError("serve --dir does not take an experiment or run_id");
        directory = path.resolve(values.dir);
        prompt = await readKeptPrompt(directory);
    } else {
        if (positionals.length !== 2) throw new UsageError("serve needs <experiment-dir> <run_id>, or --dir <folder>");
        const experimentDir = path.resolve(positionals[0]!);
        const id = positionals[1]!;
        const parts = runIdParts(id);
        directory = path.join(experimentDir, parts.variant, parts.task, `trial-${parts.trial}`, "mod");
        const meta = JSON.parse(await readFile(path.join(experimentDir, parts.variant, parts.task, `trial-${parts.trial}`, "run.json"), "utf8")) as {
            taskFile: string;
            taskId: string;
        };
        prompt = await readRunPrompt(experimentDir, meta as RunMetadata);
        if (values["unique-id"]) identity = uniqueModIdentity(parts.variant, parts.task, parts.trial);
    }
    const mod = await serveModDirectory(directory, { port: values.port ? positiveInt(values.port, "--port") : 8090, identity });
    modId = typeof mod.manifest.id === "string" ? mod.manifest.id : modId;
    console.log(`Serving mod at ${mod.url}`);
    console.log(`Mod id: ${modId}`);
    console.log(`Task prompt: ${prompt ?? "(unknown)"}`);
    console.log("Load it: Spotfire > Mods developer panel > Connect to the URL above, or use the connect_mod MCP tool.");
    console.log("Press Ctrl+C to stop.");
    await new Promise<void>((resolve) => process.once("SIGINT", resolve));
    await mod.stop();
    return 0;
}

/** Copies retained mods into a stable collection with unique manifest ids and a README. */
async function keep(args: string[]): Promise<number> {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: { to: { type: "string" } }
    });
    if (positionals.length < 2) throw new UsageError("keep needs <experiment-dir> <run_id>...");
    const experimentDir = path.resolve(positionals[0]!);
    const to = path.resolve(values.to ?? defaultKeptModsDir);
    for (const id of positionals.slice(1)) {
        const kept = await keepRun(experimentDir, id, to);
        console.log(`${id}: ${kept.folder}`);
    }
    return 0;
}

/** Serves the mock until interrupted, e.g. for an agent in VS Code using the project's .vscode/mcp.json. */
async function mockSpotfire(args: string[]): Promise<number> {
    const { values } = parseArgs({
        args,
        options: { spec: { type: "string" }, port: { type: "string" } }
    });
    const spec = await loadMockSpec(values.spec ?? defaultMockSpec);
    const server = await startMockSpotfire(spec, { port: values.port ? positiveInt(values.port, "--port") : 47811 });
    console.log(`Mock Spotfire MCP server (${spec.sourcePath}) at ${server.url}`);
    console.log(`Tools: ${spec.tools.map((t) => t.name).join(", ")}. Press Ctrl+C to stop.`);
    await new Promise<void>((resolve) => process.once("SIGINT", resolve));
    await server.stop();
    return 0;
}

function positiveInt(s: string, flag: string): number {
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1) {
        throw new UsageError(`${flag} must be a positive integer`);
    }
    return n;
}

function timestamp(): string {
    return new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}

main(process.argv.slice(2)).then(
    (code) => {
        process.exitCode = code;
    },
    (e: unknown) => {
        if (e instanceof ValidationError || e instanceof UsageError) {
            console.error(e.message);
            if (e instanceof UsageError) {
                console.error(`\n${USAGE}`);
            }
        } else {
            console.error(e instanceof Error ? (e.stack ?? e.message) : e);
        }
        process.exitCode = 2;
    }
);
