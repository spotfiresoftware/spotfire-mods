---
name: "action/pattern-3--new-page-with-multiple-visualizations-page-context-markings"
title: "Pattern 3 — New page with multiple visualizations (page-context markings)"
version: "1.0.0"
---

## Pattern 3 — New page with multiple visualizations (page-context markings)

### Rules

- Find the page by title and rebuild it, or reuse it after clearing its visuals (`addOrFindPage`, `clearPageVisuals` in `utils/page.ts`): a rerun must not add a second page.
- Markings: look up by name before adding (`ensureMarking`); each chart's role (marks, is limited by) is set explicitly.
- Set `document.ActivePageReference = page` at the end so the user sees it.


> **Design-level pattern:** see [`brs-to-tdd/patterns/marking-roles-and-re-marking.md`](../../../design-patterns/marking-roles-and-re-marking.md) — a page-context marking shared by the page's visuals is what makes a re-mark control propagate; when the page's result is a marked cohort, the pattern also forces the Section 1.4 re-mark artefact and the writer ≠ reader rule per visual (the detail table below has its own `… Detail` marking for exactly that reason).

When the action script creates a brand-new page that hosts several coordinated visuals, the default marking is the wrong scope — every other page in the analysis already uses it, so cross-page marking bleed becomes a usability bug. Create at least one **page-context marking** named after the page's purpose (`"Top Offenders Selection"`, `"Anomaly Window"`) and wire it into the page's visuals via Pattern 1 or Pattern 2:

```typescript
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { ensureMarking, ensureFilteringMarking } from "../../utils/markings";
const { BarChart, TablePlot } = Spotfire.Dxp.Application.Visuals;
const { LimitingMarkingsEmptyBehavior } = Spotfire.Dxp.Data;

function build_top_offenders_page({ document, sourceTable }: Build_top_offenders_pageParameters) {
    const page = addOrFindPage(document, "Top Offenders");
    clearPageVisuals(page);   // this script owns the page — rebuild, don't stack (W039)

    // Page-context marking — named for the page's purpose so it is searchable
    // in the marking panel and does not collide with the default selection.
    const pageMarking = ensureMarking(document, "Top Offenders Selection");

    // Primary visual on the page — owns the page-context marking (Pattern 1).
    const bar = page.Visuals.AddNew(BarChart);
    bar.Data.DataTableReference = sourceTable;
    bar.AutoConfigure();
    // must follow AutoConfigure() — otherwise the document default is restored
    bar.Data.MarkingReference = pageMarking;

    // Detail visual — filtered by the page marking, with its own drill-down marking (Pattern 2).
    const detailMarking = ensureMarking(document, "Top Offenders Detail");
    const table = page.Visuals.AddNew(TablePlot);
    table.Data.DataTableReference = sourceTable;
    table.AutoConfigure();
    ensureFilteringMarking(table, pageMarking);
    // Default empty-marking behavior is ShowEmpty (blank grid, no hint).
    // ShowMessage + a guidance string tells the user how to populate it.
    table.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage;
    table.Data.LimitingMarkingsEmptyMessage =
        "Mark one or more bars in Top Offenders to see details here.";
    // must follow AutoConfigure() — otherwise the document default is restored
    table.Data.MarkingReference = detailMarking;
}
```

Naming rules for page-context markings:

- Use the page title (or a clear contraction) as the prefix: `"<Page Title> Selection"`, `"<Page Title> Detail"`. These names appear in Spotfire's marking panel and need to read well to the analyst.
- One *primary* marking per page (the one driving the related visuals). Add a second `… Detail` marking only when the page has at least one Pattern-2 drill-down.
- Avoid `document.ActiveMarkingSelectionReference` for visuals inside a freshly-created action-script page — it leaks selections in and out from every other page that uses the default marking.
- **Secondary visuals on a page-context page default to Pattern 1.** Only promote a secondary visual to Pattern 2 when there is a true master/detail relationship — i.e. another visual on the same page publishes marks into `pageMarking` from a table that is the secondary visual's data table or related to it via `ensureRelation`. A self-contained secondary visual (one that scopes its own rows via `Data.WhereClauseExpression`, a static id list, or a pre-aggregated source table) must stay on Pattern 1; wiring it with `ensureFilteringMarking` will silently render an empty chart because nothing on the page populates `pageMarking` from a table the visual can see (see "When NOT to use Pattern 2" above).
