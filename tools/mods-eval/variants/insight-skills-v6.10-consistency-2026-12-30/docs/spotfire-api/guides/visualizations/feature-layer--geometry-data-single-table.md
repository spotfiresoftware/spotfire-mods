---
name: "visualizations/feature-layer--geometry-data-single-table"
title: "Feature layer — geometry data (single table)"
version: "1.0.0"
---

## Feature layer — geometry data (single table)

When the data has a single **geometry column** (WKB binary or WKT text) per row — county polygons, route lines, sensor footprints — use a feature layer. Same single-vs-separate-tables choice as marker layers; the single-table case is when each row carries both its geometry and its metric.

**Recommended:** use `addFeatureLayer(map, table, axes, marking, options?)` from [`utils/maps.ts`](../utils/maps.ts). Same trap-removal contract as `addMarkerLayer` — `axes.geometryBy` is required, `marking` is required positionally with `null` opt-out.

```typescript
import { addFeatureLayer } from "../../utils/maps";
import { categoricalAxis, columnRef } from "../../utils/axes";

const feature = addFeatureLayer(map, geoTable, {
    geometryBy: categoricalAxis(entityKeyColumn),       // REQUIRED — categorical
    color: `Avg(${columnRef(yieldColumn)})`,                     // optional
}, pageMarking);
```

**Raw API form** (when explicit layer ordering / `LayerVisibility` is needed):

```typescript
import { columnRef } from "../../utils/axes";
const { FeatureLayerVisualization } = Spotfire.Dxp.Application.Visuals.Maps;

const featureOut = OutParam.create(FeatureLayerVisualization);
map.Layers.AddNewFeatureLayer(geoTable, featureOut.out);
const feature = featureOut.value!;

// The geometry column is auto-detected from the bound table when present.
// Group rows into one feature per entity. Without this, every row in the
// bound table collapses into a single pane-wide feature.
feature.GeometryByAxis.Expression = categoricalAxis(entityKeyColumn);
// Color the polygons / lines by a metric column on the same table.
feature.ColorAxis.Expression = `Avg(${columnRef(yieldColumn)})`;
// REQUIRED — a layer added this way does not use the page's marking unless you set it.
feature.Data.MarkingReference = pageMarking;
```
