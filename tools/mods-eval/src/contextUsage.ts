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
}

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
    for (const req of requests) {
        req.knowledgeTokensInContext = Math.round(
            reads.filter((r) => r.agent === req.agent && r.requestIndex < req.index).reduce((a, r) => a + r.tokens, 0)
        );
    }
    return { requests, reads };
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
        knowledgeCarriedTokensOverThreshold: sum(over, (r) => r.knowledgeTokensInContext)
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
