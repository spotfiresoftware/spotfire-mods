---
name: "action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down"
title: "Pattern 2 — Detail visualization (filter by source marking, own selection for drill-down)"
version: "1.0.0"
---

## Pattern 2 — Detail visualization (filter by source marking, own selection for drill-down)

### Rules

- The source chart marks: `source.Data.MarkingReference = sourceMarking`.
- The detail is limited by that marking: `detail.Data.Filterings.Add(sourceMarking)` (once: `ensureFilteringMarking`), and marks in a marking of its own: a different `detail.Data.MarkingReference`.
- Say what to do when nothing is marked: `Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage` (the enum is in `Spotfire.Dxp.Data`) and `Data.LimitingMarkingsEmptyMessage = "Mark ... in <chart> to see ..."`.
- Look markings up before adding them (`ensureMarking`), so a rerun adds none.


> **Design-level pattern:** see [`marking-roles-and-re-marking.md`](../../../design-patterns/marking-roles-and-re-marking.md) for why the detail visual's **reader** marking (`Filterings`) and **writer** marking (`MarkingReference`) must differ, and for the re-mark control a cohort needs because a marking is transient state.

Use when the new visual is a **drill-down** of the source — it should show only what the user marked on the source, and the user should be able to mark a *sub-set* of those rows independently.

> **Preconditions for Pattern 2.** Only apply this pattern when **both** are true:
>
> 1. Another visual on the same page sets `source.Data.MarkingReference = sourceMarking` and that visual's data table is either the same as the detail viz's data table or related to it via a `Relation` (`ensureRelation`) on the join column(s). Without this, the marking is never populated from a table reachable by the detail viz, and the filtered detail viz stays empty forever.
> 2. The detail viz does **not** already scope its rows via `Data.WhereClauseExpression` or any other static filter (a hardcoded id list, a pre-aggregated source table, etc.). Combining a filtering marking with a `WhereClauseExpression` double-filters the viz — the two intersect and silently render an empty chart whenever the marking is empty.
>
> If either precondition fails, use **Pattern 1** instead: set `MarkingReference` only, do not touch `Filterings`. A self-contained chart that scopes itself via `WhereClauseExpression` participates in brush-and-link through `MarkingReference` alone.

```typescript
import { ensureMarking, ensureFilteringMarking } from "../../utils/markings";
const { LimitingMarkingsEmptyBehavior } = Spotfire.Dxp.Data;

const sourceMarking =
    source.Data.MarkingReference ?? document.ActiveMarkingSelectionReference;

// 1. Give the detail viz its own marking so the user can drill further. Set it right
//    after detail.Data.DataTableReference: AutoConfigure() sets no marking on a visual
//    whose Filterings already hold one.
const detailMarking = ensureMarking(document, "Detail Selection");
detail.Data.MarkingReference = detailMarking;

// 2. Filter the detail viz by the source's marking — only marked rows are visible.
//    (After AutoConfigure(), if the script calls it.)
ensureFilteringMarking(detail, sourceMarking);

// 3. Tell the user how to populate the detail viz when nothing is marked yet.
//    Default is ShowEmpty (blank chart, no hint).
detail.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage;
detail.Data.LimitingMarkingsEmptyMessage =
    "Mark one or more rows in <source viz title> to see details here.";

```

Three rules apply:

1. **A detail visual must not reuse the source marking as its `MarkingReference`.** `api.d.ts` is explicit on `VisualizationData.MarkingReference`: *"if the marking reference is also present in `Filterings`, the user will not be able to mark anything either."* Always allocate a separate marking for the detail viz.
2. **The filter is *additive* across the user's filtering scheme** — adding the marking to `Filterings` does not replace existing filters, it intersects with them. `ensureFilteringMarking` reports whether anything changed on a rerun.
3. **A detail viz must declare its empty-marking behavior.** The default is `ShowEmpty` (blank chart, no hint), which reads at runtime as *"the script produced no data"* — end users miss that they were expected to mark a master row to populate the detail. Set `Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage` and assign `Data.LimitingMarkingsEmptyMessage` to a one-sentence instruction that names the *master* viz by title and the action the user must take (`"Mark one or more bars in <master title> to see <noun> here."`). `ShowAll` is acceptable only when the unfiltered view is itself genuinely useful as a default; pick `ShowMessage` by default for the consistent guidance UX. The enum lives under `Spotfire.Dxp.Data` — **not** under `Spotfire.Dxp.Application.Visuals.Data` where most visualization-related types live, a common mistake on first destructure.

**When NOT to use Pattern 2.** A self-contained chart that already scopes its rows via `Data.WhereClauseExpression` (e.g. "show only the entities in this static id list", "show only the rows flagged by an upstream filter column") is *not* a Pattern-2 detail viz. Adding `ensureFilteringMarking` on top of a `WhereClauseExpression` double-filters and renders blank whenever no peer visual is publishing marks into the source marking. Use **Pattern 1** — `MarkingReference` only — to keep the chart participating in brush-and-link without the second filter layer.
