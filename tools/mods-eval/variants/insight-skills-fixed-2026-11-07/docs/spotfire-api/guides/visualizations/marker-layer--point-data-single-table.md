---
name: "visualizations/marker-layer--point-data-single-table"
title: "Marker layer — point data (single table)"
version: "1.0.0"
---

## Marker layer — point data (single table)

When plot data and positional info live in the **same** `DataTable` (e.g., one row per incident with `latitude` and `longitude` columns alongside the metric), pass that table as the marker layer's data table reference.

**Recommended:** use `addMarkerLayer(map, table, axes, marking, options?)` from [`utils/visualization.ts`](../utils/visualization.ts). The helper signature makes the grouping axis (`axes.markerBy`) and the marking slot (`marking`) required — `null` is the explicit opt-out for marking — so the two silent-failure modes caught by lint rules W010 (no grouping axis ⇒ pane-wide collapsed marker) and W013 (no `MarkingReference` ⇒ layer never joins brush-and-link) become unreachable for callers that go through the helper.

```typescript
import { addMarkerLayer, categoricalAxis } from "../../utils/visualization";

const marker = addMarkerLayer(map, plotTable, {
    x: `[${longitudeColumn}]`,                          // continuous, bare brackets
    y: `[${latitudeColumn}]`,
    markerBy: categoricalAxis(entityKeyColumn),         // REQUIRED — categorical
    color: categoricalAxis(categoryColumn),             // optional
    size: `Sum([${magnitudeColumn}])`,                  // optional
}, pageMarking);                                        // null to opt out of marking
```

**Raw API form** — use when you need explicit layer-add ordering relative to other layers, `LayerVisibility` toggling, or any other property the helper does not expose. The six load-bearing rules from the pitfalls list below (grouping axis required, `MarkingReference` required, continuous bare-bracket X/Y, etc.) are each enforced by the helper's signature; if you go raw, you re-take responsibility for each one and the W010 / W013 lint rules apply.

```typescript
import { OutParam } from "@spotfire/mods-api/action-mods/core";
import { categoricalAxis } from "../../utils/visualization";
const { MarkerLayerVisualization } = Spotfire.Dxp.Application.Visuals.Maps;

const markerOut = OutParam.create(MarkerLayerVisualization);
map.Layers.AddNewMarkerLayer(plotTable, markerOut.out);
const marker = markerOut.value!;

// Marker-layer X/Y are CONTINUOUS (lon, lat OR cartesian x, y). Bare-bracket form.
marker.XAxis.Expression = `[${longitudeColumn}]`;
marker.YAxis.Expression = `[${latitudeColumn}]`;
// Group rows into one marker per entity. Without this, Spotfire folds every
// row of the bound table into a single aggregated marker (all aggregations
// computed across the whole table). One-row-per-entity tables get away with
// it by accident — anything with multiple rows per entity collapses silently.
marker.MarkerByAxis.Expression = categoricalAxis(entityKeyColumn);
marker.ColorAxis.Expression = categoricalAxis(categoryColumn);  // optional
marker.SizeAxis.Expression  = `Sum([${magnitudeColumn}])`;       // optional
// REQUIRED — marker layers have no AutoConfigure() to anchor to; default is unset.
marker.Data.MarkingReference = pageMarking;
```
