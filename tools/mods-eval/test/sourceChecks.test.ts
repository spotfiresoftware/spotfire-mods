/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { before, test } from "node:test";
import { harnessRoot } from "../src/paths.js";
import { tempDir } from "./helpers.js";

const SCRIPT = path.join(harnessRoot, "tasks", "checks", "source.mjs");
let ws: string;

before(async () => {
    ws = await tempDir();
    await writeFile(path.join(ws, "package.json"), "{}");
    await mkdir(path.join(ws, "node_modules"));
    // The checks load the workspace's TypeScript; borrow the harness's.
    await symlink(
        path.join(harnessRoot, "node_modules", "typescript"),
        path.join(ws, "node_modules", "typescript"),
        "junction"
    );
    await mkdir(path.join(ws, "src", "scripts"), { recursive: true });
    await writeFile(
        path.join(ws, "src", "scripts", "a.ts"),
        `import { KpiChart, NumberFormatter } from "spotfire/x";
// bar.SortedBars = true; in a comment does not count
const note = "column.Properties.Formatter = f";
bar.SortedBars = true;
column.Properties.Formatter = formatter;
document.Data.Relations.Add(sales, targets, "[Sales].[Region] = [Targets].[Region]");
const expr = \`If([Sales] > \\\${highValueThreshold}, "Yes", "No")\`;
const baked = \`If(\${sales} > \${highValueThreshold}, "Yes", "No")\`;
`
    );
    await writeFile(
        path.join(ws, "src", "scripts", "b.ts"),
        `chart.KpiCollection.AddNew(t);\nchart.KpiCollection.AddNew(u);\n`
    );
});

function check(...args: string[]): { ok: boolean; out: string } {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ws, encoding: "utf8" });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
}

test("assigns matches the member, the object and the value, never comments or strings", () => {
    assert.ok(check("assigns", "SortedBars", "--value", "^true$").ok);
    assert.match(check("assigns", "SortedBars").out, /src\/scripts\/a\.ts:4: bar\.SortedBars = true/);
    assert.equal(check("assigns", "SortedBars", "--min", "2").ok, false);
    assert.equal(check("assigns", "SortedBars", "--value", "^false$").ok, false);
    assert.ok(check("assigns", "Formatter", "--on", "Properties$").ok);
    assert.equal(check("not-assigns", "Formatter", "--on", "Properties$").ok, false);
    assert.ok(check("not-assigns", "Formatter", "--on", "^axis").ok);
});

test("calls matches alternatives, the object and arguments", () => {
    assert.ok(check("calls", "Add|Insert", "--on", "Relations$", "--arg", "3", "\\[Sales\\]\\.\\[Region\\]").ok);
    assert.equal(check("calls", "Add", "--on", "Relations$", "--arg", "3", '^"\\[Region\\]').ok, false);
    assert.equal(check("calls", "Add", "--on", "Relations$", "--arg", "4", ".").ok, false);
    assert.ok(check("calls", "AddNew", "--on", "KpiCollection$", "--min", "2").ok);
    assert.ok(check("not-calls", "AddTransformation").ok);
});

test("uses ignores imports, new matches constructor calls, text looks inside literals", () => {
    assert.ok(check("uses", "KpiCollection").ok);
    assert.equal(check("uses", "NumberFormatter").ok, false);
    assert.ok(check("not-new", "NumberFormatter").ok);
    assert.ok(check("text", "\\$\\{highValueThreshold\\}").ok);
    // A JavaScript substitution is not Spotfire's property syntax.
    assert.match(check("text", "\\$\\{highValueThreshold\\}").out, /a\.ts:7:/);
    assert.doesNotMatch(check("text", "\\$\\{highValueThreshold\\}").out, /a\.ts:8:/);
    assert.ok(check("text", "⟨highValueThreshold⟩").ok);
    assert.equal(check("text", "SortedBars = true").ok, false);
});

test("reports usage errors", () => {
    assert.match(check("finds", "x").out, /unknown check "finds"/);
    assert.match(check("calls", "x", "--bogus").out, /unknown option --bogus/);
});
