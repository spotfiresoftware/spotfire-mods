/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { asClaudeCalls, parseCopilotContext } from "../src/copilotContext.js";
import { summarizeKnowledgeTargets } from "../src/contextUsage.js";

const WS = path.resolve("ws-root");
const abs = (rel: string) => path.join(WS, rel);
const API = "node_modules/@spotfire/mods-api/action-mods/api.d.ts";

const ev = (type: string, data: Record<string, unknown>) => JSON.stringify({ type, data });
const message = (...ids: string[]) => ev("assistant.message", { content: "", toolRequests: ids.map((toolCallId) => ({ toolCallId })) });
const start = (id: string, toolName: string, args: Record<string, unknown>) =>
    ev("tool.execution_start", { toolCallId: id, toolName, arguments: args });
const done = (id: string, content: string, detailedContent?: string) =>
    ev("tool.execution_complete", { toolCallId: id, success: true, result: { content, detailedContent } });

test("maps Copilot CLI tool calls to the Claude Code calls they match", () => {
    assert.deepEqual(asClaudeCalls("view", { path: "a.md", view_range: [100, 149] }), [
        { name: "Read", input: { file_path: "a.md", offset: 100, limit: 50 } }
    ]);
    // An open-ended range (-1) reads from the offset on.
    assert.deepEqual(asClaudeCalls("view", { path: "a.md", view_range: [10, -1] }), [{ name: "Read", input: { file_path: "a.md", offset: 10 } }]);
    assert.deepEqual(asClaudeCalls("grep", { pattern: "X", paths: ["a", "b"], glob: "*.ts", "-n": true }), [
        { name: "Grep", input: { pattern: "X", path: "a", glob: "*.ts" } },
        { name: "Grep", input: { pattern: "X", path: "b", glob: "*.ts" } }
    ]);
    assert.deepEqual(asClaudeCalls("grep", { pattern: "X", paths: "a" }), [{ name: "Grep", input: { pattern: "X", path: "a" } }]);
    assert.deepEqual(asClaudeCalls("glob", { pattern: "**/*.md" }), [{ name: "Glob", input: { pattern: "**/*.md" } }]);
    assert.deepEqual(asClaudeCalls("powershell", { command: "ls", initial_wait: 5 }), [{ name: "PowerShell", input: { command: "ls" } }]);
    assert.deepEqual(asClaudeCalls("skill", { skill: "spotfire-mod-design" }), [{ name: "Skill", input: { skill: "spotfire-mod-design" } }]);
    assert.deepEqual(asClaudeCalls("create", { path: "a.md", file_text: "x" }), []);
    assert.deepEqual(asClaudeCalls("view", {}), []);
});

test("Copilot CLI events: API lookups and knowledge reads, by request, with estimated tokens", () => {
    const pitfalls = "docs/spotfire-api/pitfalls.md";
    const skill = ".claude/skills/spotfire-mod-design/SKILL.md";
    const transcript = [
        "not json",
        ev("user.message", { content: "Build it" }),
        message("v1", "g1"),
        start("v1", "view", { path: abs(API), view_range: [37861, 37960] }),
        start("g1", "grep", { pattern: "class TextFileDataSource", paths: [abs(API)], "-n": true, output_mode: "content" }),
        done("v1", "a".repeat(400)),
        done("g1", "b".repeat(40)),
        message("k1", "p1", "s1", "o1"),
        start("k1", "skill", { skill: "spotfire-mod-design" }),
        start("p1", "powershell", { command: `Get-Content ${abs(pitfalls)}; Select-String -Path ${abs(API)} -Pattern 'ReplaceData'` }),
        start("s1", "view", { path: abs("src/scripts/actions/mine.ts") }),
        start("o1", "skill", { skill: "customize-cloud-agent" }),
        done("k1", 'Skill "spotfire-mod-design" loaded successfully.', "c".repeat(800)),
        done("p1", "d".repeat(80)),
        done("s1", "e".repeat(4000)),
        done("o1", "loaded", "f".repeat(400)),
        // A call whose start was not seen is ignored.
        done("zz", "g".repeat(400))
    ].join("\n");
    const usage = parseCopilotContext(transcript, WS, new Set([pitfalls, skill, "src/other.ts"]));

    assert.deepEqual(usage.requests, []);
    assert.deepEqual(
        usage.apiLookups.map((l) => [l.agent, l.requestIndex, l.tool, l.target, l.query, l.partial, l.tokens]),
        [
            ["main", 1, "view", API, "lines 37861-37960", true, 100],
            ["main", 1, "grep", API, "class TextFileDataSource", true, 10],
            // A command that reads both knowledge and the API shares its result between them.
            ["main", 2, "powershell", API, "ReplaceData", true, 10]
        ]
    );
    assert.deepEqual(
        usage.reads.map((r) => [r.requestIndex, r.tool, r.target, r.partial, r.tokens]),
        [
            [2, "skill", skill, false, 200],
            [2, "powershell", pitfalls, true, 10]
        ]
    );
    // No requests, so nothing is carried; the reads are still listed.
    const perFile = summarizeKnowledgeTargets(usage);
    assert.deepEqual([...perFile.keys()].sort(), [skill, pitfalls].sort());
    assert.equal(perFile.get(skill)!.carriedTokens, 0);
});
