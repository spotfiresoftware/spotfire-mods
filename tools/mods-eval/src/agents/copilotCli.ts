/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { exists, isInside, workspaceRelative } from "../fsUtil.js";
import { runProcess } from "../proc.js";
import { envVarNames } from "../sealedEnv.js";
import type { AgentRunResult, AgentUsage, IsolationCheck } from "../types.js";
import { resolveCliBin, type CliBin } from "./cliBin.js";
import { filesReadByShell } from "./shellReads.js";
import { MCP_SERVER_NAME, type AgentAdapter, type AgentRunContext, type PreflightResult } from "./types.js";

const PROMPT_PLACEHOLDER = "<task prompt>";
const BUILTIN_MCP_SERVERS = new Set(["github-mcp-server", "playwright", "fetch", "time", "computer-use"]);

/** GitHub Copilot CLI in prompt mode (`copilot -p`), with built-in MCP servers off and the proxy added. */
export class CopilotCliAdapter implements AgentAdapter {
    readonly name = "copilot-cli" as const;

    async preflight(ctx: AgentRunContext): Promise<PreflightResult> {
        const infraErrors: string[] = [];
        if (!process.env.COPILOT_GITHUB_TOKEN) {
            infraErrors.push(
                "COPILOT_GITHUB_TOKEN is not set; use a fine-grained token with the Copilot Requests permission"
            );
        }
        const bin = await resolveCliBin("@github/copilot", "copilot");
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
            cliVersion: version.stdout.trim() || bin.packageVersion,
            argv: ["copilot", ...this.args(ctx, PROMPT_PLACEHOLDER)],
            envVarNames: envVarNames(this.env(ctx)),
            checks,
            infraErrors
        };
    }

    async run(ctx: AgentRunContext): Promise<AgentRunResult> {
        const bin = await resolveCliBin("@github/copilot", "copilot");
        await writeFile(
            this.mcpConfigPath(ctx),
            JSON.stringify(
                { mcpServers: { [MCP_SERVER_NAME]: { type: "http", url: ctx.proxyUrl, tools: ["*"] } } },
                null,
                2
            )
        );
        const transcriptPath = path.join(ctx.runDir, "agent-stdout.jsonl");
        const result = await runProcess(bin.command, [...bin.prefixArgs, ...this.args(ctx, ctx.task.prompt)], {
            cwd: ctx.workspaceDir,
            env: this.env(ctx),
            timeoutMs: ctx.timeoutMs,
            stdoutFile: transcriptPath,
            stderrFile: path.join(ctx.runDir, "agent-stderr.log")
        });
        const otelPath = this.otelPath(ctx);
        const agentsMdPath = path.join(ctx.workspaceDir, "AGENTS.md");
        const parsed = parseCopilotOtel(
            (await exists(otelPath)) ? await readFile(otelPath, "utf8") : "",
            ctx.workspaceDir,
            ctx.agent.model,
            (await exists(agentsMdPath)) ? await readFile(agentsMdPath, "utf8") : null
        );
        return {
            adapter: this.name,
            exitCode: result.exitCode,
            timedOut: result.timedOut,
            durationMs: result.durationMs,
            usage: parsed.usage,
            fileReads: parsed.fileReads,
            searches: parsed.searches,
            shellCommands: parsed.shellCommands,
            transcriptPath,
            isolationChecks: parsed.checks,
            infraErrors: result.spawnError ? [`could not start copilot: ${result.spawnError}`] : []
        };
    }

    private mcpConfigPath(ctx: AgentRunContext): string {
        return path.join(ctx.runDir, "mcp.json");
    }

    private otelPath(ctx: AgentRunContext): string {
        return path.join(ctx.runDir, "otel.jsonl");
    }

    private args(ctx: AgentRunContext, prompt: string): string[] {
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
            "--sync-session=off",
            "--no-color",
            `--log-dir=${path.join(ctx.runDir, "copilot-logs")}`,
            `--share=${path.join(ctx.runDir, "session.md")}`
        ];
        if (ctx.agent.reasoningEffort) {
            args.push(`--reasoning-effort=${ctx.agent.reasoningEffort}`);
        }
        return args;
    }

    private env(ctx: AgentRunContext): NodeJS.ProcessEnv {
        return {
            ...ctx.sealed.env,
            COPILOT_GITHUB_TOKEN: process.env.COPILOT_GITHUB_TOKEN,
            COPILOT_AUTO_UPDATE: "false",
            COPILOT_OTEL_FILE_EXPORTER_PATH: this.otelPath(ctx),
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
    let usage: AgentUsage | null = null;
    for (const r of roots) {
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
        usage.cacheReadTokens = sum(usage.cacheReadTokens, num(a["gen_ai.usage.cache_read.input_tokens"]));
        usage.cacheCreationTokens = sum(usage.cacheCreationTokens, num(a["gen_ai.usage.cache_creation.input_tokens"]));
        const nano = num(a["github.copilot.nano_aiu"]);
        usage.aiUnits = sum(usage.aiUnits, nano === null ? null : nano / 1e9);
        usage.turns = sum(usage.turns, num(a["github.copilot.turn_count"]));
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
    const models = [...new Set(roots.map((r) => r.attributes["gen_ai.request.model"]).filter((m) => m !== undefined))];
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
