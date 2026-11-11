import { DataValueCursor, IndexSet } from "spotfire/dxp/data";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const round2 = (x: number) => Math.round(x * 100) / 100;

export function bestMonth({ salesTable, year }: BestMonthParameters) {
    for (const name of ["Product", "OrderDate", "Sales"]) {
        if (!salesTable.Columns.Contains(name)) return { error: `${salesTable.Name} has no column ${name}.` };
    }
    const product = DataValueCursor.CreateFormatted(salesTable.Columns.Item.get("Product")!);
    const sales = DataValueCursor.CreateNumeric(salesTable.Columns.Item.get("Sales")!);
    const date = DataValueCursor.CreateTime(salesTable.Columns.Item.get("OrderDate")!);
    const byProduct = new Map<string, number[]>();
    for (const _ of salesTable.GetRows(new IndexSet(salesTable.RowCount, true), product, sales, date)) {
        if (!sales.IsCurrentValueValid || !date.IsCurrentValueValid || date.CurrentValue.Year !== year) continue;
        const months = byProduct.get(product.CurrentValue) ?? new Array<number>(12).fill(0);
        months[date.CurrentValue.Month - 1] += sales.CurrentValue;
        byProduct.set(product.CurrentValue, months);
    }
    if (byProduct.size === 0) return { error: `No sales in ${year}.` };
    const products = [...byProduct].map(([name, months]) => {
        const total = months.reduce((a, b) => a + b, 0);
        const best = Math.max(...months);
        const bestMonths = months.flatMap((v, i) => (round2(v) === round2(best) ? [{ month: i + 1, name: MONTHS[i] }] : []));
        return { product: name, bestMonths, sales: round2(best), yearSales: round2(total), sharePercent: round2((100 * best) / total) };
    });
    return { year, products: products.sort((a, b) => a.product.localeCompare(b.product)) };
}

RegisterEntryPoint(bestMonth);
