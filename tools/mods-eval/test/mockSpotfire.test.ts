/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { getPath } from "../src/evaluator.js";
import { McpClient, McpError } from "../src/mcpClient.js";
import { loadMockSpec, startMockSpotfire, type MockSpotfire } from "../src/mockSpotfire.js";
import { defaultMockSpec } from "../src/paths.js";
import { ValidationError } from "../src/parser.js";
import { DEFAULT_AGENT_TOOLS, mockTableRef } from "../src/spotfireLive.js";
import { tempDir } from "./helpers.js";

const MANIFEST = {
    id: "starter",
    name: "Starter",
    type: "action",
    readOnlyScripts: [
        {
            id: "describe-table",
            file: "build/tools/describe-table.js",
            parameters: [{ name: "dataTable", type: "DataTable" }]
        }
    ],
    scripts: [
        {
            id: "add-column",
            name: "Add column",
            file: "build/actions/add-column.js",
            parameters: [
                { name: "dataTable", type: "DataTable" },
                { name: "expression", type: "String" },
                { name: "label", type: "String", optional: true }
            ]
        },
        { id: "unsafe", file: "build/actions/add-column.js", wrapInTransaction: false, parameters: [] }
    ]
};

let files: Record<string, string>;
let devServer: http.Server;
let devServerUrl: string;
let mock: MockSpotfire;
let client: McpClient;
const SALES = mockTableRef("Sales");

/** Stands in for `npm run server`: serves the manifest and the built files. */
before(async () => {
    files = {
        "/mod-manifest.json": JSON.stringify(MANIFEST),
        "/build/tools/describe-table.js": "// built",
        "/build/actions/add-column.js": "// built"
    };
    devServer = http.createServer((req, res) => {
        const body = files[req.url ?? ""];
        res.writeHead(body === undefined ? 404 : 200).end(body);
    });
    await new Promise<void>((resolve) => devServer.listen(0, "127.0.0.1", resolve));
    devServerUrl = `http://127.0.0.1:${(devServer.address() as { port: number }).port}/`;
    mock = await startMockSpotfire(await loadMockSpec(defaultMockSpec), { port: 0 });
    client = new McpClient(mock.url);
    await client.initialize();
});

after(async () => {
    await client.close();
    await mock.stop();
    await new Promise((resolve) => devServer.close(resolve));
});

const json = (result: unknown) => getPath(result, "json").value as Record<string, unknown>;

test("the shipped spec offers live Spotfire's tools that agents may use, and read_skill for the harness", async () => {
    const names = (await client.listTools()).map((t) => t.name);
    assert.deepEqual(names, [
        "get_current_context",
        "search_document_entities",
        "describe_document_entity",
        "connect_mod",
        "run_verification",
        "get_mod_status",
        "read_skill"
    ]);
    // read_skill serves the tasks' mcpChecks; the proxy keeps it from agents, as it is not in the allowlist.
    assert.deepEqual(
        names.filter((n) => !DEFAULT_AGENT_TOOLS.includes(n)),
        ["read_skill"]
    );
});

test("tables have addresses like Spotfire's, found by search and described with their columns", async () => {
    const search = json(await client.callTool("search_document_entities", { Type: "DataTable" }));
    assert.deepEqual(
        (search.hits as { label: string; ref: string }[]).map((h) => [h.label, h.ref]),
        [
            ["Sales", SALES],
            ["Targets", mockTableRef("Targets")]
        ]
    );
    assert.match(SALES, /^\/Data\/Tables\[[0-9a-f]{8}\]$/);
    const described = json(await client.callTool("describe_document_entity", { Refs: [SALES] }));
    const table = (described.entities as { rowCount: number; children: { name: string; dataType: string }[] }[])[0]!;
    assert.equal(table.rowCount, 1200);
    assert.deepEqual(table.children.map((c) => `${c.name}:${c.dataType}`).slice(0, 3), [
        "Region:String",
        "Product:String",
        "OrderDate:Date"
    ]);
    const context = (await client.callTool("get_current_context")) as { content: { text: string }[] };
    assert.ok(context.content[0]!.text.includes(`{{table:Sales|${SALES}}}`));
});

test("run_verification refuses a mod that is not connected, then passes once it is, without executing", async () => {
    const args = {
        modId: "starter",
        scriptId: "add-column",
        arguments: { dataTable: SALES, expression: "[Sales] * 2" }
    };
    assert.equal(json(await client.callTool("run_verification", args)).Error, "no_mod");

    const connected = json(await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false }));
    assert.equal(connected.Id, "starter");
    assert.deepEqual(connected.Scripts, [
        { Id: "add-column", Name: "Add column", ReadOnly: null, Internal: null, Undoable: null },
        { Id: "unsafe", Name: "unsafe", ReadOnly: null, Internal: null, Undoable: null },
        // A read-only script is internal unless it declares visibility public.
        { Id: "describe-table", Name: "describe-table", ReadOnly: true, Internal: true, Undoable: null }
    ]);
    const result = await client.callTool("run_verification", args);
    assert.equal((result as { isError: boolean }).isError, false);
    assert.equal(getPath(result, "json.Passed").value, true);
    assert.equal(getPath(result, "json.RanOnSnapshot").value, false);
    assert.match(String(getPath(result, "json.Script.Output").value), /not executed/);

    // Read-only scripts run on a snapshot, as in live Spotfire from sf-engr-dxp 8d95543.
    const readOnly = await client.callTool("run_verification", {
        modId: "starter",
        scriptId: "describe-table",
        arguments: { dataTable: SALES }
    });
    assert.equal(getPath(readOnly, "json.Passed").value, true);
    assert.equal(getPath(readOnly, "json.RanOnSnapshot").value, true);
    assert.equal(getPath(readOnly, "json.Script.ReadOnly").value, true);
    assert.equal(getPath(readOnly, "json.Script.Result").value, null);
    const status = json(await client.callTool("get_mod_status", {}));
    assert.equal((status.Mods as { Id: string }[])[0]!.Id, "starter");
});

test("run_verification refuses what live Spotfire refuses, with its error codes", async () => {
    await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false });
    const cases: [Record<string, unknown>, string, RegExp][] = [
        [{ modId: "starter", scriptId: "nope" }, "no_script", /Its scripts are: add-column, unsafe, describe-table/],
        [{ modId: "starter", scriptId: "unsafe" }, "unverifiable", /could not be undone/],
        [
            { modId: "starter", scriptId: "add-column", arguments: { dataTable: "Sales", expression: "1" } },
            "bad_arguments",
            /not the address of a data table/
        ],
        [
            { modId: "starter", scriptId: "add-column", arguments: { dataTable: SALES } },
            "bad_arguments",
            /`expression` is missing/
        ],
        [
            { modId: "starter", scriptId: "add-column", arguments: { dataTable: SALES, expression: "1", extra: 1 } },
            "bad_arguments",
            /`extra` is not a parameter/
        ],
        [
            {
                modId: "starter",
                scriptId: "add-column",
                arguments: { dataTable: SALES, expression: "1" },
                assertionScriptId: "nope"
            },
            "no_script",
            /'nope'/
        ]
    ];
    for (const [args, error, detail] of cases) {
        const result = json(await client.callTool("run_verification", args));
        assert.equal(result.Error, error, JSON.stringify(args));
        assert.match(String(result.Detail), detail);
    }
    const missing = (await client.callTool("run_verification", { scriptId: "add-column" })) as { isError: boolean };
    assert.equal(missing.isError, true);
});

test("a changed manifest must be connected again; connect_mod refuses servers it cannot read", async () => {
    await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false });
    files["/mod-manifest.json"] = JSON.stringify({ ...MANIFEST, version: "2.0" });
    try {
        const args = { modId: "starter", scriptId: "add-column", arguments: { dataTable: SALES, expression: "1" } };
        assert.equal(json(await client.callTool("run_verification", args)).Error, "manifest_changed");
        await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false });
        assert.equal(json(await client.callTool("run_verification", args)).Passed, true);
    } finally {
        files["/mod-manifest.json"] = JSON.stringify(MANIFEST);
    }
    assert.equal(json(await client.callTool("connect_mod", { ServerUrl: "http://example.com/" })).Error, "not_local");
    assert.equal(json(await client.callTool("connect_mod", { ServerUrl: "http://127.0.0.1:1/" })).Error, "not_read");
    delete files["/build/actions/add-column.js"];
    try {
        const notBuilt = json(await client.callTool("connect_mod", { ServerUrl: devServerUrl }));
        assert.equal(notBuilt.Error, "not_read");
        assert.match(String(notBuilt.Detail), /does not serve build\/actions\/add-column\.js/);
    } finally {
        files["/build/actions/add-column.js"] = "// built";
    }
    // Spotfire refuses a read-only script flagged under scripts (TS-88048), and one that declares a transaction.
    for (const [manifest, key] of [
        [{ ...MANIFEST, readOnlyScripts: [], scripts: [...MANIFEST.scripts, { ...MANIFEST.readOnlyScripts[0], readOnly: true }] }, "readOnly"],
        [{ ...MANIFEST, readOnlyScripts: [{ ...MANIFEST.readOnlyScripts[0], wrapInTransaction: false }] }, "wrapInTransaction"]
    ] as const) {
        files["/mod-manifest.json"] = JSON.stringify(manifest);
        try {
            const refused = json(await client.callTool("connect_mod", { ServerUrl: devServerUrl }));
            assert.equal(refused.Error, "not_read");
            assert.match(String(refused.Detail), new RegExp(`'${key}' is declared as a script property where it is not allowed`));
        } finally {
            files["/mod-manifest.json"] = JSON.stringify(MANIFEST);
        }
    }
});

test("a rule decides run_verification's result once its checks pass; rule-only tools answer from their rules", async () => {
    const dir = await tempDir();
    const specFile = path.join(dir, "spec.json");
    await writeFile(
        specFile,
        JSON.stringify({
            analysis: { tables: [{ name: "Sales", columns: [{ name: "Amount", dataType: "Real" }] }] },
            tools: [
                { name: "connect_mod", description: "c", handler: "connect-mod" },
                {
                    name: "run_verification",
                    description: "r",
                    inputSchema: { type: "object", required: ["modId", "scriptId"] },
                    handler: "run-verification",
                    rules: [
                        {
                            when: [{ path: "scriptId", equals: "add-column" }],
                            result: {
                                content: [{ type: "text", text: '{"Passed":false,"Script":{"Error":"boom"}}' }],
                                isError: false
                            }
                        }
                    ]
                },
                {
                    name: "list_tables",
                    description: "l",
                    rules: [{ when: [], result: { content: [{ type: "text", text: "Sales" }] } }]
                }
            ]
        })
    );
    const server = await startMockSpotfire(await loadMockSpec(specFile), { port: 0 });
    const c = new McpClient(server.url);
    try {
        await c.initialize();
        await c.callTool("connect_mod", { ServerUrl: devServerUrl });
        const r = await c.callTool("run_verification", {
            modId: "starter",
            scriptId: "add-column",
            arguments: { dataTable: SALES, expression: "1" }
        });
        assert.equal(getPath(r, "json.Script.Error").value, "boom");
        assert.equal(getPath(await c.callTool("list_tables"), "content.0.text").value, "Sales");
        await assert.rejects(c.callTool("deploy"), (e: unknown) => e instanceof McpError && e.code === -32602);
    } finally {
        await c.close();
        await server.stop();
    }
});

test("an invalid spec reports every problem", async () => {
    const dir = await tempDir();
    const file = path.join(dir, "bad.yaml");
    await writeFile(file, "tools:\n  - { name: a }\n  - { name: a, handler: other, rules: [{ when: [] }] }\n");
    await assert.rejects(loadMockSpec(file), (e: unknown) => {
        const errors = (e as ValidationError).errors.join("\n");
        for (const fragment of [
            "tools[0]: needs a handler or at least one rule",
            "tools[1].handler: must be one of",
            "tools[1].rules[0].result: is required",
            "tools: tool names must be unique"
        ]) {
            assert.ok(errors.includes(fragment), `missing "${fragment}" in:\n${errors}`);
        }
        return true;
    });
});

test("read_skill reads a connected mod's SKILL.md, only when the manifest lists it in files", async () => {
    const withSkill = {
        ...MANIFEST,
        files: ["skills/review/SKILL.md"],
        skills: [{ id: "review", name: "Review", description: "Reviews." }]
    };
    files["/mod-manifest.json"] = JSON.stringify(withSkill);
    files["/skills/review/SKILL.md"] = "# Review\n\nRun Describe table.";
    try {
        await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false });
        const read = json(await client.callTool("read_skill", { SkillId: "review" }));
        assert.equal(read.Name, "Review");
        assert.match(String(read.Instructions), /BEGIN SKILL INSTRUCTIONS ---\n# Review/);
        assert.equal(json(await client.callTool("read_skill", { SkillId: String(read.Id) })).Name, "Review");
        assert.match(String(json(await client.callTool("read_skill", { SkillId: "nope" })).Error), /No installed skill/);

        files["/mod-manifest.json"] = JSON.stringify({ ...withSkill, files: [] });
        await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false });
        assert.match(String(json(await client.callTool("read_skill", { SkillId: "review" })).Error), /not in the mod/);
    } finally {
        files["/mod-manifest.json"] = JSON.stringify(MANIFEST);
        delete files["/skills/review/SKILL.md"];
        await client.callTool("connect_mod", { ServerUrl: devServerUrl, AddVisualization: false });
    }
});
