---
name: "visualizations/categorical-sort-order--datacolumnpropertiessetcustomsortorder"
title: "Categorical sort order — `DataColumn.Properties.SetCustomSortOrder`"
version: "1.0.0"
---

## Categorical sort order — `DataColumn.Properties.SetCustomSortOrder`

**Spotfire sorts categorical values alphabetically by default.** The sort hooks on visualizations (`TablePlot.SortInfos`, `CategoricalAxis` direction, `Trellis.PanelAxis`, bar chart legend order, …) only choose *which column* to sort by and *ascending vs descending* — the **ordering of the category values themselves** is sourced from the column. To override the alphabetical default, call `column.Properties.SetCustomSortOrder([…])` once, on the `DataColumn` itself. Column-scoped: every visualization in the document that renders the column inherits the order automatically.

```typescript
// `SetCustomSortOrder(values)` is on `DataColumnProperties`
// (api.d.ts ~ line 35527). Values not in the array sort LAST
// (after the listed values, in alphabetical order among themselves).
const col = OutParam.create(Spotfire.Dxp.Data.DataColumn);
if (table.Columns.TryGetValue("severity", col.out)) {
    col.value!.Properties.SetCustomSortOrder([
        "Critical", "High", "Medium", "Low",
    ]);
}
```

**Scope follows ownership — same rule as number formatting above.** Sort order is a column-level rendering rule, so the agent-owned-vs-user-supplied gate from the formatting section applies verbatim: the agent **may** override the default on tables it owns, **must not** override it on tables the engineer owns.

### Where to call which approach

| Bound column | Sort-order call | Where in code |
|---|---|---|
| Categorical column on an **agent-owned table** (the agent built the table via `addOrReuseXxxTable` helpers, `Tables.Add(name, dataFlow)`, or a persistent data-function output) | `column.Properties.SetCustomSortOrder([…])` | At the table-production helper, **once on creation**. Co-locate with the column number-format setup so all column-level rendering rules for the table sit in one place. Every chart that later binds to the column inherits the order. |
| Categorical column on a **user-supplied table** (table pre-dates the agent — typically a script parameter) | Per-visual sort hooks only: `TablePlot.SortInfos`, `CategoricalAxis` direction, `Trellis.PanelAxis`, bar chart legend order, … | On the chart that needs it. The agent **must not** call `SetCustomSortOrder` on a column it doesn't own — that mutates document state the engineer owns and changes every other consumer in the document. Accept that the column's value order remains alphabetical in every other visual. |

**Re-running an action script is safe.** `SetCustomSortOrder` is idempotent — re-applying the same array overwrites with the same order. Guard with `Columns.TryGetValue` so the call is a no-op when the column is missing (e.g. the column has been renamed or the table layout has drifted).

**Common symptom when this is missing.** A `TablePlot` wired with a multi-key default sort (`SortInfos.Add(cohortColumn, Ascending)` then `SortInfos.Add(metricColumn, Descending)`) groups by `cohortColumn` correctly but the cohort *groups* render alphabetically — `"ALS tune" → "Investigate now" → "Monitor" → "Workover candidate"` instead of the intended priority order — and the empty-string / null cohort lands at the top. The same misordering appears on every other visualization that consumes the column (trellis `PanelAxis`, bar chart legend, `CategoricalAxis` on a line chart). One `SetCustomSortOrder` call on the column fixes all of them at once.
