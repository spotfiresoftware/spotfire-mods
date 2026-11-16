/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import {
    apiLookupOf,
    knowledgeTargets,
    shellQuery,
    parseClaudeContext,
    summarizeContext,
    summarizeKnowledgeTargets
} from "../src/contextUsage.js";

const WS = path.resolve("ws-root");
const abs = (rel: string) => path.join(WS, rel).replace(/\\/g, "/");

function assistant(id: string, usage: Record<string, number>, content: unknown[]): string {
    return JSON.stringify({ type: "assistant", message: { id, usage, content } });
}

function toolResult(id: string, text: string): string {
    return JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: text }] } });
}

const tu = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input });
/** The estimated size of a tool call's input, as the parser weighs it. */
const w = (input: unknown) => JSON.stringify(input).length / 4;
const READ_A = { file_path: abs("docs/a.md") };
const READ_MINE = { file_path: abs("skills/mine/SKILL.md") };
const BASH_BC = { command: "cat docs/b.md docs/c.md | head -5" };

/** Three requests; the second and third are over 100k. Knowledge enters after the first and the second. */
export const TRANSCRIPT = [
    "not json",
    assistant("m1", { input_tokens: 10, cache_creation_input_tokens: 990 }, [tu("t1", "Read", READ_A), tu("t2", "Read", READ_MINE)]),
    toolResult("t1", "x".repeat(400)),
    toolResult("t2", "z".repeat(400)),
    assistant("m2", { input_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 50_000 }, [tu("t3", "Bash", BASH_BC)]),
    // Claude Code writes another event for the same message per content block.
    assistant("m2", { input_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 50_000 }, []),
    toolResult("t3", "y".repeat(800)),
    assistant("m3", { input_tokens: 5, cache_read_input_tokens: 111_000 }, [{ type: "text", text: "done" }])
].join("\n");

const STARTING = new Set(["docs/a.md", "docs/b.md", "docs/c.md", "AGENTS.md"]);

// Step 1 grows the context by 109,000 tokens: a.md (100 estimated), the agent's own SKILL.md (100) and the two calls.
const S1 = 200 + w(READ_A) + w(READ_MINE);
const K1 = (109_000 * 100) / S1;
// Step 2 grows it by 1,005: b.md and c.md (200 together) and the Bash call.
const K2 = (1_005 * 200) / (200 + w(BASH_BC));

test("shares each step's measured growth by what entered, leaving out files the agent wrote", () => {
    const usage = parseClaudeContext(TRANSCRIPT, WS, STARTING);
    assert.deepEqual(
        usage.requests.map((r) => [r.index, r.contextTokens, r.startTokens, r.knowledgeTokensInContext, r.tools.join(";")]),
        [
            [1, 1000, 1000, 0, "Read;Read"],
            [2, 110_000, 1000, Math.round(K1), "Bash"],
            [3, 111_005, 1000, Math.round(K1 + K2), ""]
        ]
    );
    // Every token of a request is attributed: the start plus the categories make up its context.
    for (const r of usage.requests) {
        const sum = r.startTokens + Object.values(r.categoryTokens).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(sum - r.contextTokens) < 1e-6, `request ${r.index}: ${sum} vs ${r.contextTokens}`);
    }
    assert.ok(Math.abs(usage.requests[1]!.categoryTokens.ownFiles - K1) < 1e-6, "the agent's own SKILL.md is its own file");
    assert.deepEqual(
        usage.reads.map((r) => [r.target, r.tool, r.requestIndex, Math.round(r.tokens), r.partial]),
        [
            ["docs/a.md", "Read", 1, Math.round(K1), false],
            ["docs/b.md", "Bash", 2, Math.round(K2 / 2), true],
            ["docs/c.md", "Bash", 2, Math.round(K2 / 2), true]
        ]
    );
    // Without the starting files, the agent's own SKILL.md counts too.
    assert.ok(parseClaudeContext(TRANSCRIPT, WS).reads.some((r) => r.target === "skills/mine/SKILL.md"));
});

test("summarizes context size, requests over 100k and carried knowledge, per run and per file", () => {
    const usage = parseClaudeContext(TRANSCRIPT, WS, STARTING);
    const s = summarizeContext(usage);
    assert.deepEqual(
        [s.requests, s.maxContextTokens, s.requestsOverThreshold, s.firstRequestOverThreshold, s.promptTokens, s.promptTokensOverThreshold],
        [3, 111_005, 2, 2, 222_005, 221_005]
    );
    assert.equal(s.knowledgeTokensInContext, Math.round(K1 + K2));
    assert.equal(s.knowledgeCarriedTokens, Math.round(K1) + Math.round(K1 + K2));
    assert.equal(s.knowledgeCarriedTokensOverThreshold, s.knowledgeCarriedTokens);
    assert.equal(s.startTokens, 1000);
    // The transcript names no model, so no prices.
    assert.equal(s.inputCostUsd, null);
    const a = summarizeKnowledgeTargets(usage).get("docs/a.md")!;
    assert.deepEqual(
        [a.reads, [...a.via], a.partialReads, Math.round(a.tokensIntoContext), a.firstRequest, Math.round(a.carriedTokens), [...a.agents]],
        [1, ["Read"], 0, Math.round(K1), 1, Math.round(2 * K1), ["main"]]
    );
});

test("tool definitions, images, injected project skills, a shrinking context, and the input cost by source", () => {
    const png = (wd: number, ht: number) => {
        const b = Buffer.alloc(33);
        b.write("\x89PNG\r\n\x1a\n", 0, "binary");
        b.writeUInt32BE(wd, 16);
        b.writeUInt32BE(ht, 20);
        return b.toString("base64");
    };
    const sonnet = (id: string, usage: Record<string, unknown>, content: unknown[]) =>
        JSON.stringify({ type: "assistant", message: { id, model: "claude-sonnet-5-5", usage, content } });
    const SEARCH = { query: "select:spotfire" };
    const SKILL = { skill: "spotfire-expressions" };
    const transcript = [
        sonnet("m1", { input_tokens: 20_000 }, [tu("a", "ToolSearch", SEARCH), tu("b", "mcp__spotfire__render", {}), tu("c", "Skill", SKILL)]),
        JSON.stringify({
            type: "user",
            message: {
                content: [
                    { type: "tool_result", tool_use_id: "a", content: [{ type: "tool_reference", tool_name: "x" }, { type: "tool_reference", tool_name: "y" }] },
                    { type: "tool_result", tool_use_id: "b", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: png(600, 600) } }] },
                    { type: "tool_result", tool_use_id: "c", content: "Launching skill: spotfire-expressions" }
                ]
            }
        }),
        JSON.stringify({
            type: "user",
            message: { content: [{ type: "text", text: `Base directory for this skill: ${abs(".claude/skills/spotfire-expressions")}\n\n${"r".repeat(3000)}` }] }
        }),
        sonnet("m2", { cache_read_input_tokens: 20_000, cache_creation_input_tokens: 4_000, cache_creation: { ephemeral_1h_input_tokens: 1_000 } }, []),
        // Claude Code cleared old tool results: the context shrinks by a quarter of what entered.
        sonnet("m3", { cache_read_input_tokens: 23_000 }, [])
    ].join("\n");
    const starting = new Set([".claude/skills/spotfire-expressions/SKILL.md"]);
    const usage = parseClaudeContext(transcript, WS, starting);
    const [r1, r2, r3] = usage.requests;
    const weights = {
        toolDefinitions: 1400,
        spotfire: 480,
        knowledge: "Launching skill: spotfire-expressions".length / 4 + (`Base directory for this skill: ${abs(".claude/skills/spotfire-expressions")}\n\n`.length + 3000) / 4,
        agentOutput: w(SEARCH) + w({}) + w(SKILL)
    };
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    for (const [c, wt] of Object.entries(weights)) {
        assert.ok(Math.abs(r2!.categoryTokens[c as keyof typeof weights] - (4000 * wt) / total) < 1e-6, c);
        assert.ok(Math.abs(r3!.categoryTokens[c as keyof typeof weights] - (3000 * wt) / total) < 1e-6, `${c} after shrinking`);
    }
    assert.equal(r3!.startTokens, 20_000);
    assert.deepEqual(usage.reads.map((r) => [r.target, r.tool]), [[".claude/skills/spotfire-expressions/SKILL.md", "Skill"]]);
    // Sonnet 5.5: input $2, 5-minute cache write $2.50, 1-hour write $4, cache read $0.10 per million tokens.
    assert.ok(Math.abs(r1!.inputCostUsd! - 0.04) < 1e-12);
    assert.ok(Math.abs(r2!.inputCostUsd! - (20_000 * 0.1 + 3_000 * 2.5 + 1_000 * 4) / 1e6) < 1e-12);
    const { inputCostUsd, costBySource } = summarizeContext(usage);
    const sum = Object.values(costBySource!).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - inputCostUsd!) < 1e-12, "the sources add up to the input cost");
    assert.ok(Math.abs(costBySource!.start - (0.04 + (r2!.inputCostUsd! * 20_000) / 24_000 + (r3!.inputCostUsd! * 20_000) / 23_000)) < 1e-12);
});

test("knowledgeTargets finds knowledge paths in reads, searches and shell commands", () => {
    assert.deepEqual(knowledgeTargets("Read", { file_path: abs("src/x.ts") }, WS), { targets: [], partial: false });
    assert.deepEqual(knowledgeTargets("Read", { file_path: abs("AGENTS.md"), limit: 20 }, WS), {
        targets: ["AGENTS.md"],
        partial: true
    });
    assert.deepEqual(knowledgeTargets("Grep", { pattern: "x", path: abs("docs/guides") }, WS), {
        targets: ["docs/guides"],
        partial: true
    });
    assert.deepEqual(knowledgeTargets("Bash", { command: `grep -rn SortedBars "${abs("docs/spotfire-api")}/"` }, WS), {
        targets: ["docs/spotfire-api"],
        partial: true
    });
    assert.deepEqual(knowledgeTargets("Bash", { command: "cat AGENTS.md" }, WS), { targets: ["AGENTS.md"], partial: false });
    assert.deepEqual(knowledgeTargets("Bash", { command: "npm run build && ls docs/*.md" }, WS), {
        targets: [],
        partial: true
    });
});

test("separates subagents' requests and knowledge from the main session", () => {
    const sub = (id: string, usage: Record<string, number>, content: unknown[]) =>
        JSON.stringify({ type: "assistant", parent_tool_use_id: "toolu_task0001", message: { id, model: "claude-haiku-5-5", usage, content } });
    const transcript = [
        JSON.stringify({
            type: "assistant",
            message: {
                id: "m1",
                model: "claude-sonnet-5-5",
                usage: { input_tokens: 1000 },
                content: [{ type: "tool_use", id: "toolu_task0001", name: "Task", input: { subagent_type: "Explore", prompt: "find" } }]
            }
        }),
        sub("s1", { input_tokens: 500 }, [{ type: "tool_use", id: "r1", name: "Read", input: { file_path: abs("docs/a.md") } }]),
        JSON.stringify({
            type: "user",
            parent_tool_use_id: "toolu_task0001",
            message: { content: [{ type: "tool_result", tool_use_id: "r1", content: "x".repeat(4000) }] }
        }),
        sub("s2", { input_tokens: 1600 }, [{ type: "text", text: "found" }]),
        toolResult("toolu_task0001", "summary"),
        JSON.stringify({ type: "assistant", message: { id: "m2", model: "claude-sonnet-5-5", usage: { input_tokens: 1100 }, content: [] } })
    ].join("\n");
    const usage = parseClaudeContext(transcript, WS, STARTING);
    // The subagent's context grew by 1,100: docs/a.md (1,000 estimated) and its Read call.
    const k = (1_100 * 1000) / (1000 + w({ file_path: abs("docs/a.md") }));
    assert.deepEqual(
        usage.requests.map((r) => [r.index, r.agent, r.model, r.knowledgeTokensInContext]),
        [
            [1, "main", "claude-sonnet-5-5", 0],
            [2, "Explore:task0001", "claude-haiku-5-5", 0],
            [3, "Explore:task0001", "claude-haiku-5-5", Math.round(k)],
            [4, "main", "claude-sonnet-5-5", 0]
        ]
    );
    const summary = summarizeContext(usage);
    assert.equal(summary.subagentRequests, 2);
    assert.equal(summary.mainMaxContextTokens, 1100);
    assert.equal(summary.subagentKnowledgeTokensInContext, Math.round(k));
    const perTarget = summarizeKnowledgeTargets(usage).get("docs/a.md")!;
    assert.ok(Math.abs(perTarget.carriedTokens - k) < 1e-6);
    assert.deepEqual([...perTarget.agents], ["Explore:task0001"]);
    // The subagent gathered 1,100 tokens and returned "summary" (7 characters, 2 tokens); the main agent made 1
    // request after the result, so it carried 1,098 fewer tokens than had it read docs/a.md itself.
    assert.deepEqual(usage.subagents, [
        {
            agent: "Explore:task0001",
            type: "Explore",
            model: "claude-haiku-5-5",
            requests: 2,
            firstRequest: 2,
            lastRequest: 3,
            gatheredTokens: 1100,
            returnedTokens: 2,
            mainRequestsAfter: 1,
            estimatedCarriedTokensSaved: 1098
        }
    ]);
    assert.equal(summary.subagentGatheredTokens, 1100);
    assert.equal(summary.subagentReturnedTokens, 2);
    assert.equal(summary.subagentsParallel, false);
    assert.deepEqual(summary.subagentModels, ["claude-haiku-5-5"]);
    assert.equal(summary.estimatedMainCarriedTokensSaved, 1098);

    // A result too large to send is saved to a file; its full size counts as returned.
    const persisted = parseClaudeContext(
        transcript.replace(toolResult("toolu_task0001", "summary"), toolResult("toolu_task0001", "<persisted-output>\nOutput too large (8.0KB). Full output saved to: x.json")),
        WS,
        STARTING
    );
    assert.equal(persisted.subagents![0]!.returnedTokens, 2048);
    assert.equal(persisted.subagents![0]!.estimatedCarriedTokensSaved, 0);
});

test("API declaration lookups: reads, searches and shell commands, with what was looked up", () => {
    const api = "node_modules/@spotfire/mods-api/action-mods/api.d.ts";
    assert.deepEqual(apiLookupOf("Read", { file_path: abs(api), offset: 100, limit: 50 }, WS), {
        target: api,
        query: "lines 100-149",
        command: "",
        partial: true
    });
    assert.deepEqual(apiLookupOf("Read", { file_path: abs(api) }, WS), { target: api, query: "", command: "", partial: false });
    assert.deepEqual(apiLookupOf("Grep", { pattern: "LimitingMarkingsEmpty", path: abs("node_modules/@spotfire/mods-api") }, WS), {
        target: "node_modules/@spotfire/mods-api",
        query: "LimitingMarkingsEmpty",
        command: "",
        partial: true
    });
    assert.deepEqual(apiLookupOf("Bash", { command: `cd C:/ws && A=${api}; sed -n 100,140p $A; grep -nE "class (Marking|Page)" $A | head -20` }, WS), {
        target: api,
        query: "lines 100-140; class (Marking|Page)",
        command: `cd C:/ws && A=${api}; sed -n 100,140p $A; grep -nE "class (Marking|Page)" $A | head -20`,
        partial: true
    });
    assert.equal(apiLookupOf("Bash", { command: `grep -n X /c/mods-eval/t-1/ws/${api}` }, WS)!.target, api);
    // No pattern to extract: the command without its leading cd.
    assert.equal(apiLookupOf("Bash", { command: `cd C:/ws && wc -l ${api}` }, WS)!.query, `wc -l ${api}`);
    assert.equal(apiLookupOf("Read", { file_path: abs("docs/spotfire-api/pitfalls.md") }, WS), null);
    assert.equal(apiLookupOf("Grep", { pattern: "x", path: abs("src") }, WS), null);
    assert.equal(apiLookupOf("Bash", { command: "npm run build" }, WS), null);

    const grep = { pattern: "AddCalculatedColumn", path: abs(api) };
    const read = { file_path: abs("docs/spotfire-api/pitfalls.md") };
    const transcript = [
        assistant("m1", { input_tokens: 100 }, [tu("a1", "Grep", grep), tu("a2", "Read", read)]),
        toolResult("a1", "y".repeat(800)),
        toolResult("a2", "x".repeat(40)),
        assistant("m2", { input_tokens: 1_310 }, [])
    ].join("\n");
    const usage = parseClaudeContext(transcript, WS, new Set(["docs/spotfire-api/pitfalls.md"]));
    // The context grew by 1,210: the lookup (200 estimated), pitfalls.md (10) and the two calls.
    const tokens = Math.round((1_210 * 200) / (210 + w(grep) + w(read)));
    assert.deepEqual(
        usage.apiLookups.map((l) => [l.agent, l.requestIndex, l.tool, l.target, l.query, l.partial, l.tokens]),
        [["main", 1, "Grep", api, "AddCalculatedColumn", true, tokens]]
    );
    const summary = summarizeContext(usage);
    assert.equal(summary.apiLookups, 1);
    assert.equal(summary.apiTokensInContext, tokens);
});

test("shell query: grep, rg, findstr and Select-String patterns, sed line ranges, in order", () => {
    assert.equal(shellQuery(`grep -n -A 5 'get Title' x.d.ts`), "get Title");
    assert.equal(shellQuery(`rg "Is(Date|Time)" x; sed -n '10,20p' x`), "Is(Date|Time); lines 10-20");
    assert.equal(shellQuery(`Select-String -Path x -Pattern "HtmlTextArea" | Select -First 5`), "HtmlTextArea");
    assert.equal(shellQuery(`grep -c DataValueCursor x`), "DataValueCursor");
    assert.equal(shellQuery(`npm run build`), "");
});
