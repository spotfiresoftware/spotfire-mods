---
name: "visualizations/chart-data-from-two-tables"
title: "A chart that needs columns of two tables; tree maps"
version: "1.0.0"
---

## A chart that needs columns of two tables

## Rules

- **A visualization reads only its own data table** (`visual.Data.DataTableReference`). An axis expression that names
  another table, e.g. `Sum([production_cost].[volume_boe])` on a chart of `assets`, is accepted without error and then
  ignored when the chart is drawn: checked live, every tile of such a tree map came out the same size. A relation
  between the tables passes marking and filtering; it doesn't bring the other table's values into the chart.
- **Bring the columns into one table first:**
  - **insert columns**: `table.AddColumns(source, settings)` with a key match and `JoinType.LeftOuterJoin`, adding only
    the columns you need, once. Check first whether they are there: a second run must not add them again.
  - or a **derived table** (an aggregate or pivot) when the chart needs one row per item
    ([derived-display-table](../../../design-patterns/derived-display-table.md)).
- **Each item's total must stay right.** Insert the attributes (field, name, status: one value per item) into the
  table that has one row per period. Inserting the per-period figures into the per-item table would repeat items, and
  summing them would count an item's production more than once.
- Check a chart that depends on figures by looking at it: `run_verification` with `render: true` on the visual, or an
  assertion script that reads what the chart shows. A wrong axis doesn't fail the build or the script.

## Tree maps

- `Treemap` from `spotfire/dxp/application/visuals`.
- `HierarchyAxis.Expression = "<[field] NEST [asset_name]>"`: the levels, outermost first.
- `SizeAxis.Expression = "Sum([volume_boe])"`.
- `ColorAxis.Expression` takes an aggregated expression. A bare category is refused ("Categorical expression not
  allowed"); for one value per item, use `First([status])`.
- Make it the page's active visual with `page.ActiveVisualReference = treemap.Visual!`: the `Visual`, not the
  `Treemap` itself ("Invalid property assignment").

## Code (verified in Spotfire 74.0)

```typescript
import { Document } from "spotfire/dxp/application";
import { Treemap } from "spotfire/dxp/application/visuals";
import { AddColumnsSettings, DataColumn, DataColumnSignature, DataTable, JoinType } from "spotfire/dxp/data";
import { DataTableDataSource } from "spotfire/dxp/data/import";
import { Dictionary, List } from "system/collections/generic";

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

/** A tree map of the portfolio on the production table: fields, then assets, sized by production. */
function addTreemap(document: Document, production: DataTable, assets: DataTable) {
    addAssetColumns(production, assets);
    const page = Array.from(document.Pages).find((p) => p.Title === "Portfolio") ?? document.Pages.AddNew("Portfolio");
    for (const v of Array.from(page.Visuals)) {
        page.Visuals.Remove(v);
    }
    const treemap = page.Visuals.AddNew(Treemap);
    treemap.Data.DataTableReference = production;
    treemap.Title = "Production by field and asset";
    treemap.HierarchyAxis.Expression = "<[field] NEST [asset_name]>";
    treemap.SizeAxis.Expression = "Sum([volume_boe])";
    treemap.ColorAxis.Expression = "First([status])";
    document.ActivePageReference = page;
    page.ActiveVisualReference = treemap.Visual!;
}
```
