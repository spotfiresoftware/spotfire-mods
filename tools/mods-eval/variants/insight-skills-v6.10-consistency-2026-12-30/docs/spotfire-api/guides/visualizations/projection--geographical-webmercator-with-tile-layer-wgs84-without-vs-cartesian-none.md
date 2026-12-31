---
name: "visualizations/projection--geographical-webmercator-with-tile-layer-wgs84-without-vs-cartesian-none"
title: "Projection — geographical (WebMercator with tile layer, WGS84 without) vs cartesian (None)"
version: "1.0.0"
---

## Projection — geographical (WebMercator with tile layer, WGS84 without) vs cartesian (None)

`MapChart.Projection` selects the coordinate system. **When the map includes a standard tile layer, the projection MUST be `Projection.WebMercator` (EPSG:3857)** — that is the only CRS the standard tile layer renders in, and any other geographical projection (including the WGS84 default) raises *"Map layer can only be shown in coordinate reference system 'EPSG:3857'"* at runtime and renders nothing. Lat/lon column values are not transformed; Spotfire reprojects them on the fly. For a geographical map **without** a tile layer, leave the projection at its WGS84 default or set another geodetic CRS. For non-geographical panes — wafer maps, die layouts, floor plans, X-ray pixel grids, any arbitrary cartesian (x, y) — set `Projection.None`, which renders coordinates as plain Euclidean (x, y) without any geodetic warping. `Projection.None` also implies *no tile layer* — adding one over a cartesian pane either fails to render or zooms to impossible scales.

**Cartesian `MapChart` requires three projection assignments, not one.** When `Projection.None` is the target (wafer maps, die layouts, floor plans, arbitrary x/y), all three of the following must be set or the chart raises *"Could not project coordinate reference system EPSG:4326 to None"* at render time:

1. `map.Projection = Projection.None;` — disables geodetic warping at the chart level.
2. `map.ViewExtent = GeographicExtent.Create(Projection.None, xMin, yMin, xMax, yMax);` — the chart is constructed with a default `ViewExtent` in `Projection.Wgs84`; assigning `Projection.None` to the chart does **not** reproject the existing extent, and Spotfire raises the error above when it tries. Pass any extent in `Projection.None` (a placeholder like `-1000, -1000, 1000, 1000` is fine — `ResetViewExtent()` below will recompute it from the bound data).
3. For each layer added to the chart: `layer.Projection = Projection.None;`. Each `MapChartLayer` carries its OWN projection that defaults to `Projection.Wgs84`; the chart-level assignment does **not** propagate. Iterate `map.Layers` after adding them so the rule applies to every layer including ones added by helpers.
4. (Optional) `map.ResetViewExtent();` — re-derives the view extent from the bound layers' actual coordinate range, replacing the placeholder from step 2.

Add `MarkerClass.Tile` to the list of `MapChart` features that require this full setup — `Tile` markers raise *"Tiled markers cannot be used in coordinate reference system EPSG:4326"* if the layer projection is left at the default.

```typescript
const { MapChart, Projection, GeographicExtent } = Spotfire.Dxp.Application.Visuals.Maps;

const map = page.Visuals.AddNew(MapChart);
map.Title = vizTitle;
map.Description = vizDescription;
map.ShowDescription = true;

// Geographical (lat/lon) WITH a standard tile layer — REQUIRED:
map.Projection = Projection.WebMercator;
map.Layers.AddNewStandardTileLayer();

// Geographical (lat/lon) WITHOUT a tile layer — leave at WGS84 default,
// or set an alternative geodetic projection explicitly.
// map.Projection = Projection.Wgs84;

// Cartesian (wafer map, die layout, floor plan, arbitrary x/y) —
// requires THREE projection assignments plus an optional ResetViewExtent():
map.Projection = Projection.None;                                              // (1) chart-level
map.ViewExtent = GeographicExtent.Create(Projection.None, -1000, -1000, 1000, 1000); // (2) reproject extent
// ... add layers (markers, features) here ...
for (const layer of map.Layers) {                                              // (3) per-layer
    layer.Projection = Projection.None;
}
map.ResetViewExtent();                                                         // (4) optional — re-derive from data
```
