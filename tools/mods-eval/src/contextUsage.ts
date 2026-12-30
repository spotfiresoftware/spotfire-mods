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

/**
 * Where the tokens of a request's context came from, besides the start (the first request's context: Claude Code's
 * system prompt and tool definitions, the task prompt, and CLAUDE.md/AGENTS.md).
 * - knowledge: knowledge files read or searched, and project skills (`.claude/skills/`) loaded;
 * - api: the API declarations read or searched (`node_modules/@spotfire/mods-api`);
 * - toolDefinitions: tool definitions loaded on demand (ToolSearch), e.g. the Spotfire MCP tools;
 * - spotfire: Spotfire MCP tool results, rendered images included;
 * - shell: other shell command output (builds, listings);
 * - ownFiles: other files read, searched or written (the agent's own sources, the manifest);
 * - agentOutput: the agent's own messages and tool inputs (the code it wrote), sent back with later requests;
 * - other: everything else (other tools, built-in skills, reminders).
 */
export const CONTEXT_CATEGORIES = [
    "knowledge",
    "api",
    "toolDefinitions",
    "spotfire",
    "shell",
    "ownFiles",
    "agentOutput",
    "other"
] as const;
export type ContextCategory = (typeof CONTEXT_CATEGORIES)[number];

/** One model request: what it sent and where that came from. */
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
    /** Cache writes at the 1-hour rate, part of cacheWriteTokens. */
    cacheWrite1hTokens: number;
    /** The first request's context of this session, carried in every request. */
    startTokens: number;
    /** Tokens of this request's context by where they came from; with startTokens they add up to contextTokens. */
    categoryTokens: Record<ContextCategory, number>;
    /** categoryTokens.knowledge: knowledge read so far that was in this request's context. */
    knowledgeTokensInContext: number;
    /** The request's input cost at Claude Code's list prices; null for a model without known prices. */
    inputCostUsd: number | null;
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
    /**
     * Tokens the result added to the context: its share of the measured growth of the context from this request to
     * the next, shared evenly when one call read several targets.
     */
    tokens: number;
    /** Only part of the target: a line range, head/tail, a search, a listing. */
    partial: boolean;
}

export interface ContextUsage {
    requests: ContextRequest[];
    reads: KnowledgeContextRead[];
    /** Tool calls that read or searched the API declarations (`@spotfire/mods-api`'s `.d.ts` files). */
    apiLookups: ApiLookup[];
    /** The subagents the main agent started, one per Task/Agent call, in the order they started. */
    subagents?: SubagentUsage[];
}

/** One subagent: what it gathered in its own context, and what it handed back to the main agent. */
export interface SubagentUsage {
    /** As ContextRequest.agent, e.g. `doc-reader:a1b2c3d4`. */
    agent: string;
    type: string;
    /** The model of its requests (the last one's, when they differ). */
    model: string | null;
    requests: number;
    /** Requests of the run, first and last, of this subagent. */
    firstRequest: number;
    lastRequest: number;
    /** What its context grew by from its first request to its largest: what it read and wrote while working. */
    gatheredTokens: number;
    /** Tokens of the result it returned, which enter the main agent's context. */
    returnedTokens: number;
    /** The main agent's requests after the result came back: how often the main context carried it. */
    mainRequestsAfter: number;
    /**
     * Main-context tokens saved, estimated: had the main agent gathered it itself, it would have carried
     * gatheredTokens instead of returnedTokens in each later request.
     */
    estimatedCarriedTokensSaved: number;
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
    /** Tokens the result added to the context, as for KnowledgeContextRead.tokens. */
    tokens: number;
}

/** The declaration files of the mods API; agents reach them as `node_modules/@spotfire/mods-api/...`. */
const API_DECLARATIONS = /(?:^|[\\/"'\s])((?:[^\s"']*[\\/])?node_modules[\\/]@spotfire[\\/]mods-api(?:[\\/][^\s"'|;&)]*)?|[^\s"'|;&)]*api\.d\.ts)/;

const PARTIAL_SHELL = /\b(head|tail|sed|grep|rg|awk|ls|dir|find|wc|Select-String|Select-Object|findstr)\b/i;

export const MAIN_AGENT = "main";

/**
 * Claude Code's list prices (its built-in price table), USD per million tokens. A model's long tier applies to the
 * whole request once its prompt exceeds `above` tokens.
 */
interface ModelPrice {
    input: number;
    output: number;
    write5m: number;
    write1h: number;
    read: number;
}
export const MODEL_PRICES: Record<string, ModelPrice & { long?: ModelPrice & { above: number } }> = {
    "claude-haiku-5-5": {
        input: 0.1,
        output: 0.5,
        write5m: 0.125,
        write1h: 0.2,
        read: 0.01,
        long: { above: LONG_PROMPT_TOKENS, input: 0.5, output: 2.5, write5m: 0.625, write1h: 1, read: 0.05 }
    },
    "claude-sonnet-5-5": { input: 2, output: 10, write5m: 2.5, write1h: 4, read: 0.1 },
    "claude-opus-5-5": { input: 5, output: 25, write5m: 6.25, write1h: 10, read: 0.5 }
};

/** A request's input cost at list prices, or null when the model's prices are unknown. */
export function inputCost(r: Pick<ContextRequest, "model" | "inputTokens" | "cacheReadTokens" | "cacheWriteTokens" | "cacheWrite1hTokens" | "contextTokens">): number | null {
    const price = r.model ? MODEL_PRICES[r.model] : undefined;
    if (!price) {
        return null;
    }
    const p = price.long && r.contextTokens > price.long.above ? price.long : price;
    const w1h = Math.min(r.cacheWrite1hTokens, r.cacheWriteTokens);
    return (r.inputTokens * p.input + (r.cacheWriteTokens - w1h) * p.write5m + w1h * p.write1h + r.cacheReadTokens * p.read) / 1e6;
}

/** About how many tokens one tool definition loaded by ToolSearch adds (measured on Spotfire's MCP tools). */
const TOKENS_PER_TOOL_DEFINITION = 700;
/** The API's cap on the tokens of one image. */
const MAX_IMAGE_TOKENS = 4784;

interface Piece {
    agent: string;
    /** The request after which the piece entered the context. */
    requestIndex: number;
    category: ContextCategory;
    /** Estimated size, to share the step's measured growth. */
    weight: number;
    /** Tokens it added: its share of the step's growth. */
    tokens: number;
    reads?: { target: string; tool: string; partial: boolean }[];
    lookup?: Omit<ApiLookup, "tokens" | "agent" | "requestIndex">;
}

/**
 * Parses Claude Code `stream-json` output. Subagents' messages carry the id of the tool call that started them
 * (`parent_tool_use_id`, with `--forward-subagent-text`); each subagent has a context of its own. Paths in it are
 * absolute paths in `workspaceDir`. With `startingFiles` (the agent-visible files when the run started, from its
 * fingerprint), only those files and the folders holding them count as knowledge, not the files the agent wrote
 * itself, such as its own SKILL.md.
 *
 * The context sizes are the API's. What filled them is attributed step by step: the growth of a session's context
 * from one request to the next is shared by what entered in between (the request's reply and tool calls, the tool
 * results, text Claude Code injected) in proportion to their estimated sizes: characters / 4, images width x height
 * / 750, about 700 tokens per tool definition ToolSearch loaded. When the context shrinks (Claude Code cleared old
 * tool results), every category but the start shrinks in proportion.
 */
export function parseClaudeContext(text: string, workspaceDir: string, startingFiles?: ReadonlySet<string>): ContextUsage {
    const requests: ContextRequest[] = [];
    const requestById = new Map<string, ContextRequest>();
    const calls = new Map<string, { requestIndex: number; agent: string; name: string; input: Record<string, unknown> }>();
    const pieces: Piece[] = [];
    const returned = new Map<string, { tokens: number; requestIndex: number }>();
    const agentOf = (event: Record<string, unknown>): string => {
        const parent = event.parent_tool_use_id;
        if (typeof parent !== "string" || parent === "") {
            return MAIN_AGENT;
        }
        const starter = calls.get(parent);
        const type = starter && typeof starter.input.subagent_type === "string" ? starter.input.subagent_type : "subagent";
        return `${type}:${parent.slice(-8)}`;
    };
    const lastRequestOf = (agent: string) => {
        for (let i = requests.length - 1; i >= 0; i--) {
            if (requests[i]!.agent === agent) {
                return requests[i]!.index;
            }
        }
        return 0;
    };
    const isStarting = (t: string) => !startingFiles || existedAtStart(t, startingFiles);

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
                    cacheWrite1hTokens: 0,
                    startTokens: 0,
                    categoryTokens: emptyCategories(),
                    knowledgeTokensInContext: 0,
                    inputCostUsd: null,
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
            const creation = (u.cache_creation ?? {}) as Record<string, unknown>;
            req.cacheWrite1hTokens = typeof creation.ephemeral_1h_input_tokens === "number" ? creation.ephemeral_1h_input_tokens : 0;
            req.contextTokens = req.inputTokens + req.cacheReadTokens + req.cacheWriteTokens;
            for (const block of Array.isArray(message.content) ? message.content : []) {
                if (block?.type === "tool_use" && typeof block.id === "string") {
                    const input = (block.input ?? {}) as Record<string, unknown>;
                    calls.set(block.id, { requestIndex: req.index, agent: req.agent, name: String(block.name ?? ""), input });
                    req.tools.push(String(block.name ?? ""));
                    pieces.push(piece(req.agent, req.index, "agentOutput", JSON.stringify(input).length / 4));
                } else if (block?.type === "text" && typeof block.text === "string") {
                    pieces.push(piece(req.agent, req.index, "agentOutput", block.text.length / 4));
                }
            }
        } else if (event.type === "user" && message && Array.isArray(message.content)) {
            for (const block of message.content) {
                if (block?.type === "tool_result" && typeof block.tool_use_id === "string") {
                    const call = calls.get(block.tool_use_id);
                    if (call) {
                        pieces.push(...resultPieces(call, resultWeight(block.content), workspaceDir, isStarting));
                        if (call.name === "Task" || call.name === "Agent") {
                            // A large result is saved to a file and only a preview is sent: count its full size, which
                            // the main agent typically reads back.
                            const text = typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? "");
                            const persisted = /Output too large \(([\d.]+)\s*(KB|MB)\)/.exec(text);
                            const tokens = persisted
                                ? (Number(persisted[1]) * (persisted[2] === "MB" ? 1024 * 1024 : 1024)) / 4
                                : resultWeight(block.content);
                            returned.set(block.tool_use_id, { tokens, requestIndex: requests.length });
                        }
                    }
                } else if (block?.type === "text" && typeof block.text === "string") {
                    // Claude Code injects a loaded skill's SKILL.md as user text: "Base directory for this skill: <dir>".
                    const agent = agentOf(event);
                    const m = /^Base directory for this skill: (.+)/.exec(block.text);
                    const dir = m ? workspaceRelative(m[1]!.trim(), workspaceDir).replace(/\\/g, "/") : null;
                    const target = dir && !path.isAbsolute(dir) ? `${dir}/SKILL.md` : null;
                    const knowledge = target !== null && isKnowledgePath(target) && isStarting(target);
                    const p = piece(agent, lastRequestOf(agent), knowledge ? "knowledge" : "other", block.text.length / 4);
                    if (knowledge) {
                        p.reads = [{ target: target!, tool: "Skill", partial: false }];
                    }
                    pieces.push(p);
                }
            }
        }
    }

    for (const agent of new Set(requests.map((r) => r.agent))) {
        attribute(requests.filter((r) => r.agent === agent), pieces.filter((p) => p.agent === agent));
    }
    for (const r of requests) {
        r.knowledgeTokensInContext = Math.round(r.categoryTokens.knowledge);
        r.inputCostUsd = inputCost(r);
    }

    const reads: KnowledgeContextRead[] = [];
    const apiLookups: ApiLookup[] = [];
    for (const p of pieces) {
        for (const r of p.reads ?? []) {
            reads.push({ ...r, agent: p.agent, requestIndex: p.requestIndex, tokens: p.tokens / p.reads!.length });
        }
        if (p.lookup) {
            apiLookups.push({ ...p.lookup, agent: p.agent, requestIndex: p.requestIndex, tokens: Math.round(p.tokens) });
        }
    }
    const subagents: SubagentUsage[] = [];
    for (const [id, call] of calls) {
        if (call.name !== "Task" && call.name !== "Agent") {
            continue;
        }
        const type = typeof call.input.subagent_type === "string" ? call.input.subagent_type : "subagent";
        const agent = `${type}:${id.slice(-8)}`;
        const own = requests.filter((r) => r.agent === agent);
        const back = returned.get(id);
        const returnedTokens = Math.round(back?.tokens ?? 0);
        const gatheredTokens = own.length ? Math.max(...own.map((r) => r.contextTokens)) - own[0]!.contextTokens : 0;
        const mainRequestsAfter = back ? requests.filter((r) => r.agent === MAIN_AGENT && r.index > back.requestIndex).length : 0;
        subagents.push({
            agent,
            type,
            model: own.at(-1)?.model ?? null,
            requests: own.length,
            firstRequest: own[0]?.index ?? 0,
            lastRequest: own.at(-1)?.index ?? 0,
            gatheredTokens,
            returnedTokens,
            mainRequestsAfter,
            estimatedCarriedTokensSaved: Math.max(0, gatheredTokens - returnedTokens) * mainRequestsAfter
        });
    }
    return { requests, reads, apiLookups, subagents };
}

function emptyCategories(): Record<ContextCategory, number> {
    return Object.fromEntries(CONTEXT_CATEGORIES.map((c) => [c, 0])) as Record<ContextCategory, number>;
}

function piece(agent: string, requestIndex: number, category: ContextCategory, weight: number): Piece {
    return { agent, requestIndex, category, weight, tokens: 0 };
}

/** The pieces a tool result adds: knowledge reads, an API lookup, or one piece of the tool's category. */
function resultPieces(
    call: { requestIndex: number; agent: string; name: string; input: Record<string, unknown> },
    weight: number,
    workspaceDir: string,
    isStarting: (t: string) => boolean
): Piece[] {
    const { agent, requestIndex, name, input } = call;
    if (name === "ToolSearch") {
        return [piece(agent, requestIndex, "toolDefinitions", weight)];
    }
    if (name.startsWith("mcp__")) {
        return [piece(agent, requestIndex, "spotfire", weight)];
    }
    if (name === "Skill") {
        // The SKILL.md is injected as user text after this short result; that text is the read.
        const k = knowledgeTargets(name, input, workspaceDir);
        return [piece(agent, requestIndex, k.targets.some(isStarting) ? "knowledge" : "other", weight)];
    }
    const lookup = apiLookupOf(name, input, workspaceDir);
    const found = knowledgeTargets(name, input, workspaceDir);
    const targets = found.targets.filter(isStarting);
    const out: Piece[] = [];
    // A command that reads both shares its result between them.
    const parts = (lookup ? 1 : 0) + (targets.length > 0 ? 1 : 0);
    if (lookup) {
        const p = piece(agent, requestIndex, "api", weight / parts);
        p.lookup = { tool: name, ...lookup };
        out.push(p);
    }
    if (targets.length > 0) {
        const p = piece(agent, requestIndex, "knowledge", weight / parts);
        p.reads = targets.map((target) => ({ target, tool: name, partial: found.partial }));
        out.push(p);
    }
    if (out.length > 0) {
        return out;
    }
    if (name === "Bash" || name === "PowerShell") {
        return [piece(agent, requestIndex, "shell", weight)];
    }
    if (["Read", "Grep", "Glob", "Write", "Edit", "MultiEdit", "NotebookEdit", "LS"].includes(name)) {
        return [piece(agent, requestIndex, "ownFiles", weight)];
    }
    return [piece(agent, requestIndex, "other", weight)];
}

/** Shares each step's measured growth of one session's context by its pieces, and fills the requests' categories. */
function attribute(session: ContextRequest[], pieces: Piece[]): void {
    if (session.length === 0) {
        return;
    }
    const start = session[0]!.contextTokens;
    const cum = emptyCategories();
    for (let k = 0; k < session.length; k++) {
        const r = session[k]!;
        r.startTokens = start;
        r.categoryTokens = { ...cum };
        const next = session[k + 1];
        if (!next) {
            break;
        }
        const delta = next.contextTokens - r.contextTokens;
        const step = pieces.filter((p) => p.requestIndex === r.index);
        const weight = step.reduce((a, p) => a + p.weight, 0);
        if (delta >= 0) {
            if (weight > 0) {
                for (const p of step) {
                    p.tokens = (delta * p.weight) / weight;
                    cum[p.category] += p.tokens;
                }
            } else {
                cum.other += delta;
            }
        } else {
            const carried = CONTEXT_CATEGORIES.reduce((a, c) => a + cum[c], 0);
            const f = carried > 0 ? Math.max(0, carried + delta) / carried : 0;
            for (const c of CONTEXT_CATEGORIES) {
                cum[c] *= f;
            }
        }
    }
}

/** Estimated tokens of a tool result: text / 4, images width x height / 750, tool definitions about 700 each. */
function resultWeight(content: unknown): number {
    if (typeof content === "string") {
        return content.length / 4;
    }
    if (!Array.isArray(content)) {
        return 0;
    }
    let w = 0;
    for (const c of content) {
        if (c?.type === "image") {
            w += imageTokens(c);
        } else if (c?.type === "tool_reference") {
            w += TOKENS_PER_TOOL_DEFINITION;
        } else if (typeof c?.text === "string") {
            w += c.text.length / 4;
        }
    }
    return w;
}

function imageTokens(block: { source?: { data?: unknown } }): number {
    try {
        const head = Buffer.from(String(block.source?.data ?? "").slice(0, 64), "base64");
        if (head.subarray(1, 4).toString() === "PNG") {
            return Math.min((head.readUInt32BE(16) * head.readUInt32BE(20)) / 750, MAX_IMAGE_TOKENS);
        }
    } catch {
        // Not a PNG we can read.
    }
    return 1600;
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

/** Whether a file, or a folder holding files, was there when the run started. */
export function existedAtStart(target: string, startingFiles: ReadonlySet<string>): boolean {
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
        apiTokensInContext: usage.apiLookups.reduce((a, l) => a + l.tokens, 0),
        ...delegation(usage.subagents ?? []),
        ...costBySource(usage)
    };
}

/** Per-run delegation figures from the subagents. */
function delegation(subagents: SubagentUsage[]) {
    const sum = (f: (s: SubagentUsage) => number) => subagents.reduce((a, s) => a + f(s), 0);
    const ran = subagents.filter((s) => s.requests > 0);
    // Two subagents ran in parallel when their request ranges overlap.
    const parallel = ran.some((a, i) => ran.some((b, j) => j > i && a.firstRequest <= b.lastRequest && b.firstRequest <= a.lastRequest));
    return {
        subagentGatheredTokens: sum((s) => s.gatheredTokens),
        subagentReturnedTokens: sum((s) => s.returnedTokens),
        subagentsParallel: parallel,
        subagentModels: [...new Set(ran.map((s) => s.model).filter((m): m is string => m !== null))].sort(),
        estimatedMainCarriedTokensSaved: sum((s) => s.estimatedCarriedTokensSaved)
    };
}

/**
 * The input cost of all requests, shared by where the context came from in proportion to each request's tokens:
 * `start` and the categories. Null when a request's model has no known prices.
 */
export function costBySource(usage: ContextUsage): {
    inputCostUsd: number | null;
    startTokens: number;
    costBySource: Record<"start" | ContextCategory, number> | null;
} {
    const costs = { start: 0, ...emptyCategories() } as Record<"start" | ContextCategory, number>;
    let total = 0;
    for (const r of usage.requests) {
        if (r.inputCostUsd === null) {
            return { inputCostUsd: null, startTokens: usage.requests[0]?.startTokens ?? 0, costBySource: null };
        }
        total += r.inputCostUsd;
        const tokens = r.startTokens + CONTEXT_CATEGORIES.reduce((a, c) => a + r.categoryTokens[c], 0);
        if (tokens <= 0) {
            continue;
        }
        costs.start += (r.inputCostUsd * r.startTokens) / tokens;
        for (const c of CONTEXT_CATEGORIES) {
            costs[c] += (r.inputCostUsd * r.categoryTokens[c]) / tokens;
        }
    }
    const main = usage.requests.find((r) => r.agent === MAIN_AGENT);
    return { inputCostUsd: total, startTokens: main?.startTokens ?? 0, costBySource: costs };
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
