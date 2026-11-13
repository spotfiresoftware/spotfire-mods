import { DataValueCursor, IndexSet } from "spotfire/dxp/data";

const COLUMNS = ["Region", "Product", "OrderDate", "Sales"];

/** Sales per month of one region and product, months without orders as zero, and the change from the month before. */
export function monthlyChange({ salesTable, region, product }: MonthlyChangeParameters) {
    const missing = COLUMNS.filter((c) => !salesTable.Columns.Contains(c));
    if (missing.length > 0) {
        return { error: `${salesTable.Name} has no column ${missing.join(", ")}.` };
    }
    const col = (name: string) => salesTable.Columns.Item.get(name)!;
    const r = DataValueCursor.CreateFormatted(col("Region"));
    const p = DataValueCursor.CreateFormatted(col("Product"));
    const d = DataValueCursor.CreateTime(col("OrderDate"));
    const s = DataValueCursor.CreateNumeric(col("Sales"));
    const totals = new Map<number, number>();
    const regions = new Set<string>();
    const products = new Set<string>();
    let first = Infinity;
    let last = -Infinity;
    for (const _row of salesTable.GetRows(new IndexSet(salesTable.RowCount, true), r, p, d, s)) {
        if (!d.IsCurrentValueValid) continue;
        const month = d.CurrentValue.Year * 12 + d.CurrentValue.Month - 1;
        first = Math.min(first, month);
        last = Math.max(last, month);
        regions.add(r.CurrentValue);
        products.add(p.CurrentValue);
        if (r.CurrentValue === region && p.CurrentValue === product && s.IsCurrentValueValid) {
            totals.set(month, (totals.get(month) ?? 0) + s.CurrentValue);
        }
    }
    if (!regions.has(region)) return { error: `No region "${region}". Regions: ${[...regions].sort().join(", ")}.` };
    if (!products.has(product)) return { error: `No product "${product}". Products: ${[...products].sort().join(", ")}.` };
    const round = (x: number) => Math.round(x * 100) / 100;
    const months = [];
    let previous: number | null = null;
    for (let m = first; m <= last; m++) {
        if (!totals.has(m)) continue;
        const sales = round(totals.get(m)!);
        const label = `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
        const changePercent = previous === null || previous === 0 ? null : round(((sales - previous) / previous) * 100);
        const note = previous === null ? "first month" : previous === 0 ? "no sales the month before" : undefined;
        months.push(note ? { month: label, sales, changePercent, note } : { month: label, sales, changePercent });
        previous = sales;
    }
    return { region, product, months, monthsWithoutOrders: months.filter((x) => x.sales === 0).length };
}

RegisterEntryPoint(monthlyChange);