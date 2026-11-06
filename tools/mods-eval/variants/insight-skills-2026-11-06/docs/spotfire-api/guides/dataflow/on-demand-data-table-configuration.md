---
name: "dataflow/on-demand-data-table-configuration"
title: "On-Demand Data Table Configuration"
version: "1.0.0"
---

## On-Demand Data Table Configuration

> **Design-level pattern:** see [`brs-to-tdd/patterns/details-on-demand-choice.md`](../../../design-patterns/details-on-demand-choice.md) for when on-demand is the right choice (Section 1.4 records the source-size envelope; the three-way choice between built-in Details on Demand panel / user-created details visualisation / on-demand DataTable).

An on-demand `DataTable` (re)queries its source when a subscribed trigger changes — typically a marking selection, a filter value, or a document property. The DataTable stays small until the trigger fires; the source is queried per-selection rather than up-front. The action-mod script's job is to (1) create the DataTable via the source's on-demand operation type and (2) wire the input parameter(s) to the trigger.

### Configure on-demand from a marking selection

The common shape: a summary DataTable is already loaded; a detail DataTable is on-demand, driven by the entity IDs the user marks in the summary.

```typescript
import { InformationLinkOnDemandOperation } from "Spotfire.Dxp.Data.DataOperations";

// The source information link exposes an input parameter (e.g. WellId)
// that the on-demand DataTable will populate from the trigger.
const sourceDescriptor = /* library-registered information link */;

// Build the on-demand operation and configure its input bindings.
const operation = new InformationLinkOnDemandOperation(sourceDescriptor);

// Bind the input parameter "WellId" to the marked values of the
// entity_id column on the source table's marking.
operation.SetInputBinding("WellId", {
    source: "Marking",
    marking: sourceMarking,
    table: summaryTable,
    column: "entity_id",
});

// Materialise the DataTable via the standard AddDataTable path.
const detailTable = document.Data.Tables.Add("Well Detail (On-Demand)", operation);
```

### Configure on-demand from a document property

Same shape, different input source — useful when the trigger is a user-editable numeric assumption rather than a marking.

```typescript
operation.SetInputBinding("Threshold", {
    source: "DocumentProperty",
    propertyName: "gapPctThreshold",
});
```

### Refresh mode: automatic vs manual

By default the on-demand DataTable re-queries on every trigger change. For expensive sources (long-running queries, rate-limited APIs), set manual mode so the user clicks a Refresh button explicitly.

```typescript
operation.RefreshBehavior = "Manual";  // default is "Automatic"
```

### Cache behaviour on trigger change

- **Replace** (default) — flush previous rows on every re-query. Fresh data every time; smallest memory footprint.
- **Accumulate** — keep previous rows; append new ones. Useful when the user's selections progressively broaden the view.

```typescript
operation.CacheBehavior = "Accumulate";
```

### Edit an existing on-demand configuration

The setup script above creates the on-demand table on first run. Re-runs must be idempotent — probe for the table by name before adding:

```typescript
let detailTable: Spotfire.Dxp.Data.DataTable;
if (document.Data.Tables.TryGetValue("Well Detail (On-Demand)", (t) => detailTable = t)) {
    // Existing table — update the operation's input bindings if needed.
    // The setup script should NOT re-add the table; the user's edits to
    // refresh mode / cache behaviour are preserved.
} else {
    detailTable = document.Data.Tables.Add("Well Detail (On-Demand)", operation);
}
```

### Non-information-link sources

The pattern above uses `InformationLinkOnDemandOperation` because information-link sources are the most common on-demand target. Database data connections use `DataConnectionOperation` with the equivalent on-demand configuration; the input-binding shape is the same but the operation type differs. Consult the specific source's operation type in `Spotfire.Dxp.Data.DataOperations.*` when the source is not an information link.
