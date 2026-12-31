/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { harnessRoot } from "../src/paths.js";
import { tempDir } from "./helpers.js";

const SCRIPT = path.join(harnessRoot, "scripts", "check-invariants.mjs");

/** An experiment folder with one variant, one task and the given trials' final-files/src. */
async function experiment(trials: Record<string, Record<string, string>>): Promise<string> {
    const root = await tempDir();
    for (const [trial, files] of Object.entries(trials)) {
        for (const [rel, body] of Object.entries(files)) {
            const p = path.join(root, "variant-a", "task-1", trial, "final-files", "src", rel);
            await mkdir(path.dirname(p), { recursive: true });
            await writeFile(p, body);
        }
    }
    return root;
}

function run(root: string, ...args: string[]): string {
    const r = spawnSync(process.execPath, [SCRIPT, root, ...args], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
}

const GOOD = [
    `import { columnRef } from "../../utils/axes";`,
    `const { BarChart, TextArea } = Spotfire.Dxp.Application.Visuals;`,
    `const TABLE = "Ranking";`,
    `function configure(chart: any, table: any, document: any) {`,
    `    chart.Title = "Ranking";`,
    `    chart.Data.DataTableReference = table;`,
    `    chart.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;`,
    `}`,
    `function build({ document, table, valueColumn }: any) {`,
    `    let page = findPage(document);`,
    `    if (page == null) page = document.Pages.AddNew("Ranking");`,
    `    const existing = null;`,
    `    const bar = existing ?? page.Visuals.AddNew(BarChart);`,
    `    configure(bar, table, document);`,
    `    bar.YAxis.Expression = \`Sum(\${columnRef(valueColumn)}) + [\${TABLE}]\`;`,
    `    page.Visuals.AddNew(TextArea);`,
    `    // document.Data.Tables.Remove(TABLE) in a comment doesn't count`,
    `    if (!table) throw new Error(\`No table [\${valueColumn}]\`);`,
    `}`,
].join("\n");

const BAD = [
    `const { LineChart, MapChart } = Spotfire.Dxp.Application.Visuals;`,
    `function build({ document, table, valueColumn }: any) {`,
    `    const page = document.Pages.AddNew("Trend");`,
    `    const line = page.Visuals.AddNew(LineChart);`,
    `    line.YAxis.Expression = \`Sum([\${valueColumn}])\`;`,
    `    const map = page.Visuals.AddNew(MapChart);`,
    `    map.Title = "Map";`,
    `    document.Data.Tables.Remove(table);`,
    `    const name = document.Data.Tables.CreateUniqueName("Trend");`,
    `}`,
].join("\n");

test("check-invariants.mjs counts each invariant per trial, and passes code that follows them", async () => {
    const root = await experiment({ "trial-1": { "scripts/actions/good.ts": GOOD }, "trial-2": { "utils/bad.ts": BAD } });
    const csv = path.join(root, "out.csv");
    const out = run(root, "--csv", csv, "--verbose");

    assert.match(out, /variant-a: 2 trials, 3 charts added; 1 trials with no finding/);
    // The line chart has no table, marking or title; the map chart is checked for its title only.
    assert.match(out, /trial-2 V1 table: utils\/bad\.ts:4 LineChart/);
    assert.match(out, /trial-2 V2 marking: utils\/bad\.ts:4 LineChart/);
    assert.match(out, /trial-2 V4 title: utils\/bad\.ts:4 LineChart/);
    assert.doesNotMatch(out, /MapChart/);
    assert.match(out, /trial-2 P1 page: utils\/bad\.ts:3/);
    assert.match(out, /trial-2 T1 name: utils\/bad\.ts:9/);
    assert.match(out, /trial-2 T2 remove: utils\/bad\.ts:8/);
    assert.match(out, /trial-2 S6 escape: utils\/bad\.ts:5 \[\$\{valueColumn\}\]/);
    assert.doesNotMatch(out, /trial-1 /);

    const rows = (await readFile(csv, "utf8")).trim().split("\n");
    assert.equal(rows[0], "variant,task,trial,files,charts,V1_table,V2_marking,V4_title,P1_page,T1_name,T2_remove,S6_escape");
    assert.deepEqual(rows.slice(1).sort(), ["variant-a,task-1,trial-1,1,1,0,0,0,0,0,0,0", "variant-a,task-1,trial-2,1,2,1,1,1,1,1,1,1"]);
});
