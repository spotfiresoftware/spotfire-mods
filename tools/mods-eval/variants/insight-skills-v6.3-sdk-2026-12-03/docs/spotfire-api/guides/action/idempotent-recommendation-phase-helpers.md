---
name: "action/idempotent-recommendation-phase-helpers"
title: "Idempotent Recommendation-Phase Helpers"
version: "1.0.0"
---

## Idempotent Recommendation-Phase Helpers

Insight cards may be accepted multiple times by the user — and a card that ships ranked sub-cards runs the **same** action script once per accepted sub-card, so N invocations of one page build is the normal case, not an edge case. Every recommendation script that creates pages, joins tables, or adds calculated columns MUST be safe to re-execute. The canonical utilities under `utils/page.ts`, `utils/relations.ts`, and `utils/dataflow.ts` cover the recurring cases. Copy them as-is.

```typescript
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { ensureRelation } from "../../utils/relations";
import { addOrUpdateCalculatedColumn, getOrCreateSupportingTable } from "../../utils/dataflow";
const { VisualTypeIdentifiers } = Spotfire.Dxp.Application.Visuals;

// 1. Page: lookup-or-create, auto-suffixed when the title is taken.
//    Re-clicking the card returns the same page instead of producing duplicates —
//    but ONLY the page: it keeps the visuals it already has, and Visuals.AddNew
//    appends. Clear before rebuilding, or every re-applied card (and every
//    accepted ranked sub-card, which re-runs this same script) stacks another
//    copy of every chart. Lint W039 pairs the two calls.
const page = addOrFindPage(document, "Top Underperformers");
clearPageVisuals(page);
//    When another script also writes to this page by design, clear only the
//    visual types this script owns. The table-plot identifier is
//    VisualTypeIdentifiers.Table — NOT TablePlot, even though the class is TablePlot.
//    (The helper collects the visuals into an array before removing them —
//    removing while enumerating the live VisualCollection is unsafe.)
// clearPageVisuals(memoPage, [VisualTypeIdentifiers.Table]);

// 2. Relation: idempotent join between source and supporting tables.
//    Does nothing when a relation already exists; never throws on re-click.
ensureRelation(
    document,
    sourceTable,
    supportingTable,
    `[${sourceTable.Name}].[well_id] = [${supportingTable.Name}].[well_id]`
);

// 3. Calculated column: guarded by Columns.TryGetValue so the AddTransformation
//    is only applied the first time. Useful for columns derived from a joined
//    supporting table (e.g. `First([metrics].[is_emerging_downtrend]) OVER ([well_id])`).
addOrUpdateCalculatedColumn(
    sourceTable,
    "is_emerging_downtrend",
    `First([well_outlier_metrics].[is_emerging_downtrend]) OVER ([well_id])`
);

// 4. Supporting table: deterministic name + lazy build. First click materializes
//    the shared DataFlow; every later click (and every sibling insight card from
//    the same agent) reuses the existing table in place.
const supportingTable = getOrCreateSupportingTable(
    document,
    SUPPORTING_TABLE_NAME,
    () => buildSupportingDataFlow({ ... }),
);
```

Reserve `CreateUniqueName` only for tables the user is expected to see multiple instances of — never for deterministic supporting tables that the next click should reuse.
