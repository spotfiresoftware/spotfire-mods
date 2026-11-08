---
name: "action/coordinating-markings-across-visualizations"
title: "Coordinating Markings Across Visualizations"
version: "1.0.0"
---

## Coordinating Markings Across Visualizations

> **Design-level pattern:** see [`brs-to-tdd/patterns/marking-dashboard.md`](../../../design-patterns/marking-dashboard.md) for when to apply marking coordination in a TDD and which TDD sections it forces (related visuals, master/detail wiring, page-context selections).

> **Design-level pattern:** see [`brs-to-tdd/patterns/marking-roles-and-re-marking.md`](../../../design-patterns/marking-roles-and-re-marking.md) for the two roles every visual plays against markings — it **writes** to `Data.MarkingReference` and **reads** from `Data.Filterings` — and why binding both to one marking collapses the view on the first click (Section 1.4 re-mark artefact, Section 5 writer ≠ reader per visual). Enforced by lint `W040`.

> ⚠ **Write `WhereClauseExpression` only on visualizations this script created.** An action script owns the visuals it adds to a page it owns. Assigning `Data.WhereClauseExpression` to visualizations discovered by walking `document.Pages` / `page.Visuals` re-cuts charts the end user built, on pages the mod does not own, with no affordance to undo it short of Ctrl+Z — which also reverts whatever decision the card was there to record. Lint `W043` catches the shape. A recommendation script that needs to narrow the analysis has two **reversible** mechanisms instead:
>
> - **A limiting marking.** `marking.SetSelection(expression, table)` on a mod-owned marking, and have the visuals the script created be limited by it via `ensureFilteringMarking` + `LimitingMarkingsEmptyBehavior.ShowAll`. Clearing the marking restores the unfiltered view in one click. Prefer this whenever "narrow" is the user-visible intent.
> - **A bookmark.** When the script is *recording a decision* rather than changing what the user sees, capture the state alongside their views instead of imposing it — see [`bookmarks.md § Capturing state as a bookmark`](bookmarks.md#capturing-state-as-a-bookmark-for-decision-recording).

When an action script creates more than one visualization (or augments an existing page with new visuals), the visualizations only "talk to each other" through marking selections on `Visualization.Data`. Three slots together let a script wire **related**, **detail**, and **page-context** visualizations cleanly:

| Slot | Type | Purpose |
|---|---|---|
| `viz.Data.MarkingReference` | `DataMarkingSelection \| null` | The marking the user paints on (and which marking the visual highlights). `null` ⇒ marking is disabled on this viz. **Unset is the default for a freshly added visual** — `Visuals.AddNew(...)` does *not* inherit `document.ActiveMarkingSelectionReference` (that is what `AutoConfigure()` sets), so a script that never assigns this slot on any visual ships a page where nothing is selectable. Caught mechanically by `W031` (two or more visuals, zero assignments). |
| `viz.Data.Filterings` | `VisualizationFilteringCollection` | Auxiliary selections that *filter* the viz's data. Adding a `DataMarkingSelection` here makes the visual show only rows that are marked in that selection — the classic master/detail wiring. |
| `document.Data.Markings` | `DataMarkingSelectionCollection` | The document-wide set of named marking selections. `.Add(name)` creates a new one; `.TryGetValue(name, out)` retrieves an existing one. |
| `document.ActiveMarkingSelectionReference` | `DataMarkingSelection` | The marking the rest of the document currently treats as "the user's selection". Use this as the *source* marking when augmenting an existing page that has no obvious source viz. |

> ⚠️ **`DataMarkingSelection` has no usable constructor.** `new DataMarkingSelection(name)` throws at runtime — `api.d.ts` marks the constructor `@deprecated, exists for type safety only`. Always create markings via `document.Data.Markings.Add(name)`, which takes the name string directly and returns the new selection.

> ⚠️ **`AutoConfigure()` resets `Data.MarkingReference` to the document's default marking** (`document.ActiveMarkingSelectionReference`). Any assignment to `viz.Data.MarkingReference` made **before** `AutoConfigure()` is silently overwritten. Always assign `MarkingReference` **after** the `AutoConfigure()` call (and after any axis-expression overrides that follow it). This applies to all three patterns below — Pattern 1's shared marking, Pattern 2's `detailMarking`, and Pattern 3's `pageMarking` all need the explicit post-`AutoConfigure` set to take effect. The bug is silent at compile time and only manifests as missing brush-and-link interactivity at runtime, so a single-viz smoke test will not catch it — caught mechanically by `scripts/lint_typescript.py` rule `W006`. **`MapChart` marker and feature layers are the exception:** they are created via `Layers.AddNewMarkerLayer(table, out)` / `Layers.AddNewFeatureLayer(table, out)` and have **no `AutoConfigure()` call**, so the "after `AutoConfigure()`" wording above has no anchor to apply to. A layer's default `Data.MarkingReference` is **unset** (not the document default), so a layer that omits the assignment silently stays out of brush-and-link. Assign `<layer>.Data.MarkingReference` directly after setting the layer's axis expressions — see [visualizations.md § Map Chart layers — pitfalls](../visualizations/map-chart-layers--pitfalls-and-references.md). Caught mechanically by `W013`.
