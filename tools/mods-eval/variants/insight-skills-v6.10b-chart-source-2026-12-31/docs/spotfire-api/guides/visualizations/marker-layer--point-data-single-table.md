---
name: "visualizations/marker-layer--point-data-single-table"
title: "Marker layer — point data (single table)"
version: "1.0.0"
---

## Marker layer — point data (single table)

When plot data and positional info live in the **same** `DataTable` (e.g., one row per incident with `latitude` and `longitude` columns alongside the metric), pass that table as the marker layer's data table reference.

**Recommended:** use `addMarkerLayer(map, table, axes, marking, options?)` from [`utils/maps.ts`](../utils/maps.ts).

```typescript
import { addMarkerLayer } from "../../utils/maps";
import { categoricalAxis, columnRef } from "../../utils/axes";

const marker = addMarkerLayer(map, plotTable, {
    x: columnRef(longitudeColumn),                          // continuous, bare brackets
    y: columnRef(latitudeColumn),
    markerBy: categoricalAxis(entityKeyColumn),         // REQUIRED — categorical
    color: categoricalAxis(categoryColumn),             // optional
    size: `Sum(${columnRef(magnitudeColumn)})`,                  // optional
}, pageMarking);                                        // null to opt out of marking
```

**Raw API form** — use when you need explicit layer-add ordering relative to other layers, `LayerVisibility` toggling, or any other property the helper does not expose.

```typescript
import { categoricalAxis, columnRef } from "../../utils/axes";
const { MarkerLayerVisualization } = Spotfire.Dxp.Application.Visuals.Maps;

const markerOut = OutParam.create(MarkerLayerVisualization);
map.Layers.AddNewMarkerLayer(plotTable, markerOut.out);
const marker = markerOut.value!;

// Marker-layer X/Y are CONTINUOUS (lon, lat OR cartesian x, y). Bare-bracket form.
marker.XAxis.Expression = columnRef(longitudeColumn);
marker.YAxis.Expression = columnRef(latitudeColumn);
// Group rows into one marker per entity. Without this, Spotfire folds every
// row of the bound table into a single aggregated marker (all aggregations
// computed across the whole table). One-row-per-entity tables get away with
// it by accident — anything with multiple rows per entity collapses silently.
marker.MarkerByAxis.Expression = categoricalAxis(entityKeyColumn);
marker.ColorAxis.Expression = categoricalAxis(categoryColumn);  // optional
marker.SizeAxis.Expression  = `Sum(${columnRef(magnitudeColumn)})`;       // optional
// REQUIRED — a layer added this way does not use the page's marking unless you set it.
marker.Data.MarkingReference = pageMarking;
```
