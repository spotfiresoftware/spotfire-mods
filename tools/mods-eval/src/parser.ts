/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { isInside, sha256 } from "./fsUtil.js";
import { patchProblem } from "./patches.js";
import { DEFAULT_AGENT_TOOLS } from "./spotfireLive.js";
import type {
    AdapterName,
    AgentConfig,
    CommandSpec,
    DevServerConfig,
    EvalTask,
    ExperimentConfig,
    JudgeConfig,
    JudgeSpec,
    KnowledgeVariant,
    McpCheck,
    MockStep,
    OrderingRule,
    RubricCriterion,
    SimulatedUserConfig,
    TaskUser,
    ToolExpectation,
    UserFact,
    ValueMatcher
} from "./types.js";

export class ValidationError extends Error {
    constructor(
        readonly file: string,
        readonly errors: string[]
    ) {
        super(`${file}:\n  ${errors.join("\n  ")}`);
    }
}

const ADAPTERS: AdapterName[] = ["claude-code", "copilot-cli", "mock"];
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export async function loadTask(file: string): Promise<EvalTask> {
    const abs = path.resolve(file);
    const { data, text } = await readStructured(abs);
    const v = new Validator(abs);
    const task = parseTask(v, data, path.dirname(abs));
    if (task?.judge) {
        await mergeIncludedCriteria(v, task.judge);
    }
    if (task) {
        const snapshot = task.startingRepoSnapshot;
        if (!(await isDirectory(snapshot))) {
            v.error("startingRepoSnapshot", `folder not found: ${snapshot} (generated snapshots: run npm run snapshot)`);
        }
        for (const [i, patch] of (task.startingPatches ?? []).entries()) {
            const problem = await patchProblem(patch, snapshot);
            if (problem) {
                v.error(`startingPatches[${i}]`, problem);
            }
        }
        const reference = task.judge?.reference;
        if (reference) {
            if (!(await isDirectory(reference))) {
                v.error("judge.reference", `folder not found: ${reference}`);
            } else if (isInside(reference, snapshot) || isInside(snapshot, reference)) {
                v.error("judge.reference", "must not be inside the starting snapshot, where the agent would see it");
            }
        }
    }
    v.throwIfErrors();
    return { ...task!, sourcePath: abs, sourceSha256: sha256(text) };
}

export async function loadExperiment(file: string): Promise<ExperimentConfig> {
    const abs = path.resolve(file);
    const { data, text } = await readStructured(abs);
    return parseExperiment(data, {
        file: abs,
        base: path.dirname(abs),
        source: { path: abs, sha256: sha256(text) },
        requireVariants: true
    });
}

/** Validates an experiment given as data; relative paths resolve against `base`. */
export async function parseExperiment(
    data: unknown,
    ctx: { file: string; base: string; source: { path: string; sha256: string } | null; requireVariants: boolean }
): Promise<ExperimentConfig> {
    const v = new Validator(ctx.file);
    const base = ctx.base;
    const o = v.object("", data);
    const spotfire = v.object("spotfire", o?.spotfire, true);
    const mock = v.string("spotfire.mock", spotfire?.mock, true);
    const config: ExperimentConfig = {
        name: v.id("name", o?.name) ?? "experiment",
        tasks: [],
        variants: [],
        trials: v.int("trials", o?.trials, { min: 1, optional: true }) ?? 3,
        agent: parseAgent(v, "agent", o?.agent, base),
        spotfireUrl: v.url("spotfire.url", spotfire?.url, true) ?? null,
        spotfireMock: mock ? path.resolve(base, mock) : null,
        spotfireFixtureDir: (() => {
            const dir = v.string("spotfire.fixture", spotfire?.fixture, true);
            return dir ? path.resolve(base, dir) : null;
        })(),
        spotfireTools: v.stringArray("spotfire.tools", spotfire?.tools, true) ?? DEFAULT_AGENT_TOOLS,
        proxyPort: v.int("proxyPort", o?.proxyPort, { min: 1, max: 65535, optional: true }) ?? 9334,
        devServer: parseDevServer(v, o?.devServer),
        ...(o?.spotfireServer === undefined
            ? {}
            : { spotfireServer: v.oneOf("spotfireServer", o.spotfireServer, ["session", "turn"] as const) ?? "session" }),
        ...(o?.user === undefined ? {} : { user: parseUser(v, o.user) }),
        passThroughEnv: v.stringArray("passThroughEnv", o?.passThroughEnv, true) ?? [],
        judge: parseJudgeConfig(v, "judge", o?.judge),
        keepMods: o?.keepMods === undefined ? "passing" : v.oneOf("keepMods", o.keepMods, ["all", "passing", "none"] as const) ?? "passing",
        startReference: (v.stringArray("startReference", o?.startReference, true) ?? []).map((d) => path.resolve(base, d)),
        sourcePath: ctx.source?.path ?? null,
        sourceSha256: ctx.source?.sha256 ?? null
    };
    for (const [i, dir] of config.startReference!.entries()) {
        if (!(await isDirectory(dir))) {
            v.error(`startReference[${i}]`, `folder not found: ${dir}; run the calibration experiment first`);
        }
    }
    if (config.spotfireFixtureDir && !(await isDirectory(config.spotfireFixtureDir))) {
        v.error("spotfire.fixture", `folder not found: ${config.spotfireFixtureDir}`);
    }
    for (const [i, entry] of (v.stringArray("tasks", o?.tasks) ?? []).entries()) {
        const p = path.resolve(base, entry);
        const files = await expandTaskPath(p);
        if (files.length === 0) {
            v.error(`tasks[${i}]`, `no task files found at ${p}`);
        }
        config.tasks.push(...files);
    }
    const variants = v.array("variants", o?.variants, !ctx.requireVariants) ?? [];
    for (const [i, raw] of variants.entries()) {
        const variant = parseVariant(v, `variants[${i}]`, raw, base);
        if (variant) {
            if (!(await isDirectory(variant.dir))) {
                v.error(`variants[${i}].dir`, `folder not found: ${variant.dir}`);
            }
            config.variants.push(variant);
        }
    }
    const names = config.variants.map((x) => x.name);
    if (new Set(names).size !== names.length) {
        v.error("variants", "variant names must be unique");
    }
    if (config.variants.length === 0 && ctx.requireVariants) {
        v.error("variants", "at least one variant is required");
    }
    v.throwIfErrors();
    return config;
}

/** A variant from the command line: `dir` or `name=dir`. */
export function parseVariantArg(arg: string): KnowledgeVariant {
    const eq = arg.indexOf("=");
    const dir = path.resolve(eq > 0 ? arg.slice(eq + 1) : arg);
    return { name: eq > 0 ? arg.slice(0, eq) : path.basename(dir), dir };
}

export function parseAgent(v: Validator, at: string, raw: unknown, base: string): AgentConfig {
    const o = v.object(at, raw);
    const adapter = v.oneOf(`${at}.adapter`, o?.adapter, ADAPTERS) ?? "mock";
    const model = v.string(`${at}.model`, o?.model, adapter === "mock") ?? "mock";
    if (model === "auto") {
        v.error(`${at}.model`, "pin a model; `auto` lets the service pick a different model per run");
    }
    const settingsFile = v.string(`${at}.settingsFile`, o?.settingsFile, true);
    return {
        adapter,
        model,
        reasoningEffort: v.string(`${at}.reasoningEffort`, o?.reasoningEffort, true),
        permissionMode: v.string(`${at}.permissionMode`, o?.permissionMode, true),
        disallowedTools: v.stringArray(`${at}.disallowedTools`, o?.disallowedTools, true),
        settingsFile: settingsFile ? path.resolve(base, settingsFile) : undefined,
        mockSteps: o?.mockSteps === undefined ? undefined : parseMockSteps(v, `${at}.mockSteps`, o.mockSteps, base)
    };
}

export function parseJudgeConfig(v: Validator, at: string, raw: unknown): JudgeConfig | null {
    const o = v.object(at, raw, true);
    if (!o) {
        return null;
    }
    const model = v.string(`${at}.model`, o.model) ?? "";
    if (model === "auto") {
        v.error(`${at}.model`, "pin a model; `auto` lets the service pick a different model per judgment");
    }
    return { model, votes: v.int(`${at}.votes`, o.votes, { min: 1, max: 9, optional: true }) ?? 1 };
}

function parseCriterion(v: Validator, at: string, c: unknown): RubricCriterion {
    const co = v.object(at, c);
    let critical = false;
    if (co?.critical !== undefined) {
        if (typeof co.critical !== "boolean") {
            v.error(`${at}.critical`, "must be true or false");
        } else {
            critical = co.critical;
        }
    }
    return { id: v.id(`${at}.id`, co?.id) ?? "", text: v.string(`${at}.text`, co?.text) ?? "", critical };
}

/** The task's own rubric; criteria from `judge.include` files are merged by `mergeIncludedCriteria`. */
function parseJudge(v: Validator, raw: unknown, base: string): JudgeSpec | null {
    const o = v.object("judge", raw, true);
    if (!o) {
        return null;
    }
    const include =
        o.include === undefined ? undefined : (v.stringArray("judge.include", o.include) ?? []).map((p) => path.resolve(base, p));
    const rubric = (v.array("judge.rubric", o.rubric, include !== undefined) ?? []).map((c, i) =>
        parseCriterion(v, `judge.rubric[${i}]`, c)
    );
    if (o.rubric !== undefined && rubric.length === 0 && include === undefined) {
        v.error("judge.rubric", "needs at least one criterion");
    }
    const reference = v.string("judge.reference", o.reference, true);
    return { rubric, reference: reference ? path.resolve(base, reference) : null, ...(include ? { include } : {}) };
}

/** Appends the criteria of the `judge.include` files (lists shaped like `judge.rubric`) to the task's own. */
async function mergeIncludedCriteria(v: Validator, judge: JudgeSpec): Promise<void> {
    for (const [i, file] of (judge.include ?? []).entries()) {
        const at = `judge.include[${i}]`;
        if (!existsSync(file)) {
            v.error(at, `file not found: ${file}`);
            continue;
        }
        let data: unknown;
        try {
            data = (await readStructured(file)).data;
        } catch (e) {
            v.error(at, e instanceof ValidationError ? e.errors.join("; ") : (e as Error).message);
            continue;
        }
        const list = v.array(`${at} (${file})`, data) ?? [];
        judge.rubric.push(...list.map((c, j) => parseCriterion(v, `${at}[${j}]`, c)));
    }
    if (judge.include && judge.rubric.length === 0) {
        v.error("judge.rubric", "needs at least one criterion (with judge.include)");
    }
    const ids = judge.rubric.map((c) => c.id);
    const duplicates = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (duplicates.length > 0) {
        v.error("judge.rubric", `criterion ids must be unique (also across judge.include): ${duplicates.join(", ")}`);
    }
}

function parseTaskUser(v: Validator, raw: unknown): TaskUser {
    const o = v.object("user", raw);
    const knows = (v.array("user.knows", o?.knows) ?? []).map((k, i): UserFact => {
        const at = `user.knows[${i}]`;
        const ko = v.object(at, k);
        return { id: v.id(`${at}.id`, ko?.id) ?? "", fact: v.string(`${at}.fact`, ko?.fact) ?? "" };
    });
    if (o?.knows !== undefined && knows.length === 0) {
        v.error("user.knows", "needs at least one fact");
    }
    const ids = knows.map((k) => k.id);
    const duplicates = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (duplicates.length > 0) {
        v.error("user.knows", `fact ids must be unique: ${duplicates.join(", ")}`);
    }
    return { knows };
}

function parseTask(v: Validator, data: unknown, base: string): Omit<EvalTask, "sourcePath" | "sourceSha256"> | null {
    const o = v.object("", data);
    if (!o) {
        return null;
    }
    const traj = v.object("expectedTrajectory", o.expectedTrajectory, true);
    const ver = v.object("verification", o.verification, true);
    const snapshot = v.string("startingRepoSnapshot", o.startingRepoSnapshot) ?? "";
    return {
        id: v.id("id", o.id) ?? "",
        kind: v.oneOf("kind", o.kind, ["targeted", "control"] as const) ?? "targeted",
        ...(o.family !== undefined ? { family: v.id("family", o.family) ?? "" } : {}),
        targets: v.stringArray("targets", o.targets, true) ?? [],
        prompt: v.string("prompt", o.prompt) ?? "",
        startingRepoSnapshot: path.resolve(base, snapshot),
        ...(o.startingPatches !== undefined
            ? { startingPatches: (v.stringArray("startingPatches", o.startingPatches) ?? []).map((p) => path.resolve(base, p)) }
            : {}),
        setup: parseCommands(v, "setup", o.setup),
        agentTimeoutMs: v.int("agentTimeoutMs", o.agentTimeoutMs, { min: 1000, optional: true }),
        expectedTrajectory: {
            mustReadFiles: v.stringArray("expectedTrajectory.mustReadFiles", traj?.mustReadFiles, true) ?? [],
            requiredTools: (v.array("expectedTrajectory.requiredTools", traj?.requiredTools, true) ?? []).map(
                (t, i) => parseToolExpectation(v, `expectedTrajectory.requiredTools[${i}]`, t)
            ),
            forbiddenTools: v.stringArray("expectedTrajectory.forbiddenTools", traj?.forbiddenTools, true) ?? [],
            ordering: (v.array("expectedTrajectory.ordering", traj?.ordering, true) ?? []).map((r, i) =>
                parseOrdering(v, `expectedTrajectory.ordering[${i}]`, r)
            )
        },
        verification: {
            commands: parseCommands(v, "verification.commands", ver?.commands),
            mcpChecks: (v.array("verification.mcpChecks", ver?.mcpChecks, true) ?? []).map((c, i) =>
                parseMcpCheck(v, `verification.mcpChecks[${i}]`, c, base)
            )
        },
        judge: parseJudge(v, o.judge, base),
        ...(o.user !== undefined ? { user: parseTaskUser(v, o.user) } : {})
    };
}

function parseCommands(v: Validator, at: string, raw: unknown): CommandSpec[] {
    return (v.array(at, raw, true) ?? []).map((c, i) => {
        const o = v.object(`${at}[${i}]`, c);
        return {
            name: v.string(`${at}[${i}].name`, o?.name) ?? "",
            run: v.string(`${at}[${i}].run`, o?.run) ?? "",
            cwd: v.string(`${at}[${i}].cwd`, o?.cwd, true),
            timeoutMs: v.int(`${at}[${i}].timeoutMs`, o?.timeoutMs, { min: 1, optional: true }),
            expectExitCode: v.int(`${at}[${i}].expectExitCode`, o?.expectExitCode, { optional: true })
        };
    });
}

function parseToolExpectation(v: Validator, at: string, raw: unknown): ToolExpectation {
    const o = v.object(at, raw);
    const expectation: ToolExpectation = {
        name: v.string(`${at}.name`, o?.name) ?? "",
        minCalls: v.int(`${at}.minCalls`, o?.minCalls, { min: 1, optional: true }),
        maxCalls: v.int(`${at}.maxCalls`, o?.maxCalls, { min: 1, optional: true }),
        argsMatch: parseMatchers(v, `${at}.argsMatch`, o?.argsMatch),
        resultMatch: parseMatchers(v, `${at}.resultMatch`, o?.resultMatch),
        which: o?.which === undefined ? undefined : v.oneOf(`${at}.which`, o.which, ["any", "last"] as const)
    };
    if (expectation.which && expectation.resultMatch!.length === 0) {
        v.error(`${at}.which`, "only applies with resultMatch");
    }
    if (expectation.maxCalls !== undefined && expectation.maxCalls < (expectation.minCalls ?? 1)) {
        v.error(`${at}.maxCalls`, "must not be less than minCalls");
    }
    return expectation;
}

function parseOrdering(v: Validator, at: string, raw: unknown): OrderingRule {
    const o = v.object(at, raw);
    return { before: v.string(`${at}.before`, o?.before) ?? "", after: v.string(`${at}.after`, o?.after) ?? "" };
}

function parseGrader(v: Validator, at: string, raw: unknown, base: string, tool: string): McpCheck["grader"] {
    const g = v.object(`${at}.grader`, raw);
    const file = path.resolve(base, v.string(`${at}.grader.file`, g?.file) ?? "");
    if (tool !== "run_verification") {
        v.error(`${at}.grader`, "only run_verification can run a grader");
    }
    if (!existsSync(file) || !/\.ts$/.test(file)) {
        v.error(`${at}.grader.file`, `not a TypeScript file: ${file}`);
    }
    return { file };
}

function parseMcpCheck(v: Validator, at: string, raw: unknown, base: string): McpCheck {
    const o = v.object(at, raw);
    const replay = o?.replayAgentCall === undefined ? undefined : v.object(`${at}.replayAgentCall`, o.replayAgentCall);
    if (replay) {
        // `replayAgentCall: { tool: run_verification, match: [...] }`; the tool may also be given at the top.
        const tool = v.string(`${at}.replayAgentCall.tool`, replay.tool, true) ?? v.string(`${at}.tool`, o?.tool) ?? "";
        if (o?.arguments !== undefined) {
            v.error(`${at}.arguments`, "not allowed with replayAgentCall, which uses the agent's arguments");
        }
        const grader = o?.grader === undefined ? undefined : parseGrader(v, at, o.grader, base, tool);
        return {
            name: v.string(`${at}.name`, o?.name) ?? "",
            tool,
            arguments: {},
            replayAgentCall: {
                match: parseMatchers(v, `${at}.replayAgentCall.match`, replay.match),
                ...(replay.which === undefined
                    ? {}
                    : { which: v.oneOf(`${at}.replayAgentCall.which`, replay.which, ["last", "any", "each"] as const) })
            },
            ...(grader ? { grader } : {}),
            expect: parseMatchers(v, `${at}.expect`, o?.expect),
            expectLive: parseMatchers(v, `${at}.expectLive`, o?.expectLive)
        };
    }
    const tool = v.string(`${at}.tool`, o?.tool) ?? "";
    const args = v.object(`${at}.arguments`, o?.arguments, true) ?? {};
    let grader: McpCheck["grader"];
    if (o?.grader !== undefined) {
        // With the task's own arguments, the grader asserts on the script they name, whether or not the agent ran it.
        grader = parseGrader(v, at, o.grader, base, tool);
        if (typeof args.scriptId !== "string" || !args.scriptId) {
            v.error(`${at}.arguments.scriptId`, "a grader without replayAgentCall needs the script to run in arguments.scriptId");
        }
    }
    return {
        name: v.string(`${at}.name`, o?.name) ?? "",
        tool,
        arguments: args,
        ...(grader ? { grader } : {}),
        expect: parseMatchers(v, `${at}.expect`, o?.expect),
        expectLive: parseMatchers(v, `${at}.expectLive`, o?.expectLive)
    };
}

export function parseMatchers(v: Validator, at: string, raw: unknown): ValueMatcher[] {
    return (v.array(at, raw, true) ?? []).map((m, i) => {
        const o = v.object(`${at}[${i}]`, m);
        const matcher: ValueMatcher = {
            path: v.string(`${at}[${i}].path`, o?.path) ?? "",
            contains: v.string(`${at}[${i}].contains`, o?.contains, true),
            matches: v.string(`${at}[${i}].matches`, o?.matches, true)
        };
        if (o && "equals" in o) {
            matcher.equals = o.equals;
        }
        const among = v.string(`${at}[${i}].in`, o?.in, true);
        if (among !== undefined) {
            matcher.in = among;
        }
        if (matcher.equals === undefined && matcher.contains === undefined && matcher.matches === undefined && among === undefined) {
            v.error(`${at}[${i}]`, "needs one of equals, in, contains or matches");
        }
        if (matcher.matches !== undefined) {
            try {
                new RegExp(matcher.matches);
            } catch (e) {
                v.error(`${at}[${i}].matches`, `invalid regular expression: ${(e as Error).message}`);
            }
        }
        return matcher;
    });
}

/** Mock agent steps; a relative `copy.from` resolves against `base`. */
export function parseMockSteps(v: Validator, at: string, raw: unknown, base: string): MockStep[] {
    const steps: MockStep[] = [];
    for (const [i, s] of (v.array(at, raw) ?? []).entries()) {
        const o = v.object(`${at}[${i}]`, s);
        if (!o) {
            continue;
        }
        if (o.mcp !== undefined) {
            const m = v.object(`${at}[${i}].mcp`, o.mcp);
            steps.push({
                mcp: {
                    tool: v.string(`${at}[${i}].mcp.tool`, m?.tool) ?? "",
                    arguments: v.object(`${at}[${i}].mcp.arguments`, m?.arguments, true)
                }
            });
        } else if (o.write !== undefined) {
            const w = v.object(`${at}[${i}].write`, o.write);
            steps.push({
                write: {
                    path: v.string(`${at}[${i}].write.path`, w?.path) ?? "",
                    content: v.string(`${at}[${i}].write.content`, w?.content) ?? ""
                }
            });
        } else if (o.copy !== undefined) {
            const c = v.object(`${at}[${i}].copy`, o.copy);
            steps.push({
                copy: {
                    from: path.resolve(base, v.string(`${at}[${i}].copy.from`, c?.from) ?? ""),
                    to: v.string(`${at}[${i}].copy.to`, c?.to, true) ?? "."
                }
            });
        } else if (o.read !== undefined) {
            steps.push({ read: v.string(`${at}[${i}].read`, o.read) ?? "" });
        } else if (o.run !== undefined) {
            steps.push({ run: v.string(`${at}[${i}].run`, o.run) ?? "" });
        } else if (o.exitCode !== undefined) {
            steps.push({ exitCode: v.int(`${at}[${i}].exitCode`, o.exitCode) ?? 0 });
        } else {
            v.error(`${at}[${i}]`, "needs one of mcp, write, copy, read, run or exitCode");
        }
    }
    return steps;
}

function parseVariant(v: Validator, at: string, raw: unknown, base: string): KnowledgeVariant | null {
    const o = v.object(at, raw);
    if (!o) {
        return null;
    }
    const include = v.stringArray(`${at}.include`, o.include, true);
    for (const [i, p] of (include ?? []).entries()) {
        if (path.isAbsolute(p) || p.split(/[\\/]/).includes("..")) {
            v.error(`${at}.include[${i}]`, "must be a relative path inside the variant folder");
        }
    }
    const remove = v.stringArray(`${at}.remove`, o.remove, true);
    for (const [i, p] of (remove ?? []).entries()) {
        if (path.isAbsolute(p) || p.split(/[\\/]/).includes("..") || p.trim() === "" || p === ".") {
            v.error(`${at}.remove[${i}]`, "must be a relative path inside the project");
        }
    }
    const sdkKnowledge = v.string(`${at}.sdkKnowledge`, o.sdkKnowledge, true);
    if (sdkKnowledge !== undefined && (path.isAbsolute(sdkKnowledge) || sdkKnowledge.split(/[\\/]/).includes(".."))) {
        v.error(`${at}.sdkKnowledge`, "must be a relative path inside the variant folder");
    }
    const agentRaw = v.object(`${at}.agent`, o.agent, true);
    let agent: KnowledgeVariant["agent"];
    if (agentRaw) {
        const unknown = Object.keys(agentRaw).filter((k) => k !== "model" && k !== "reasoningEffort");
        if (unknown.length > 0) {
            v.error(`${at}.agent`, `only model and reasoningEffort can be set per variant, not ${unknown.join(", ")}`);
        }
        const model = v.string(`${at}.agent.model`, agentRaw.model, true);
        if (model === "auto") {
            v.error(`${at}.agent.model`, "pin a model; `auto` lets the service pick a different model per run");
        }
        const reasoningEffort = v.string(`${at}.agent.reasoningEffort`, agentRaw.reasoningEffort, true);
        agent = { ...(model ? { model } : {}), ...(reasoningEffort ? { reasoningEffort } : {}) };
    }
    return {
        name: v.id(`${at}.name`, o.name) ?? "",
        dir: path.resolve(base, v.string(`${at}.dir`, o.dir) ?? ""),
        include,
        ...(remove ? { remove } : {}),
        ...(sdkKnowledge ? { sdkKnowledge } : {}),
        ...(agent ? { agent } : {})
    };
}

function parseUser(v: Validator, raw: unknown): SimulatedUserConfig {
    const o = v.object("user", raw);
    const model = v.string("user.model", o?.model, true);
    if (model === "auto") {
        v.error("user.model", "pin a model; `auto` lets the service pick a different model per answer");
    }
    return {
        restartsUnasked: v.bool("user.restartsUnasked", o?.restartsUnasked, true) ?? true,
        ...(model ? { model } : {})
    };
}

function parseDevServer(v: Validator, raw: unknown): DevServerConfig | null {
    if (raw === null || raw === false) {
        return null;
    }
    const o = v.object("devServer", raw, true);
    return {
        relay: v.bool("devServer.relay", o?.relay, true) ?? true,
        command: v.string("devServer.command", o?.command, true) ?? null,
        port: v.int("devServer.port", o?.port, { min: 1, max: 65535, optional: true }) ?? 8090,
        readyTimeoutMs: v.int("devServer.readyTimeoutMs", o?.readyTimeoutMs, { min: 0, optional: true }) ?? 60_000
    };
}

export async function readStructured(file: string): Promise<{ data: unknown; text: string }> {
    const text = await readFile(file, "utf8");
    const ext = path.extname(file).toLowerCase();
    try {
        if (ext === ".json") {
            return { data: JSON.parse(text), text };
        }
        if (ext === ".yaml" || ext === ".yml") {
            return { data: YAML.parse(text), text };
        }
    } catch (e) {
        throw new ValidationError(file, [`cannot parse: ${(e as Error).message}`]);
    }
    throw new ValidationError(file, [`unsupported extension ${ext}; use .yaml, .yml or .json`]);
}

async function expandTaskPath(p: string): Promise<string[]> {
    if (!(await isDirectory(p))) {
        return [p];
    }
    const out: string[] = [];
    for (const entry of await readdir(p, { withFileTypes: true, recursive: true })) {
        if (entry.isFile() && /\.(ya?ml|json)$/i.test(entry.name)) {
            out.push(path.join(entry.parentPath, entry.name));
        }
    }
    return out.sort();
}

async function isDirectory(p: string): Promise<boolean> {
    try {
        return (await stat(p)).isDirectory();
    } catch {
        return false;
    }
}

type Obj = Record<string, unknown>;

/** Collects every validation error with its field path. */
export class Validator {
    readonly errors: string[] = [];

    constructor(readonly file: string) {}

    error(at: string, message: string): void {
        this.errors.push(at ? `${at}: ${message}` : message);
    }

    throwIfErrors(): void {
        if (this.errors.length > 0) {
            throw new ValidationError(this.file, this.errors);
        }
    }

    object(at: string, raw: unknown, optional = false): Obj | undefined {
        if (raw === undefined || raw === null) {
            if (!optional) {
                this.error(at, "is required");
            }
            return undefined;
        }
        if (typeof raw !== "object" || Array.isArray(raw)) {
            this.error(at, "must be an object");
            return undefined;
        }
        return raw as Obj;
    }

    array(at: string, raw: unknown, optional = false): unknown[] | undefined {
        if (raw === undefined || raw === null) {
            if (!optional) {
                this.error(at, "is required");
            }
            return undefined;
        }
        if (!Array.isArray(raw)) {
            this.error(at, "must be a list");
            return undefined;
        }
        return raw;
    }

    string(at: string, raw: unknown, optional = false): string | undefined {
        if (raw === undefined || raw === null) {
            if (!optional) {
                this.error(at, "is required");
            }
            return undefined;
        }
        if (typeof raw !== "string" || raw.trim() === "") {
            this.error(at, "must be a non-empty string");
            return undefined;
        }
        return raw;
    }

    bool(at: string, raw: unknown, optional = false): boolean | undefined {
        if (raw === undefined || raw === null) {
            if (!optional) {
                this.error(at, "is required");
            }
            return undefined;
        }
        if (typeof raw !== "boolean") {
            this.error(at, "must be true or false");
            return undefined;
        }
        return raw;
    }

    stringArray(at: string, raw: unknown, optional = false): string[] | undefined {
        const arr = this.array(at, raw, optional);
        return arr?.map((x, i) => this.string(`${at}[${i}]`, x) ?? "");
    }

    id(at: string, raw: unknown): string | undefined {
        const s = this.string(at, raw);
        if (s !== undefined && !ID_PATTERN.test(s)) {
            this.error(at, "may only contain letters, digits, '.', '_' and '-'");
        }
        return s;
    }

    int(at: string, raw: unknown, o: { min?: number; max?: number; optional?: boolean } = {}): number | undefined {
        if (raw === undefined || raw === null) {
            if (!o.optional) {
                this.error(at, "is required");
            }
            return undefined;
        }
        if (typeof raw !== "number" || !Number.isInteger(raw)) {
            this.error(at, "must be an integer");
            return undefined;
        }
        if ((o.min !== undefined && raw < o.min) || (o.max !== undefined && raw > o.max)) {
            this.error(at, `must be between ${o.min ?? "-∞"} and ${o.max ?? "∞"}`);
            return undefined;
        }
        return raw;
    }

    oneOf<T extends string>(at: string, raw: unknown, allowed: readonly T[]): T | undefined {
        const s = this.string(at, raw);
        if (s !== undefined && !allowed.includes(s as T)) {
            this.error(at, `must be one of ${allowed.join(", ")}`);
            return undefined;
        }
        return s as T | undefined;
    }

    url(at: string, raw: unknown, optional = false): string | undefined {
        const s = this.string(at, raw, optional);
        if (s !== undefined) {
            try {
                const u = new URL(s);
                if (u.protocol !== "http:" && u.protocol !== "https:") {
                    this.error(at, "must be an http or https URL");
                }
            } catch {
                this.error(at, "must be a URL");
            }
        }
        return s;
    }
}
