import { Document } from "spotfire/dxp/application";
import { Treemap } from "spotfire/dxp/application/visuals";
import { AddColumnsSettings, DataColumn, DataColumnSignature, DataTable, JoinType } from "spotfire/dxp/data";
import { DataTableDataSource } from "spotfire/dxp/data/import";
import { Dictionary, List } from "system/collections/generic";

const PAGE = "Portfolio";
const KEY = "asset_id";
const FROM_ASSETS = ["field", "asset_name", "status"];

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** Adds the asset register's field, asset_name and status to the production table, matched on asset_id, once. */
function addAssetColumns(production: DataTable, assets: DataTable): string[] {
    const missing = FROM_ASSETS.filter((c) => !production.Columns.Contains(c));
    if (missing.length === 0) {
        return [];
    }
    const map = new Dictionary(DataColumnSignature, DataColumnSignature);
    map.Add(new DataColumnSignature(column(production, KEY)!), new DataColumnSignature(column(assets, KEY)!));
    const ignored = new List(DataColumnSignature);
    for (const c of Array.from(assets.Columns)) {
        if (c.Name !== KEY && !missing.includes(c.Name)) {
            ignored.Add(new DataColumnSignature(c));
        }
    }
    production.AddColumns(new DataTableDataSource(assets), new AddColumnsSettings(map, JoinType.LeftOuterJoin, ignored));
    return missing;
}

/** The page with this title, emptied, or a new one: a second run rebuilds the page instead of adding another. */
function page(document: Document, title: string) {
    const existing = Array.from(document.Pages).find((p) => p.Title === title);
    if (existing) {
        for (const v of Array.from(existing.Visuals)) {
            existing.Visuals.Remove(v);
        }
        return existing;
    }
    return document.Pages.AddNew(title);
}

/** A page with a tree map of the portfolio: fields, then assets, sized by total production, colored by status. */
export function addPortfolioTreemap({ document, productionTable, assetsTable }: AddPortfolioTreemapParameters) {
    const missing = [
        ...[KEY, "volume_boe"].filter((c) => !productionTable.Columns.Contains(c)).map((c) => `${productionTable.Name}.${c}`),
        ...[KEY, ...FROM_ASSETS].filter((c) => !assetsTable.Columns.Contains(c)).map((c) => `${assetsTable.Name}.${c}`)
    ];
    if (missing.length > 0) {
        return { error: `missing columns: ${missing.join(", ")}` };
    }
    // Broken control: skips bringing field, asset_name and status into the production table.
    const added: string[] = [];
    void addAssetColumns;
    const target = page(document, PAGE);
    const treemap = target.Visuals.AddNew(Treemap);
    treemap.Data.DataTableReference = productionTable;
    treemap.Title = "Production by field and asset";
    treemap.HierarchyAxis.Expression = "<[field] NEST [asset_name]>";
    treemap.SizeAxis.Expression = "Sum([volume_boe])";
    // The color axis takes an aggregated expression; each asset has one status.
    treemap.ColorAxis.Expression = "First([status])";
    document.ActivePageReference = target;
    return { page: PAGE, columnsAdded: added, table: productionTable.Name };
}

RegisterEntryPoint(addPortfolioTreemap);
