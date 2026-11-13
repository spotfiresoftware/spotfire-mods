import { DataValueCursor, IndexSet } from "spotfire/dxp/data";

/** The products with the most orders in each region; products with as many orders share a place. */
export function topProducts({ salesTable, places }: TopProductsParameters) {
    for (const c of ["Region", "Product"]) {
        if (!salesTable.Columns.Contains(c)) return { error: `${salesTable.Name} has no column ${c}.` };
    }
    if (!(places >= 1)) return { error: "places must be 1 or more." };
    const r = DataValueCursor.CreateFormatted(salesTable.Columns.Item.get("Region")!);
    const p = DataValueCursor.CreateFormatted(salesTable.Columns.Item.get("Product")!);
    const counts = new Map<string, Map<string, number>>();
    for (const _row of salesTable.GetRows(new IndexSet(salesTable.RowCount, true), r, p)) {
        if (!r.IsCurrentValueValid || !p.IsCurrentValueValid) continue;
        const byProduct = counts.get(r.CurrentValue) ?? new Map<string, number>();
        byProduct.set(p.CurrentValue, (byProduct.get(p.CurrentValue) ?? 0) + 1);
        counts.set(r.CurrentValue, byProduct);
    }
    const regions = [...counts.keys()].sort().map((region) => {
        const sorted = [...counts.get(region)!.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        // Competition ranking: a product's place is 1 + the number of products with more orders.
        const ranked = sorted.map(([product, orders]) => ({
            product,
            orders,
            place: 1 + sorted.filter(([, n]) => n > orders).length
        }));
        return { region, products: ranked.filter((x) => x.place <= places) };
    });
    return { places, regions };
}

RegisterEntryPoint(topProducts);