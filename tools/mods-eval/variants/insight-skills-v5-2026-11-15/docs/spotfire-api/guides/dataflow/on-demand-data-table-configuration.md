---
name: "dataflow/on-demand-data-table-configuration"
title: "On-Demand Data Table Configuration"
version: "1.0.0"
---

## On-Demand Data Table Configuration

> **Design-level pattern:** see [`brs-to-tdd/patterns/details-on-demand-choice.md`](../../../design-patterns/details-on-demand-choice.md) for when on-demand is the right choice (Section 1.4 records the source-size envelope; the three-way choice between built-in Details on Demand panel / user-created details visualisation / on-demand DataTable).

An on-demand `DataTable` (re)queries its source when a subscribed trigger changes — typically a marking selection, a filter value, or a document property. The DataTable stays small until the trigger fires; the source is queried per-selection rather than up-front.

### What an action script can and cannot do

**A script cannot create an on-demand table or change its trigger.** The on-demand operation types, `InformationLinkOnDemandOperation` and `DataConnectionOnDemandOperation` in `Spotfire.Dxp.Data.DataOperations`, cannot be constructed from a script (their constructors throw), and they expose no input-parameter bindings, refresh mode or cache behaviour. The user sets up an on-demand table in Spotfire (*Data > Add data table* with *Load on demand*), and the TDD records that as a manual setup step.

**A script can find an existing on-demand table and refresh it:**

```typescript
import { DataTable } from "spotfire/dxp/data";
import { InformationLinkOnDemandOperation } from "spotfire/dxp/data/dataoperations";

const found = OutParam.create(DataTable);
if (!document.Data.Tables.TryGetValue("Well Detail (On-Demand)", found.out)) {
    return { error: "Add the on-demand table 'Well Detail (On-Demand)' first: Data > Add data table, Load on demand." };
}
const detailTable = found.value!;

// Which on-demand source feeds the table (empty when it is not an information link loaded on demand).
const onDemand = detailTable.GenerateSourceView().GetAllOperations(InformationLinkOnDemandOperation);

// A table with manual refresh re-queries when asked; NeedsRefresh says whether it is stale.
if (detailTable.IsRefreshableByNeed && detailTable.NeedsRefresh) {
    detailTable.RefreshOnDemandData();
}
```

`InformationLinkOnDemandOperation` also offers `InformationLinkId` and the `GetTransformations()` / `CanReplaceTransformations()` / `ReplaceTransformations(...)` trio, which changes the transformations applied to the loaded data (and refreshes the table synchronously).
