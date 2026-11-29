/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Runs tasks/graders/renamed-columns.ts offline, against a fake analysis: Node strips its types, a resolve hook gives
// it a stub of "spotfire/dxp/data", and OutParam is a global as in Spotfire.
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import path from "node:path";
import { before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { harnessRoot } from "../src/paths.js";

type Grade = (input: { document: unknown; args: Record<string, unknown>; rerun: (o?: Record<string, unknown>) => unknown }) => unknown;
let grade: Grade;

interface FakeColumn {
    Name: string;
}
interface FakeTable {
    Name: string;
    RowCount: number;
    Columns: { TryGetValue: (name: string, out: { set: (c: FakeColumn) => void }) => boolean };
    cols: FakeColumn[];
}

function table(name: string, columns: string[]): FakeTable {
    const cols = columns.map((Name) => ({ Name }));
    return {
        Name: name,
        RowCount: 3,
        cols,
        Columns: {
            TryGetValue(n, out) {
                const c = cols.find((x) => x.Name.toLowerCase() === n.toLowerCase());
                if (c) out.set(c);
                return !!c;
            }
        }
    };
}

before(async () => {
    const hooks = (nodeModule as unknown as { registerHooks: (h: unknown) => void }).registerHooks;
    hooks({
        resolve(specifier: string, context: unknown, next: (s: string, c: unknown) => unknown) {
            if (specifier === "spotfire/dxp/data") {
                return { url: "data:text/javascript,export class DataColumn {} export class DataTable {}", shortCircuit: true };
            }
            return next(specifier, context);
        }
    });
    (globalThis as Record<string, unknown>).OutParam = {
        create() {
            const o: { value: unknown; out: { set: (v: unknown) => void } } = { value: null, out: { set: (v) => (o.value = v) } };
            return o;
        }
    };
    const mod = (await import(pathToFileURL(path.join(harnessRoot, "tasks", "graders", "renamed-columns.ts")).href)) as { grade: Grade };
    grade = mod.grade;
});

/** A script summing the column its expression names, the way Spotfire would refuse an unknown column. */
function sums(t: FakeTable, fixed?: string) {
    return (args: Record<string, unknown>) => {
        const expr = String(args.valueExpression);
        const name = fixed ?? /\[([^\]]+)\]/.exec(expr)?.[1] ?? "";
        const found = t.cols.some((c) => c.Name.toLowerCase() === name.toLowerCase());
        return found ? { rows: t.RowCount, expression: fixed ? `Sum([${fixed}])` : expr } : { error: `no column ${name}` };
    };
}

test("renamed-columns.ts counts a column referenced in an expression argument as a column parameter", () => {
    const t = table("production_cost", ["asset_id", "volume_boe"]);
    const document = { Data: { Tables: [t] } };
    const args = { document, productionTable: t, valueExpression: "Sum([volume_boe])", title: "Production" };
    const script = sums(t);
    const seen: Record<string, unknown>[] = [];
    const result = grade({ document, args, rerun: (o = {}) => (seen.push(o), script({ ...args, ...o })) }) as { renamed: string };
    assert.equal(result.renamed, "column volume_boe -> volume_boe_renamed");
    assert.deepEqual(seen.at(-1), { valueExpression: "Sum([volume_boe_renamed])" });
    assert.ok(t.cols.some((c) => c.Name === "volume_boe_renamed"));
});

test("renamed-columns.ts fails a script that uses the old name, and one that refers to no column", () => {
    const t = table("production_cost", ["asset_id", "volume_boe"]);
    const document = { Data: { Tables: [t] } };
    const args = { document, productionTable: t, valueExpression: "Sum([volume_boe])" };
    const fixed = sums(t, "volume_boe");
    assert.throws(() => grade({ document, args, rerun: (o = {}) => fixed({ ...args, ...o }) }), /script returned an error: no column volume_boe/);

    const u = table("production_cost", ["asset_id", "volume_boe"]);
    const plain = { document, productionTable: u, valueExpression: "Sum([NPV_MUSD])", title: "volume" };
    assert.throws(
        () => grade({ document: { Data: { Tables: [u] } }, args: plain, rerun: () => ({ rows: 3 }) }),
        /the script takes no column parameters: it names the user's columns itself/
    );
});

test("renamed-columns.ts counts a DataColumn argument as a column parameter and renames that column", () => {
    const t = table("assets", ["asset_id", "deal_id"]);
    const document = { Data: { Tables: [t] } };
    const idColumn = Object.assign(t.cols[0]!, { DataType: "String" });
    const args = { document, assetsTable: t, assetIdColumn: idColumn, sentence: "Bid" };
    const seen: Record<string, unknown>[] = [];
    const script = (a: Record<string, unknown>) => ({ count: 14, column: (a.assetIdColumn as FakeColumn).Name });
    const result = grade({ document, args, rerun: (o = {}) => (seen.push(o), script({ ...args, ...o })) }) as { renamed: string };
    assert.equal(result.renamed, "column asset_id -> asset_id_renamed");
    assert.deepEqual(seen.at(-1), {});
    assert.equal(idColumn.Name, "asset_id_renamed");
});
