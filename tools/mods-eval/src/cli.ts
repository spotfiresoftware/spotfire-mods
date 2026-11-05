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
import { compareExperiment, formatComparison } from "./compare.js";
import { runExperiment } from "./experiment.js";
import { claudeCodeJudge, judgeExperiment, recordedJudgeConfig } from "./judge.js";
import { loadMockSpec, startMockSpotfire } from "./mockSpotfire.js";
import { loadExperiment, parseExperiment, parseVariantArg, ValidationError } from "./parser.js";
import { defaultCacheRoot, defaultMockSpec, defaultRunsDir, defaultWorkRoot } from "./paths.js";
import { stopInterruptedRuns } from "./runner.js";
import type { ExperimentConfig } from "./types.js";

const USAGE = `Usage:
  mods-eval run --config <experiment.yaml> [options]
  mods-eval run <task-file-or-folder>... --agent <claude-code|copilot-cli|mock> --model <id> [options]
  mods-eval judge <experiment-dir> [--model <id>] [--votes <n>] [--variant <v>] [--task <id>] [--rejudge]
  mods-eval compare <experiment-dir> --baseline <variant> --candidate <variant> [--force]
  mods-eval mock-spotfire [--spec <file>] [--port <port>]

Run options:
  --experiment <name>        Run folder name (default: <config name>-<timestamp>)
  --trials <n>               Trials per task and variant (default: from config, or 3)
  --knowledge <dir|name=dir> Knowledge variant folder; repeatable (ad-hoc runs)
  --mock-script <file>       Steps for the mock agent (YAML or JSON list)
  --settings-file <file>     Claude Code settings file passed with --settings (ad-hoc runs)
  --spotfire-url <url>       Spotfire MCP server (default http://127.0.0.1:9333/mcp)
  --mock-spotfire <spec>     Use a mock Spotfire MCP server built from <spec> instead of a live one
  --proxy-port <port>        Fixed port of the logging proxy (default 9334)
  --no-dev-server            Do not start "npm run server" in the workspace
  --runs-dir <dir>           Where results go (default: tools/mods-eval/runs)
  --work-root <dir>          Where workspaces go (default: ${defaultWorkRoot})
  --cache-root <dir>         node_modules cache (default: tools/mods-eval/.cache/node_modules)
  --keep-workspace           Keep the workspace after the run
  --allow-managed-settings   Run even if organization-managed agent settings are present
  -v, --verbose              Show the steps of each run as they happen: setup, the agent's tool calls, MCP calls, grading

Judge options:
  --model <id>               Judge model (default: judge.model recorded from the experiment file)
  --votes <n>                Judgments per trial; each criterion takes the majority (default: judge.votes, or 1)
  --variant <v>, --task <id> Judge only these runs
  --rejudge                  Judge again even when an up-to-date judge.json exists

Environment:
  SPOTFIRE_MCP_TOKEN    Developer token for the Spotfire MCP server (added by the proxy)
  ANTHROPIC_API_KEY     For --agent claude-code
  CLAUDE_CODE_USE_VERTEX=1, ANTHROPIC_VERTEX_PROJECT_ID, CLOUD_ML_REGION, GOOGLE_APPLICATION_CREDENTIALS
                        For --agent claude-code through Google Vertex AI instead of an API key
  COPILOT_GITHUB_TOKEN  For --agent copilot-cli (fine-grained token, Copilot Requests permission)

Exit codes: 0 all runs passed, 1 a run failed or was incomplete, 2 configuration or infrastructure error.`;

async function main(argv: string[]): Promise<number> {
    const [command, ...rest] = argv;
    if (command === "run") {
        return run(rest);
    }
    if (command === "judge") {
        return judge(rest);
    }
    if (command === "compare") {
        return compare(rest);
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
            "spotfire-url": { type: "string" },
            "mock-spotfire": { type: "string" },
            "proxy-port": { type: "string" },
            "no-dev-server": { type: "boolean", default: false },
            "runs-dir": { type: "string" },
            "work-root": { type: "string" },
            "cache-root": { type: "string" },
            "keep-workspace": { type: "boolean", default: false },
            "allow-managed-settings": { type: "boolean", default: false },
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
    if (values["no-dev-server"]) {
        config.devServer = null;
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
        spotfireToken: process.env.SPOTFIRE_MCP_TOKEN,
        allowManagedSettings: values["allow-managed-settings"],
        keepWorkspace: values["keep-workspace"],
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
        }
    });
    console.log(`\nResults: ${summary.experimentDir}`);
    const outcomes = summary.runs.map((r) => r.outcome);
    if (outcomes.some((o) => o === "infra-error" || o === "config-error")) {
        return 2;
    }
    return outcomes.every((o) => o === "pass") ? 0 : 1;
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
    let errors = 0;
    const results = await judgeExperiment({
        experimentDir,
        config: { model, votes },
        variant: values.variant,
        task: values.task,
        rejudge: values.rejudge,
        backend: claudeCodeJudge,
        workRoot: values["work-root"] ? path.resolve(values["work-root"]) : undefined,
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
    console.log(
        `\nJudged ${judged.length} trial(s) with ${model} (${votes} vote(s)): ` +
            `${judged.filter((r) => r.outcome === "pass").length} passed, ` +
            `${judged.filter((r) => r.outcome === "fail").length} failed, ${errors} error(s), ` +
            `${results.filter((r) => r.outcome === "skipped").length} skipped.`
    );
    return errors > 0 ? 2 : 0;
}

/** Serves the mock until interrupted, e.g. for an agent in VS Code using the project's .vscode/mcp.json. */
async function mockSpotfire(args: string[]): Promise<number> {
    const { values } = parseArgs({
        args,
        options: { spec: { type: "string" }, port: { type: "string" } }
    });
    const spec = await loadMockSpec(values.spec ?? defaultMockSpec);
    const server = await startMockSpotfire(spec, { port: values.port ? positiveInt(values.port, "--port") : 9333 });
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
