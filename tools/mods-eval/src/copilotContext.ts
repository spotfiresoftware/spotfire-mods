/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// The knowledge reads and API lookups of a Copilot CLI run, from its `--output-format json` events
// (`agent-stdout.jsonl`), so they can be compared with Claude Code runs'. Copilot's tool calls are mapped to the Claude
// Code calls they match and go through the same rules. The events give no context size per request, so a result's
// tokens are estimated from its length (characters / 4), not measured, and the usage has no requests.
import { apiLookupOf, existedAtStart, knowledgeTargets, MAIN_AGENT, type ApiLookup, type ContextUsage, type KnowledgeContextRead } from "./contextUsage.js";
import { isKnowledgePath } from "./workspace.js";

/** A Copilot CLI tool call as the Claude Code calls it matches; a search of several paths is one call per path. */
export function asClaudeCalls(tool: string, args: Record<string, unknown>): { name: string; input: Record<string, unknown> }[] {
    const str = (v: unknown) => (typeof v === "string" ? v : null);
    const paths = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string") : typeof v === "string" ? [v] : []);
    const search = (name: string) => {
        const where = paths(args.paths ?? args.path);
        const extra = str(args.glob) !== null ? { glob: args.glob } : {};
        return (where.length > 0 ? where : [null]).map((p) => ({
            name,
            input: { pattern: args.pattern, ...(p === null ? {} : { path: p }), ...extra }
        }));
    };
    switch (tool) {
        case "view": {
            if (str(args.path) === null) {
                return [];
            }
            const input: Record<string, unknown> = { file_path: args.path };
            const range = Array.isArray(args.view_range) ? args.view_range : null;
            if (range && typeof range[0] === "number") {
                input.offset = range[0];
                if (typeof range[1] === "number" && range[1] >= range[0]) {
                    input.limit = range[1] - range[0] + 1;
                }
            }
            return [{ name: "Read", input }];
        }
        case "grep":
        case "rg":
            return search("Grep");
        case "glob":
            return search("Glob");
        case "bash":
        case "powershell":
            return str(args.command) === null ? [] : [{ name: tool === "bash" ? "Bash" : "PowerShell", input: { command: args.command } }];
        case "skill":
            return str(args.skill) === null ? [] : [{ name: "Skill", input: { skill: args.skill } }];
        default:
            return [];
    }
}

/**
 * Parses Copilot CLI `--output-format json` events. A request is one `assistant.message`; its `toolRequests` are the
 * calls it made. With `startingFiles`, only the files there when the run started count as knowledge, as for Claude
 * Code.
 */
export function parseCopilotContext(text: string, workspaceDir: string, startingFiles?: ReadonlySet<string>): ContextUsage {
    const isStarting = (t: string) => !startingFiles || existedAtStart(t, startingFiles);
    let request = 0;
    const requestOf = new Map<string, number>();
    const calls = new Map<string, { tool: string; args: Record<string, unknown>; requestIndex: number }>();
    const reads: KnowledgeContextRead[] = [];
    const apiLookups: ApiLookup[] = [];

    for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith("{")) {
            continue;
        }
        let event: { type?: unknown; data?: Record<string, unknown> };
        try {
            event = JSON.parse(line);
        } catch {
            continue;
        }
        const data = event.data ?? {};
        if (event.type === "assistant.message") {
            request++;
            for (const t of Array.isArray(data.toolRequests) ? data.toolRequests : []) {
                if (typeof t?.toolCallId === "string") {
                    requestOf.set(t.toolCallId, request);
                }
            }
        } else if (event.type === "tool.execution_start" && typeof data.toolCallId === "string") {
            calls.set(data.toolCallId, {
                tool: String(data.toolName ?? ""),
                args: (data.arguments ?? {}) as Record<string, unknown>,
                requestIndex: requestOf.get(data.toolCallId) ?? request
            });
        } else if (event.type === "tool.execution_complete" && typeof data.toolCallId === "string") {
            const call = calls.get(data.toolCallId);
            if (!call) {
                continue;
            }
            const mapped = asClaudeCalls(call.tool, call.args);
            const lookup = mapped.map((c) => apiLookupOf(c.name, c.input, workspaceDir)).find((l) => l !== null) ?? null;
            const targets = new Map<string, boolean>();
            for (const c of mapped) {
                const found = knowledgeTargets(c.name, c.input, workspaceDir);
                for (const t of found.targets.filter((t) => isKnowledgePath(t) && isStarting(t))) {
                    targets.set(t, (targets.get(t) ?? false) || found.partial);
                }
            }
            const parts = (lookup ? 1 : 0) + (targets.size > 0 ? 1 : 0);
            if (parts === 0) {
                continue;
            }
            const tokens = resultTokens(call.tool, data.result) / parts;
            if (lookup) {
                apiLookups.push({ ...lookup, tool: call.tool, agent: MAIN_AGENT, requestIndex: call.requestIndex, tokens: Math.round(tokens) });
            }
            for (const [target, partial] of targets) {
                reads.push({ target, tool: call.tool, agent: MAIN_AGENT, requestIndex: call.requestIndex, tokens: tokens / targets.size, partial });
            }
        }
    }
    return { requests: [], reads, apiLookups, subagents: [] };
}

/**
 * Estimated tokens a result put into the context: its `content`, which the model gets; for a skill, the skill's text
 * in `detailedContent` (its `content` only says it was loaded).
 */
function resultTokens(tool: string, result: unknown): number {
    const r = (result ?? {}) as { content?: unknown; detailedContent?: unknown };
    const text = tool === "skill" && typeof r.detailedContent === "string" ? r.detailedContent : r.content;
    return typeof text === "string" ? text.length / 4 : 0;
}
