---
name: marking-roles-and-re-marking
title: Marking Roles and the Re-mark Control
kind: cross-cutting
version: 1.0.0
brs_triggers:
  - "highlight the rows that failed a check / the outliers / the shortlist"
  - "the analyst reviews a cohort and drills into it"
  - "selecting a category shows the matching records"
  - "the user needs to get back to the flagged set"
  - "mark the defective rows and show them in a details table"
tdd_sections_affected:
  - '1.4'
  - '4'
  - '5'
implements:
  - snippet: action/coordinating-markings-across-visualizations.md
  - snippet: action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md
  - snippet: action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md
  - snippet: action/idempotent-marking-helpers.md
related_patterns:
  - marking-dashboard
  - details-on-demand-choice
  - skill-runbook
  - builtin-or-script
industries: []
---
# Pattern: Marking Roles and the Re-mark Control

## When to use

Apply this pattern whenever the output of an agent, an action script or a shipped `SKILL.md` runbook is **a set of rows** the analyst is meant to look at — the BRS says things like:

- "highlight the rows that failed a check" / "the outliers" / "the shortlist"
- "the analyst reviews a cohort and drills into it"
- "selecting a category shows the matching records"
- "the user needs to get back to the flagged set"
- "mark the defective rows and show them in a details table"

Apply it **alongside** [`marking-dashboard.md`](marking-dashboard.md), not instead of it. That pattern covers the happy path — coordinated views, master-detail, cross-filtering — and treats a marking as a *link between visualizations*. This one states the two properties of a marking that actually bite, and they apply identically to an action script (`Data.MarkingReference`, `Data.Filterings`, `marking.SetSelection`) and to a skill that uses Spotfire's built-in capabilities to mark rows, limit a visualization by a marking, create a details visualization or change a visualization's marking. The knowledge is Spotfire-level, not implementation-level, which is why it lives in the pattern layer and both generators link to it.

The symptom that should make you reach for this pattern is a sequence of three failures that each look like a separate bug: the details visualization shows the **whole table** (it is limited by the *master visualization's* marking, which is not the cohort unless `mark_rows` / `SetSelection` targeted that same marking); once limited, the **first click inside it destroys the evidence** (its own marking has been pointed at — or limited by — the same marking it reads, so clicking a row replaces the cohort with that row); and after the analyst clicks anywhere else the cohort is simply **gone**, recoverable only by re-running the whole workflow. Every individual call was correct and the page looked right until someone clicked — the failure only surfaces in a live walkthrough.

## The three rules

1. **A marking is transient state, not a result.** It is not a saved selection, a filter, or a document property; any click anywhere replaces it. Any design whose output is "these rows are marked" must name the artefact that **reproduces** the marking on demand: a visualization bound to the marking and filtered by the cohort-defining predicate (the *re-mark control*), a calculated column carrying the classification, or a document property holding the threshold. Marking alone is not a place to keep an answer.
2. **Writer and reader are separate roles; never bind both to one marking.** Every visualization plays two independent marking roles — it *writes* to its own marking (`Data.MarkingReference`) and it *reads* from the markings that limit it (`Data.Filterings`). Binding both roles to the same marking is self-referential and collapses on first interaction: one click and the view shows only what was clicked. The product itself refuses this for details visualizations — creating a details visualization (built-in, or the Spotfire UI's *Create Details Visualization*) limits the new plot by the master's marking and points its own marking at a **separate** details marking, creating one when none exists (`VisualCollection.SetupDetailsVisualization`: "the plot cannot set the same marking as it is set by"). The trap is re-introduced afterwards: limiting a visualization by its *own* marking, changing a visualization's settings so that `MarkingReference` points at the marking it is limited by, or a hand-written action script that assigns the same marking to `Filterings` and `MarkingReference` (lint `W040`). Verify, by describing the visualization, that the two differ; never re-point a details visualization's marking at its limiting marking.
3. **The re-mark control is filtered by predicate, not by marking.** The control that restores a cohort must stay populated when nothing is marked, so it carries a `WhereClauseExpression` over the cohort-defining expression and is **bound to** the cohort marking (writer role), never **limited by** it. Limiting it by the marking it drives reintroduces rule 2. Share the marking the page's existing visualizations are already bound to — that is what makes a click on the control propagate everywhere instead of lighting up one isolated chart.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | An assumption row naming **which marking the mod writes to**, whether it is **shared** with the analyst's existing visualizations (preferred — sharing is what makes re-marking propagate) or mod-owned, and **what the re-mark artefact is** (a bound + predicate-filtered control, a classification column, a threshold property). "The rows are marked" without a named re-mark artefact is an incomplete assumption. |
| Section 4 (Agent details) | Any agent whose finding is "these rows" states **how the analyst recovers the selection without re-running the agent**. If the answer is a card whose action script builds the re-mark control, name the card; if it is a classification column the analyst can filter on, name the column. |
| Section 5 (Action scripts) | Every action script that sets a `MarkingReference` on a visualization states **which marking limits that same visualization**, and the two must differ. For each details / drill-down visualization the row records: the limiting marking (reader role), the visual's own marking (writer role — a second marking, or `null`), and the empty-marking behaviour. For the re-mark control the row records: bound to the cohort marking, `WhereClauseExpression` = the cohort predicate, category and colour axes on the cohort-defining expression. |
| Section 4.5 (Shipped skills) | A runbook step that calls `mark_rows` names the marking it targets, and the details visualization it then creates must be limited by **that** marking: `create_details_visualization` limits by the *master visualization's* marking (and gives the plot its own details marking, creating one if needed), so either mark the master's marking or follow with `limit_by_marking` naming the marking `mark_rows` used. The step never re-points the details plot's own marking at its limiting marking, and builds the re-mark control before handing back to the analyst. |

## API touch-points

- Writer role — `Data.MarkingReference`, the three wiring slots, `AutoConfigure()` resetting the marking, and the "unset by default" trap → [snippets/action.md § Coordinating Markings Across Visualizations](../spotfire-api/guides/action/coordinating-markings-across-visualizations.md)
- Reader role and the drill-down variant — limit a details visualization by the source marking, give it its **own** marking (rule 2), declare its empty-marking behaviour → [snippets/action.md § Pattern 2 — Detail visualization](../spotfire-api/guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md)
- Multi-visualization page context — a page-context marking shared by the page's visuals, which is what makes the re-mark control propagate → [snippets/action.md § Pattern 3 — New page with multiple visualizations](../spotfire-api/guides/action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md)
- Idempotent lookup of the marking itself and of the filtering binding (`ensureMarking`, `ensureFilteringMarking`) → [snippets/action.md § Idempotent marking helpers](../spotfire-api/guides/action/idempotent-marking-helpers.md)
- The built-in capabilities that mark rows, limit by a marking or create a details visualization, and what a skill can and cannot do to the document → governed by [`builtin-capabilities.md`](builtin-capabilities.md) and [`skill-runbook.md`](skill-runbook.md)
- Which drill-down mechanism to use at all (details panel vs details visualization vs on-demand table) → governed by [`details-on-demand-choice.md`](details-on-demand-choice.md)

## Key considerations

Design-level only. Runtime API pitfalls (the `api.d.ts` note that a marking present in both `MarkingReference` and `Filterings` disables marking, the `AutoConfigure()` reset, the empty-marking enum's namespace) belong in the snippets — link, don't restate.

- **"The rows are marked" is not a deliverable; "the rows can be re-marked" is.** An analyst experiences an accidental click as a lost result and a workflow re-run as an expensive round trip. The re-mark control turns the cohort from transient state into something the analyst can return to at will, and it costs one bar chart. Section 1.4 must name it.
- **The self-referential binding is invisible to review.** A visualization limited by marking M whose own marking is also M renders correctly and passes every gate; it collapses to the clicked row on first interaction. This is why the rule is enforced mechanically on the action-script side (`W040` in `action-mods-api`'s linter pairs `ensureFilteringMarking` / `Filterings.Add` with `MarkingReference` on the same visual) and probed on the runbook side (`implement-insight-agent`'s `skills` probe checks that a runbook which marks rows and creates a visualization also calls `limit_by_marking`). The runbook-side re-pointing itself cannot be checked at string level — verify it with `describe_document_entity`.
- **Prefer the analyst's existing marking over a mod-owned one for the gate.** The temptation is to allocate a fresh marking "so nothing else is disturbed"; the cost is that the re-mark control then lights up only the mod's own visuals. Picking the marking the page's existing visualizations are already bound to is what makes a click on the control propagate to the analyst's charts — and it is also the marking `create_details_visualization` will limit by when that visual is the master. The details visualization's *own* selection (rule 2) gets a separate marking: the product creates one on demand, and an action script uses `ensureMarking(document, "<Page> Detail")`.
- **Filter the control by the predicate, never by the marking.** A re-mark control limited by the marking it drives disappears the moment the marking is empty — precisely when the analyst needs it. The `WhereClauseExpression` over the cohort-defining expression keeps every candidate row on screen whatever is currently marked, and the category axis on the same expression gives the analyst a one-click way back to each subset.
- **This is the design-level parent of two implementation-level rules.** The action-script rule that a mod-owned page must be rebuilt rather than appended to, and the runbook rule about built-in tool limits, are corollaries: both exist because re-running is the normal way an analyst recovers state, and both are cheaper when the design already says how the cohort is reproduced.
