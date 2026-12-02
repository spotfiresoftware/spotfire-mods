/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

// Runs tasks/skills-v7/graders/production-heatmap.ts offline, against a fake analysis with one heat map: Node strips
// its types, a resolve hook stubs the spotfire modules, and OutParam is a global as in Spotfire.
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import path from "node:path";
import { before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { harnessRoot } from "../src/paths.js";

type Grade = (input: { document: unknown }) => unknown;
let grade: Grade;

before(async () => {
    const hooks = (nodeModule as unknown as { registerHooks: (h: unknown) => void }).registerHooks;
    hooks({
        resolve(specifier: string, context: unknown, next: (s: string, c: unknown) => unknown) {
            if (specifier === "spotfire/dxp/data") {
                return { url: "data:text/javascript,export class DataColumn {} export class DataTable {}", shortCircuit: true };
            }
            if (specifier === "spotfire/dxp/application/visuals") {
                return { url: "data:text/javascript,export class HeatMap {}", shortCircuit: true };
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
    const file = path.join(harnessRoot, "tasks", "skills-v7", "graders", "production-heatmap.ts");
    grade = ((await import(pathToFileURL(file).href)) as { grade: Grade }).grade;
});

function analysis(x: string) {
    const names = ["asset_id", "month", "volume_boe"];
    const table = {
        Name: "production_cost",
        Columns: {
            TryGetValue(n: string, out: { set: (c: unknown) => void }) {
                if (names.includes(n)) out.set({ Name: n });
                return names.includes(n);
            }
        }
    };
    const heatMap = {
        Data: { DataTableReference: table },
        XAxis: { Expression: x },
        YAxis: { Expression: "<[asset_id]>" },
        MeasureAxis: { Expression: "Sum([volume_boe])" }
    };
    const visual = { Title: "Production", As: () => heatMap };
    return { Pages: [{ Title: "Heat map", Visuals: [visual] }] };
}

test("production-heatmap.ts takes a BinByDateTime level past the last as the last, as Spotfire shows it", () => {
    for (const x of ['<BinByDateTime([month],"Year.Month",1)>', '<BinByDateTime([month], "Year.Month", 2)>']) {
        assert.equal((grade({ document: analysis(x) }) as { columns: string }).columns, x);
    }
});

test("production-heatmap.ts still fails a hierarchy shown at the year", () => {
    assert.throws(() => grade({ document: analysis('<BinByDateTime([month],"Year.Month",0)>') }), /shows the year level of Year\.Month, not months/);
});
