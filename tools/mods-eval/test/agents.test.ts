/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { ClaudeConversation, claudeLogin, claudeSettingsFile, describeClaudeEvent, parseClaudeStream } from "../src/agents/claudeCode.js";
import {
    checkInstructions,
    checkMcpServers,
    checkSkills,
    copilotInfraErrors,
    CopilotTurn,
    parseCopilotOtel
} from "../src/agents/copilotCli.js";
import { filesReadByShell } from "../src/agents/shellReads.js";
import { isolationStatus } from "../src/runner.js";
import { tempDir } from "./helpers.js";

const ws = path.resolve("/work/ws");

test("shell reads: cat, head, tail and Get-Content arguments, input redirects and cd", () => {
    const reads = (command: string) => filesReadByShell(command, ws).map((f) => path.relative(ws, f).split(path.sep).join("/"));
    assert.deepEqual(
        reads("cat mod-manifest.json && ls -R src && cat docs/a.md docs/b.md && cat src/x.ts"),
        ["mod-manifest.json", "docs/a.md", "docs/b.md", "src/x.ts"]
    );
    assert.deepEqual(reads("head -n 50 docs/a.md 2>/dev/null | grep x; tail -20 'docs/with space.md'"), [
        "docs/a.md",
        "docs/with space.md"
    ]);
    assert.deepEqual(reads("Get-Content -Path docs/a.md -TotalCount 5"), ["docs/a.md"]);
    assert.deepEqual(reads("wc -l < docs/a.md"), ["docs/a.md"]);
    assert.deepEqual(reads("cd docs && cat a.md; cd .. && cat b.md"), ["docs/a.md", "b.md"]);
    assert.deepEqual(reads("cd $HOME && cat a.md"), [], "after an unknown cd, relative paths are unknown");
    assert.deepEqual(reads("cat docs/*.md $F"), [], "globs and variables are not expanded");
    assert.deepEqual(reads("grep -n cat docs/a.md; npm run build 2>&1 | tail -15"), []);
    assert.deepEqual(
        reads("cat > src/x.ts <<'EOF'\ncat docs/inside-heredoc.md\nEOF\ncat docs/after.md"),
        ["docs/after.md"],
        "writes and here-document bodies are not reads"
    );
});

test("claude stream: files read with cat in Bash count as reads", () => {
    const text = JSON.stringify({
        type: "assistant",
        message: { content: [{ type: "tool_use", name: "Bash", input: { command: "cat docs/spotfire-api/overview.md" } }] }
    });
    assert.deepEqual(parseClaudeStream(text, ws, "m").fileReads, ["docs/spotfire-api/overview.md"]);
});

test("claude stream: distinct compiler errors for names that do not exist are counted", () => {
    const tsc =
        "src/a.ts(3,9): error TS2339: Property 'MarkerSizeAxis' does not exist on type 'ScatterPlot'.\n" +
        "src/a.ts(1,10): error TS2305: Module '\"spotfire/dxp/data\"' has no exported member 'Foo'.\n" +
        "src/a.ts(5,1): error TS2304: Cannot find name 'AddTargetTableParameters'.";
    const result = (content: unknown) => JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content }] } });
    // The same error from a second tsc run counts once; TS2304 (env.d.ts not generated yet) is not a made-up name.
    const text = [result(tsc), result([{ type: "text", text: tsc }])].join("\n");
    assert.equal(parseClaudeStream(text, ws, "m").apiNameErrors, 2);
    assert.equal(parseClaudeStream("", ws, "m").apiNameErrors, 0);
});

test("claude stream progress lines: session start, tool calls and result", () => {
    const describe = (event: unknown) => describeClaudeEvent(JSON.stringify(event), ws);
    assert.deepEqual(describe({ type: "system", subtype: "init", model: "claude-x" }), [
        "agent session started, model claude-x"
    ]);
    assert.deepEqual(
        describe({
            type: "assistant",
            message: {
                content: [
                    { type: "text", text: "thinking" },
                    { type: "tool_use", name: "Read", input: { file_path: path.join(ws, "docs", "a.md") } },
                    { type: "tool_use", name: "Bash", input: { command: "npm   run\nbuild" } },
                    { type: "tool_use", name: "mcp__spotfire__run_verification", input: { scriptId: "s1" } }
                ]
            }
        }),
        ["agent Read docs/a.md", "agent Bash npm run build", "agent mcp__spotfire__run_verification"]
    );
    assert.deepEqual(describe({ type: "result", num_turns: 3, total_cost_usd: 0.5 }), ["agent done (3 turns, $0.50)"]);
    assert.deepEqual(describe({ type: "result", is_error: true, result: "API Error: 403", num_turns: 1 }), [
        "agent error: API Error: 403 (1 turns)"
    ]);
    assert.deepEqual(describeClaudeEvent("not json", ws), []);
    assert.deepEqual(describe({ type: "user" }), []);
});

test("claude stream: usage, reads, searches, shell commands and init checks", () => {
    const lines = [
        {
            type: "system",
            subtype: "init",
            model: "claude-x",
            mcp_servers: [{ name: "spotfire", status: "connected" }],
            plugins: [{ name: "cc-plugin-agents-md", path: "builtin", source: "cc-plugin-agents-md@builtin" }],
            apiKeySource: "ANTHROPIC_API_KEY"
        },
        {
            type: "assistant",
            message: {
                content: [
                    { type: "text", text: "reading" },
                    { type: "tool_use", name: "Read", input: { file_path: path.join(ws, "docs", "pitfalls.md") } },
                    { type: "tool_use", name: "Grep", input: { pattern: "OutParam", path: path.join(ws, "docs") } },
                    { type: "tool_use", name: "Bash", input: { command: "npx tsc" } }
                ]
            }
        },
        "not json",
        {
            type: "result",
            num_turns: 7,
            total_cost_usd: 0.42,
            usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 },
            modelUsage: {
                "claude-sonnet-5-5": { inputTokens: 8, outputTokens: 15, cacheReadInputTokens: 20, cacheCreationInputTokens: 30, thinkingTokens: 5, costUSD: 0.4 },
                "claude-haiku-5-5": { inputTokens: 2, outputTokens: 5, cacheReadInputTokens: 10, cacheCreationInputTokens: 10, thinkingTokens: 1, costUSD: 0.02 }
            },
            subagent_stats: { spawned: 2, by_type: { Explore: 2 } }
        }
    ];
    const text = lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n");
    const parsed = parseClaudeStream(text, ws, "claude-x");
    assert.deepEqual(parsed.fileReads, ["docs/pitfalls.md"]);
    assert.deepEqual(parsed.searches, ["Grep OutParam docs"]);
    assert.deepEqual(parsed.shellCommands, ["npx tsc"]);
    assert.deepEqual(parsed.usage, {
        inputTokens: 10,
        outputTokens: 20,
        cacheReadTokens: 30,
        cacheCreationTokens: 40,
        costUsd: 0.42,
        aiUnits: null,
        turns: 7,
        models: {
            "claude-sonnet-5-5": { inputTokens: 8, outputTokens: 15, cacheReadTokens: 20, cacheCreationTokens: 30, thinkingTokens: 5, costUsd: 0.4 },
            "claude-haiku-5-5": { inputTokens: 2, outputTokens: 5, cacheReadTokens: 10, cacheCreationTokens: 10, thinkingTokens: 1, costUsd: 0.02 }
        },
        thinkingTokens: 6,
        subagentsSpawned: 2,
        subagentsByType: { Explore: 2 }
    });
    assert.equal(isolationStatus(parsed.checks), "verified");
});

test("claude stream: a wrong model or extra MCP server fails isolation; missing fields leave it unverified", () => {
    const init = (o: object) => JSON.stringify({ type: "system", subtype: "init", ...o });
    const wrong = parseClaudeStream(
        init({
            model: "claude-other",
            mcp_servers: [
                { name: "spotfire", status: "connected" },
                { name: "user-server", status: "connected" }
            ],
            plugins: [{ name: "user-plugin", path: "C:/Users/me/.claude/plugins/x", source: "user-plugin@market" }],
            apiKeySource: "ANTHROPIC_API_KEY"
        }),
        ws,
        "claude-x"
    );
    assert.deepEqual(
        wrong.checks.filter((c) => c.status === "fail").map((c) => c.name),
        ["model", "mcp servers", "plugins"]
    );
    assert.equal(isolationStatus(wrong.checks), "failed");
    assert.equal(isolationStatus(parseClaudeStream(init({ model: "claude-x" }), ws, "claude-x").checks), "unverified");
    assert.equal(isolationStatus(parseClaudeStream("", ws, "claude-x").checks), "unverified");
});

test("claude login: Vertex AI from the shell, with every required variable named when missing", async () => {
    const dir = await tempDir();
    const adc = path.join(dir, "adc.json");
    await writeFile(adc, "{}");
    const vertex = claudeLogin({
        CLAUDE_CODE_USE_VERTEX: "1",
        ANTHROPIC_VERTEX_PROJECT_ID: "p",
        CLOUD_ML_REGION: "global",
        GOOGLE_APPLICATION_CREDENTIALS: adc,
        ANTHROPIC_VERTEX_BASE_URL: "https://gateway.example",
        VERTEX_REGION_CLAUDE_HAIKU_4_5: "us-east5",
        ANTHROPIC_API_KEY: "sk-not-used",
        ANTHROPIC_MODEL: "not-passed"
    });
    assert.equal(vertex.mode, "vertex");
    assert.deepEqual(vertex.problems, []);
    assert.equal(vertex.expectedKeySource, "none");
    assert.deepEqual(Object.keys(vertex.env).sort(), [
        "ANTHROPIC_VERTEX_BASE_URL",
        "ANTHROPIC_VERTEX_PROJECT_ID",
        "CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK",
        "CLAUDE_CODE_SKIP_MODEL_ACCESS_MEMORY",
        "CLAUDE_CODE_USE_VERTEX",
        "CLOUD_ML_REGION",
        "GOOGLE_APPLICATION_CREDENTIALS",
        "VERTEX_REGION_CLAUDE_HAIKU_4_5"
    ]);

    const incomplete = claudeLogin({ CLAUDE_CODE_USE_VERTEX: "true", GOOGLE_APPLICATION_CREDENTIALS: path.join(dir, "nope.json") });
    assert.deepEqual(
        incomplete.problems.map((p) => p.split(" ")[0]),
        ["ANTHROPIC_VERTEX_PROJECT_ID", "CLOUD_ML_REGION", "GOOGLE_APPLICATION_CREDENTIALS"]
    );

    const key = claudeLogin({ ANTHROPIC_API_KEY: "sk" });
    assert.deepEqual([key.mode, key.env, key.problems], ["api-key", { ANTHROPIC_API_KEY: "sk" }, []]);
    assert.equal(claudeLogin({}).problems.length, 1);
});

test("claude stream: a model API error is reported, and Vertex expects apiKeySource none", () => {
    // Shapes as printed by Claude Code 2.1.318 with Vertex AI and unusable credentials.
    const text = [
        { type: "system", subtype: "init", model: "claude-x@1", mcp_servers: [{ name: "spotfire", status: "connected" }], plugins: [], apiKeySource: "none" },
        { type: "result", is_error: true, terminal_reason: "api_error", result: "API Error: Could not load Google Cloud credentials", num_turns: 1 }
    ]
        .map((l) => JSON.stringify(l))
        .join("\n");
    const parsed = parseClaudeStream(text, ws, "claude-x@1", "none");
    assert.match(parsed.apiError!, /Could not load Google Cloud credentials/);
    assert.equal(isolationStatus(parsed.checks), "verified");
    assert.equal(isolationStatus(parseClaudeStream(text, ws, "claude-x@1").checks), "failed", "API-key runs expect ANTHROPIC_API_KEY");

    const ok = JSON.stringify({ type: "result", is_error: false, api_error_status: null, num_turns: 3 });
    assert.equal(parseClaudeStream(ok, ws, "m").apiError, null);
});

test("copilot preflight checks flag configuration from outside the workspace", () => {
    const inside = JSON.stringify([{ id: "a", sourcePath: path.join(ws, "AGENTS.md") }]);
    const outside = JSON.stringify([{ id: "b", sourcePath: path.resolve("/home/me/.copilot/copilot-instructions.md") }]);
    assert.equal(checkInstructions(inside, ws).status, "pass");
    assert.equal(checkInstructions(outside, ws).status, "fail");
    assert.equal(checkInstructions("not json", ws).status, "unknown");

    const pkg = { packageDir: path.resolve("/harness/node_modules/@github/copilot") };
    const skills = (p: string) => JSON.stringify([{ name: "s", source: "personal", path: p, enabled: true }]);
    assert.equal(checkSkills(skills(path.join(pkg.packageDir, "skills/x")), ws, pkg).status, "pass");
    assert.equal(checkSkills(skills(path.resolve("/home/me/.agents/skills/x")), ws, pkg).status, "fail");

    // Shapes as printed by Copilot CLI 1.0.105.
    assert.equal(checkMcpServers(JSON.stringify({ mcpServers: {} })).status, "pass");
    assert.equal(checkMcpServers(JSON.stringify({ mcpServers: { "my-server": { type: "http" } } })).status, "fail");
    assert.equal(checkInstructions(JSON.stringify([{ id: "model-agents-md", sourcePath: "AGENTS.md" }]), ws).status, "pass");
    const builtin = JSON.stringify([{ name: "x", source: "builtin", path: path.resolve("/sealed/home/.copilot-cache/builtin/x") }]);
    assert.equal(checkSkills(builtin, ws, pkg).status, "pass");
});

test("copilot telemetry: usage from the top-level agent span, reads from view calls, AGENTS.md in the instructions", () => {
    const attr = (o: Record<string, unknown>) =>
        Object.entries(o).map(([key, v]) => ({
            key,
            value: typeof v === "number" ? { intValue: String(v) } : { stringValue: String(v) }
        }));
    const span = (name: string, attributes: Record<string, unknown>) => ({ name, attributes: attr(attributes) });
    const otlp = {
        resourceSpans: [
            {
                scopeSpans: [
                    {
                        spans: [
                            span("invoke_agent", {
                                "gen_ai.operation.name": "invoke_agent",
                                "server.address": "api.githubcopilot.com",
                                "gen_ai.request.model": "claude-x",
                                "gen_ai.usage.input_tokens": 100,
                                "gen_ai.usage.output_tokens": 50,
                                "github.copilot.turn_count": 3,
                                "github.copilot.nano_aiu": 2_000_000_000,
                                "gen_ai.system_instructions": JSON.stringify([{ content: "# Spotfire AI plugin project\nrules" }])
                            }),
                            span("invoke_agent explore", { "gen_ai.operation.name": "invoke_agent", "gen_ai.usage.input_tokens": 999 }),
                            span("execute_tool view", {
                                "gen_ai.operation.name": "execute_tool",
                                "gen_ai.tool.name": "view",
                                "gen_ai.tool.call.arguments": JSON.stringify({ path: path.join(ws, "docs", "a.md") })
                            }),
                            span("execute_tool powershell", {
                                "gen_ai.operation.name": "execute_tool",
                                "gen_ai.tool.name": "powershell",
                                "gen_ai.tool.call.arguments": JSON.stringify({ command: "npm run build" })
                            })
                        ]
                    }
                ]
            }
        ]
    };
    const parsed = parseCopilotOtel(JSON.stringify(otlp), ws, "claude-x", "# Spotfire AI plugin project\n\nmore");
    assert.equal(parsed.usage!.inputTokens, 100, "subagent spans are not added to the total");
    assert.equal(parsed.usage!.turns, 3);
    assert.equal(parsed.usage!.aiUnits, 2);
    assert.deepEqual(parsed.fileReads, ["docs/a.md"]);
    assert.deepEqual(parsed.shellCommands, ["npm run build"]);
    assert.equal(isolationStatus(parsed.checks), "verified");
    assert.match(parsed.checks.find((c) => c.name === "AGENTS.md loaded")!.detail, /1 time/);

    const empty = parseCopilotOtel("", ws, "claude-x", "# x");
    assert.equal(empty.fileReads, null, "no telemetry means reads are unknown, not empty");
    assert.equal(isolationStatus(empty.checks), "unverified");
});

test("claude stream: a second turn adds its tokens and turns; cost is the session's", () => {
    const result = (turns: number, out: number, cost: number) =>
        JSON.stringify({
            type: "result",
            num_turns: turns,
            total_cost_usd: cost,
            usage: { input_tokens: 1, output_tokens: out, cache_read_input_tokens: 10, cache_creation_input_tokens: 5 },
            modelUsage: { "claude-x": { inputTokens: 2, outputTokens: out, costUSD: cost } }
        });
    const parsed = parseClaudeStream([result(30, 7000, 0.28), result(1, 100, 0.43)].join("\n"), "/ws", "claude-x");
    assert.equal(parsed.usage!.turns, 31);
    assert.equal(parsed.usage!.outputTokens, 7100);
    assert.equal(parsed.usage!.cacheReadTokens, 20);
    assert.equal(parsed.usage!.costUsd, 0.43);
    assert.equal(parsed.usage!.models!["claude-x"]!.costUsd, 0.43);
});

test("claude conversation: the prompt first, background outputs, a reply per turn, a reconnect when the user restarts, then the end", async () => {
    const written: Record<string, unknown>[] = [];
    let ended = false;
    const outputs: string[] = [];
    const answers = ["restart", null];
    const conversation = new ClaudeConversation(
        {
            async onTurnEnd(message, controls) {
                const answer = answers.shift();
                if (answer === "restart") {
                    await controls.restartMcpServer();
                    return `restarted after: ${message}`;
                }
                return null;
            },
            onBackgroundOutput: (file) => outputs.push(file)
        },
        (m) => {
            written.push(m as Record<string, unknown>);
            const request = (m as { type?: string; request_id?: string }).type === "control_request" ? (m as { request_id: string }) : null;
            if (request) {
                // Claude Code answers a control request on stdout.
                setImmediate(() =>
                    conversation.onLine(JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: request.request_id } }))
                );
            }
        },
        () => (ended = true)
    );
    const line = (o: object) => conversation.onLine(JSON.stringify(o));
    const settle = () => new Promise((r) => setTimeout(r, 20));
    conversation.start("Build the mod.");
    line({ type: "user", parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "Command running in background with ID: b1. Output is being written to: C:\\T\\tasks\\b1.output. You will be notified." }] } });
    line({ type: "assistant", parent_tool_use_id: "task-1", message: { content: [{ type: "text", text: "a subagent's words" }] } });
    line({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "text", text: "Please restart the spotfire MCP server." }] } });
    line({ type: "result", is_error: false });
    await settle();
    line({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "text", text: "All levels passed." }] } });
    line({ type: "result", is_error: false });
    await settle();

    assert.deepEqual(outputs, ["C:\\T\\tasks\\b1.output"]);
    assert.deepEqual(
        written.map((m) => (m.type === "control_request" ? (m.request as { subtype: string }).subtype : (m.message as { content: { text: string }[] }).content[0]!.text)),
        ["Build the mod.", "mcp_reconnect", "restarted after: Please restart the spotfire MCP server."]
    );
    assert.equal(ended, true);
    assert.equal(conversation.endedCleanly, true, "the user had nothing more to say");
});
test("copilot turn: the last message, tool output with a pairing URL, and the end after a quiet turn end or the result", async () => {
    const ev = (type: string, data: Record<string, unknown> = {}) => JSON.stringify({ type, data });
    const ended: string[] = [];
    const outputs: string[] = [];
    const turn = new CopilotTurn({ quietMs: 30, onOver: (why) => ended.push(why), onToolOutput: (id, text) => outputs.push(`${id}:${text}`) });
    turn.onLine(ev("assistant.turn_start"));
    turn.onLine(ev("tool.execution_start", { toolName: "powershell" }));
    turn.onLine(ev("tool.execution_partial_result", { toolCallId: "t1", partialOutput: "Watching for file changes" }));
    turn.onLine(ev("tool.execution_partial_result", { toolCallId: "t1", partialOutput: "Connect Spotfire to http://127.0.0.1:6300/#key=ab" }));
    turn.onLine(ev("assistant.message", { content: "Pair it: Connect Spotfire to http://127.0.0.1:6300/#key=ab" }));
    turn.onLine(ev("assistant.turn_end"));
    // A new turn (the agent goes on, e.g. after a notification) cancels the end.
    turn.onLine(ev("assistant.turn_start"));
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(ended.length, 0);
    turn.onLine(ev("assistant.message", { content: "" }));
    turn.onLine(ev("assistant.turn_end"));
    // Background output after the turn end doesn't keep the turn open.
    turn.onLine(ev("tool.execution_partial_result", { toolCallId: "t1", partialOutput: "File change detected" }));
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(ended, ["quiet"]);
    assert.equal(turn.lastText, "Pair it: Connect Spotfire to http://127.0.0.1:6300/#key=ab");
    assert.deepEqual(outputs, ["t1:Connect Spotfire to http://127.0.0.1:6300/#key=ab"]);

    const exiting = new CopilotTurn({ quietMs: 10_000, onOver: (why) => ended.push(why) });
    exiting.onLine(ev("assistant.turn_end"));
    exiting.onLine(ev("result"));
    exiting.dispose();
    assert.deepEqual(ended, ["quiet", "result"]);
});

test("copilot telemetry: usage sums the model requests' chat spans, which a stopped turn still writes", () => {
    const chat = (input: number, output: number, cacheRead: number, nano: number) =>
        JSON.stringify({
            name: "chat claude-x",
            attributes: {
                "gen_ai.operation.name": "chat",
                "gen_ai.request.model": "claude-x",
                "gen_ai.usage.input_tokens": input,
                "gen_ai.usage.output_tokens": output,
                "gen_ai.usage.cache_read_input_tokens": cacheRead,
                "gen_ai.usage.cache_creation_input_tokens": 1,
                "github.copilot.nano_aiu": nano
            }
        });
    const parsed = parseCopilotOtel([chat(100, 10, 50, 1e9), chat(200, 20, 150, 5e8)].join("\n"), ws, "claude-x", null);
    assert.equal(parsed.usage?.inputTokens, 300);
    assert.equal(parsed.usage?.outputTokens, 30);
    assert.equal(parsed.usage?.cacheReadTokens, 200);
    assert.equal(parsed.usage?.cacheCreationTokens, 2);
    assert.equal(parsed.usage?.aiUnits, 1.5);
    assert.equal(parsed.usage?.turns, 2);
    assert.equal(parsed.checks.find((c) => c.name === "model")?.status, "pass");
});

test("copilot: a refused account or a policy without third-party MCP servers is an infrastructure error", () => {
    assert.equal(copilotInfraErrors("Error: Access denied by policy settings (Request ID: x)", "").length, 1);
    const policy = JSON.stringify({ type: "session.warning", data: { message: "Third-party MCP servers are disabled by your organization's Copilot policy." } });
    assert.match(copilotInfraErrors("", policy)[0]!, /spotfire server can't load/);
    assert.deepEqual(copilotInfraErrors("", JSON.stringify({ type: "assistant.message" })), []);
});

test("claude login: an AI gateway with a token helper, run through the wrapper against the user's real home", async () => {
    const source = {
        ANTHROPIC_BASE_URL: "https://gw.example",
        ANTHROPIC_CUSTOM_HEADERS: "x-portkey-config: pc-x",
        CLAUDE_CODE_API_KEY_HELPER_TTL_MS: "300000",
        MODS_EVAL_API_KEY_HELPER: "C:/me/csg-auth.exe token",
        USERPROFILE: "C:\\Users\\me",
        HOME: "C:\\Users\\me",
        ANTHROPIC_MODEL: "not-passed"
    };
    const gw = claudeLogin(source);
    assert.equal(gw.mode, "gateway");
    assert.deepEqual(gw.problems, []);
    assert.equal(gw.expectedKeySource, "apiKeyHelper");
    assert.equal(gw.env.ANTHROPIC_BASE_URL, "https://gw.example");
    assert.equal(gw.env.ANTHROPIC_CUSTOM_HEADERS, "x-portkey-config: pc-x");
    assert.equal(gw.env.ANTHROPIC_MODEL, undefined);
    assert.equal(JSON.parse(gw.env.MODS_EVAL_API_KEY_HELPER_ENV!).USERPROFILE, "C:\\Users\\me");
    assert.match(String(gw.settings?.apiKeyHelper), /api-key-helper\.mjs"$/);

    const dir = await tempDir();
    const base = path.join(dir, "base.json");
    await writeFile(base, JSON.stringify({ permissions: { deny: ["WebFetch"] } }));
    const merged = await claudeSettingsFile(gw, base, dir);
    assert.deepEqual(Object.keys(JSON.parse(await readFile(merged!, "utf8"))).sort(), ["apiKeyHelper", "permissions"]);
    assert.equal(await claudeSettingsFile(claudeLogin({ ANTHROPIC_API_KEY: "k" }), base, dir), base);

    const conflicting = claudeLogin({ ...source, CLAUDE_CODE_USE_VERTEX: "1", ANTHROPIC_CUSTOM_HEADERS: "" });
    assert.equal(conflicting.problems.length, 2);
});
