/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { harnessRoot } from "../src/paths.js";
import { tempDir } from "./helpers.js";

const SCRIPT = path.join(harnessRoot, "tasks", "checks", "no-hardcoded-names.mjs");
const NAMES = { tables: ["assets", "production_cost"], columns: ["asset_id", "volume_boe", "status", "month", "WI", "wi"] };

async function workspace(files: Record<string, string>): Promise<string> {
    const ws = await tempDir();
    await writeFile(path.join(ws, "names.json"), JSON.stringify(NAMES));
    for (const [rel, body] of Object.entries(files)) {
        await mkdir(path.dirname(path.join(ws, rel)), { recursive: true });
        await writeFile(path.join(ws, rel), body);
    }
    return ws;
}

function check(cwd: string, ...args: string[]): { code: number | null; out: string } {
    const r = spawnSync(process.execPath, [SCRIPT, "--names", "names.json", ...args], { cwd, encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
}

test("no-hardcoded-names.mjs flags the user's names in strings, expressions and lone literals", async () => {
    const ws = await workspace({
        "src/scripts/a.ts": [
            `const total = 'Sum([volume_boe])';`,
            `const id = table.Columns.TryGetValue("asset_id", found.out);`,
            `const STATUS_COLUMN = "status";`,
            `const t = \`[assets].[Status] = "\${value}"\`;`,
            `const raw = "Sum(volume_boe) OVER (asset_id)";`,
            `const w = table.Columns["WI"];`,
            `const r = total / 2 + "[asset_id]";`
        ].join("\n"),
        "src/utils/b.js": `export const KEY = ["production_cost"];\n`
    });
    const r = check(ws);
    assert.equal(r.code, 1, r.out);
    for (const hit of [
        "src/scripts/a.ts:1: column volume_boe",
        "src/scripts/a.ts:2: column asset_id",
        "src/scripts/a.ts:3: column status",
        "src/scripts/a.ts:4: table assets",
        "src/scripts/a.ts:4: column status",
        "src/scripts/a.ts:5: column volume_boe",
        "src/scripts/a.ts:5: column asset_id",
        "src/scripts/a.ts:6: column WI",
        "src/scripts/a.ts:7: column asset_id",
        "src/utils/b.js:1: table production_cost"
    ]) {
        assert.ok(r.out.includes(hit), `${hit} in:\n${r.out}`);
    }
    // WI and wi are one occurrence, not two.
    assert.equal(r.out.split("\n").filter((l) => l.includes("a.ts:6:")).length, 1, r.out);
});

test("no-hardcoded-names.mjs ignores comments, prose, parameters, module paths, tests and --allow names", async () => {
    const ws = await workspace({
        "src/scripts/a.ts": [
            `import { status } from "status";`,
            `import "assets";`,
            `// Reads [asset_id] and "status" in a comment`,
            `/* Sum([volume_boe]) */`,
            `const ok = \`Sum([\${volumeColumn}])\`;`,
            `const prose = "Showing the shut-in status of the assets by month";`,
            `const levels = ["Year", "Quarter", "Month"];`,
            `const re = /\\[asset_id\\]/;`,
            `const half = total / 2; const other = "Sum([NPV_MUSD])";`,
            `const mine = "my_asset_id"; const row = "asset_id_share";`,
            `const lazy = await import("production_cost");`
        ].join("\n"),
        "src/scripts/a.test.ts": `const t = "[asset_id]";\n`,
        "src/env.d.ts": `declare const x: "asset_id";\n`,
        "src/strings/en.ts": `export default { col: "asset_id" };\n`,
        "src/scripts/mods-eval-graders/g.ts": `const c = "asset_id";\n`,
        "tests/a.test.ts": `const t = "[asset_id]";\n`,
        "skills/x/SKILL.md": "Use [asset_id].\n",
        "mod-manifest.json": `{ "description": "asset_id" }\n`,
        "src/scripts/created.ts": `const c = "[month]"; const d = "volume_boe";\n`
    });
    const r = check(ws, "--allow", "month", "--allow", "VOLUME_BOE");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /no hard-coded table or column name of the user's data \(2 file\(s\) under src\//);
    assert.match(r.out, /allowed: month, volume_boe/);

    const without = check(ws);
    assert.equal(without.code, 1, without.out);
    assert.ok(without.out.includes("src/scripts/created.ts:1: column month"), without.out);
    assert.ok(!without.out.includes("a.ts"), without.out);
});

test("no-hardcoded-names.mjs counts a plain word only where it names a column or table", async () => {
    const ws = await workspace({
        "src/scripts/fp.ts": [
            `const m = resolveColumn(dataTable, monthColumn, "month", "month");`,
            `interface Result extends Omit<ProductionFacts, "assets"> { kind: "numeric" | "month" | "any" }`,
            `const roles: [string, string][] = [["month", o.monthColumn]];`,
            `const facts = { "status": 1, month: "x" };`,
            `notify("status");`,
            `const label = "month";`,
            `const h = options.title || "month";`,
            `const problem = checkColumns(input.assetsTable, "assets", [[input.assetIdColumn, "asset id"]]);`,
            `const list: Result["assets"] = [];`,
            `type Rows = Result["assets"];`,
            `const byRole = columns["month"];`,
            `const s = found["status"];`
        ].join("\n"),
        "src/scripts/hits.ts": [
            `table.Columns.TryGetValue("status", out);`,
            `document.Data.Tables.Item.get("assets");`,
            `const c = findColumn(t, "month");`,
            `const d = t.Columns["month"];`,
            `const e = cols.find((c) => c.Name === "status");`,
            `if ("assets" !== table.Name) {}`,
            `const KEY_COLUMNS = ["WI"];`,
            `getColumns(t, ["status"]);`,
            `const f = getColumn(t, monthColumn ?? "month");`,
            `const g = (dateColumn ?? "").trim() || "month";`,
            `const h = ok ? other : document.Data.Tables["assets"];`,
            `const i = { list: Tables["assets"] };`
        ].join("\n")
    });
    const r = check(ws);
    assert.equal(r.code, 1, r.out);
    assert.ok(!r.out.includes("fp.ts"), r.out);
    const lines = r.out.split("\n").filter((l) => l.includes("hits.ts:"));
    assert.deepEqual(
        lines.map((l) => l.trim().replace(/ in .*/, "")),
        [
            "src/scripts/hits.ts:1: column status",
            "src/scripts/hits.ts:2: table assets",
            "src/scripts/hits.ts:3: column month",
            "src/scripts/hits.ts:4: column month",
            "src/scripts/hits.ts:5: column status",
            "src/scripts/hits.ts:6: table assets",
            "src/scripts/hits.ts:7: column WI",
            "src/scripts/hits.ts:8: column status",
            "src/scripts/hits.ts:9: column month",
            "src/scripts/hits.ts:10: column month",
            "src/scripts/hits.ts:11: table assets",
            "src/scripts/hits.ts:12: table assets"
        ]
    );
});

test("no-hardcoded-names.mjs passes a mod without src and refuses a missing names file", async () => {
    const ws = await workspace({});
    assert.equal(check(ws).code, 0);
    const r = spawnSync(process.execPath, [SCRIPT, "--names", "missing.json"], { cwd: ws, encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /cannot read the names file/);
});
