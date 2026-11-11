import { DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

export interface RegionAttainment {
    region: string;
    sales: number;
    target: number | null;
    attainmentPercent: number | null;
    gap: number | null;
    note: string | null;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

function column(table: DataTable, name: string) {
    return table.Columns.Contains(name) ? table.Columns.Item.get(name)! : null;
}

/** Each region's sales in the year against its target. Regions without a target are kept, with nulls and a note. */
export function attainment(sales: DataTable, targets: DataTable, year: number, dropMissing = false): RegionAttainment[] | string {
    const r = column(sales, "Region"), s = column(sales, "Sales"), d = column(sales, "OrderDate");
    const tr = column(targets, "Region"), tt = column(targets, "Target");
    if (!r || !s || !d) return `${sales.Name} needs the columns Region, Sales and OrderDate.`;
    if (!tr || !tt) return `${targets.Name} needs the columns Region and Target.`;

    const targetByRegion = new Map<string, number>();
    const tRegion = DataValueCursor.CreateFormatted(tr);
    const tTarget = DataValueCursor.CreateNumeric(tt);
    for (const _ of targets.GetRows(new IndexSet(targets.RowCount, true), tRegion, tTarget)) {
        if (tTarget.IsCurrentValueValid) targetByRegion.set(tRegion.CurrentValue, tTarget.CurrentValue);
    }

    const totals = new Map<string, number>();
    const region = DataValueCursor.CreateFormatted(r);
    const value = DataValueCursor.CreateNumeric(s);
    const date = DataValueCursor.CreateTime(d);
    for (const _ of sales.GetRows(new IndexSet(sales.RowCount, true), region, value, date)) {
        if (!value.IsCurrentValueValid || !date.IsCurrentValueValid || date.CurrentValue.Year !== year) continue;
        totals.set(region.CurrentValue, (totals.get(region.CurrentValue) ?? 0) + value.CurrentValue);
    }

    const out: RegionAttainment[] = [];
    for (const [name, total] of totals) {
        const target = targetByRegion.get(name);
        if (target === undefined) {
            if (!dropMissing) out.push({ region: name, sales: round2(total), target: null, attainmentPercent: null, gap: null, note: "No target for this region." });
            continue;
        }
        out.push({ region: name, sales: round2(total), target, attainmentPercent: round2((100 * total) / target), gap: round2(total - target), note: null });
    }
    return out.sort((a, b) => (a.attainmentPercent ?? Infinity) - (b.attainmentPercent ?? Infinity));
}
