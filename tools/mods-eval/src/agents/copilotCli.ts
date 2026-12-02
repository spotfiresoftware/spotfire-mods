/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import { exists, isInside, workspaceRelative } from "../fsUtil.js";
import { runProcess, type ProcResult } from "../proc.js";
import { envVarNames } from "../sealedEnv.js";
import type { AgentRunResult, AgentUsage, IsolationCheck } from "../types.js";
import { resolveCliBin, type CliBin } from "./cliBin.js";
import { filesReadByShell } from "./shellReads.js";
import { MCP_SERVER_NAME, type AgentAdapter, type AgentRunContext, type PreflightResult } from "./types.js";

const PROMPT_PLACEHOLDER = "<task prompt>";
const BUILTIN_MCP_SERVERS = new Set(["github-mcp-server", "playwright", "fetch", "time", "computer-use"]);

/**
 * After the agent's turn ends, how long with no new turn or tool call before the turn counts as over. In prompt mode
 * Copilot CLI waits up to 10 minutes for the background commands it started (a dev server) before it exits.
 */
export const TURN_QUIET_MS = 15_000;

/**
 * The Copilot CLI to run: `MODS_EVAL_COPILOT_BIN` when set (an installed CLI, e.g. the winget one, which an
 * organization's Copilot policy may allow where the npm build is refused; its version is recorded from
 * `copilot version`), otherwise the pinned npm package. The npm package's loader runs the native binary as a child
 * (`spawnSync`); the binary is run directly, so that stopping it after a turn stops the CLI itself and not the
 * commands it started.
 */
async function resolveCopilotBin(): Promise<CliBin> {
    const bin = await resolveCliBin("@github/copilot", "copilot");
    const override = process.env.MODS_EVAL_COPILOT_BIN;
    if (override) {
        if (!(await exists(override))) {
            throw new Error(`MODS_EVAL_COPILOT_BIN points to a missing file: ${override}`);
        }
        // With a fresh COPILOT_HOME and LOCALAPPDATA the installed launcher runs the version it bundles, which
        // `copilot version` records.
        return { ...bin, command: override, prefixArgs: [], packageVersion: "installed" };
    }
    const exe = process.platform === "win32" ? "copilot.exe" : "copilot";
    const native = path.join(path.dirname(bin.packageDir), `copilot-${process.platform}-${process.arch}`, exe);
    return (await exists(native)) ? { ...bin, command: native, prefixArgs: [] } : bin;
}

/**
 * Follows one Copilot CLI process's `--output-format json` events: the agent's last message, tool output that holds
 * a pairing URL (a background `npm run dev`), and when the turn is over: the `result` event, or a turn end with no new
 * turn or tool call for `quietMs` (the CLI itself would keep running while a background command does).
 */
export class CopilotTurn {
    lastText = "";
    failed = false;
    private timer: NodeJS.Timeout | null = null;
    private over = false;

    constructor(
        private readonly opts: {
            quietMs: number;
            onOver: (why: "result" | "quiet") => void;
            onToolOutput?: (toolCallId: string, text: string) => void;
            onEvent?: (type: string, data: Record<string, unknown>) => void;
        }
    ) {}

    onLine(line: string): void {
        let event: { type?: unknown; data?: unknown };
        try {
            event = JSON.parse(line);
        } catch {
            return;
        }
        const type = typeof event.type === "string" ? event.type : "";
        const data = (typeof event.data === "object" && event.data !== null ? event.data : {}) as Record<string, unknown>;
        this.opts.onEvent?.(type, data);
        if (type === "assistant.message" && typeof data.content === "string" && data.content.trim()) {
            this.lastText = data.content;
        } else if (type === "tool.execution_partial_result" || type === "tool.execution_complete") {
            const result = data.result as { content?: unknown } | undefined;
            const text = typeof data.partialOutput === "string" ? data.partialOutput : typeof result?.content === "string" ? result.content : "";
            if (text.includes("Connect Spotfire to") && typeof data.toolCallId === "string") {
                this.opts.onToolOutput?.(data.toolCallId, text);
            }
        } else if (type === "session.error") {
            this.failed = true;
        }
        if (type === "assistant.turn_start" || type === "assistant.message_start" || type === "tool.execution_start") {
            this.clear();
        } else if (type === "assistant.turn_end") {
            this.clear();
            this.timer = setTimeout(() => this.end("quiet"), this.opts.quietMs);
            this.timer.unref?.();
        } else if (type === "result") {
            this.end("result");
        }
    }

    /** Stops the quiet timer, e.g. when the process exited. */
    dispose(): void {
        this.clear();
    }

    private clear(): void {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private end(why: "result" | "quiet"): void {
        this.clear();
        if (!this.over) {
            this.over = true;
            this.opts.onOver(why);
        }
    }
}

/** Copilot CLI's refusals that are about the account or its organization's policy, not the agent's work. */
export function copilotInfraErrors(stderr: string, events: string): string[] {
    const errors: string[] = [];
    if (/Access denied by policy settings/i.test(stderr)) {
        errors.push(
            "Copilot refused the request (Access denied by policy settings). A COPILOT_GITHUB_TOKEN, or the npm build " +
                "of the CLI, may not be allowed by the organization's policy: unset the token, or set " +
                "MODS_EVAL_COPILOT_BIN to an installed Copilot CLI"
        );
    }
    if (/Third-party MCP servers are disabled/i.test(events)) {
        errors.push("the Copilot policy of this account's organization disables third-party MCP servers, so the spotfire server can't load");
    }
    return errors;
}

/**
 * GitHub Copilot CLI in prompt mode (`copilot -p`), with built-in MCP servers off and the `spotfire` server added. In
 * a conversation each user turn is one process on the same session (`--session-id`); a turn's process is stopped
 * once the turn is over, and the commands it started (the agent's dev server) keep running, as in a user's terminal.
 */
export class CopilotCliAdapter implements AgentAdapter {
    readonly name = "copilot-cli" as const;
    readonly supportsConversation = true;

    async preflight(ctx: AgentRunContext): Promise<PreflightResult> {
        const infraErrors: string[] = [];
        const bin = await resolveCopilotBin();
        const run = async (name: string, args: string[]) => {
            const r = await runProcess(bin.command, [...bin.prefixArgs, ...args], {
                cwd: ctx.workspaceDir,
                env: this.env(ctx),
                timeoutMs: 120_000
            });
            await writeFile(path.join(ctx.runDir, `preflight-copilot-${name}.txt`), r.stdout + r.stderr);
            return r;
        };
        const version = await run("version", ["version"]);
        if (version.exitCode !== 0) {
            infraErrors.push(`copilot version failed: ${version.spawnError ?? version.stderr.trim()}`);
        }
        const checks = [
            checkInstructions((await run("instructions", ["instruction", "list", "--json"])).stdout, ctx.workspaceDir),
            checkSkills((await run("skills", ["skill", "list", "--json"])).stdout, ctx.workspaceDir, bin),
            checkMcpServers((await run("mcp", ["mcp", "list", "--json"])).stdout),
            checkPlugins((await run("plugins", ["plugin", "list"])).stdout)
        ];
        return {
            cliVersion: version.stdout.trim().split(/\r?\n/)[0] || bin.packageVersion,
            argv: ["copilot", ...this.args(ctx, PROMPT_PLACEHOLDER)],
            envVarNames: envVarNames(this.env(ctx)),
            checks,
            infraErrors
        };
    }

    async run(ctx: AgentRunContext): Promise<AgentRunResult> {
        const bin = await resolveCopilotBin();
        const server = ctx.mcpServer
            ? { type: "stdio", command: ctx.mcpServer.command, args: ctx.mcpServer.args, tools: ["*"] }
            : { type: "http", url: ctx.proxyUrl, tools: ["*"] };
        await writeFile(this.mcpConfigPath(ctx), JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: server } }, null, 2));
        const sessionId = randomUUID();
        const deadline = Date.now() + ctx.timeoutMs;
        const results: ProcResult[] = [];
        let message: string | null = ctx.task.prompt;
        let endedCleanly = false;
        let lastStopped = false;
        let timedOut = false;
        for (let n = 1; message !== null; n++) {
            let child: ChildProcess | null = null;
            let stopped = false;
            // A client that starts the server once per session would not have it while it has failed.
            const withServer = (await ctx.conversation?.spotfireServerAvailable?.()) ?? true;
            if (!withServer) {
                ctx.progress?.(`turn ${n}: without the spotfire server (it failed and was not restarted)`);
            }
            const turn = new CopilotTurn({
                quietMs: TURN_QUIET_MS,
                onOver: (why) => {
                    // The turn is over; stop the CLI alone (not the commands it started), unless it is exiting.
                    if (why === "quiet" && child?.pid !== undefined && child.exitCode === null) {
                        stopped = true;
                        try {
                            process.kill(child.pid);
                        } catch {
                            // Already gone.
                        }
                    }
                },
                onToolOutput: async (toolCallId, text) => {
                    const file = path.join(ctx.runDir, `copilot-output-${toolCallId.replace(/[^\w-]/g, "_")}.txt`);
                    await writeFile(file, text);
                    ctx.conversation?.onBackgroundOutput(file);
                },
                onEvent: (type, data) => {
                    if (type === "tool.execution_start" && typeof data.toolName === "string") {
                        ctx.progress?.(`turn ${n}: ${data.toolName}`);
                    }
                }
            });
            const result = await runProcess(bin.command, [...bin.prefixArgs, ...this.args(ctx, message, sessionId, withServer)], {
                cwd: ctx.workspaceDir,
                env: this.env(ctx, n),
                timeoutMs: Math.max(60_000, deadline - Date.now()),
                stdoutFile: path.join(ctx.runDir, `agent-stdout-${n}.jsonl`),
                stderrFile: path.join(ctx.runDir, `agent-stderr-${n}.log`),
                onStart: (c) => {
                    child = c;
                },
                onStdoutLine: (line) => turn.onLine(line)
            });
            turn.dispose();
            results.push(result);
            lastStopped = stopped;
            const completed = stopped || result.exitCode === 0;
            if (result.timedOut || result.spawnError || Date.now() >= deadline) {
                timedOut = result.timedOut || Date.now() >= deadline;
                break;
            }
            if (!ctx.conversation || turn.failed || !completed) {
                endedCleanly = completed && !turn.failed;
                break;
            }
            message = await ctx.conversation.onTurnEnd(turn.lastText, {
                // Each turn is a new process, which starts the MCP servers again; the conversation decides whether
                // the next one starts the spotfire server (spotfireServerAvailable).
                restartMcpServer: async () => {}
            });
            if (message === null) {
                endedCleanly = true;
            }
        }

        const transcriptPath = path.join(ctx.runDir, "agent-stdout.jsonl");
        const stdout = await this.concat(ctx, results.length, (n) => `agent-stdout-${n}.jsonl`);
        const stderr = await this.concat(ctx, results.length, (n) => `agent-stderr-${n}.log`);
        await writeFile(transcriptPath, stdout);
        await writeFile(path.join(ctx.runDir, "agent-stderr.log"), stderr);
        const otel = await this.concat(ctx, results.length, (n) => `otel-${n}.jsonl`);
        await writeFile(this.otelPath(ctx), otel);
        const agentsMdPath = path.join(ctx.workspaceDir, "AGENTS.md");
        const parsed = parseCopilotOtel(
            otel,
            ctx.workspaceDir,
            ctx.agent.model,
            (await exists(agentsMdPath)) ? await readFile(agentsMdPath, "utf8") : null
        );
        const last = results[results.length - 1]!;
        const infraErrors = copilotInfraErrors(stderr, stdout);
        if (last.spawnError) {
            infraErrors.push(`could not start copilot: ${last.spawnError}`);
        }
        return {
            adapter: this.name,
            // A turn the harness stopped after it was over finished, however the CLI then exited.
            exitCode: endedCleanly || (lastStopped && !timedOut) ? 0 : last.exitCode,
            timedOut,
            durationMs: results.reduce((s, r) => s + r.durationMs, 0),
            usage: parsed.usage,
            fileReads: parsed.fileReads,
            searches: parsed.searches,
            shellCommands: parsed.shellCommands,
            transcriptPath,
            isolationChecks: parsed.checks,
            infraErrors
        };
    }

    private async concat(ctx: AgentRunContext, turns: number, name: (n: number) => string): Promise<string> {
        let text = "";
        for (let n = 1; n <= turns; n++) {
            const file = path.join(ctx.runDir, name(n));
            if (await exists(file)) {
                const part = await readFile(file, "utf8");
                text += part && !part.endsWith("\n") ? part + "\n" : part;
            }
        }
        return text;
    }

    private mcpConfigPath(ctx: AgentRunContext): string {
        return path.join(ctx.runDir, "mcp.json");
    }

    private otelPath(ctx: AgentRunContext, turn?: number): string {
        return path.join(ctx.runDir, turn === undefined ? "otel.jsonl" : `otel-${turn}.jsonl`);
    }

    private args(ctx: AgentRunContext, prompt: string, sessionId?: string, withServer = true): string[] {
        const args = [
            "-p",
            prompt,
            `--model=${ctx.agent.model}`,
            "--output-format=json",
            "--no-ask-user",
            "--allow-all-tools",
            "--disable-builtin-mcps",
            `--additional-mcp-config=@${this.mcpConfigPath(ctx)}`,
            "--no-auto-update",
            "--no-experimental",
            // The installed launcher's own option parser doesn't know it.
            ...(process.env.MODS_EVAL_COPILOT_BIN ? [] : ["--sync-session=off"]),
            "--no-color",
            `--log-dir=${path.join(ctx.runDir, "copilot-logs")}`
        ];
        if (sessionId) {
            args.push(`--session-id=${sessionId}`);
        }
        if (!withServer) {
            args.push(`--disable-mcp-server=${MCP_SERVER_NAME}`);
        }
        if (ctx.agent.reasoningEffort) {
            args.push(`--reasoning-effort=${ctx.agent.reasoningEffort}`);
        }
        return args;
    }

    private env(ctx: AgentRunContext, turn?: number): NodeJS.ProcessEnv {
        return {
            ...ctx.sealed.env,
            // Without a token the CLI uses the account signed in with `copilot login`.
            ...(process.env.COPILOT_GITHUB_TOKEN ? { COPILOT_GITHUB_TOKEN: process.env.COPILOT_GITHUB_TOKEN } : {}),
            COPILOT_AUTO_UPDATE: "false",
            COPILOT_OTEL_FILE_EXPORTER_PATH: this.otelPath(ctx, turn),
            OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT: "true"
        };
    }
}

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/** Every object with a string `key` property, anywhere in `value`. */
function collect(value: unknown, key: string): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    const walk = (v: unknown) => {
        if (Array.isArray(v)) {
            v.forEach(walk);
        } else if (typeof v === "object" && v !== null) {
            const o = v as Record<string, unknown>;
            if (typeof o[key] === "string") {
                out.push(o);
            }
            Object.values(o).forEach(walk);
        }
    };
    walk(value);
    return out;
}

export function checkInstructions(stdout: string, workspaceDir: string): IsolationCheck {
    const data = parseJson(stdout);
    if (data === undefined) {
        return { name: "instruction sources", status: "unknown", detail: "could not parse `instruction list --json`" };
    }
    const outside = collect(data, "sourcePath")
        .map((e) => e.sourcePath as string)
        .filter((p) => !isInside(path.resolve(workspaceDir, p), workspaceDir));
    return {
        name: "instruction sources",
        status: outside.length === 0 ? "pass" : "fail",
        detail: outside.length === 0 ? "only workspace instruction files" : `outside the workspace: ${outside.join(", ")}`
    };
}

export function checkSkills(stdout: string, workspaceDir: string, bin: Pick<CliBin, "packageDir">): IsolationCheck {
    const data = parseJson(stdout);
    if (data === undefined) {
        return { name: "skills", status: "unknown", detail: "could not parse `skill list --json`" };
    }
    const foreign = collect(data, "name").filter((s) => {
        const p = typeof s.path === "string" ? path.resolve(workspaceDir, s.path) : null;
        if (p && (isInside(p, workspaceDir) || isInside(p, bin.packageDir))) {
            return false;
        }
        return !/^(builtin|bundled|built-in)$/i.test(String(s.source ?? ""));
    });
    return {
        name: "skills",
        status: foreign.length === 0 ? "pass" : "fail",
        detail:
            foreign.length === 0
                ? "only workspace and bundled skills"
                : `other skills: ${foreign.map((s) => `${s.name} (${s.path ?? s.source})`).join(", ")}`
    };
}

export function checkMcpServers(stdout: string): IsolationCheck {
    const data = parseJson(stdout);
    if (data === undefined) {
        return { name: "mcp servers", status: "unknown", detail: "could not parse `mcp list --json`" };
    }
    // Copilot CLI 1.0 prints `{ "mcpServers": { "<name>": {...} } }`.
    const servers = (data as { mcpServers?: unknown }).mcpServers;
    const names =
        typeof servers === "object" && servers !== null && !Array.isArray(servers)
            ? Object.keys(servers)
            : collect(data, "name").map((s) => s.name as string);
    const foreign = names.filter((n) => !BUILTIN_MCP_SERVERS.has(n) && n !== MCP_SERVER_NAME);
    return {
        name: "mcp servers",
        status: foreign.length === 0 ? "pass" : "fail",
        detail: foreign.length === 0 ? "no user MCP servers" : `other servers: ${[...new Set(foreign)].join(", ")}`
    };
}

export function checkPlugins(stdout: string): IsolationCheck {
    const text = stdout.trim();
    return text === "" || /no plugins/i.test(text)
        ? { name: "plugins", status: "pass", detail: "no plugins" }
        : { name: "plugins", status: "unknown", detail: `review plugin list output: ${text.slice(0, 300)}` };
}

interface Span {
    name: string;
    attributes: Record<string, unknown>;
}

function spans(text: string): Span[] {
    const out: Span[] = [];
    for (const line of text.split(/\r?\n/)) {
        const data = parseJson(line);
        if (data === undefined) {
            continue;
        }
        for (const o of collect(data, "name")) {
            if (o.attributes !== undefined) {
                out.push({ name: o.name as string, attributes: normalizeAttributes(o.attributes) });
            }
        }
    }
    return out;
}

/** OTLP JSON uses `[{ key, value: { stringValue } }]`; other exporters use a plain object. */
function normalizeAttributes(raw: unknown): Record<string, unknown> {
    if (!Array.isArray(raw)) {
        return typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    }
    const out: Record<string, unknown> = {};
    for (const a of raw) {
        const v = a?.value ?? {};
        out[a?.key] = v.stringValue ?? (v.intValue !== undefined ? Number(v.intValue) : undefined) ?? v.doubleValue ?? v.boolValue;
    }
    return out;
}

/** Parses the OpenTelemetry file export. Attribute names follow the Copilot CLI command reference. */
export function parseCopilotOtel(text: string, workspaceDir: string, pinnedModel: string, agentsMd: string | null) {
    const all = spans(text);
    const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : null);
    const sum = (a: number | null, b: number | null) => (b === null ? a : (a ?? 0) + b);

    const roots = all.filter(
        (s) => s.attributes["gen_ai.operation.name"] === "invoke_agent" && s.attributes["server.address"] !== undefined
    );
    // Each model request's own span: written even for a turn whose process was stopped, which never ends its
    // top-level span. Usage sums them when there are any.
    const chats = all.filter((s) => s.attributes["gen_ai.operation.name"] === "chat");
    const spansForUsage = chats.length > 0 ? chats : roots;
    let usage: AgentUsage | null = null;
    for (const r of spansForUsage) {
        const a = r.attributes;
        usage ??= {
            inputTokens: null,
            outputTokens: null,
            cacheReadTokens: null,
            cacheCreationTokens: null,
            costUsd: null,
            aiUnits: null,
            turns: null
        };
        usage.inputTokens = sum(usage.inputTokens, num(a["gen_ai.usage.input_tokens"]));
        usage.outputTokens = sum(usage.outputTokens, num(a["gen_ai.usage.output_tokens"]));
        usage.cacheReadTokens = sum(
            usage.cacheReadTokens,
            num(a["gen_ai.usage.cache_read.input_tokens"] ?? a["gen_ai.usage.cache_read_input_tokens"])
        );
        usage.cacheCreationTokens = sum(
            usage.cacheCreationTokens,
            num(a["gen_ai.usage.cache_creation.input_tokens"] ?? a["gen_ai.usage.cache_creation_input_tokens"])
        );
        const nano = num(a["github.copilot.nano_aiu"]);
        usage.aiUnits = sum(usage.aiUnits, nano === null ? null : nano / 1e9);
        usage.turns = chats.length > 0 ? chats.length : sum(usage.turns, num(a["github.copilot.turn_count"]));
    }

    const fileReads = new Set<string>();
    const searches: string[] = [];
    const shellCommands: string[] = [];
    for (const s of all.filter((x) => x.attributes["gen_ai.operation.name"] === "execute_tool")) {
        const tool = String(s.attributes["gen_ai.tool.name"] ?? "");
        const args = parseJson(String(s.attributes["gen_ai.tool.call.arguments"] ?? "")) as
            | Record<string, unknown>
            | undefined;
        const str = (k: string) => (typeof args?.[k] === "string" ? (args[k] as string) : null);
        if (tool === "view" && str("path")) {
            fileReads.add(workspaceRelative(str("path")!, workspaceDir));
        } else if (tool === "grep" || tool === "rg" || tool === "glob") {
            searches.push(`${tool} ${str("pattern") ?? ""} ${str("path") ?? ""}`.trim());
        } else if ((tool === "bash" || tool === "powershell") && str("command")) {
            shellCommands.push(str("command")!);
            for (const file of filesReadByShell(str("command")!, workspaceDir)) {
                fileReads.add(workspaceRelative(file, workspaceDir));
            }
        }
    }

    const checks: IsolationCheck[] = [];
    if (all.length === 0) {
        checks.push({ name: "telemetry", status: "unknown", detail: "no OpenTelemetry spans were written" });
    }
    const models = [
        ...new Set([...roots, ...chats].map((r) => r.attributes["gen_ai.request.model"]).filter((m) => m !== undefined))
    ];
    if (models.length > 0) {
        checks.push({
            name: "model",
            status: models.length === 1 && models[0] === pinnedModel ? "pass" : "fail",
            detail: `pinned ${pinnedModel}, session used ${models.join(", ")}`
        });
    }
    const instructions = all
        .map((s) => s.attributes["gen_ai.system_instructions"])
        .find((v): v is string => typeof v === "string");
    const marker = agentsMd
        ?.split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0);
    if (instructions === undefined || !marker) {
        checks.push({
            name: "AGENTS.md loaded",
            status: "unknown",
            detail: instructions === undefined ? "no gen_ai.system_instructions captured" : "workspace has no AGENTS.md"
        });
    } else {
        // Compare against the JSON-escaped form too: system instructions are recorded as JSON.
        const occurrences = Math.max(count(instructions, marker), count(instructions, JSON.stringify(marker).slice(1, -1)));
        checks.push({
            name: "AGENTS.md loaded",
            status: occurrences > 0 ? "pass" : "fail",
            detail: `first line of AGENTS.md found ${occurrences} time(s) in the system instructions`
        });
    }

    return {
        usage,
        fileReads: all.length > 0 ? [...fileReads].sort() : null,
        searches: all.length > 0 ? searches : null,
        shellCommands: all.length > 0 ? shellCommands : null,
        checks
    };
}

function count(haystack: string, needle: string): number {
    return needle ? haystack.split(needle).length - 1 : 0;
}
