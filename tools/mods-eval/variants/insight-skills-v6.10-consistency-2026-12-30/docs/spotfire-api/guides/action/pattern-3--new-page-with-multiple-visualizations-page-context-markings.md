---
name: "action/pattern-3--new-page-with-multiple-visualizations-page-context-markings"
title: "Pattern 3 — New page with multiple visualizations (page-context markings)"
version: "1.0.0"
---

## Pattern 3 — New page with multiple visualizations (page-context markings)

### Rules

- Find the page by title and rebuild it, or reuse it after clearing its visuals (`addOrFindPage`, `clearPageVisuals` in `utils/page.ts`): a rerun must not add a second page.
- Markings: the page's charts use the document's default marking, unless the design asks to keep this page's selection separate; then a marking named for the page (`ensureMarking`). Each chart's role (marks, is limited by) is set explicitly.
- Set `document.ActivePageReference = page` at the end so the user sees it.


> **Design-level pattern:** see [`marking-roles-and-re-marking.md`](../../../design-patterns/marking-roles-and-re-marking.md) — a page-context marking shared by the page's visuals is what makes a re-mark control propagate; when the page's result is a marked cohort, the pattern also forces the re-mark control and the writer ≠ reader rule per visual (the detail table below has its own `… Detail` marking for exactly that reason).

When the action script creates a page that hosts several coordinated visuals, its charts use the document's default marking, like the user's own charts: a selection on this page then also shows on the other pages that use the same table. When the design asks to keep this page's selection to itself, create a **page-context marking** named after the page's purpose (`"Top Offenders Selection"`, `"Anomaly Window"`) and wire it into the page's visuals via Pattern 1 or Pattern 2, as below:

```typescript
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { ensureMarking, ensureFilteringMarking } from "../../utils/markings";
const { BarChart, TablePlot } = Spotfire.Dxp.Application.Visuals;
const { LimitingMarkingsEmptyBehavior } = Spotfire.Dxp.Data;

function build_top_offenders_page({ document, sourceTable }: Build_top_offenders_pageParameters) {
    const page = addOrFindPage(document, "Top Offenders");
    clearPageVisuals(page);   // this script owns the page — rebuild, don't stack

    // Page-context marking — named for the page's purpose so it is searchable
    // in the marking panel and does not collide with the default selection.
    const pageMarking = ensureMarking(document, "Top Offenders Selection");

    // Primary visual on the page — owns the page-context marking (Pattern 1).
    const bar = page.Visuals.AddNew(BarChart);
    bar.Title = "Top offenders";
    bar.Data.DataTableReference = sourceTable;
    bar.Data.MarkingReference = pageMarking;
    bar.AutoConfigure();

    // Detail visual — filtered by the page marking, with its own drill-down marking (Pattern 2).
    const detailMarking = ensureMarking(document, "Top Offenders Detail");
    const table = page.Visuals.AddNew(TablePlot);
    table.Title = "Top offenders: details";
    table.Data.DataTableReference = sourceTable;
    table.Data.MarkingReference = detailMarking;
    table.AutoConfigure();
    ensureFilteringMarking(table, pageMarking);
    // Default empty-marking behavior is ShowEmpty (blank grid, no hint).
    // ShowMessage + a guidance string tells the user how to populate it.
    table.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage;
    table.Data.LimitingMarkingsEmptyMessage =
        "Mark one or more bars in Top offenders to see details here.";

    document.ActivePageReference = page;   // the user sees what was built
}
```

Naming rules for page-context markings:

- Use the page title (or a clear contraction) as the prefix: `"<Page Title> Selection"`, `"<Page Title> Detail"`. These names appear in Spotfire's marking panel and need to read well to the analyst.
- One *primary* marking per page (the one driving the related visuals). Add a second `… Detail` marking only when the page has at least one Pattern-2 drill-down.
- **Secondary visuals on a page-context page default to Pattern 1.** Only promote a secondary visual to Pattern 2 when there is a true master/detail relationship — i.e. another visual on the same page publishes marks into `pageMarking` from a table that is the secondary visual's data table or related to it via `ensureRelation`. A self-contained secondary visual (one that scopes its own rows via `Data.WhereClauseExpression`, a static id list, or a pre-aggregated source table) must stay on Pattern 1; wiring it with `ensureFilteringMarking` will silently render an empty chart because nothing on the page populates `pageMarking` from a table the visual can see (see "When NOT to use Pattern 2" above).
