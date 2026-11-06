---
name: multi-page-analysis
title: Multi-Page Analysis Structure
kind: architecture
version: 1.0.0
brs_triggers:
  - the analysis has separate pages for summary and detail
  - the analysis presents scenario A vs scenario B as separate pages
  - the analysis is a guided flow with named steps
  - a drill-down page should not perturb the summary page's filters
  - the mod adds a new page rather than overlaying visualisations on an existing one
tdd_sections_affected:
  - '1.4'
  - '2'
  - '5'
implements:
  - snippet: action/page-management.md
  - snippet: visualizations/page-layout--layoutdefinition.md
  - snippet: action/idempotent-recommendation-phase-helpers.md
related_patterns:
  - marking-dashboard
  - actionable-recommendations
industries: []
---
# Pattern: Multi-Page Analysis Structure

## When to use

Apply this pattern when the BRS mentions:

- "Summary page + detail page" / "overview + drill-down"
- "Scenario A and Scenario B on separate pages"
- "Guided flow with steps: 1) filter, 2) inspect, 3) act"
- "The drill-down page should not affect the summary page's filters"
- Any mod that adds a new page rather than overlaying visualisations
  onto whatever page is active

The symptom that should make you reach for this pattern: the mod
either dumps every visualisation onto the currently active page
(breaking the analyst's layout), or creates a duplicate page on
re-run (because there's no idempotent lookup).

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Records **which pages the mod owns** (name + role: summary / detail / scenario / step) and **whether each page uses a scoped filtering scheme**. If pages must not share filter state, that's an assumption row governed by [`filtering-scheme-scenarios.md`](filtering-scheme-scenarios.md). Also records the **page navigation mode** — Titled tabs / Step-by-step / History arrows / Off — since guided flows require Step-by-step and dashboards often set Off. |
| Section 2 (User flow) | Names the pages the user walks through in the order they visit them. When the flow is Step-by-step, this section spells out the transition trigger from one page to the next. |
| Section 5 (Action scripts) | Each script that adds a visualisation resolves its target page via an **idempotent `addOrFindPage(document, name)` helper** — never `Pages[activeIndex]` or `Pages.Add` without a lookup — and, when it owns the page, **clears it with `clearPageVisuals(page)` before rebuilding** (page lookup is idempotent; the visuals on it are not, and every re-applied card or accepted ranked sub-card re-runs the build). When two scripts share a page by design, state which visual types each owns so the clear can be scoped (`clearPageVisuals(page, [typeIds])`). **A script only calls `addOrFindPage` when it has visuals to put on the returned page**; a script that touches a page some other script owns uses the read-only `findPage(document, name)` and no-ops on `null` — pre-creating a page for a later script to find leaves the analyst an empty tab whenever the later script is not run (the common case, not the edge case, for a recommendation card the user may decline), and `addOrFindPage` also assigns `ActivePageReference`, so pre-creation navigates the user to that empty tab. Section 5 must therefore name **which** script is the creator per page owned by more than one. Layout choice per page (Evenly / Side-by-side / Stacked / LayoutDefinition) is a per-script decision recorded here. |

## API touch-points

- Idempotent page lookup / creation → [snippets/action.md § Page Management](../spotfire-api/guides/action/page-management.md)
- Layout choice (`TileMode` for symmetric grids, `LayoutDefinition` when reading order matters) → [snippets/visualizations.md § Page Layout — LayoutDefinition](../spotfire-api/guides/visualizations/page-layout--layoutdefinition.md)
- Every page-adding action must be idempotent on re-run → [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
- Coordinated-view rules between pages → governed by [`marking-dashboard.md`](marking-dashboard.md)

## Key considerations

Design-level only.

- **A script creates a page only when it has something to put on it.** Resolve a page you populate with `addOrFindPage`; resolve a page another script owns with the read-only `findPage` and no-op when it returns `null`. Pre-creating a page for a later script to find leaves the analyst an empty tab whenever that later script is not run — and for a recommendation card the user may decline, that is the common case, not the edge case. `addOrFindPage` also sets `ActivePageReference`, so pre-creating a page does not merely add an empty tab — it navigates the user to it. Distinct from `clearPageVisuals`: that helper answers *"two scripts write to one page, how do they avoid clobbering each other?"*; this rule answers the prior question, *"which of them brings the page into existence?"*
- **Page name is a stable identifier, not a display artifact.** The
  action script looks pages up by name via `addOrFindPage`; if the
  BRS renames a page mid-flight or the analyst re-orders pages, the
  script still finds the right one. Names should be
  `PascalCase` or `Title Case` — never dependent on the analyst's
  filter selections or dynamic values.
- **Layout depth is a design choice.** For symmetric pages where
  every visualisation is equally important, `TileMode` (Evenly)
  is enough. For pages that tell a story left-to-right or
  top-to-bottom (e.g., filter controls → chart → detail table), use
  `LayoutDefinition` and pin the reading order. Don't mix — a page
  with mixed importance and reading-order matters means the design
  hasn't decided what the page is *for*.
- **Scoped filtering scheme is optional but consequential.** If
  the drill-down page should not affect the summary page's filters,
  the drill-down page needs its own scheme — see
  [`filtering-scheme-scenarios.md`](filtering-scheme-scenarios.md).
  If pages share filters, note it explicitly so the reader doesn't
  assume isolation.
- **Guided-flow navigation is a per-analysis choice.** Setting
  navigation to Step-by-step affects every page, not just the ones
  the mod adds. If the customer analysis already runs a different
  navigation mode, the mod should NOT change it — flag the
  incompatibility in Section 1.4 and let the analyst decide.
