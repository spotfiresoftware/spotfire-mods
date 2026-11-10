/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// How large the agent's context grew, request by request, and how much of it was knowledge. Read from the
// Claude Code transcript (`agent-stdout.jsonl`) when the report is written, so it also covers runs made before it.
import path from "node:path";
import { workspaceRelative } from "./fsUtil.js";
import { filesReadByShell } from "./agents/shellReads.js";
import { isKnowledgePath } from "./workspace.js";

/**
 * The prompt size above which Claude Code prices a whole request of Haiku 5.5 at its long-prompt rates (five times
 * the base rates; its built-in price table, `long_prompt.above_prompt_tokens`). Other models have no such step.
 */
export const LONG_PROMPT_TOKENS = 100_000;

/** One model request: what it sent and how much of that was knowledge the agent had read so far. */
export interface ContextRequest {
    /** 1-based, in the order of the transcript. */
    index: number;
    /** `main`, or the subagent that made the request: its type and the id of the tool call that started it. */
    agent: string;
    model: string | null;
    /** Prompt tokens of the request: input + cache read + cache write, as the API reported them. */
    contextTokens: number;
    inputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    /** Estimated tokens of knowledge tool results that were in this request's context. */
    knowledgeTokensInContext: number;
    /** The tools the model called in its reply. */
    tools: string[];
}

/** A tool result that put knowledge into the context, attributed to one file or folder. */
export interface KnowledgeContextRead {
    /** Workspace-relative POSIX path of the knowledge file or folder. */
    target: string;
    /** The session whose context the result went into; see ContextRequest.agent. */
    agent: string;
    tool: string;
    /** The request whose reply called the tool; the result is in the context from the next request on. */
    requestIndex: number;
    /** Estimated tokens of the result (characters / 4), shared evenly when one call read several targets. */
    tokens: number;
    /** Only part of the target: a line range, head/tail, a search, a listing. */
    partial: boolean;
}

export interface ContextUsage {
    requests: ContextRequest[];
    reads: KnowledgeContextRead[];
    /** Tool calls that read or searched the API declarations (`@spotfire/mods-api`'s `.d.ts` files). */
    apiLookups: ApiLookup[];
}

/** A tool call that read or searched the API declarations: what the docs left the agent to look up. */
export interface ApiLookup {
    agent: string;
    /** The request whose reply made the call. */
    requestIndex: number;
    tool: string;
    /** The declaration file, workspace-relative, e.g. `node_modules/@spotfire/mods-api/action-mods/api.d.ts`. */
    target: string;
    /** What was looked up: the search patterns and line ranges, e.g. `class DataValueCursor; lines 255-270`. */
    query: string;
    /** For a shell command, the command; empty for the other tools. */
    command: string;
    partial: boolean;
    /** Estimated tokens of the result (characters / 4). */
    tokens: number;
}

/** The declaration files of the mods API; agents reach them as `node_modules/@spotfire/mods-api/...`. */
const API_DECLARATIONS = /(?:^|[\\/"'\s])((?:[^\s"']*[\\/])?node_modules[\\/]@spotfire[\\/]mods-api(?:[\\/][^\s"'|;&)]*)?|[^\s"'|;&)]*api\.d\.ts)/;

const PARTIAL_SHELL = /\b(head|tail|sed|grep|rg|awk|ls|dir|find|wc|Select-String|Select-Object|findstr)\b/i;

export const MAIN_AGENT = "main";

/**
 * Parses Claude Code `stream-json` output. Subagents' messages carry the id of the tool call that started them
 * (`parent_tool_use_id`, with `--forward-subagent-text`); each subagent has a context of its own. Paths in it are absolute paths in `workspaceDir`. With `startingFiles`
 * (the agent-visible files when the run started, from its fingerprint), only those files and the folders holding
 * them count as knowledge, not the files the agent wrote itself, such as its own SKILL.md.
 */
export function parseClaudeContext(text: string, workspaceDir: string, startingFiles?: ReadonlySet<string>): ContextUsage {
    const requests: ContextRequest[] = [];
    const requestById = new Map<string, ContextRequest>();
    const calls = new Map<string, { requestIndex: number; agent: string; name: string; input: Record<string, unknown> }>();
    const agentOf = (event: Record<string, unknown>): string => {
        const parent = event.parent_tool_use_id;
        if (typeof parent !== "string" || parent === "") {
            return MAIN_AGENT;
        }
        const starter = calls.get(parent);
        const type = starter && typeof starter.input.subagent_type === "string" ? starter.input.subagent_type : "subagent";
        return `${type}:${parent.slice(-8)}`;
    };
    const results: { id: string; chars: number }[] = [];

    for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith("{")) {
            continue;
        }
        let event: Record<string, unknown>;
        try {
            event = JSON.parse(line);
        } catch {
            continue;
        }
        const message = event.message as
            | { id?: unknown; model?: unknown; usage?: Record<string, unknown>; content?: unknown }
            | undefined;
        if (event.type === "assistant" && message && typeof message.id === "string") {
            // Claude Code writes one event per content block, all with the message's id and usage.
            let req = requestById.get(message.id);
            if (!req) {
                req = {
                    index: requests.length + 1,
                    agent: agentOf(event),
                    model: typeof message.model === "string" ? message.model : null,
                    contextTokens: 0,
                    inputTokens: 0,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                    knowledgeTokensInContext: 0,
                    tools: []
                };
                requests.push(req);
                requestById.set(message.id, req);
            }
            const u = message.usage ?? {};
            const n = (k: string) => (typeof u[k] === "number" ? (u[k] as number) : 0);
            req.inputTokens = n("input_tokens");
            req.cacheReadTokens = n("cache_read_input_tokens");
            req.cacheWriteTokens = n("cache_creation_input_tokens");
            req.contextTokens = req.inputTokens + req.cacheReadTokens + req.cacheWriteTokens;
            for (const block of Array.isArray(message.content) ? message.content : []) {
                if (block?.type === "tool_use" && typeof block.id === "string") {
                    calls.set(block.id, {
                        requestIndex: req.index,
                        agent: req.agent,
                        name: String(block.name ?? ""),
                        input: (block.input ?? {}) as Record<string, unknown>
                    });
                    req.tools.push(String(block.name ?? ""));
                }
            }
        } else if (event.type === "user" && message && Array.isArray(message.content)) {
            for (const block of message.content) {
                if (block?.type === "tool_result" && typeof block.tool_use_id === "string") {
                    results.push({ id: block.tool_use_id, chars: resultText(block.content).length });
                }
            }
        }
    }

    const reads: KnowledgeContextRead[] = [];
    for (const { id, chars } of results) {
        const call = calls.get(id);
        if (!call) {
            continue;
        }
        const found = knowledgeTargets(call.name, call.input, workspaceDir);
        const targets = startingFiles ? found.targets.filter((t) => existedAtStart(t, startingFiles)) : found.targets;
        const partial = found.partial;
        if (targets.length === 0) {
            continue;
        }
        const tokens = Math.ceil(chars / 4) / targets.length;
        for (const target of targets) {
            reads.push({ target, agent: call.agent, tool: call.name, requestIndex: call.requestIndex, tokens, partial });
        }
    }
    const apiLookups: ApiLookup[] = [];
    for (const { id, chars } of results) {
        const call = calls.get(id);
        const lookup = call ? apiLookupOf(call.name, call.input, workspaceDir) : null;
        if (call && lookup) {
            apiLookups.push({ agent: call.agent, requestIndex: call.requestIndex, tool: call.name, ...lookup, tokens: Math.ceil(chars / 4) });
        }
    }
    for (const req of requests) {
        req.knowledgeTokensInContext = Math.round(
            reads.filter((r) => r.agent === req.agent && r.requestIndex < req.index).reduce((a, r) => a + r.tokens, 0)
        );
    }
    return { requests, reads, apiLookups };
}

/** Whether a tool call reads or searches the API declarations, and what it looked up. */
export function apiLookupOf(
    tool: string,
    input: Record<string, unknown>,
    workspaceDir: string
): { target: string; query: string; command: string; partial: boolean } | null {
    const str = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : null);
    const rel = (p: string) => {
        const t = workspaceRelative(p.replace(/^["']|["']$/g, ""), workspaceDir).replace(/\\/g, "/");
        // Git Bash paths (/c/...) are not recognised as the workspace; the package path is what matters.
        const i = t.indexOf("node_modules/@spotfire/mods-api");
        return i > 0 ? t.slice(i) : t;
    };
    if (tool === "Read" && str("file_path")) {
        const target = rel(str("file_path")!);
        if (!isApiDeclaration(target)) {
            return null;
        }
        const ranged = input.offset !== undefined || input.limit !== undefined;
        const from = typeof input.offset === "number" ? input.offset : 1;
        return {
            target,
            query: ranged ? `lines ${from}${typeof input.limit === "number" ? `-${from + input.limit - 1}` : "-"}` : "",
            command: "",
            partial: ranged
        };
    }
    if (tool === "Grep" || tool === "Glob") {
        const where = str("path") ?? str("glob") ?? "";
        const target = where ? rel(where) : "";
        if (!isApiDeclaration(target) && !isApiDeclaration(str("glob") ?? "")) {
            return null;
        }
        return { target, query: str("pattern") ?? "", command: "", partial: true };
    }
    if ((tool === "Bash" || tool === "PowerShell") && str("command")) {
        const command = str("command")!;
        const m = API_DECLARATIONS.exec(command);
        if (!m) {
            return null;
        }
        const oneLine = command.replace(/\s+/g, " ").trim();
        return {
            target: rel(m[1]!.replace(/^[A-Za-z_]\w*=/, "")),
            query: shellQuery(command) || oneLine.replace(/^cd \S+ && /, ""),
            command: oneLine,
            partial: PARTIAL_SHELL.test(command)
        };
    }
    return null;
}

const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"|'([^']*)'`;
const SEARCH = new RegExp(
    String.raw`\b(?:grep|egrep|rg|findstr)\b((?:\s+-[A-Za-z]+(?:\s+\d+)?)*)\s+(?:${QUOTED}|([^\s|;&)]+))|Select-String\b[^|;]*?-Pattern\s+(?:${QUOTED}|([^\s|;&)]+))`,
    "g"
);
const LINES = /\bsed\s+-n\s+["']?(\d+),(\d+)p/g;

/** The search patterns and line ranges of a shell command, in order, e.g. `class Marking; lines 100-140`. */
export function shellQuery(command: string): string {
    const found: { at: number; text: string }[] = [];
    for (const m of command.matchAll(SEARCH)) {
        const pattern = m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7];
        if (pattern !== undefined && !/^-/.test(pattern)) {
            found.push({ at: m.index!, text: pattern });
        }
    }
    for (const m of command.matchAll(LINES)) {
        found.push({ at: m.index!, text: `lines ${m[1]}-${m[2]}` });
    }
    return found
        .sort((a, b) => a.at - b.at)
        .map((f) => f.text)
        .join("; ");
}

function isApiDeclaration(p: string): boolean {
    const n = p.replace(/\\/g, "/");
    return /(^|\/)node_modules\/@spotfire\/mods-api(\/|$)/.test(n) || /(^|\/)api\.d\.ts$/.test(n);
}

function existedAtStart(target: string, startingFiles: ReadonlySet<string>): boolean {
    if (startingFiles.has(target)) {
        return true;
    }
    const prefix = target + "/";
    for (const f of startingFiles) {
        if (f.startsWith(prefix)) {
            return true;
        }
    }
    return false;
}

function resultText(content: unknown): string {
    if (typeof content === "string") {
        return content;
    }
    if (Array.isArray(content)) {
        return content.map((c) => (c && typeof c.text === "string" ? c.text : "")).join("");
    }
    return "";
}

/** The knowledge files or folders a tool call reads, and whether it reads only part of them. */
export function knowledgeTargets(
    tool: string,
    input: Record<string, unknown>,
    workspaceDir: string
): { targets: string[]; partial: boolean } {
    const str = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : null);
    const rel = (p: string) => workspaceRelative(p, workspaceDir);
    if (tool === "Read" && str("file_path")) {
        const target = rel(str("file_path")!);
        return isKnowledgePath(target)
            ? { targets: [target], partial: input.offset !== undefined || input.limit !== undefined }
            : { targets: [], partial: false };
    }
    if (tool === "Skill") {
        // Claude Code loads a project skill's SKILL.md into the context; built-in skills have no file here.
        const name = str("skill") ?? str("name") ?? str("command");
        const target = name ? `.claude/skills/${name.replace(/^\//, "").split(/\s/)[0]}/SKILL.md` : null;
        return target ? { targets: [target], partial: false } : { targets: [], partial: false };
    }
    if ((tool === "Grep" || tool === "Glob") && str("path")) {
        const target = rel(str("path")!);
        return isKnowledgePath(target) ? { targets: [target], partial: true } : { targets: [], partial: false };
    }
    if ((tool === "Bash" || tool === "PowerShell") && str("command")) {
        const command = str("command")!;
        const found = new Set<string>();
        for (const file of filesReadByShell(command, workspaceDir)) {
            found.add(rel(file));
        }
        for (const token of command.split(/[\s;|&()<>]+/)) {
            const t = token.replace(/^["']|["']$/g, "").replace(/[/\\]+$/, "");
            if (t && !t.startsWith("-") && /[A-Za-z]/.test(t) && !/[*?$]/.test(t)) {
                found.add(rel(t));
            }
        }
        const targets = [...found].filter((t) => !path.isAbsolute(t) && isKnowledgePath(t)).sort();
        return { targets, partial: PARTIAL_SHELL.test(command) };
    }
    return { targets: [], partial: false };
}

/** Per-run figures for runs.csv. */
export function summarizeContext(usage: ContextUsage, threshold = LONG_PROMPT_TOKENS) {
    const over = usage.requests.filter((r) => r.contextTokens > threshold);
    const sum = (rs: ContextRequest[], f: (r: ContextRequest) => number) => rs.reduce((a, r) => a + f(r), 0);
    const main = usage.requests.filter((r) => r.agent === MAIN_AGENT);
    return {
        requests: usage.requests.length,
        subagentRequests: usage.requests.length - main.length,
        mainMaxContextTokens: main.reduce((m, r) => Math.max(m, r.contextTokens), 0),
        subagentKnowledgeTokensInContext: Math.round(
            usage.reads.filter((r) => r.agent !== MAIN_AGENT).reduce((a, r) => a + r.tokens, 0)
        ),
        maxContextTokens: usage.requests.reduce((m, r) => Math.max(m, r.contextTokens), 0),
        requestsOverThreshold: over.length,
        firstRequestOverThreshold: over[0]?.index ?? null,
        promptTokens: sum(usage.requests, (r) => r.contextTokens),
        promptTokensOverThreshold: sum(over, (r) => r.contextTokens),
        knowledgeTokensInContext: Math.round(usage.reads.reduce((a, r) => a + r.tokens, 0)),
        knowledgeCarriedTokens: sum(usage.requests, (r) => r.knowledgeTokensInContext),
        knowledgeCarriedTokensOverThreshold: sum(over, (r) => r.knowledgeTokensInContext),
        apiLookups: usage.apiLookups.length,
        apiTokensInContext: usage.apiLookups.reduce((a, l) => a + l.tokens, 0)
    };
}

/** Per-target figures for knowledge-reads.csv. */
export function summarizeKnowledgeTargets(usage: ContextUsage, threshold = LONG_PROMPT_TOKENS) {
    const out = new Map<
        string,
        {
            reads: number;
            via: Set<string>;
            partialReads: number;
            tokensIntoContext: number;
            firstRequest: number;
            carriedTokens: number;
            carriedTokensOverThreshold: number;
            agents: Set<string>;
        }
    >();
    for (const read of usage.reads) {
        const s = out.get(read.target) ?? {
            reads: 0,
            via: new Set<string>(),
            partialReads: 0,
            tokensIntoContext: 0,
            firstRequest: read.requestIndex,
            carriedTokens: 0,
            carriedTokensOverThreshold: 0,
            agents: new Set<string>()
        };
        s.agents.add(read.agent);
        s.reads++;
        s.via.add(read.tool);
        s.partialReads += read.partial ? 1 : 0;
        s.tokensIntoContext += read.tokens;
        s.firstRequest = Math.min(s.firstRequest, read.requestIndex);
        for (const req of usage.requests) {
            if (req.agent === read.agent && req.index > read.requestIndex) {
                s.carriedTokens += read.tokens;
                if (req.contextTokens > threshold) {
                    s.carriedTokensOverThreshold += read.tokens;
                }
            }
        }
        out.set(read.target, s);
    }
    return out;
}
