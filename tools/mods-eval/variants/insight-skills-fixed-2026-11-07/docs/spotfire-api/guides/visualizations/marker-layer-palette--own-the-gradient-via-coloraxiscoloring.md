---
name: "visualizations/marker-layer-palette--own-the-gradient-via-coloraxiscoloring"
title: "Marker-layer palette — own the gradient via `ColorAxis.Coloring`"
version: "1.0.0"
---

## Marker-layer palette — own the gradient via `ColorAxis.Coloring`

A marker layer's colour-axis palette inherits from the document-default numeric `Coloring` when `marker.ColorAxis.Coloring` is left untouched — same engine-version-and-locale-dependent default that the [HeatMap palette block above](#heatmap--cell-measure-z-and-palette) warns about, same script-parameter coupling argument applies. The access path differs: a marker layer has a single colour axis, so the palette lives on the singular `marker.ColorAxis.Coloring` slot (not a `Colorings` collection keyed on `CategoryKey` the way `HeatMap` exposes it). The recipe is identical because both surfaces return the same `Spotfire.Dxp.Application.Visuals.ConditionalColoring.Coloring` class, on which `AddContinuousColorRule()` is defined.

**Recommended:** use `applyContinuousPalette(coloring, stops)` from [`utils/visualization.ts`](../utils/visualization.ts). The helper closes off three silent-failure traps the raw `AddContinuousColorRule()` shape leaves open: auto-anchored breakpoints (`ConditionValue.MinValue` / `MaxValue` / `CreatePercentileValue` shift the colour story with the rendered range — the helper's `at: number` parameter forces `CreateLiteral`), the default `IntervalMode` (which renders as discrete bands until set to `Gradient`), and pre-existing breakpoints carried by a fresh rule. The same helper drives `hm.Colorings.AddNew(...)` on a heatmap and `<marker|feature>.ColorAxis.Coloring` on a map layer.

```typescript
import { applyContinuousPalette } from "../../utils/visualization";

// Marker surface — singular Coloring slot, caller clears first.
marker.ColorAxis.Coloring.Clear();
applyContinuousPalette(marker.ColorAxis.Coloring, [
    { at: 0.0,                   color: PALE },
    { at: severityThreshold,     color: AMBER },
    { at: 2 * severityThreshold, color: ORANGE },
    { at: SEVERE,                color: RED },
]);
```

**Raw API form** — use only when the call site needs a feature `applyContinuousPalette` does not expose (e.g., a non-gradient `IntervalMode`, an explicit `ConditionValue.CreatePercentileValue` anchor when the colour story really *should* track the rendered range). Re-takes responsibility for the three traps named above:

```typescript
const { IntervalMode, ConditionValue } = Spotfire.Dxp.Application.Visuals.ConditionalColoring;
marker.ColorAxis.Coloring.Clear();
const rule = marker.ColorAxis.Coloring.AddContinuousColorRule();
rule.IntervalMode = IntervalMode.Gradient;
rule.Breakpoints.Clear();
rule.Breakpoints.Add(ConditionValue.CreateLiteral(0.0),                   PALE);
rule.Breakpoints.Add(ConditionValue.CreateLiteral(severityThreshold),     AMBER);
rule.Breakpoints.Add(ConditionValue.CreateLiteral(2 * severityThreshold), ORANGE);
rule.Breakpoints.Add(ConditionValue.CreateLiteral(SEVERE),                RED);
```

When the script paints a marker layer **and** another colour-anchored visual (typically a `HeatMap`) from the same severity threshold, wrap `applyContinuousPalette` in a thin domain-specific helper so the two surfaces cannot drift apart and the breakpoint shape is named once:

```typescript
import { applyContinuousPalette } from "../../utils/visualization";

/**
 * Apply the shared severity palette to a Coloring — either
 * hm.Colorings.AddNew(name) on a heatmap or
 * <marker|feature>.ColorAxis.Coloring on a map layer. Both surfaces
 * return the same Coloring class; the helper delegates to
 * applyContinuousPalette for the mechanical breakpoint setup and
 * adds only the domain-specific anchor shape (0 / threshold /
 * 2×threshold / SEVERE) on top.
 */
function applySeverityPalette(
    coloring: Spotfire.Dxp.Application.Visuals.ConditionalColoring.Coloring,
    severityThreshold: number,
): void {
    applyContinuousPalette(coloring, [
        { at: 0.0,                   color: PALE },
        { at: severityThreshold,     color: AMBER },
        { at: 2 * severityThreshold, color: ORANGE },
        { at: SEVERE,                color: RED },
    ]);
}

// Heatmap surface
hm.Colorings.Clear();
const c = hm.Colorings.AddNew("Severity");
applySeverityPalette(c, severityThreshold);
hm.Colorings.DefaultNumericReference = c;

// Marker surface — same helper, different Coloring slot
marker.ColorAxis.Coloring.Clear();
applySeverityPalette(marker.ColorAxis.Coloring, severityThreshold);
```

Keep the domain-specific `applySeverityPalette` inline in the calling script; do not promote it to `utils/visualization.ts` unless three or more scripts in the project share the exact same severity domain and breakpoint shape (the utility-extraction rule applies — the mechanical layer is already in `utils/`; the domain-specific layer is project-owned). For feature layers, the same access path holds — `featureLayer.ColorAxis.Coloring` returns the same `Coloring` class and accepts the same helper.
