/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { McpClient } from "../src/mcpClient.js";
import { startMcpProxy } from "../src/mcpProxy.js";
import type { TrajectoryLog } from "../src/types.js";
import { startFakeMcpServer, tempDir } from "./helpers.js";

for (const mode of ["json", "sse"] as const) {
    test(`proxy forwards and logs tool calls (${mode} responses)`, async () => {
        const upstream = await startFakeMcpServer(mode);
        const dir = await tempDir();
        const logPath = path.join(dir, "trajectory.json");
        const proxy = await startMcpProxy({ upstreamUrl: upstream.url, upstreamToken: "s3cret-token", port: 0, logPath });
        try {
            const client = new McpClient(proxy.url);
            await client.initialize();
            const tools = await client.listTools();
            assert.deepEqual(
                tools.map((t) => t.name),
                ["run_verification", "describe_analysis"]
            );
            const ok = (await client.callTool("run_verification", { scriptId: "a" })) as { isError: boolean };
            assert.equal(ok.isError, false);
            const bad = (await client.callTool("run_verification", { scriptId: "b", fail: true })) as { isError: boolean };
            assert.equal(bad.isError, true);
            await assert.rejects(client.callTool("no_such_tool", {}), /unknown tool/);
            await client.close();
        } finally {
            await proxy.stop();
            await upstream.close();
        }

        const log = JSON.parse(await readFile(logPath, "utf8")) as TrajectoryLog;
        assert.equal(log.initializeSeen, true);
        assert.deepEqual(log.listedTools, ["describe_analysis", "run_verification"]);
        assert.deepEqual(
            log.calls.map((c) => [c.seq, c.tool, c.isError, c.rpcError?.code ?? null]),
            [
                [1, "run_verification", false, null],
                [2, "run_verification", true, null],
                [3, "no_such_tool", null, -32602]
            ]
        );
        assert.deepEqual(log.calls[0]!.arguments, { scriptId: "a" });
        assert.ok(log.calls.every((c) => c.responseAt !== null && c.durationMs !== null));
        assert.equal(log.calls[0]!.sessionId, "session-1");
        assert.equal(log.methodCounts["notifications/initialized"], 1);

        assert.ok(upstream.authHeaders.every((h) => h === "Bearer s3cret-token"));
        assert.ok(!(await readFile(logPath, "utf8")).includes("s3cret-token"), "the token must not be logged");
    });
}

test("proxy reports an unreachable upstream as 502 and records it", async () => {
    const proxy = await startMcpProxy({ upstreamUrl: "http://127.0.0.1:1/mcp", port: 0 });
    try {
        await assert.rejects(new McpClient(proxy.url).initialize(), /HTTP 502/);
    } finally {
        const log = await proxy.stop();
        assert.equal(log.initializeSeen, false);
        assert.equal(log.httpErrors.length, 1);
    }
});
