import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { resolveColumn } from "./columns";
import { MonthKind, monthReader } from "./months";

/** The roles: the monthly production table, the asset register, and the column of each. */
export interface FieldDeclineInput {
    productionTable: DataTable;
    assetColumn: string;
    monthColumn: string;
    volumeColumn: string;
    registerTable: DataTable;
    registerKeyColumn: string;
    fieldColumn: string;
}

export interface FieldDeclineRow {
    rank: number;
    field: string;
    assets: number;
    previous12Production: number;
    last12Production: number;
    declinePct: number | null;
}

export interface FieldDecline {
    monthKind: MonthKind;
    previousWindow: string;
    lastWindow: string;
    fields: FieldDeclineRow[];
    rowsWithoutField: number;
}

const WINDOW = 12;
const round = (x: number) => Math.round(x * 100) / 100;

/**
 * Each field's annual decline (BRD R1, R2): its production in the last 12 months of the data against the 12 months
 * before, decline = 1 − last ÷ previous, in percent; fields ranked steepest decline first. A field's production in a
 * month is the sum over its assets (from the register, matched by each table's asset key). The month is a date or a
 * month number (R5); the windows are the 24 latest months present in the production table.
 */
export function fieldDecline(input: FieldDeclineInput): FieldDecline | { error: string } {
    const { productionTable, registerTable } = input;
    const resolved = {
        asset: resolveColumn(productionTable, input.assetColumn, "asset (production table)"),
        month: resolveColumn(productionTable, input.monthColumn, "month"),
        volume: resolveColumn(productionTable, input.volumeColumn, "production volume", "number"),
        registerKey: resolveColumn(registerTable, input.registerKeyColumn, "asset key (asset register)"),
        field: resolveColumn(registerTable, input.fieldColumn, "field")
    };
    const columns: Record<string, DataColumn> = {};
    const errors: string[] = [];
    for (const [role, r] of Object.entries(resolved)) {
        if ("error" in r) {
            errors.push(r.error);
        } else {
            columns[role] = r.column;
        }
    }
    if (errors.length > 0) {
        return { error: errors.join(" ") };
    }
    const month = monthReader(columns.month);
    if (!month) {
        return { error: `The month column "${input.monthColumn}" is ${columns.month.DataType.Name}: it must be a date or a month number. Ask the user which column gives the month.` };
    }

    const fieldOf = new Map<string, string>();
    const key = DataValueCursor.CreateFormatted(columns.registerKey);
    const field = DataValueCursor.CreateFormatted(columns.field);
    for (const _row of registerTable.GetRows(new IndexSet(registerTable.RowCount, true), key, field)) {
        if (key.IsCurrentValueValid && field.IsCurrentValueValid) {
            fieldOf.set(key.CurrentValue, field.CurrentValue);
        }
    }

    const asset = DataValueCursor.CreateFormatted(columns.asset);
    const volume = DataValueCursor.CreateNumeric(columns.volume);
    const months = new Set<number>();
    const byFieldMonth = new Map<string, Map<number, number>>();
    const assetsOf = new Map<string, Set<string>>();
    let rowsWithoutField = 0;
    for (const _row of productionTable.GetRows(new IndexSet(productionTable.RowCount, true), asset, month.cursor, volume)) {
        const m = month.key();
        if (m === null) {
            continue;
        }
        months.add(m);
        const f = asset.IsCurrentValueValid ? fieldOf.get(asset.CurrentValue) : undefined;
        if (f === undefined) {
            rowsWithoutField++;
            continue;
        }
        assetsOf.set(f, (assetsOf.get(f) ?? new Set<string>()).add(asset.CurrentValue));
        const series = byFieldMonth.get(f) ?? new Map<number, number>();
        series.set(m, (series.get(m) ?? 0) + (volume.IsCurrentValueValid ? volume.CurrentValue : 0));
        byFieldMonth.set(f, series);
    }
    const sorted = [...months].sort((a, b) => a - b);
    if (sorted.length < 2 * WINDOW) {
        return { error: `The production table has ${sorted.length} months; the decline needs at least ${2 * WINDOW}.` };
    }
    if (byFieldMonth.size === 0) {
        return { error: `No production row has an asset found in the register's key column ${input.registerKeyColumn}. Check that the two key columns hold the same asset identifiers.` };
    }
    const last = sorted.slice(-WINDOW);
    const previous = sorted.slice(-2 * WINDOW, -WINDOW);
    const rows = [...byFieldMonth].map(([name, series]) => {
        const sum = (keys: number[]) => keys.reduce((a, k) => a + (series.get(k) ?? 0), 0);
        const p = sum(previous);
        const l = sum(last);
        return { field: name, assets: assetsOf.get(name)?.size ?? 0, previous: p, last: l, decline: p > 0 ? 1 - l / p : null };
    });
    rows.sort((a, b) => (b.decline ?? -Infinity) - (a.decline ?? -Infinity) || a.field.localeCompare(b.field));
    return {
        monthKind: month.kind,
        previousWindow: `${month.label(previous[0]!)} to ${month.label(previous[WINDOW - 1]!)}`,
        lastWindow: `${month.label(last[0]!)} to ${month.label(last[WINDOW - 1]!)}`,
        fields: rows.map((r, i) => ({
            rank: i + 1,
            field: r.field,
            assets: r.assets,
            previous12Production: round(r.previous),
            last12Production: round(r.last),
            declinePct: r.decline === null ? null : round(100 * r.decline)
        })),
        rowsWithoutField
    };
}
