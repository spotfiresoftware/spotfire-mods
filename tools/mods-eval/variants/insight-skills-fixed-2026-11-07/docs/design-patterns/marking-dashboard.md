---
name: marking-dashboard
title: Marking-Linked Dashboard
kind: visualization
version: 1.0.0
brs_triggers:
- coordinated views / linked visualizations
- selecting data in one chart filters/highlights another
- analytical dashboards with drill-down
- cross-filtering between visualizations
- master-detail views
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: action/coordinating-markings-across-visualizations.md
- snippet: dataflow/table-relations.md
- snippet: action/idempotent-recommendation-phase-helpers.md
- snippet: visualizations/page-layout--layoutdefinition.md
related_patterns:
- read-only-analysis
- derived-display-table
- marking-roles-and-re-marking
industries: []
---
# Pattern: Marking-Linked Dashboard

## When to use

Apply this pattern when the BRS mentions:

- Coordinated views / linked visualizations
- "Selecting data in one chart filters/highlights another"
- Analytical dashboards with drill-down
- Cross-filtering between visualizations
- Master-detail views

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | When linked visuals span multiple `DataTable`s, the BRS-implicit assumption is that a **join key exists** in both tables. Record it explicitly; agents cannot infer joins. |
| Section 4 (Agent details) | If the insight agent itself drills the user into a specific subset, it must mark rows (not filter) — recommendation cards are visual highlights, not filter mutations. |
| Section 5 (Action scripts) | The dashboard is **one action script per page layout**, not one per visual. Section 5 must list: every visual created, its **role** (source / related / detail) which determines its marking wiring, every `Relations.Add` call needed for cross-table linking, and the `LayoutDefinition` (or `TileMode`) used to position the visuals. |
| Section 5 (Marking wiring) | Section 5 must name the markings the script will create and assign each visual one of the three roles in [snippets/action.md § Coordinating Markings Across Visualizations](../spotfire-api/guides/action/coordinating-markings-across-visualizations.md): **source** (owns a marking), **related** (sets `Data.MarkingReference` to the source's marking, Pattern 1), or **detail** (adds the source marking to `Data.Filterings` and owns a separate `Data.MarkingReference`, Pattern 2). Mixing the two wiring shapes on the same visual silently disables marking — see the api.d.ts note in the snippet. |
| Section 5 (Detail-viz empty state) | For every Pattern 2 detail viz Section 5 must also record **what the detail viz shows before anything is marked** — the action script must assign `Data.LimitingMarkingsEmptyBehavior` and (when `ShowMessage`) `Data.LimitingMarkingsEmptyMessage` naming the *master* viz by title and the action the user must take ("Mark one or more bars in *&lt;master title&gt;* to see *&lt;noun&gt;* here."). The API default is `ShowEmpty` (blank chart, no hint), which end users read as "the script produced no data". `ShowMessage` is the consistent default; `ShowAll` is acceptable only when the unfiltered view is itself a meaningful overview. See [snippets/action.md § Pattern 2 — Detail visualization](../spotfire-api/guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md) (Rule 3). |
| Section 5 ("Shared Data Pipelines") | If any of the linked visuals is bound to a supporting DataTable produced by the insight agent, [`read-only-analysis.md`](read-only-analysis.md) applies — the supporting-table name and join keys belong in the Shared Data Pipelines table. If any of the linked visuals is a **summary chart** (KPI bar, donut, per-category total) derived from one of the other visuals' tables, [`derived-display-table.md`](derived-display-table.md) applies — the action script roots a fresh `DataFlowBuilder` on that table rather than passing the headline numbers in as scalars. |
| Section 8 (Utilities) | Uses four canonical helpers from `action-mods-api/utils/`: `addOrFindPage` (idempotent page lookup), `ensureRelation` (idempotent cross-table relation), and `ensureMarking` + `ensureFilteringMarking` from `utils/markings.ts` (idempotent marking + filtering coordination — the raw `Markings.Add(name)` throws on duplicate names and `Filterings.Add(marking)` stacks duplicates, both of which break re-runnable insight cards). Never `new DataMarkingSelection(name)` — the constructor is `@deprecated` and throws at runtime. |

## API touch-points

- Three marking-coordination wiring shapes (related visual / detail visual / page-context marking) and the `ensureMarking` idempotent lookup — [snippets/action.md § Coordinating Markings Across Visualizations](../spotfire-api/guides/action/coordinating-markings-across-visualizations.md)
- Cross-table linking via `Relations.Add` with qualified expression (`[Left].[col] = [Right].[col]`) and `ensureRelation` helper → [snippets/dataflow.md § Table Relations](../spotfire-api/guides/dataflow/table-relations.md)
- `LimitingMarkingMode` for "show only marked rows" master-detail patterns → see the `Data.UseMarking` / `Data.LimitingMarkingMode` API in [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
- Page layout (`LayoutDefinition` builder for explicit nesting, `TileMode.Evenly` for uniform tiling) → [snippets/visualizations.md § Page Layout](../spotfire-api/guides/visualizations/page-layout--layoutdefinition.md)
- Idempotent page lookup so re-clicking the card reuses the dashboard rather than duplicating it → `addOrFindPage` in [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)

## Key considerations

- **Same-table linking is automatic; cross-table linking requires a `Relation`.** This is the single most common omission — Section 5 must list every `Relations.Add` (or `ensureRelation`) call needed and the qualified expression to use. Without the relation, marking on one visual silently fails to highlight the linked visual.
- **Pick the wiring shape per visual, not per page.** Each visual on the dashboard is one of three roles — *source* (owns the marking the user paints on), *related* peer (Pattern 1 — `Data.MarkingReference` reuses the source's marking), or *detail* drill-down (Pattern 2 — source marking goes into `Data.Filterings`, the visual owns a separate `Data.MarkingReference`). Section 5 must call the role out per visual; mixing the two shapes on one visual silently disables marking on it (the api.d.ts contract on `VisualizationData.MarkingReference`).
- **New pages need their own page-context markings.** When the action script creates a fresh page (the default — see "Layout vs user arrangement" below), reusing `document.ActiveMarkingSelectionReference` leaks selections in and out from every other page. Pattern 3 in the snippet creates a named page-context marking (`"<Page Title> Selection"`, plus a `… Detail` sibling when any visual is a Pattern-2 detail) and wires the visuals to it instead.
- **Marking ≠ filtering.** Marking highlights rows in place; `LimitingMarkingMode = Intersect` *also* hides the non-marked rows; adding a marking to `Data.Filterings` (Pattern 2) *visually filters the detail viz* down to the marked rows on the source. The BRS verb matters: "show only the selected wells" → `LimitingMarkingMode` *or* a detail viz with the source marking in `Filterings`; "highlight the selected wells" → plain related-visual wiring (Pattern 1). Section 5 must state which.
- **Re-click idempotency.** The dashboard pattern is a high-value target for idempotency bugs: every visual added, every relation created, every named marking must be safe to re-run. Use the canonical idempotent helpers (`addOrFindPage` **followed by `clearPageVisuals`** — page lookup is idempotent, the visuals on it are not, and `Visuals.AddNew` appends on every re-run — `ensureRelation`, `ensureMarking`, `ensureFilteringMarking`). Never raw `Pages.AddNew` / `Relations.Add` / `Markings.Add` / `Filterings.Add`.
- **A marking is transient; a dashboard whose *result* is a marked cohort needs a re-mark control.** This pattern wires visuals together; it does not make a marking durable. When the dashboard's point is "here are the flagged rows", apply [`marking-roles-and-re-marking.md`](marking-roles-and-re-marking.md) alongside it — it forces the Section 1.4 re-mark artefact, the writer ≠ reader rule per visual, and the predicate-filtered (not marking-limited) control that restores the cohort after a stray click.
- **Layout vs user arrangement.** When the action script creates the whole page, call `page.ApplyLayout(...)` to position the visuals. When it adds visuals to an existing page, **skip** `ApplyLayout` so the user's prior arrangement is preserved — the BRS rarely makes this explicit, so Section 5 should default to "create a new page".
