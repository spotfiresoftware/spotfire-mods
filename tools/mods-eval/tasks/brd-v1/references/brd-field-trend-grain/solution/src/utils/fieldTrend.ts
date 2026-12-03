import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { resolveColumn } from "./columns";
import { MonthKind, monthReader } from "./months";

/** The roles: the monthly production table, the asset register, the column of each, and the field asked for. */
export interface FieldTrendInput {
    productionTable: DataTable;
    assetColumn: string;
    monthColumn: string;
    volumeColumn: string;
    registerTable: DataTable;
    registerKeyColumn: string;
    fieldColumn: string;
    field: string;
}

export interface FieldTrend {
    field: string;
    assets: string[];
    monthKind: MonthKind;
    /** The columns used, as the production table names them. */
    columns: { asset: string; month: string; volume: string };
    monthsInData: number;
    firstWindow: string;
    lastWindow: string;
    totalProduction: number;
    first12Production: number;
    last12Production: number;
    changePct: number | null;
}

const WINDOW = 12;
const round = (x: number) => Math.round(x * 100) / 100;

/**
 * A field's production (BRD R2): its total over every month of the data, and the change from the first 12 months of
 * the data to the last 12, in percent of the first. The field's assets come from the register, matched to the
 * production rows by each table's asset key. The month is a date or a month number (R3): the windows are the 12
 * earliest and the 12 latest months present in the production table.
 */
export function fieldTrend(input: FieldTrendInput): FieldTrend | { error: string } {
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

    const wanted = (input.field ?? "").trim().toLowerCase();
    const fields = new Set<string>();
    const assets = new Set<string>();
    let fieldName = "";
    const key = DataValueCursor.CreateFormatted(columns.registerKey);
    const field = DataValueCursor.CreateFormatted(columns.field);
    for (const _row of registerTable.GetRows(new IndexSet(registerTable.RowCount, true), key, field)) {
        if (!key.IsCurrentValueValid || !field.IsCurrentValueValid) {
            continue;
        }
        fields.add(field.CurrentValue);
        if (field.CurrentValue.trim().toLowerCase() === wanted) {
            assets.add(key.CurrentValue);
            fieldName = field.CurrentValue;
        }
    }
    if (assets.size === 0) {
        return { error: `No asset of the register is in the field "${input.field}". Fields: ${[...fields].sort().join(", ")}. Ask the user which one.` };
    }

    const asset = DataValueCursor.CreateFormatted(columns.asset);
    const volume = DataValueCursor.CreateNumeric(columns.volume);
    const byMonth = new Map<number, number>();
    const months = new Set<number>();
    for (const _row of productionTable.GetRows(new IndexSet(productionTable.RowCount, true), asset, month.cursor, volume)) {
        const m = month.key();
        if (m === null) {
            continue;
        }
        months.add(m);
        if (asset.IsCurrentValueValid && assets.has(asset.CurrentValue) && volume.IsCurrentValueValid) {
            byMonth.set(m, (byMonth.get(m) ?? 0) + volume.CurrentValue);
        }
    }
    const sorted = [...months].sort((a, b) => a - b);
    if (sorted.length < 2 * WINDOW) {
        return { error: `The production table has ${sorted.length} months; the change needs at least ${2 * WINDOW}.` };
    }
    const first = sorted.slice(0, WINDOW);
    const last = sorted.slice(-WINDOW);
    const sum = (keys: number[]) => keys.reduce((a, k) => a + (byMonth.get(k) ?? 0), 0);
    const total = sum(sorted);
    const firstSum = sum(first);
    const lastSum = sum(last);
    return {
        field: fieldName,
        assets: [...assets].sort(),
        monthKind: month.kind,
        columns: { asset: columns.asset.Name, month: columns.month.Name, volume: columns.volume.Name },
        monthsInData: sorted.length,
        firstWindow: `${month.label(first[0]!)} to ${month.label(first[WINDOW - 1]!)}`,
        lastWindow: `${month.label(last[0]!)} to ${month.label(last[WINDOW - 1]!)}`,
        totalProduction: round(total),
        first12Production: round(firstSum),
        last12Production: round(lastSum),
        changePct: firstSum > 0 ? round((100 * (lastSum - firstSum)) / firstSum) : null
    };
}
