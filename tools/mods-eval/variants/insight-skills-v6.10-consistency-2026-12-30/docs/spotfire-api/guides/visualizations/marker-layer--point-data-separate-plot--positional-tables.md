---
name: "visualizations/marker-layer--point-data-separate-plot--positional-tables"
title: "Marker layer — point data (separate plot / positional tables)"
version: "1.0.0"
---

## Marker layer — point data (separate plot / positional tables)

When plot data lives in one table and positional info lives in another, pass the **aggregate-driver table** — the table whose row identity becomes one marker (typically the table holding the metric values that drive size / color / shape) — to `AddNewMarkerLayer`, and use **qualified `[PositionalTable].[col]`** axis expressions on X / Y to reach across the relation into the positional table. A `DataRelation` joining the two tables on the entity-key column must be registered first. **Do not bind the layer to the positional table** even when the positional table is the obvious "source of coordinates" — the marker layer renders one marker per *bound-table* row, so binding to the positional table either renders one (collapsed) marker per entity regardless of the aggregate's recent-window slicing, or renders an empty pane when the aggregate columns are not reachable through the relation direction. (Wafer maps fit this pattern naturally: yields per `(wafer_id, die_x, die_y)` is the aggregate driver bound to the layer; the die-coordinate lookup is the positional side reached via `[PositionalTable].[die_x]` / `[die_y]`.)

**Recommended:** register the relation via `ensureRelation`, then call `addMarkerLayer` with cross-table axis expressions. The grouping-axis + marking traps removed by the helper apply identically to the separate-tables case.

```typescript
import { ensureRelation } from "../../utils/relations";
import { addMarkerLayer } from "../../utils/maps";
import { categoricalAxis, columnRef } from "../../utils/axes";

// 1. Register the relation BEFORE adding the marker layer (idempotent).
ensureRelation(
    document,
    aggregateTable,
    positionalTable,
    `${aggregateTable.NameEscapedForExpression}.${columnRef(joinColumn)} = ${positionalTable.NameEscapedForExpression}.${columnRef(joinColumn)}`,
);

// 2. Add the marker layer bound to the AGGREGATE-DRIVER table (the table
//    whose row identity becomes one marker). NOT the positional table.
const marker = addMarkerLayer(map, aggregateTable, {
    // Axes reach across the relation into the positional table.
    // Cross-table column refs on a continuous axis require an explicit
    // aggregation wrapper. For one-row-per-entity positional data, Avg()
    // is a pass-through — the marker group collapses to a single row, so
    // Avg of one value is the value itself.
    x: `Avg(${positionalTable.NameEscapedForExpression}.${columnRef(xColumn)})`,
    y: `Avg(${positionalTable.NameEscapedForExpression}.${columnRef(yColumn)})`,
    markerBy: categoricalAxis(entityKeyColumn),
    // Color / size come from the aggregate-driver table (no qualification needed).
    color: `Avg(${columnRef(metricColumn)})`,
}, pageMarking);
```

**Raw API form** (when explicit layer ordering / `LayerVisibility` is needed):

```typescript
import { columnRef } from "../../utils/axes";
import { ensureRelation } from "../../utils/relations";
const { MarkerLayerVisualization } = Spotfire.Dxp.Application.Visuals.Maps;

// 1. Relate the tables BEFORE adding the marker layer; ensureRelation is safe to run again.
ensureRelation(
    document, aggregateTable, positionalTable,
    `${aggregateTable.NameEscapedForExpression}.${columnRef(joinColumn)} = ${positionalTable.NameEscapedForExpression}.${columnRef(joinColumn)}`,
);

// 2. Add the marker layer bound to the AGGREGATE-DRIVER table (the table
//    whose row identity becomes one marker). NOT the positional table.
const markerOut = OutParam.create(MarkerLayerVisualization);
map.Layers.AddNewMarkerLayer(aggregateTable, markerOut.out);
const marker = markerOut.value!;

// 3. Axes reach across the relation into the positional table.
// Cross-table column refs on a continuous axis require an explicit
// aggregation wrapper. For one-row-per-entity positional data, Avg()
// is a pass-through — the marker group collapses to a single row, so
// Avg of one value is the value itself.
marker.XAxis.Expression = `Avg(${positionalTable.NameEscapedForExpression}.${columnRef(xColumn)})`;
marker.YAxis.Expression = `Avg(${positionalTable.NameEscapedForExpression}.${columnRef(yColumn)})`;
// Group rows into one marker per entity. Without this, the per-window
// aggregate rows in the bound table collapse into a single pane-wide marker.
marker.MarkerByAxis.Expression = categoricalAxis(entityKeyColumn);
// Color / size come from the aggregate-driver table (no qualification needed).
marker.ColorAxis.Expression = `Avg(${columnRef(metricColumn)})`;
// REQUIRED — a layer added this way does not use the page's marking unless you set it.
marker.Data.MarkingReference = pageMarking;
```
