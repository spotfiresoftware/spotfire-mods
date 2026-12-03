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
    year: number;
    operators: OperatorRow[];
    totalProduction: number;
    totalOperatingCost: number;
    productionRows: number;
    rowsWithoutOperator: number;
    yearsInData: number[];
}

const round = (x: number) => Math.round(x * 100) / 100;

/**
 * Production and operating cost per operator for one calendar year (BRD R1–R3). The operator comes from the asset
 * register, joined to the monthly production rows by each table's own asset key: the two key columns may be named
 * differently. Production is the sum of the year's volumes (an empty volume adds nothing); operating cost the sum of
 * the year's costs; the share is the operator's production over all operators' production that year.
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
    let productionRows = 0;
    let rowsWithoutOperator = 0;
    for (const _row of productionTable.GetRows(new IndexSet(productionTable.RowCount, true), key, month, volume, cost)) {
        if (!month.IsCurrentValueValid) {
            continue;
        }
        years.add(month.CurrentValue.Year);
        if (month.CurrentValue.Year !== year) {
            continue;
        }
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
    const yearsInData = [...years].sort((a, b) => a - b);
    if (productionRows === 0) {
        return { error: `The production table has no rows in ${year}. Years in the data: ${yearsInData.join(", ") || "none"}. Ask the user for one of them.` };
    }
    if (sums.size === 0) {
        return {
            error: `None of the ${productionRows} production rows of ${year} has an asset key found in the register's key column ${input.registerKeyColumn}. Check that the two key columns hold the same asset identifiers.`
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
        year,
        operators,
        totalProduction: round(totalProduction),
        totalOperatingCost: round(totalCost),
        productionRows,
        rowsWithoutOperator,
        yearsInData
    };
}
