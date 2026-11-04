/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { McpClient, McpError } from "../src/mcpClient.js";
import { loadMockSpec, startMockSpotfire, type MockSpotfire } from "../src/mockSpotfire.js";
import { defaultMockSpec } from "../src/paths.js";
import { ValidationError } from "../src/parser.js";
import { tempDir } from "./helpers.js";

const MANIFEST = {
    scripts: [
        {
            id: "describe-table",
            file: "build/tools/describe-table.js",
            readOnly: true,
            parameters: [{ name: "dataTable", type: "DataTable" }]
        },
        { id: "not-built", file: "build/tools/not-built.js", parameters: [] },
        {
            id: "add-column",
            file: "build/actions/add-column.js",
            parameters: [
                { name: "dataTable", type: "DataTable" },
                { name: "expression", type: "String" },
                { name: "label", type: "String", optional: true }
            ]
        }
    ]
};

let devServer: http.Server;
let devServerUrl: string;
let mock: MockSpotfire;
let client: McpClient;

/** Stands in for `npm run server`: serves the manifest and the built files. */
before(async () => {
    const files: Record<string, string> = {
        "/mod-manifest.json": JSON.stringify(MANIFEST),
        "/build/tools/describe-table.js": "// built",
        "/build/actions/add-column.js": "// built"
    };
    devServer = http.createServer((req, res) => {
        const body = files[req.url ?? ""];
        res.writeHead(body === undefined ? 404 : 200).end(body);
    });
    await new Promise<void>((resolve) => devServer.listen(0, "127.0.0.1", resolve));
    devServerUrl = `http://127.0.0.1:${(devServer.address() as { port: number }).port}`;

    const dir = await tempDir();
    const specFile = path.join(dir, "spec.json");
    await writeFile(
        specFile,
        JSON.stringify({
            devServerUrl,
            analysis: { tables: [{ name: "Sales", columns: [{ name: "Amount", dataType: "Real" }] }] },
            tools: [
                {
                    name: "run_verification",
                    description: "Runs a script",
                    inputSchema: { type: "object", required: ["scriptId"] },
                    handler: "run-verification",
                    rules: [
                        {
                            when: [{ path: "scriptId", equals: "describe-table" }],
                            result: { content: [{ type: "text", text: '{"rowCount":3}' }], isError: false }
                        }
                    ]
                },
                {
                    name: "list_tables",
                    description: "Lists tables",
                    rules: [{ result: { content: [{ type: "text", text: "Sales" }] } }]
                }
            ]
        })
    );
    mock = await startMockSpotfire(await loadMockSpec(specFile), { port: 0 });
    client = new McpClient(mock.url);
    await client.initialize();
});

after(async () => {
    await client.close();
    await mock.stop();
    await new Promise((resolve) => devServer.close(resolve));
});

const text = (result: unknown) => (result as { content: { text: string }[] }).content[0]!.text;
const isError = (result: unknown) => (result as { isError?: boolean }).isError === true;

test("lists the tools from the spec", async () => {
    assert.deepEqual(
        (await client.listTools()).map((t) => t.name),
        ["run_verification", "list_tables"]
    );
});

test("run_verification: a matching rule decides the result once the script is valid", async () => {
    const result = await client.callTool("run_verification", { scriptId: "describe-table", arguments: { dataTable: "Sales" } });
    assert.equal(isError(result), false);
    assert.equal(text(result), '{"rowCount":3}');
});

test("run_verification: a valid script without a rule is reported as valid but not executed", async () => {
    const result = await client.callTool("run_verification", {
        scriptId: "add-column",
        arguments: { dataTable: "Sales", expression: "[Amount] * 2" }
    });
    assert.equal(isError(result), false);
    assert.equal(JSON.parse(text(result)).simulated, true);
});

test("run_verification: reports what Spotfire would reject", async () => {
    const cases: [Record<string, unknown>, RegExp][] = [
        [{}, /Missing required argument\(s\): scriptId/],
        [{ scriptId: "nope" }, /no script "nope".*describe-table/],
        [{ scriptId: "not-built" }, /does not serve build\/tools\/not-built\.js.*npm run build/],
        [{ scriptId: "add-column", arguments: { dataTable: "Sales" } }, /Missing argument\(s\).*expression/],
        [{ scriptId: "add-column", arguments: { dataTable: "Sales", expression: "1", extra: 1 } }, /no parameter\(s\) extra/],
        [{ scriptId: "describe-table", arguments: { dataTable: "Orders" } }, /no data table "Orders".*Sales/]
    ];
    for (const [args, message] of cases) {
        const result = await client.callTool("run_verification", args);
        assert.equal(isError(result), true, JSON.stringify(args));
        assert.match(text(result), message);
    }
});

test("run_verification: an unreachable dev server is reported to the agent", async () => {
    const spec = await loadMockSpec(defaultMockSpec);
    spec.devServerUrl = "http://127.0.0.1:1";
    const server = await startMockSpotfire(spec, { port: 0 });
    const c = new McpClient(server.url);
    try {
        await c.initialize();
        const result = await c.callTool("run_verification", { scriptId: "describe-table" });
        assert.equal(isError(result), true);
        assert.match(text(result), /could not reach the dev server.*npm run server/);
    } finally {
        await c.close();
        await server.stop();
    }
});

test("rule-only tools answer from their rules; unknown tools are a protocol error", async () => {
    assert.equal(text(await client.callTool("list_tables")), "Sales");
    await assert.rejects(client.callTool("deploy"), (e: unknown) => e instanceof McpError && e.code === -32602);
});

test("the shipped spec is valid", async () => {
    const spec = await loadMockSpec(defaultMockSpec);
    assert.deepEqual(
        spec.tools.map((t) => t.name),
        ["run_verification"]
    );
    const rule = spec.tools[0]!.rules[0]!;
    JSON.parse(text(rule.result));
    assert.ok((await readFile(defaultMockSpec, "utf8")).includes("handler: run-verification"));
});

test("an invalid spec reports every problem", async () => {
    const dir = await tempDir();
    const file = path.join(dir, "bad.yaml");
    await writeFile(file, "tools:\n  - { name: a }\n  - { name: a, handler: other, rules: [{ when: [] }] }\n");
    await assert.rejects(loadMockSpec(file), (e: unknown) => {
        const errors = (e as ValidationError).errors.join("\n");
        for (const fragment of ["tools[0]: needs a handler or at least one rule", "tools[1].handler: must be one of", "tools[1].rules[0].result: is required", "tools: tool names must be unique"]) {
            assert.ok(errors.includes(fragment), `missing "${fragment}" in:\n${errors}`);
        }
        return true;
    });
});
