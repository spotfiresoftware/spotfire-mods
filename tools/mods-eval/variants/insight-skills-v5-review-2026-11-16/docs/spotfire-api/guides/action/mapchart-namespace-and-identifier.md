---
name: "action/mapchart-namespace-and-identifier"
title: "MapChart Namespace and Identifier"
version: "1.0.0"
---

## MapChart Namespace and Identifier

`MapChart` has two quirks that differ from every other visual type:

1. The class lives in the `Maps` sub-namespace, not the top-level `Visuals` namespace.
2. Its visual type identifier is `MapChart2` (with the `2` suffix), not `MapChart`.

```typescript
// MapChart is in a sub-namespace — NOT in Spotfire.Dxp.Application.Visuals
const { MapChart } = Spotfire.Dxp.Application.Visuals.Maps;  // ← Maps sub-namespace
const { VisualTypeIdentifiers } = Spotfire.Dxp.Application.Visuals;

// Creating: pass the class OR the MapChart2 identifier
const map = page.Visuals.AddNew(MapChart);
// equivalent: page.Visuals.AddNew(VisualTypeIdentifiers.MapChart2);

// Switching on existing visuals: match against MapChart2, cast to Maps.MapChart
switch (visual.TypeId) {
    case VisualTypeIdentifiers.MapChart2: {            // ← MapChart2, not MapChart
        const m = visual.As(MapChart)!;                 // ← Maps.MapChart
        // ...
        break;
    }
}
```

Layer creation — `AddNewStandardTileLayer`, `AddNewMarkerLayer`, `AddNewFeatureLayer`, projection selection, and the single-table vs separate-table split for plot / positional / geocoding info — is covered in [visualizations.md § Map Chart layers — overview](../visualizations/map-chart-layers--overview.md). **Do not** call `mapChart.AutoConfigureLayers()`: it picks layers heuristically and silently chooses wrong for non-geographical panes or any setup where plot data and positional/geocoding info live in separate tables. Always add layers explicitly.
