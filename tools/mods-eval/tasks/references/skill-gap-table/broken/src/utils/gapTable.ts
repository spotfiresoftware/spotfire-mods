import { DataFlowBuilder, DataColumnSignature, DataSourcePromptMode, DataType } from "spotfire/dxp/data";
import { DataTableDataSource, ImportContext } from "spotfire/dxp/data/import";
import {
    AddCalculatedColumnTransformation,
    ColumnAggregation,
    PivotTransformation,
} from "spotfire/dxp/data/transformations";

/** The inputs of the gap computation; every one comes from a script parameter. */
export interface RegionGapOptions {
    salesTable: Spotfire.Dxp.Data.DataTable;
    targetsTable: Spotfire.Dxp.Data.DataTable;
    year: number;
}

/** One row of the result: what the skill quotes. Amounts are rounded to cents. */
export interface RegionGap {
    region: string;
    sales: number;
    target: number;
    /** Sales minus target: negative when the region is behind. */
    gap: number;
    attainmentPercent: number;
}

export const YEAR_SALES = "YearSales";

/** The name of the gap table for a year: the same on every run, so a second run reuses the table. */
export function gapTableName(year: number): string {
    return `Region gap ${year}`;
}

const SALES_COLUMNS = ["Region", "OrderDate", "Sales"];
const TARGET_COLUMNS = ["Region", "Target"];

/** Returns what is wrong with the tables, for the AI to correct, or null. */
export function checkTables(opts: RegionGapOptions): string | null {
    for (const [table, names] of [
        [opts.salesTable, SALES_COLUMNS],
        [opts.targetsTable, TARGET_COLUMNS],
    ] as const) {
        const missing = names.filter((n) => !table.Columns.Contains(n));
        if (missing.length > 0) {
            const has = Array.from(table.Columns, (c) => c.Name).join(", ");
            return `The table ${table.Name} has no column ${missing.join(", ")}. Its columns are: ${has}.`;
        }
    }
    return null;
}

/**
 * The single definition of a region's sales in a year: one row per region, with the sum of Sales over the orders
 * of that year. Regions without orders in the year have 0. Returned as a builder, so each script builds its own flow.
 */
export function buildYearSalesFlow(opts: RegionGapOptions, importContext: ImportContext): DataFlowBuilder {
    const dfb = new DataFlowBuilder(new DataTableDataSource(opts.salesTable), importContext);
    dfb.AddTransformation(
        new AddCalculatedColumnTransformation(YEAR_SALES, `If(Year([OrderDate]) = ${opts.year}, [Sales], 0)`)
    );
    const pivot = new PivotTransformation();
    const identity = new System.Collections.Generic.List(DataColumnSignature);
    identity.Add(new DataColumnSignature("Region", DataType.String));
    pivot.IdentityColumns = identity;
    pivot.CategoryColumns = new System.Collections.Generic.List(DataColumnSignature);
    const transfer = new System.Collections.Generic.List(ColumnAggregation);
    transfer.Add(new ColumnAggregation(new DataColumnSignature(YEAR_SALES, DataType.Real), "Sum"));
    pivot.TransferColumns = transfer;
    pivot.TransferNamingExpression = "%T";
    dfb.AddTransformation(pivot);
    return dfb;
}

/** Reads all rows of a flow as plain objects. */
export function readFlow(dfb: DataFlowBuilder, importContext: ImportContext): Record<string, unknown>[] {
    const connection = dfb.Build().Connect(importContext, DataSourcePromptMode.None);
    const reader = connection.ExecuteQuery2();
    try {
        const columns = Array.from(reader.Columns);
        const rows: Record<string, unknown>[] = [];
        while (reader.MoveNext()) {
            const row: Record<string, unknown> = {};
            for (const c of columns) {
                const v = c.Cursor.CurrentDataValue;
                row[c.Name] = v.HasValidValue ? v.ValidValue : null;
            }
            rows.push(row);
        }
        return rows;
    } finally {
        reader.Dispose();
        connection.Dispose();
    }
}

const cents = (x: number) => Math.round(x * 100) / 100;

/**
 * Each region's sales in the year against its target, from the largest shortfall. Regions without a target are
 * returned separately, by name, since they have no gap.
 */
export function computeRegionGaps(
    opts: RegionGapOptions,
    importContext: ImportContext
): { regions: RegionGap[]; withoutTarget: string[] } {
    const targets = new Map<string, number>();
    for (const row of readFlow(new DataFlowBuilder(new DataTableDataSource(opts.targetsTable), importContext), importContext)) {
        if (row.Region != null && typeof row.Target === "number") {
            targets.set(String(row.Region), row.Target);
        }
    }
    const regions: RegionGap[] = [];
    const withoutTarget: string[] = [];
    for (const row of readFlow(buildYearSalesFlow(opts, importContext), importContext)) {
        const region = row.Region == null ? "(Empty)" : String(row.Region);
        const sales = (row[YEAR_SALES] as number | null) ?? 0;
        const target = targets.get(region);
        if (target === undefined) {
            withoutTarget.push(region);
            continue;
        }
        regions.push({
            region,
            sales: cents(sales),
            target: cents(target),
            gap: cents(sales - target),
            attainmentPercent: target === 0 ? 0 : Math.round((sales / target) * 1000) / 10,
        });
    }
    regions.sort((a, b) => a.gap - b.gap);
    withoutTarget.sort();
    return { regions, withoutTarget };
}
