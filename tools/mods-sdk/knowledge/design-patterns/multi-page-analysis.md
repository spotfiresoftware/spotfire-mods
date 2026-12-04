---
name: multi-page-analysis
title: Multi-Page Analysis Structure
---
# Pattern: Multi-Page Analysis Structure

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **A script creates a page only when it has something to put on it.** Resolve a page you populate with `addOrFindPage`; resolve a page another script owns with the read-only `findPage` and no-op when it returns `null`. Pre-creating a page for a later script to find leaves the analyst an empty tab whenever that later script is not run — and for a recommendation card the user may decline, that is the common case, not the edge case. `addOrFindPage` also sets `ActivePageReference`, so pre-creating a page does not merely add an empty tab — it navigates the user to it. Distinct from `clearPageVisuals`: that helper answers *"two scripts write to one page, how do they avoid clobbering each other?"*; this rule answers the prior question, *"which of them brings the page into existence?"*
- **Page name is a stable identifier, not a display artifact.** The
  action script looks pages up by name via `addOrFindPage`; if the
  user renames a page mid-flight or the analyst re-orders pages, the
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
  incompatibility under Assumptions and open questions in BRD.md and let the analyst decide.

## When to use

Apply this pattern when the request mentions:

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

## API touch-points

- Idempotent page lookup / creation → [snippets/action.md § Page Management](../spotfire-api/guides/action/page-management.md)
- Layout choice (`TileMode` for symmetric grids, `LayoutDefinition` when reading order matters) → [snippets/visualizations.md § Page Layout — LayoutDefinition](../spotfire-api/guides/visualizations/page-layout--layoutdefinition.md)
- Every page-adding action must be idempotent on re-run → [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
- Coordinated-view rules between pages → governed by [`marking-dashboard.md`](marking-dashboard.md)
