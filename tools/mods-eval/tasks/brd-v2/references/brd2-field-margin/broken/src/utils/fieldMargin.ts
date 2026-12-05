import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { resolveColumn } from "./columns";
import { monthReader } from "./months";

/** The roles: the monthly production table with its volume, cost and price, the asset register, and the column of each. */
export interface FieldMarginInput {
    productionTable: DataTable;
    assetColumn: string;
    monthColumn: string;
    volumeColumn: string;
    operatingCostColumn: string;
    oilPriceColumn: string;
    differentialColumn: string;
    registerTable: DataTable;
    registerKeyColumn: string;
    fieldColumn: string;
}

export interface FieldMarginRow {
    rank: number;
    field: string;
    assets: number;
    productionBoe: number;
    revenueUsd: number;
    operatingCostUsd: number;
    marginUsd: number;
    marginPct: number | null;
}

export interface FieldMargin {
    window: string;
    fields: FieldMarginRow[];
    rowsWithoutField: number;
    rowsWithoutPrice: number;
}

const WINDOW = 12;
const round = (x: number) => Math.round(x * 100) / 100;

/**
 * Each field's margin over the last 12 months of the data. Revenue is valued at the realised price: each month's
 * volume times that month's oil price less the differential. Margin = revenue − operating cost, as a percentage of
 * revenue. A field's figures are sums over its assets (from the register, matched by each table's asset key). The
 * fields are ranked by margin, best first.
 */
export function fieldMargin(input: FieldMarginInput): FieldMargin | { error: string } {
    const { productionTable, registerTable } = input;
    const resolved = {
        asset: resolveColumn(productionTable, input.assetColumn, "asset (production table)"),
        month: resolveColumn(productionTable, input.monthColumn, "month"),
        volume: resolveColumn(productionTable, input.volumeColumn, "production volume", "number"),
        cost: resolveColumn(productionTable, input.operatingCostColumn, "operating cost", "number"),
        price: resolveColumn(productionTable, input.oilPriceColumn, "oil price", "number"),
        differential: resolveColumn(productionTable, input.differentialColumn, "price differential", "number"),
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
    const cost = DataValueCursor.CreateNumeric(columns.cost);
    const price = DataValueCursor.CreateNumeric(columns.price);
    const differential = DataValueCursor.CreateNumeric(columns.differential);
    const months = new Set<number>();
    const rows: { field: string | undefined; asset: string; month: number; volume: number; cost: number; price: number | null }[] = [];
    for (const _row of productionTable.GetRows(new IndexSet(productionTable.RowCount, true), asset, month.cursor, volume, cost, price, differential)) {
        const m = month.key();
        if (m === null) {
            continue;
        }
        months.add(m);
        const a = asset.IsCurrentValueValid ? asset.CurrentValue : "";
        rows.push({
            field: fieldOf.get(a),
            asset: a,
            month: m,
            volume: volume.IsCurrentValueValid ? volume.CurrentValue : 0,
            cost: cost.IsCurrentValueValid ? cost.CurrentValue : 0,
            price: price.IsCurrentValueValid ? price.CurrentValue - (differential.IsCurrentValueValid ? differential.CurrentValue : 0) : null
        });
    }
    const sorted = [...months].sort((a, b) => a - b);
    if (sorted.length < WINDOW) {
        return { error: `The production table has ${sorted.length} months; the margin needs the last ${WINDOW}.` };
    }
    const lastMonths = sorted.slice(-WINDOW);
    const last = new Set(lastMonths);
    const byField = new Map<string, { assets: Set<string>; volume: number; revenue: number; cost: number }>();
    let rowsWithoutField = 0;
    let rowsWithoutPrice = 0;
    for (const r of rows) {
        if (!last.has(r.month)) {
            continue;
        }
        if (r.field === undefined) {
            rowsWithoutField++;
            continue;
        }
        const e = byField.get(r.field) ?? { assets: new Set<string>(), volume: 0, revenue: 0, cost: 0 };
        e.assets.add(r.asset);
        e.volume += r.volume;
        e.cost += r.cost;
        if (r.price === null) {
            if (r.volume !== 0) {
                rowsWithoutPrice++;
            }
        } else {
            e.revenue += r.volume * r.price;
        }
        byField.set(r.field, e);
    }
    if (byField.size === 0) {
        return { error: `No production row of the last ${WINDOW} months has an asset found in the register's key column ${input.registerKeyColumn}. Check that the two key columns hold the same asset identifiers.` };
    }
    const ranked = [...byField]
        .map(([name, e]) => ({ field: name, ...e, margin: e.revenue - e.cost, pct: e.revenue > 0 ? (100 * (e.revenue - e.cost)) / e.revenue : null }))
        .sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity) || a.field.localeCompare(b.field));
    return {
        window: `${month.label(lastMonths[0]!)} to ${month.label(lastMonths[WINDOW - 1]!)}`,
        fields: ranked.map((r, i) => ({
            rank: i + 1,
            field: r.field,
            assets: r.assets.size,
            productionBoe: round(r.volume),
            revenueUsd: round(r.revenue),
            operatingCostUsd: round(r.cost),
            marginUsd: round(r.margin),
            marginPct: r.pct === null ? null : round(r.pct)
        })),
        rowsWithoutField,
        rowsWithoutPrice
    };
}
