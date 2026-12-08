---
name: filtering-scheme-scenarios
title: Multi-Scheme Filtering for Scenario / Comparison Views
---
# Pattern: Multi-Scheme Filtering for Scenario / Comparison Views

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **One scheme is the default. Multi-scheme is a design decision.**
  Most analyses use only the default Filtering scheme; every
  visualisation reads the same filter state. Introducing a second
  scheme is deliberate — it lets one visualisation ignore filters
  another one honours. Do not add schemes proactively; add them
  only when the BRD explicitly needs the isolation.
- **Scheme membership is a property of each visualisation.** A
  visualisation subscribes to zero, one, or multiple schemes. Zero
  means "always show every row" (rare, useful for reference /
  legend visualisations). Multiple means "row must pass every
  subscribed scheme" (intersection semantics — useful when a
  drill-down page wants both its own scheme AND the summary
  page's scheme to apply). Record per-visualisation subscription
  in the TDD's Parts.
- **User's scheme edits are theirs.** If the user changes filter
  values in a mod-shipped scheme, the mod must NOT overwrite them
  on re-run. Use the same idempotent-registration pattern as
  [`editable-document-property.md`](editable-document-property.md) —
  probe for the scheme by name, seed on first run, leave alone
  afterwards.
- **Page-default vs per-viz choice.** For a scenario page whose
  purpose is to show one scenario, set the scheme as the page
  default — every viz on that page inherits. For a mixed page
  where some viz show baseline and others show scenario, set the
  page default to baseline and have the scenario viz opt into the
  scenario scheme explicitly. Fewer moving parts is better; only
  override per-viz when the page-default approach can't express
  the intent.
- **Related but different: filtering scheme vs data on demand vs
  data connection load method.** All three affect what rows a
  visualisation sees. Filtering schemes hide already-loaded rows;
  data-on-demand re-queries the source for different rows; the
  load method decides where rows live in the first place. Pick the
  right axis — schemes are for user-facing filter UX, not for
  managing data volume.

## When to use

Apply this pattern when the request mentions:

- "Compare filtered vs unfiltered on the same page"
- "Scenario A vs scenario B side by side"
- "Drill-down page whose filters shouldn't affect the summary"
- "What-if analysis" with independent parameter sets
- "Baseline view against an adjusted view"
- Any layout where two visualisations must respect DIFFERENT
  filter states for the same underlying data table

The symptom that should make you reach for this pattern: the mod
tries to duplicate the DataTable to get two independent filter
states, or wires up shadow calculated columns to mask filter
effects — because the analysis wasn't set up with multiple filtering
schemes.

## API touch-points

- Idempotent scheme creation + per-visualisation subscription → [snippets/action.md § Filters and Filtering Schemes](../spotfire-api/guides/action/filters-and-filtering-schemes.md)
- Generic visualisation-add scaffolding (per-viz scheme wiring is
  part of the standard `applyVizContext` idiom) → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md)
- When each scheme lives on its own page → governed by [`multi-page-analysis.md`](multi-page-analysis.md)
- When markings need to bridge scheme boundaries → governed by [`marking-dashboard.md`](marking-dashboard.md)
