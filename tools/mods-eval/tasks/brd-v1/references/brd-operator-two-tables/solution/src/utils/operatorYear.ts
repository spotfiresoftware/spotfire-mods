import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { resolveColumn } from "./columns";

/** The roles: the monthly production table, the asset register, and the column of each. */
export interface OperatorYearInput {
    productionTable: DataTable;
    productionKeyColumn: string;
    monthColumn: string;
    volumeColumn: string;
    costColumn: string;
    registerTable: DataTable;
    registerKeyColumn: string;
    operatorColumn: string;
    /** The fiscal year, named for the year it ends: 2025 is April 2024 to March 2025. */
    year: number;
}

export interface OperatorRow {
    operator: string;
    assets: number;
    production: number;
    operatingCost: number;
    sharePct: number;
}

export interface OperatorYear {
    fiscalYear: number;
    /** The months of the fiscal year, and how many of them have production rows (12 when the year is complete). */
    period: { from: string; to: string; monthsWithData: number };
    operators: OperatorRow[];
    totalProduction: number;
    totalOperatingCost: number;
    productionRows: number;
    rowsWithoutOperator: number;
    fiscalYearsInData: number[];
}

/** The fiscal year starts in April (BRD definition "Year"). */
const FIRST_MONTH = 4;

/** The fiscal year a month falls in: April 2024 to March 2025 is fiscal 2025, named for the year it ends. */
export function fiscalYearOf(year: number, month: number): number {
    return month >= FIRST_MONTH ? year + 1 : year;
}

const round = (x: number) => Math.round(x * 100) / 100;
const label = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/**
 * Production and operating cost per operator for one fiscal year, April to March, named for the year it ends (BRD
 * R1–R3). The operator comes from the asset register, joined to the monthly production rows by each table's own asset
 * key: the two key columns may be named differently. Production is the sum of the fiscal year's volumes (an empty
 * volume adds nothing); operating cost the sum of its costs; the share is the operator's production over all
 * operators' production that fiscal year.
 */
export function operatorYear(input: OperatorYearInput): OperatorYear | { error: string } {
    const { productionTable, registerTable } = input;
    const resolved = {
        productionKey: resolveColumn(productionTable, input.productionKeyColumn, "asset key (production table)"),
        month: resolveColumn(productionTable, input.monthColumn, "month", "date"),
        volume: resolveColumn(productionTable, input.volumeColumn, "production volume", "number"),
        cost: resolveColumn(productionTable, input.costColumn, "operating cost", "number"),
        registerKey: resolveColumn(registerTable, input.registerKeyColumn, "asset key (asset register)"),
        operator: resolveColumn(registerTable, input.operatorColumn, "operator")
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
    const year = Math.trunc(Number(input.year));

    const operatorOf = new Map<string, string>();
    const registerKey = DataValueCursor.CreateFormatted(columns.registerKey);
    const operator = DataValueCursor.CreateFormatted(columns.operator);
    for (const _row of registerTable.GetRows(new IndexSet(registerTable.RowCount, true), registerKey, operator)) {
        if (registerKey.IsCurrentValueValid && operator.IsCurrentValueValid) {
            operatorOf.set(registerKey.CurrentValue, operator.CurrentValue);
        }
    }

    const key = DataValueCursor.CreateFormatted(columns.productionKey);
    const month = DataValueCursor.CreateTime(columns.month);
    const volume = DataValueCursor.CreateNumeric(columns.volume);
    const cost = DataValueCursor.CreateNumeric(columns.cost);
    const sums = new Map<string, { assets: Set<string>; production: number; cost: number }>();
    const years = new Set<number>();
    const monthsWithData = new Set<number>();
    let productionRows = 0;
    let rowsWithoutOperator = 0;
    for (const _row of productionTable.GetRows(new IndexSet(productionTable.RowCount, true), key, month, volume, cost)) {
        if (!month.IsCurrentValueValid) {
            continue;
        }
        const fiscal = fiscalYearOf(month.CurrentValue.Year, month.CurrentValue.Month);
        years.add(fiscal);
        if (fiscal !== year) {
            continue;
        }
        monthsWithData.add(month.CurrentValue.Month);
        productionRows++;
        const name = key.IsCurrentValueValid ? operatorOf.get(key.CurrentValue) : undefined;
        if (name === undefined) {
            rowsWithoutOperator++;
            continue;
        }
        const s = sums.get(name) ?? { assets: new Set<string>(), production: 0, cost: 0 };
        s.assets.add(key.CurrentValue);
        s.production += volume.IsCurrentValueValid ? volume.CurrentValue : 0;
        s.cost += cost.IsCurrentValueValid ? cost.CurrentValue : 0;
        sums.set(name, s);
    }
    const fiscalYearsInData = [...years].sort((a, b) => a - b);
    const from = label(year - 1, FIRST_MONTH);
    const to = label(year, FIRST_MONTH - 1);
    if (productionRows === 0) {
        return {
            error: `The production table has no rows in fiscal ${year} (${from} to ${to}). Fiscal years in the data: ${fiscalYearsInData.join(", ") || "none"}. Ask the user for one of them.`
        };
    }
    if (sums.size === 0) {
        return {
            error: `None of the ${productionRows} production rows of fiscal ${year} has an asset key found in the register's key column ${input.registerKeyColumn}. Check that the two key columns hold the same asset identifiers.`
        };
    }
    const totalProduction = [...sums.values()].reduce((a, s) => a + s.production, 0);
    const totalCost = [...sums.values()].reduce((a, s) => a + s.cost, 0);
    const operators = [...sums]
        .map(([name, s]) => ({
            operator: name,
            assets: s.assets.size,
            production: round(s.production),
            operatingCost: round(s.cost),
            sharePct: totalProduction > 0 ? round((100 * s.production) / totalProduction) : 0
        }))
        .sort((a, b) => b.production - a.production);
    return {
        fiscalYear: year,
        period: { from, to, monthsWithData: monthsWithData.size },
        operators,
        totalProduction: round(totalProduction),
        totalOperatingCost: round(totalCost),
        productionRows,
        rowsWithoutOperator,
        fiscalYearsInData
    };
}
