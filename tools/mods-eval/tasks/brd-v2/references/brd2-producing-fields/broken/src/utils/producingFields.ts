import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { resolveColumn } from "./columns";
import { monthReader } from "./months";

/** The roles: the monthly production table, the asset register, and the column of each. */
export interface ProducingFieldsInput {
    productionTable: DataTable;
    assetColumn: string;
    monthColumn: string;
    volumeColumn: string;
    registerTable: DataTable;
    registerKeyColumn: string;
    fieldColumn: string;
    statusColumn: string;
}

/** The status of a producing asset on the register. */
const PRODUCING = "Producing";

export interface ProducingFieldRow {
    rank: number;
    field: string;
    producingAssets: number;
    production12Months: number;
    averagePerProducingAsset: number;
}

export interface ProducingFields {
    window: string;
    producingStatus: string;
    fields: ProducingFieldRow[];
    producingAssets: number;
    production12Months: number;
    assetsLeftOut: number;
    fieldsWithoutProducingAssets: string[];
}

const WINDOW = 12;
const round = (x: number) => Math.round(x * 100) / 100;
const normal = (s: string) => s.trim().toLowerCase();

/**
 * Each field's producing assets and their production over the last 12 months of the data. An asset is producing when
 * its status on the register is Producing (compared without case or surrounding spaces). The fields are ranked by the
 * production of their producing assets, largest first.
 */
export function producingFields(input: ProducingFieldsInput): ProducingFields | { error: string } {
    const { productionTable, registerTable } = input;
    const resolved = {
        asset: resolveColumn(productionTable, input.assetColumn, "asset (production table)"),
        month: resolveColumn(productionTable, input.monthColumn, "month"),
        volume: resolveColumn(productionTable, input.volumeColumn, "production volume", "number"),
        registerKey: resolveColumn(registerTable, input.registerKeyColumn, "asset key (asset register)"),
        field: resolveColumn(registerTable, input.fieldColumn, "field"),
        status: resolveColumn(registerTable, input.statusColumn, "status")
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
    const wanted = normal(PRODUCING);

    const key = DataValueCursor.CreateFormatted(columns.registerKey);
    const field = DataValueCursor.CreateFormatted(columns.field);
    const status = DataValueCursor.CreateFormatted(columns.status);
    const producingField = new Map<string, string>();
    const statuses = new Set<string>();
    let assetsLeftOut = 0;
    const allFields = new Set<string>();
    for (const _row of registerTable.GetRows(new IndexSet(registerTable.RowCount, true), key, field, status)) {
        if (!key.IsCurrentValueValid) {
            continue;
        }
        const s = status.IsCurrentValueValid ? status.CurrentValue : "";
        statuses.add(s);
        if (field.IsCurrentValueValid) {
            allFields.add(field.CurrentValue);
        }
        if (normal(s) === wanted && field.IsCurrentValueValid) {
            producingField.set(key.CurrentValue, field.CurrentValue);
        } else {
            assetsLeftOut++;
        }
    }
    if (producingField.size === 0) {
        return {
            error: `No asset of the register is ${PRODUCING}. The statuses in ${input.statusColumn}: ${[...statuses].filter((s) => s).sort().join(", ") || "none"}.`
        };
    }

    const asset = DataValueCursor.CreateFormatted(columns.asset);
    const volume = DataValueCursor.CreateNumeric(columns.volume);
    const months = new Set<number>();
    const rows: { field: string; asset: string; month: number; volume: number }[] = [];
    for (const _row of productionTable.GetRows(new IndexSet(productionTable.RowCount, true), asset, month.cursor, volume)) {
        const m = month.key();
        if (m === null) {
            continue;
        }
        months.add(m);
        const f = asset.IsCurrentValueValid ? producingField.get(asset.CurrentValue) : undefined;
        if (f !== undefined) {
            rows.push({ field: f, asset: asset.CurrentValue, month: m, volume: volume.IsCurrentValueValid ? volume.CurrentValue : 0 });
        }
    }
    const sorted = [...months].sort((a, b) => a - b);
    if (sorted.length < WINDOW) {
        return { error: `The production table has ${sorted.length} months; the figures need the last ${WINDOW}.` };
    }
    const last = new Set(sorted.slice(-WINDOW));
    const byField = new Map<string, { production: number; assets: Set<string> }>();
    for (const [a, f] of producingField) {
        const entry = byField.get(f) ?? { production: 0, assets: new Set<string>() };
        entry.assets.add(a);
        byField.set(f, entry);
    }
    for (const r of rows) {
        if (last.has(r.month)) {
            byField.get(r.field)!.production += r.volume;
        }
    }
    const ranked = [...byField]
        .map(([name, e]) => ({ field: name, assets: e.assets.size, production: e.production }))
        .sort((a, b) => b.production - a.production || a.field.localeCompare(b.field));
    const lastMonths = [...last].sort((a, b) => a - b);
    return {
        window: `${month.label(lastMonths[0]!)} to ${month.label(lastMonths[WINDOW - 1]!)}`,
        producingStatus: PRODUCING,
        fields: ranked.map((r, i) => ({
            rank: i + 1,
            field: r.field,
            producingAssets: r.assets,
            production12Months: round(r.production),
            averagePerProducingAsset: round(r.production / r.assets)
        })),
        producingAssets: producingField.size,
        production12Months: round(ranked.reduce((a, r) => a + r.production, 0)),
        assetsLeftOut,
        fieldsWithoutProducingAssets: [...allFields].filter((f) => !byField.has(f)).sort()
    };
}
