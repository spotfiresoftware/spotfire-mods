---
name: marking-dashboard
title: Marking-Linked Dashboard
---
# Pattern: Marking-Linked Dashboard

## Rules

The key considerations of this pattern; the sections below explain them.

- **Same-table linking is automatic; cross-table linking requires a `Relation`.** This is the single most common omission — the TDD's Parts must list every `Relations.Add` (or `ensureRelation`) call needed and the qualified expression to use. Without the relation, marking on one visual silently fails to highlight the linked visual.
- **Pick the wiring shape per visual, not per page.** Each visual on the dashboard is one of three roles — *source* (owns the marking the user paints on), *related* peer (Pattern 1 — `Data.MarkingReference` reuses the source's marking), or *detail* drill-down (Pattern 2 — source marking goes into `Data.Filterings`, the visual owns a separate `Data.MarkingReference`). The TDD must call the role out per visual; mixing the two shapes on one visual silently disables marking on it (the api.d.ts contract on `VisualizationData.MarkingReference`).
- **New pages need their own page-context markings.** When the action script creates a fresh page (the default — see "Layout vs user arrangement" below), reusing `document.ActiveMarkingSelectionReference` leaks selections in and out from every other page. Pattern 3 in the snippet creates a named page-context marking (`"<Page Title> Selection"`, plus a `… Detail` sibling when any visual is a Pattern-2 detail) and wires the visuals to it instead.
- **Marking ≠ filtering.** Marking highlights rows in place; `LimitingMarkingMode = Intersect` *also* hides the non-marked rows; adding a marking to `Data.Filterings` (Pattern 2) *visually filters the detail viz* down to the marked rows on the source. The verb in the request matters: "show only the selected wells" → `LimitingMarkingMode` *or* a detail viz with the source marking in `Filterings`; "highlight the selected wells" → plain related-visual wiring (Pattern 1). The TDD must state which.
- **Re-click idempotency.** The dashboard pattern is a high-value target for idempotency bugs: every visual added, every relation created, every named marking must be safe to re-run. Use the canonical idempotent helpers (`addOrFindPage` **followed by `clearPageVisuals`** — page lookup is idempotent, the visuals on it are not, and `Visuals.AddNew` appends on every re-run — `ensureRelation`, `ensureMarking`, `ensureFilteringMarking`). Never raw `Pages.AddNew` / `Relations.Add` / `Markings.Add` / `Filterings.Add`.
- **A marking is transient; a dashboard whose *result* is a marked cohort needs a re-mark control.** This pattern wires visuals together; it does not make a marking durable. When the dashboard's point is "here are the flagged rows", apply [`marking-roles-and-re-marking.md`](marking-roles-and-re-marking.md) alongside it — it forces the re-mark artefact in the TDD's Parts, the writer ≠ reader rule per visual, and the predicate-filtered (not marking-limited) control that restores the cohort after a stray click.
- **Layout vs user arrangement.** When the action script creates the whole page, call `page.ApplyLayout(...)` to position the visuals. When it adds visuals to an existing page, **skip** `ApplyLayout` so the user's prior arrangement is preserved — the request rarely makes this explicit, so the TDD should default to "create a new page".

## When to use

Apply this pattern when the request mentions:

- Coordinated views / linked visualizations
- "Selecting data in one chart filters/highlights another"
- Analytical dashboards with drill-down
- Cross-filtering between visualizations
- Master-detail views

## API touch-points

- Three marking-coordination wiring shapes (related visual / detail visual / page-context marking) and the `ensureMarking` idempotent lookup — [snippets/action.md § Coordinating Markings Across Visualizations](../spotfire-api/guides/action/coordinating-markings-across-visualizations.md)
- Cross-table linking via `Relations.Add` with qualified expression (`[Left].[col] = [Right].[col]`) and `ensureRelation` helper → [snippets/dataflow.md § Table Relations](../spotfire-api/guides/dataflow/table-relations.md)
- `LimitingMarkingMode` for "show only marked rows" master-detail patterns → see the `Data.UseMarking` / `Data.LimitingMarkingMode` API in [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
- Page layout (`LayoutDefinition` builder for explicit nesting, `TileMode.Evenly` for uniform tiling) → [snippets/visualizations.md § Page Layout](../spotfire-api/guides/visualizations/page-layout--layoutdefinition.md)
- Idempotent page lookup so re-clicking the card reuses the dashboard rather than duplicating it → `addOrFindPage` in [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
