---
name: bookmark-guided-flow
title: Bookmark-Driven Guided Flow
---
# Pattern: Bookmark-Driven Guided Flow

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **Bookmarks are stateful snapshots, not procedural steps.** A
  bookmark captures *what the analysis looks like right now* and
  restores that view later. It doesn't run code. If the guided
  step needs to *compute* something new (fetch data, run a data
  function, mutate the document), that's an action-mod script,
  not a bookmark apply. Use both together — a script does the
  work, then applies a bookmark to leave the analysis in a
  clean state.
- **Component selection is a design decision.** `Set All` restores
  every recorded piece; `Set Only Adjusted` skips components that
  already match; `Mark Filtered Rows` applies the filters and
  marks their result. For a Reset button, `Set All` is right. For
  a Scenario switch that shouldn't change page focus, capture
  Filters and Properties only. Record the choice per bookmark in
  the TDD's Parts.
- **Idempotent seed vs user-editable bookmarks.** Bookmarks the
  mod ships need to seed exactly once on install — re-running the
  setup script must not overwrite user edits. Use a
  `TryGetBookmark(name)` probe before capture, same pattern as
  [`editable-document-property.md`](editable-document-property.md).
  Bookmarks the *user* creates in the analysis are theirs — the
  mod should not touch them.
- **Analysis-scoped vs library-published.** Mod-shipped bookmarks
  should be analysis-scoped (live in the .dxp) so the mod artefact
  stays self-contained. Library-published bookmarks are for
  cross-analysis sharing — legitimate for large enterprise
  deployments, but adds a library dependency the mod's install
  flow must handle. Default to analysis-scoped unless the BRD
  explicitly asks for library scope.

## When to use

Apply this pattern when the request mentions:

- "Reset to defaults" button that clears filters and returns to a
  known baseline
- "Guided flow" — each named step advances the user with a
  pre-configured filter / marking / page state
- "Scenario switcher" buttons (Baseline / Optimistic / Pessimistic)
  that swap filter values or property values
- "Save this exact view" so the user can share or return to it
- Any button in a text area whose job is to move the analysis into
  a specific state

The symptom that should make you reach for this pattern: the mod
tries to reproduce the "reset" or "scenario switch" effect via
ad-hoc script logic (setting filters directly, mutating properties
in a loop), which drifts as the analysis evolves and needs
maintenance every time a filter is added.

## API touch-points

- Bookmark capture / apply / update API surface with idempotent seed helper → [snippets/action.md § Bookmarks](../spotfire-api/guides/action/bookmarks.md)
- Text-area authoring for action buttons (the trigger surface for `apply-bookmark`) → [snippets/action.md § Creating Visualizations](../spotfire-api/guides/action/creating-visualizations.md) (add-a-text-area coverage; the button-authoring is dialog-driven)
- Idempotent setup — capture the seed bookmark only once → [snippets/action.md § Idempotent Recommendation-Phase Helpers](../spotfire-api/guides/action/idempotent-recommendation-phase-helpers.md)
- When the flow toggles a numeric assumption rather than a filter, the mechanism is a document property, not a bookmark → governed by [`editable-document-property.md`](editable-document-property.md)
- When the flow needs each step on its own page → [`multi-page-analysis.md`](multi-page-analysis.md)
