/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { workspaceRelative } from "../fsUtil.js";
import { killTree, runProcess } from "../proc.js";
import { backgroundOutputFiles } from "../relay.js";
import { envVarNames } from "../sealedEnv.js";
import type { AgentRunResult, AgentSessionInfo, AgentUsage, IsolationCheck, ModelUsage } from "../types.js";
import { resolveCliBin } from "./cliBin.js";
import { filesReadByShell } from "./shellReads.js";
import {
    MCP_SERVER_NAME,
    type AgentAdapter,
    type AgentRunContext,
    type Conversation,
    type PreflightResult
} from "./types.js";

const PROMPT_PLACEHOLDER = "<task prompt>";

export interface ClaudeLogin {
    mode: "api-key" | "vertex" | "gateway";
    /** Variables the agent gets for this login; read from the harness's own environment, never from Claude settings. */
    env: Record<string, string>;
    /** What the init event reports as `apiKeySource` for this login. */
    expectedKeySource: string;
    /** Claude Code settings this login needs (`apiKeyHelper`), merged into the run's `--settings`. */
    settings?: Record<string, unknown>;
    problems: string[];
}

/** The wrapper Claude Code runs as its `apiKeyHelper`: the gateway's token helper, against the user's real home. */
export const KEY_HELPER_SCRIPT = fileURLToPath(new URL("../../../scripts/api-key-helper.mjs", import.meta.url));

/**
 * An AI gateway (Portkey) when ANTHROPIC_BASE_URL and MODS_EVAL_API_KEY_HELPER are set; Google Vertex AI when
 * CLAUDE_CODE_USE_VERTEX is set; otherwise an Anthropic API key.
 */
export function claudeLogin(source: NodeJS.ProcessEnv = process.env): ClaudeLogin {
    if (source.ANTHROPIC_BASE_URL && source.MODS_EVAL_API_KEY_HELPER) {
        return gatewayLogin(source);
    }
    if (!["1", "true"].includes((source.CLAUDE_CODE_USE_VERTEX ?? "").toLowerCase())) {
        return {
            mode: "api-key",
            env: source.ANTHROPIC_API_KEY ? { ANTHROPIC_API_KEY: source.ANTHROPIC_API_KEY } : {},
            expectedKeySource: "ANTHROPIC_API_KEY",
            problems: source.ANTHROPIC_API_KEY
                ? []
                : ["set ANTHROPIC_API_KEY, or CLAUDE_CODE_USE_VERTEX=1 with the Vertex AI variables, to log in"]
        };
    }
    const env: Record<string, string> = {
        CLAUDE_CODE_USE_VERTEX: "1",
        // A pinned model must not be swapped for another when Vertex refuses it.
        CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK: "1",
        CLAUDE_CODE_SKIP_MODEL_ACCESS_MEMORY: "1"
    };
    const problems: string[] = [];
    for (const name of ["ANTHROPIC_VERTEX_PROJECT_ID", "CLOUD_ML_REGION", "GOOGLE_APPLICATION_CREDENTIALS"]) {
        if (source[name]) {
            env[name] = source[name]!;
        } else {
            problems.push(`${name} is not set (required with CLAUDE_CODE_USE_VERTEX)`);
        }
    }
    for (const [name, value] of Object.entries(source)) {
        if (value && (name === "ANTHROPIC_VERTEX_BASE_URL" || name.startsWith("VERTEX_REGION_CLAUDE_"))) {
            env[name] = value;
        }
    }
    const credentials = source.GOOGLE_APPLICATION_CREDENTIALS;
    if (credentials && !existsSync(credentials)) {
        problems.push(`GOOGLE_APPLICATION_CREDENTIALS points to a missing file: ${credentials}`);
    }
    if (!credentials) {
        // The sealed home hides gcloud's default location, so the file must be named explicitly.
        const adc =
            process.platform === "win32"
                ? path.join(source.APPDATA ?? "", "gcloud", "application_default_credentials.json")
                : path.join(os.homedir(), ".config", "gcloud", "application_default_credentials.json");
        if (existsSync(adc)) {
            problems.push(`gcloud credentials exist at ${adc}; set GOOGLE_APPLICATION_CREDENTIALS to that path`);
        }
    }
    return { mode: "vertex", env, expectedKeySource: "none", problems };
}

/**
 * Claude Code through an AI gateway that takes the Anthropic Messages API (ANTHROPIC_BASE_URL), with a short-lived
 * token from a helper (MODS_EVAL_API_KEY_HELPER, the `apiKeyHelper` command of the user's settings, e.g.
 * `csg-auth.exe token`). The helper keeps its sign-in in the user's home, which the sealed environment hides, so
 * Claude Code runs it through a wrapper that gives it the real home folders back.
 */
function gatewayLogin(source: NodeJS.ProcessEnv): ClaudeLogin {
    const env: Record<string, string> = {
        ANTHROPIC_BASE_URL: source.ANTHROPIC_BASE_URL!,
        CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK: "1",
        CLAUDE_CODE_SKIP_MODEL_ACCESS_MEMORY: "1",
        MODS_EVAL_API_KEY_HELPER: source.MODS_EVAL_API_KEY_HELPER!,
        MODS_EVAL_API_KEY_HELPER_ENV: JSON.stringify({
            HOME: source.HOME ?? os.homedir(),
            USERPROFILE: source.USERPROFILE ?? os.homedir(),
            ...(source.APPDATA ? { APPDATA: source.APPDATA } : {}),
            ...(source.LOCALAPPDATA ? { LOCALAPPDATA: source.LOCALAPPDATA } : {})
        })
    };
    for (const name of ["ANTHROPIC_CUSTOM_HEADERS", "CLAUDE_CODE_API_KEY_HELPER_TTL_MS"]) {
        if (source[name]) {
            env[name] = source[name]!;
        }
    }
    const problems: string[] = [];
    if (!env.ANTHROPIC_CUSTOM_HEADERS) {
        problems.push("ANTHROPIC_CUSTOM_HEADERS is not set (the gateway's routing header, e.g. x-portkey-config: <BU config>)");
    }
    for (const name of ["CLAUDE_CODE_USE_VERTEX", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) {
        if (source[name]) {
            problems.push(`${name} is set; it would override the gateway login`);
        }
    }
    const node = process.execPath.replaceAll("\\", "/");
    return {
        mode: "gateway",
        env,
        expectedKeySource: "apiKeyHelper",
        settings: { apiKeyHelper: `"${node}" "${KEY_HELPER_SCRIPT.replaceAll("\\", "/")}"` },
        problems
    };
}

/**
 * The `--settings` for a Claude Code run: the login's settings merged over `settingsFile` (if any), written to
 * `dir/claude-login-settings.json`; or `settingsFile` itself when the login needs none.
 */
export async function claudeSettingsFile(login: ClaudeLogin, settingsFile: string | undefined, dir: string): Promise<string | undefined> {
    if (!login.settings) {
        return settingsFile;
    }
    const base = settingsFile ? (JSON.parse(await readFile(settingsFile, "utf8")) as Record<string, unknown>) : {};
    const file = path.join(dir, "claude-login-settings.json");
    await writeFile(file, JSON.stringify({ ...base, ...login.settings }, null, 2));
    return file;
}

/** Claude Code in print mode (`claude -p`), with project settings only and the proxy as its only MCP server. */
export class ClaudeCodeAdapter implements AgentAdapter {
    readonly name = "claude-code" as const;
    readonly supportsConversation = true;

    async preflight(ctx: AgentRunContext): Promise<PreflightResult> {
        const infraErrors = claudeLogin().problems.map((p) => `Claude Code login: ${p}`);
        const bin = await resolveCliBin("@anthropic-ai/claude-code", "claude");
        const version = await runProcess(bin.command, [...bin.prefixArgs, "--version"], {
            cwd: ctx.workspaceDir,
            env: this.env(ctx),
            timeoutMs: 60_000
        });
        await writeFile(path.join(ctx.runDir, "preflight-claude-version.txt"), version.stdout + version.stderr);
        if (version.exitCode !== 0) {
            infraErrors.push(`claude --version failed: ${version.spawnError ?? version.stderr.trim()}`);
        }
        return {
            cliVersion: version.stdout.trim() || bin.packageVersion,
            argv: ["claude", ...this.args(ctx, PROMPT_PLACEHOLDER, await claudeSettingsFile(claudeLogin(), ctx.agent.settingsFile, ctx.runDir))],
            envVarNames: envVarNames(this.env(ctx)),
            checks: [],
            infraErrors
        };
    }

    async run(ctx: AgentRunContext): Promise<AgentRunResult> {
        const bin = await resolveCliBin("@anthropic-ai/claude-code", "claude");
        const server = ctx.mcpServer
            ? { type: "stdio", command: ctx.mcpServer.command, args: ctx.mcpServer.args }
            : { type: "http", url: ctx.proxyUrl };
        await writeFile(this.mcpConfigPath(ctx), JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: server } }, null, 2));
        const transcriptPath = path.join(ctx.runDir, "agent-stdout.jsonl");
        const stderrPath = path.join(ctx.runDir, "agent-stderr.log");
        const describe = (line: string) =>
            ctx.progress ? describeClaudeEvent(line, ctx.workspaceDir).forEach((m) => ctx.progress!(m)) : undefined;
        let driver: ClaudeConversation | null = null;
        // Set when the harness stopped Claude Code after the conversation ended: the exit code is then the kill's.
        let stoppedAfterEnd = false;
        const result = await runProcess(bin.command, [...bin.prefixArgs, ...this.args(ctx, ctx.task.prompt, await claudeSettingsFile(claudeLogin(), ctx.agent.settingsFile, ctx.runDir))], {
            cwd: ctx.workspaceDir,
            env: this.env(ctx),
            timeoutMs: ctx.timeoutMs,
            stdoutFile: transcriptPath,
            stderrFile: stderrPath,
            keepStdinOpen: ctx.conversation !== undefined,
            onStart: ctx.conversation
                ? (child) => {
                      driver = new ClaudeConversation(
                          ctx.conversation!,
                          (message) => child.stdin?.write(JSON.stringify(message) + "\n"),
                          () => {
                              child.stdin?.end();
                              // Background commands (the agent's dev server) can keep Claude Code from exiting.
                              setTimeout(() => {
                                  stoppedAfterEnd = child.exitCode === null;
                                  killTree(child);
                              }, END_GRACE_MS).unref();
                          }
                      );
                      driver.start(ctx.task.prompt);
                  }
                : undefined,
            onStdoutLine: (line) => {
                describe(line);
                driver?.onLine(line);
            }
        });
        const parsed = parseClaudeStream(
            await readFile(transcriptPath, "utf8"),
            ctx.workspaceDir,
            ctx.agent.model,
            claudeLogin().expectedKeySource,
            ctx.mcpServer != null
        );
        const infraErrors = result.spawnError ? [`could not start claude: ${result.spawnError}`] : [];
        if (parsed.apiError) {
            infraErrors.push(`Claude Code could not use the model: ${parsed.apiError}`);
        }
        for (const m of (await readFile(stderrPath, "utf8")).matchAll(/MCP server blocked by enterprise policy: (\S+)/g)) {
            infraErrors.push(
                `managed settings block the MCP server "${m[1]}"; it must be allowed in allowedMcpServers ` +
                    `(name "${MCP_SERVER_NAME}", url ${ctx.proxyUrl}) by whoever manages Claude Code on this machine`
            );
        }
        return {
            adapter: this.name,
            // A conversation that ended without an error finished the task, however Claude Code then exited.
            exitCode: stoppedAfterEnd && (driver as ClaudeConversation | null)?.endedCleanly ? 0 : result.exitCode,
            timedOut: result.timedOut,
            durationMs: result.durationMs,
            usage: parsed.usage,
            fileReads: parsed.fileReads,
            apiNameErrors: parsed.apiNameErrors,
            searches: parsed.searches,
            shellCommands: parsed.shellCommands,
            transcriptPath,
            session: parsed.session,
            isolationChecks: parsed.checks,
            infraErrors
        };
    }

    private mcpConfigPath(ctx: AgentRunContext): string {
        return path.join(ctx.runDir, "mcp.json");
    }

    private args(ctx: AgentRunContext, prompt: string, settingsFile: string | undefined): string[] {
        const args = [
            "-p",
            // In a conversation the prompt is the first message on stdin.
            ...(ctx.conversation ? ["--input-format", "stream-json"] : [prompt]),
            "--output-format",
            "stream-json",
            "--verbose",
            "--model",
            ctx.agent.model,
            "--setting-sources",
            "project",
            "--strict-mcp-config",
            "--mcp-config",
            this.mcpConfigPath(ctx),
            "--permission-mode",
            ctx.agent.permissionMode ?? "bypassPermissions",
            // Subagents' messages carry parent_tool_use_id, so their reads and context are attributed to them.
            "--forward-subagent-text"
        ];
        if (ctx.agent.reasoningEffort) {
            args.push("--effort", ctx.agent.reasoningEffort);
        }
        if (ctx.agent.disallowedTools && ctx.agent.disallowedTools.length > 0) {
            args.push("--disallowedTools", ctx.agent.disallowedTools.join(","));
        }
        if (settingsFile) {
            args.push("--settings", settingsFile);
        }
        return args;
    }

    private env(ctx: AgentRunContext): NodeJS.ProcessEnv {
        return {
            ...ctx.sealed.env,
            ...claudeLogin().env,
            CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
            DISABLE_AUTOUPDATER: "1",
            // No background tasks: a subagent then runs in the foreground and returns its report in the same turn
            // (in the background, Claude Code ran it while the agent ended its turn to wait, and the session ended
            // without it), and Bash has no run_in_background, so a dev server the agent starts can't hold the
            // session open. Leftover processes are killed with the workspace. In a conversation the agent runs
            // `npm run dev` in the background, as a user's agent does, and the session stays open across turns.
            ...(ctx.conversation ? {} : { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" }),
            // Should a background task remain anyway, stop it 30 s after the last turn instead of waiting minutes.
            CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: "30000"
        };
    }
}

/** How long Claude Code may take to exit after its last turn before it is stopped. */
const END_GRACE_MS = 60_000;

/**
 * Drives a Claude Code session in `--input-format stream-json`: sends the prompt, and when a turn ends, asks the
 * conversation for the user's answer to the agent's last message and sends it, until there is none. Background
 * commands' output files and the agent's last message are read from the stream.
 */
export class ClaudeConversation {
    private lastText = "";
    private ended = false;
    /** The conversation ended because the user had nothing more to say, not on an error turn. */
    endedCleanly = false;
    private readonly pendingControls = new Map<string, () => void>();
    private nextControl = 1;

    constructor(
        private readonly conversation: Conversation,
        private readonly write: (message: unknown) => void,
        private readonly end: () => void
    ) {}

    start(prompt: string): void {
        this.say(prompt);
    }

    onLine(line: string): void {
        let event: Record<string, unknown>;
        try {
            event = JSON.parse(line);
        } catch {
            return;
        }
        const main = event.parent_tool_use_id === null || event.parent_tool_use_id === undefined;
        const content = (event.message as { content?: unknown } | undefined)?.content;
        if (event.type === "assistant" && main) {
            const text = (Array.isArray(content) ? content : [])
                .filter((b) => b?.type === "text" && typeof b.text === "string")
                .map((b) => b.text as string)
                .join("\n");
            if (text.trim()) {
                this.lastText = text;
            }
        } else if (event.type === "user") {
            for (const block of Array.isArray(content) ? content : []) {
                if (block?.type === "tool_result") {
                    backgroundOutputFiles(toolResultText(block)).forEach((f) => this.conversation.onBackgroundOutput(f));
                }
            }
        } else if (event.type === "control_response") {
            const id = String((event.response as { request_id?: unknown } | undefined)?.request_id ?? "");
            this.pendingControls.get(id)?.();
            this.pendingControls.delete(id);
        } else if (event.type === "result") {
            void this.turnEnded(event.is_error === true);
        }
    }

    private say(text: string): void {
        this.write({ type: "user", message: { role: "user", content: [{ type: "text", text }] } });
    }

    private control(request: Record<string, unknown>, timeoutMs = 60_000): Promise<void> {
        const id = `mods-eval-${this.nextControl++}`;
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.pendingControls.delete(id);
                resolve();
            }, timeoutMs);
            this.pendingControls.set(id, () => {
                clearTimeout(timer);
                resolve();
            });
            this.write({ type: "control_request", request_id: id, request });
        });
    }

    private async turnEnded(failed: boolean): Promise<void> {
        if (this.ended) {
            return;
        }
        const message = this.lastText;
        this.lastText = "";
        const reply = failed
            ? null
            : await this.conversation.onTurnEnd(message, {
                  restartMcpServer: () => this.control({ subtype: "mcp_reconnect", serverName: MCP_SERVER_NAME })
              });
        if (reply === null) {
            this.ended = true;
            this.endedCleanly = !failed;
            this.end();
        } else {
            this.say(reply);
        }
    }
}

export interface ParsedTranscript {
    usage: AgentUsage | null;
    fileReads: string[];
    searches: string[];
    shellCommands: string[];
    checks: IsolationCheck[];
    /** Set when the session ended on a model API error (login, quota, availability): not the agent's doing. */
    apiError: string | null;
    /** Distinct "no such member" compiler errors in the agent's tool results. */
    apiNameErrors: number;
    session: AgentSessionInfo | null;
}

/** Compiler errors that mean a name does not exist: a member, an export, or a namespace member. */
const API_NAME_ERROR = /error TS(?:2339|2551|2305|2724|2694|2614): [^\r\n]+/g;

/** Distinct API-name compiler errors in a text, e.g. the output of `tsc` in a tool result. */
export function apiNameErrorsIn(text: string): string[] {
    return [...new Set([...text.matchAll(API_NAME_ERROR)].map((m) => m[0].trim()))];
}

/** The text of a tool_result block: a string, or a list of text parts. */
function toolResultText(block: { content?: unknown }): string {
    if (typeof block.content === "string") {
        return block.content;
    }
    return Array.isArray(block.content)
        ? block.content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n")
        : "";
}

/** Progress lines for one stream-json event: the session start, each tool call, and the result. */
export function describeClaudeEvent(line: string, workspaceDir: string): string[] {
    let event: Record<string, unknown>;
    try {
        event = JSON.parse(line);
    } catch {
        return [];
    }
    const short = (s: string) => {
        const one = s.replace(/\s+/g, " ").trim();
        return one.length > 120 ? `${one.slice(0, 117)}...` : one;
    };
    if (event.type === "system" && event.subtype === "init") {
        return [`agent session started, model ${String(event.model)}`];
    }
    if (event.type === "result") {
        const cost = typeof event.total_cost_usd === "number" ? `, $${event.total_cost_usd.toFixed(2)}` : "";
        const error = event.is_error === true ? `error: ${short(String(event.result ?? ""))}` : "done";
        return [`agent ${error} (${String(event.num_turns ?? "?")} turns${cost})`];
    }
    if (event.type !== "assistant") {
        return [];
    }
    const content = (event.message as { content?: unknown })?.content;
    return (Array.isArray(content) ? content : [])
        .filter((block) => block?.type === "tool_use")
        .map((block) => {
            const input = (block.input ?? {}) as Record<string, unknown>;
            const key = ["file_path", "path", "command", "pattern", "url"].find((k) => typeof input[k] === "string");
            let detail = key ? (input[key] as string) : "";
            if (key === "file_path" || key === "path") {
                detail = workspaceRelative(detail, workspaceDir);
            }
            return `agent ${String(block.name)}${detail ? ` ${short(detail)}` : ""}`;
        });
}

/** Parses `--output-format stream-json` output. Field names follow Claude Code 2.1 and are checked, not assumed. */
export function parseClaudeStream(
    text: string,
    workspaceDir: string,
    pinnedModel: string,
    expectedKeySource = "ANTHROPIC_API_KEY",
    /** The agent's spotfire server is the project's, which fails at startup until the agent starts the relay. */
    projectServer = false
): ParsedTranscript {
    const fileReads = new Set<string>();
    const searches: string[] = [];
    const shellCommands: string[] = [];
    const nameErrors = new Set<string>();
    let init: Record<string, unknown> | null = null;
    let result: Record<string, unknown> | null = null;
    const results: Record<string, unknown>[] = [];

    for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) {
            continue;
        }
        let event: Record<string, unknown>;
        try {
            event = JSON.parse(line);
        } catch {
            continue;
        }
        if (event.type === "system" && event.subtype === "init") {
            init = event;
        } else if (event.type === "result") {
            result = event;
            results.push(event);
        } else if (event.type === "user") {
            const content = (event.message as { content?: unknown })?.content;
            for (const block of Array.isArray(content) ? content : []) {
                if (block?.type === "tool_result") {
                    apiNameErrorsIn(toolResultText(block)).forEach((e) => nameErrors.add(e));
                }
            }
        } else if (event.type === "assistant") {
            const content = (event.message as { content?: unknown })?.content;
            for (const block of Array.isArray(content) ? content : []) {
                if (block?.type !== "tool_use") {
                    continue;
                }
                const input = (block.input ?? {}) as Record<string, unknown>;
                const str = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : null);
                if (block.name === "Read" && str("file_path")) {
                    fileReads.add(workspaceRelative(str("file_path")!, workspaceDir));
                } else if (block.name === "Grep" || block.name === "Glob") {
                    searches.push(
                        `${block.name} ${str("pattern") ?? ""} ${str("path") ? workspaceRelative(str("path")!, workspaceDir) : ""}`.trim()
                    );
                } else if (block.name === "Bash" && str("command")) {
                    shellCommands.push(str("command")!);
                    for (const file of filesReadByShell(str("command")!, workspaceDir)) {
                        fileReads.add(workspaceRelative(file, workspaceDir));
                    }
                }
            }
        }
    }
    return {
        usage: result ? sessionUsage(results) : null,
        fileReads: [...fileReads].sort(),
        searches,
        shellCommands,
        checks: claudeIsolationChecks(init, pinnedModel, expectedKeySource, projectServer),
        apiNameErrors: nameErrors.size,
        session: init ? sessionInfo(init) : null,
        apiError:
            result?.is_error === true && (result.terminal_reason === "api_error" || result.api_error_status != null)
                ? `${String(result.result ?? "API error")}${
                      result.api_error_status != null ? ` (HTTP ${String(result.api_error_status)})` : ""
                  }`
                : null
    };
}

/**
 * A session can have several result events: a background task that finishes after the agent's reply starts another
 * turn. Cost and per-model usage are cumulative over the session, so they come from the last event; token usage and
 * turns are per turn, so they are added up.
 */
function sessionUsage(results: Record<string, unknown>[]): AgentUsage {
    const last = claudeUsage(results[results.length - 1]!);
    if (results.length === 1) {
        return last;
    }
    const all = results.map(claudeUsage);
    const sum = (k: "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheCreationTokens" | "turns") =>
        all.some((u) => u[k] !== null) ? all.reduce((a, u) => a + (u[k] ?? 0), 0) : null;
    return {
        ...last,
        inputTokens: sum("inputTokens"),
        outputTokens: sum("outputTokens"),
        cacheReadTokens: sum("cacheReadTokens"),
        cacheCreationTokens: sum("cacheCreationTokens"),
        turns: sum("turns"),
        subagentsSpawned: all.some((u) => u.subagentsSpawned != null)
            ? Math.max(...all.map((u) => u.subagentsSpawned ?? 0))
            : null
    };
}

function claudeUsage(result: Record<string, unknown>): AgentUsage {
    const usage = (result.usage ?? {}) as Record<string, unknown>;
    const num = (o: Record<string, unknown>, k: string) => (typeof o[k] === "number" ? (o[k] as number) : null);
    let models: Record<string, ModelUsage> | null = null;
    if (result.modelUsage && typeof result.modelUsage === "object") {
        models = {};
        for (const [model, raw] of Object.entries(result.modelUsage as Record<string, Record<string, unknown>>)) {
            models[model] = {
                inputTokens: num(raw, "inputTokens") ?? 0,
                outputTokens: num(raw, "outputTokens") ?? 0,
                cacheReadTokens: num(raw, "cacheReadInputTokens") ?? 0,
                cacheCreationTokens: num(raw, "cacheCreationInputTokens") ?? 0,
                thinkingTokens: num(raw, "thinkingTokens") ?? 0,
                costUsd: num(raw, "costUSD") ?? 0
            };
        }
    }
    const details = (usage.output_tokens_details ?? {}) as Record<string, unknown>;
    const stats = (result.subagent_stats ?? null) as Record<string, unknown> | null;
    const byType = stats && stats.by_type && typeof stats.by_type === "object" ? (stats.by_type as Record<string, unknown>) : null;
    return {
        inputTokens: num(usage, "input_tokens"),
        outputTokens: num(usage, "output_tokens"),
        cacheReadTokens: num(usage, "cache_read_input_tokens"),
        cacheCreationTokens: num(usage, "cache_creation_input_tokens"),
        costUsd: num(result, "total_cost_usd"),
        aiUnits: null,
        turns: num(result, "num_turns"),
        models,
        thinkingTokens: models
            ? Object.values(models).reduce((a, m) => a + m.thinkingTokens, 0)
            : num(details, "thinking_tokens"),
        subagentsSpawned: stats ? num(stats, "spawned") : null,
        subagentsByType: byType
            ? Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, subagentCount(v)]))
            : null
    };
}

/** `subagent_stats.by_type` values: a count, or an object with one. */
function subagentCount(v: unknown): number {
    if (typeof v === "number") {
        return v;
    }
    if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        for (const k of ["spawned", "count", "started", "completed"]) {
            if (typeof o[k] === "number") {
                return o[k] as number;
            }
        }
    }
    return 0;
}

function sessionInfo(init: Record<string, unknown>): AgentSessionInfo {
    const names = (v: unknown) =>
        (Array.isArray(v) ? v : []).map((x) => (typeof x === "string" ? x : String((x as { name?: unknown })?.name ?? JSON.stringify(x))));
    return {
        model: typeof init.model === "string" ? init.model : null,
        agents: names(init.agents),
        skills: names(init.skills),
        tools: names(init.tools)
    };
}

function claudeIsolationChecks(
    init: Record<string, unknown> | null,
    pinnedModel: string,
    expectedKeySource: string,
    projectServer: boolean
): IsolationCheck[] {
    if (!init) {
        return [{ name: "claude init event", status: "unknown", detail: "no system/init event in the transcript" }];
    }
    const checks: IsolationCheck[] = [];

    const model = init.model;
    checks.push(
        typeof model !== "string"
            ? { name: "model", status: "unknown", detail: "init event has no model field" }
            : {
                  name: "model",
                  status: model === pinnedModel ? "pass" : "fail",
                  detail: `pinned ${pinnedModel}, session used ${model}`
              }
    );

    const servers = init.mcp_servers;
    if (!Array.isArray(servers)) {
        checks.push({ name: "mcp servers", status: "unknown", detail: "init event has no mcp_servers field" });
    } else {
        const names = servers.map((s) => String((s as { name?: unknown }).name));
        const spotfire = servers.find((s) => (s as { name?: unknown }).name === MCP_SERVER_NAME) as
            | { status?: unknown }
            | undefined;
        const onlySpotfire = names.length === 1 && names[0] === MCP_SERVER_NAME;
        const started =
            spotfire?.status === "connected" || (projectServer && (spotfire?.status === "failed" || spotfire?.status === "pending"));
        checks.push({
            name: "mcp servers",
            status: onlySpotfire && started ? "pass" : "fail",
            detail: spotfire
                ? `servers: ${JSON.stringify(servers)}`
                : `"${MCP_SERVER_NAME}" was not loaded; servers: ${JSON.stringify(servers)}`
        });
    }

    const plugins = init.plugins;
    if (!Array.isArray(plugins)) {
        checks.push({ name: "plugins", status: "unknown", detail: "init event has no plugins field" });
    } else {
        const nonBuiltin = plugins
            // Claude Code 2.1 lists built-ins as { name, path: "builtin", source: "<name>@builtin" }.
            .filter((p) => {
                const o = (p ?? {}) as { path?: unknown; source?: unknown };
                return o.path !== "builtin" && !String(o.source ?? "").endsWith("@builtin");
            })
            .map((p) => String((p as { name?: unknown }).name ?? JSON.stringify(p)));
        checks.push({
            name: "plugins",
            status: nonBuiltin.length === 0 ? "pass" : "fail",
            detail: nonBuiltin.length === 0 ? "only built-in plugins" : `non-built-in plugins: ${nonBuiltin.join(", ")}`
        });
    }

    const keySource = init.apiKeySource;
    checks.push(
        typeof keySource !== "string"
            ? { name: "api key source", status: "unknown", detail: "init event has no apiKeySource field" }
            : {
                  name: "api key source",
                  // "none" under Vertex AI: no Anthropic key or claude.ai login from anywhere.
                  status: keySource === expectedKeySource ? "pass" : "fail",
                  detail: `apiKeySource: ${keySource}, expected ${expectedKeySource}`
              }
    );
    return checks;
}
