---
name: "action/idempotent-recommendation-phase-helpers"
title: "Helpers for running an action script again"
version: "2.0.0"
---

## Helpers for running an action script again

The user can run an action script any number of times, with the same or other arguments, and Spotfire's assistant may
run it again on its own. Every action script that creates pages, data tables, relations or calculated columns must
leave the analysis as one run would. The utilities under `utils/page.ts`, `utils/tables.ts`, `utils/relations.ts` and
`utils/dataflow.ts` cover the recurring cases. Copy them as they are.

```typescript
import { columnRef } from "../../utils/axes";
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { addOrReplaceTable } from "../../utils/tables";
import { ensureRelation } from "../../utils/relations";
import { addOrUpdateCalculatedColumn } from "../../utils/dataflow";

// 1. Data table: a fixed name the mod owns. The first run adds it; every later run
//    replaces its data in place (ReplaceData), so charts on it stay bound.
//    Never remove a table and add it again: the charts on it lose their table.
const summary = addOrReplaceTable(document, SUMMARY_TABLE_NAME, buildSummaryFlow(source));

// 2. Relation: added once; later runs find it and do nothing.
ensureRelation(
    document,
    source,
    summary,
    `${source.NameEscapedForExpression}.[entity_id] = ${summary.NameEscapedForExpression}.[entity_id]`
);

// 3. Calculated column: added, updated when the expression changed, or left alone.
//    An invalid expression comes back as { error } and leaves nothing behind.
const flag = addOrUpdateCalculatedColumn(
    source,
    "is_flagged",
    `First(${columnRef(SUMMARY_TABLE_NAME)}.[is_flagged]) OVER ([entity_id])`
);
if (typeof flag === "object") return flag;

// 4. Page: found by its title, or added. The page keeps the charts it already has and
//    Visuals.AddNew always adds, so clear the page before building it again.
const page = addOrFindPage(document, "Top gaps");
clearPageVisuals(page);
// When another script also writes to this page by design, clear only the chart
// types this script owns. The table identifier is VisualTypeIdentifiers.Table,
// not TablePlot, even though the class is TablePlot:
// clearPageVisuals(sharedPage, [VisualTypeIdentifiers.Table]);
```

Give a table the mod builds a fixed name, never `Tables.CreateUniqueName`: a unique name adds another table on every
run, and the next run cannot find the one it built.
