---
name: "action/marking-rows-from-a-script"
title: "Marking rows from a script, and reading the marked rows"
version: "1.0.0"
---

## Marking rows from a script

## Rules

- **Read** the marked rows of a table with `marking.GetSelection(table)`: a `RowSelection` (`IsEmpty`,
  `IncludedRowCount`, `AsIndexSet()`). Use the marking the skill names, else the active one:
  `document.ActiveMarkingSelectionReference ?? document.Data.Markings.DefaultMarkingReference`.
- **Mark** rows with `marking.SetSelection(...)`. It has four overloads:
  - `SetSelection(whereClause: string, table)`, e.g. `"[asset_id] in ('A-001','A-004')"`: the simplest; the rows of
    `table` that match are marked, and the earlier marking of that table is replaced;
  - `SetSelection(rows: RowSelection, table)`, for rows you already hold as a selection;
  - both with a third argument, `DataSelectionOperation` (`Replace`, `Add`, `Subtract`, `Intersect`, `Toggle`), to
    add to the marking instead of replacing it.
- Mark with a marking of the mod's own (`document.Data.Markings.Add(name)` once, found by name afterwards), not the
  user's, unless the user asked to change their marking: the user's marking drives their own charts.
- A where clause takes column names in brackets and text in single quotes; build it from the values a read-only
  script returned, and escape a `'` in a value as `''`.
- Marking rows changes the analysis: it is an action script's job, after the skill says what it will mark.
- After marking, the charts limited by that marking follow at once. A chart limited by the marking it writes into
  collapses to the first bar clicked, so the chart that shows the marked rows needs another marking of its own
  ([coordinating-markings-across-visualizations](coordinating-markings-across-visualizations.md)).

## Code

```typescript
import { DataMarkingSelection, DataTable } from "spotfire/dxp/data";
import { Document } from "spotfire/dxp/application";

/** The mod's marking of that name, added once. */
function ownMarking(document: Document, name: string): DataMarkingSelection {
    const found = OutParam.create(DataMarkingSelection);
    return document.Data.Markings.TryGetValue(name, found.out) ? found.value : document.Data.Markings.Add(name);
}

/** Marks the rows of `table` whose `column` is one of `values`, replacing the marking's earlier rows in it. */
function markRows(marking: DataMarkingSelection, table: DataTable, column: string, values: string[]): void {
    const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
    marking.SetSelection(values.length > 0 ? `[${column}] in (${list})` : "1 = 0", table);
}
```
