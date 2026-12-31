---
name: "visualizations/feature-layer--separate-plot--geocoding-tables"
title: "Feature layer — separate plot / geocoding tables"
version: "1.0.0"
---

## Feature layer — separate plot / geocoding tables

When the plot data (per-region metrics) and the geocoding info (region polygons / lines) live in different tables, pass the **aggregate-driver table** — the table whose row identity becomes one rendered feature (typically the per-region metrics table that drives color / size) — to `AddNewFeatureLayer`, and add the geocoding table to the layer's `GeocodingTableReferences` collection. This is the feature-layer equivalent of the marker-layer cross-table pattern: `GeocodingTableReferences` plays the role that qualified `[OtherTable].[col]` axis expressions play for markers. **Do not bind the layer to the geocoding table** even when the geocoding table is the obvious "source of the shapes" — the feature layer renders one feature per *bound-table* row, so binding to the geocoding table renders one feature per region regardless of the metrics table's recent-window slicing (and per-region color / size assignments silently fail to resolve through the relation in the wrong direction).

**Recommended:** pass the geocoding table via `options.geocodingTable` — the helper attaches it to `GeocodingTableReferences` for you.

```typescript
import { ensureRelation } from "../../utils/relations";
import { addFeatureLayer } from "../../utils/maps";
import { categoricalAxis, columnRef } from "../../utils/axes";

ensureRelation(
    document,
    aggregateTable,
    geocodingTable,
    `${aggregateTable.NameEscapedForExpression}.${columnRef(regionKey)} = ${geocodingTable.NameEscapedForExpression}.${columnRef(regionKey)}`,
);

const feature = addFeatureLayer(map, aggregateTable, {
    geometryBy: categoricalAxis(entityKeyColumn),
    color: `Avg(${columnRef(metricColumn)})`,                    // from the aggregate-driver table
}, pageMarking, { geocodingTable });
```

**Raw API form** (when explicit layer ordering / `LayerVisibility` is needed):

```typescript
import { columnRef } from "../../utils/axes";
const { FeatureLayerVisualization } = Spotfire.Dxp.Application.Visuals.Maps;

const featureOut = OutParam.create(FeatureLayerVisualization);
// Bind to the AGGREGATE-DRIVER table (per-region metrics). NOT the geocoding table.
map.Layers.AddNewFeatureLayer(aggregateTable, featureOut.out);
const feature = featureOut.value!;

// Attach the geocoding table that supplies the geometry column.
feature.GeocodingTableReferences.Add(geocodingTable);

// Group rows into one feature per entity. Without this, the per-region
// rows in the bound aggregate-driver table collapse into a single
// pane-wide feature.
feature.GeometryByAxis.Expression = categoricalAxis(entityKeyColumn);
// Color comes from the aggregate-driver table (no qualification needed).
feature.ColorAxis.Expression = `Avg(${columnRef(metricColumn)})`;
// REQUIRED — a layer added this way doesn't use the page's marking unless you set it.
feature.Data.MarkingReference = pageMarking;
```

As with marker layers, a `DataRelation` joining the aggregate-driver and geocoding tables on the region-key column(s) must be registered before the layer evaluates (`ensureRelation` from `utils/relations.ts`, as in [Cross-table overlays in a trellis](cross-table-overlays-in-a-trellis--set-a-data-relation.md)).
