/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import {
    knowledgeTargets,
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

/** Three requests: the second crosses 100k; knowledge enters after the first and the second. */
export const TRANSCRIPT = [
    "not json",
    assistant("m1", { input_tokens: 10, cache_creation_input_tokens: 1000 }, [
        { type: "tool_use", id: "t1", name: "Read", input: { file_path: abs("docs/a.md") } }
    ]),
    toolResult("t1", "x".repeat(400)),
    assistant("m2", { input_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 50_000 }, [
        { type: "tool_use", id: "t2", name: "Bash", input: { command: "cat docs/b.md docs/c.md | head -5" } }
    ]),
    // Claude Code writes another event for the same message per content block.
    assistant("m2", { input_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 50_000 }, [
        { type: "tool_use", id: "t3", name: "Read", input: { file_path: abs("skills/mine/SKILL.md") } }
    ]),
    toolResult("t2", "y".repeat(80)),
    toolResult("t3", "z".repeat(4000)),
    assistant("m3", { input_tokens: 5, cache_read_input_tokens: 2000 }, [{ type: "text", text: "done" }])
].join("\n");

const STARTING = new Set(["docs/a.md", "docs/b.md", "docs/c.md", "AGENTS.md"]);

test("parses requests and the knowledge each one carried, leaving out files the agent wrote", () => {
    const usage = parseClaudeContext(TRANSCRIPT, WS, STARTING);
    assert.deepEqual(
        usage.requests.map((r) => [r.index, r.contextTokens, r.knowledgeTokensInContext, r.tools.join(";")]),
        [
            [1, 1010, 0, "Read"],
            [2, 110_000, 100, "Bash;Read"],
            [3, 2005, 120, ""]
        ]
    );
    assert.deepEqual(
        usage.reads.map((r) => [r.target, r.tool, r.requestIndex, r.tokens, r.partial]),
        [
            ["docs/a.md", "Read", 1, 100, false],
            ["docs/b.md", "Bash", 2, 10, true],
            ["docs/c.md", "Bash", 2, 10, true]
        ]
    );
    // Without the starting files, the agent's own SKILL.md counts too.
    assert.ok(parseClaudeContext(TRANSCRIPT, WS).reads.some((r) => r.target === "skills/mine/SKILL.md"));
});

test("summarizes context size, requests over 100k and carried knowledge, per run and per file", () => {
    const usage = parseClaudeContext(TRANSCRIPT, WS, STARTING);
    assert.deepEqual(summarizeContext(usage), {
        requests: 3,
        subagentRequests: 0,
        mainMaxContextTokens: 110_000,
        subagentKnowledgeTokensInContext: 0,
        maxContextTokens: 110_000,
        requestsOverThreshold: 1,
        firstRequestOverThreshold: 2,
        promptTokens: 113_015,
        promptTokensOverThreshold: 110_000,
        knowledgeTokensInContext: 120,
        knowledgeCarriedTokens: 220,
        knowledgeCarriedTokensOverThreshold: 100
    });
    const a = summarizeKnowledgeTargets(usage).get("docs/a.md")!;
    assert.deepEqual(
        { ...a, via: [...a.via] },
        {
            reads: 1,
            via: ["Read"],
            partialReads: 0,
            tokensIntoContext: 100,
            firstRequest: 1,
            carriedTokens: 200,
            carriedTokensOverThreshold: 100,
            agents: new Set(["main"])
        }
    );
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
    assert.deepEqual(
        usage.requests.map((r) => [r.index, r.agent, r.model, r.knowledgeTokensInContext]),
        [
            [1, "main", "claude-sonnet-5-5", 0],
            [2, "Explore:task0001", "claude-haiku-5-5", 0],
            [3, "Explore:task0001", "claude-haiku-5-5", 1000],
            [4, "main", "claude-sonnet-5-5", 0]
        ]
    );
    const summary = summarizeContext(usage);
    assert.equal(summary.subagentRequests, 2);
    assert.equal(summary.mainMaxContextTokens, 1100);
    assert.equal(summary.subagentKnowledgeTokensInContext, 1000);
    const perTarget = summarizeKnowledgeTargets(usage).get("docs/a.md")!;
    assert.equal(perTarget.carriedTokens, 1000);
    assert.deepEqual([...perTarget.agents], ["Explore:task0001"]);
});
