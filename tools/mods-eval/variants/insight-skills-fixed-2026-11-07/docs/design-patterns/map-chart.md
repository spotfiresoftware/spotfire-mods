---
name: map-chart
title: Map Chart with Explicit Layers
kind: visualization
version: 1.0.0
brs_triggers:
- geographical visualization, "show on a map", "by region / country / well location"
- points plotted by longitude/latitude, or polygons/lines from a geometry column
- spatial overlays, "heatmap of incidents", "flow lines between sites"
- non-geographical 2-d pane that still needs layered rendering
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: action/mapchart-namespace-and-identifier.md
- snippet: visualizations/map-chart-layers--overview.md
- snippet: action/working-with-data-tables.md
- snippet: action/tableplot-details-tables--single-table-rule.md
- snippet: action/visualization-title-and-description-llm-produced-context.md
related_patterns:
- read-only-analysis
industries: []
---
# Pattern: Map Chart with Explicit Layers

## When to use

Apply this pattern when the BRS mentions:

- Geographical visualization, "show on a map", "by region / country / well location"
- Points plotted by longitude/latitude, or polygons/lines from a geometry column (WKB/WKT)
- Spatial overlays, "heatmap of incidents", "flow lines between sites"
- Non-geographical 2-D pane that still needs layered rendering (e.g., wafer maps, semiconductor die layouts, floor plans, x-ray detector pixel grids, arbitrary cartesian scatter with a custom background image where overlays must compose layer-by-layer)

The symptom that should make you reach for this pattern: the BRS implies *spatial layering* — a base canvas (tiles or none), one or more data layers on top, and (often) more than one data table feeding the layers. A plain `ScatterPlot` cannot express this; only `MapChart` composes layers (see the feature file for the full five-layer catalogue: Marker, Feature, Tile, WMS, Image).

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | (a) **Coordinate system.** Geographical (longitude/latitude) vs cartesian/arbitrary 2-D. Determines the `Projection` and whether a tile layer is added. (b) **Geometry encoding.** Point data (X/Y columns) → marker layer; polygon/line data (WKB or WKT column) → feature layer. (c) **Single-table vs separate-tables.** Whether plot data and positional/geocoding info live in the same `DataTable` or in two related tables. All three are design assumptions the BRS rarely pins explicitly. |
| Section 4 (Agent details) | The agent must resolve, per card: the plot data table, the X/Y columns (or geometry column), the optional separate positional/geocoding table, and an optional color/size column. The insight description must name the spatial dimension being visualised (e.g., "yield per wafer die", "incident density by county"). |
| Section 5 (Action script) | The action script creates a `MapChart` and **explicitly** adds each layer it needs — `AddNewStandardTileLayer` for geographical base maps, `AddNewMarkerLayer` for point data, `AddNewFeatureLayer` for geometry data. **Do not call `AutoConfigureLayers()`** — it picks layers heuristically and silently chooses the wrong ones for non-geographical panes or separate-table setups. The script must also set `MapChart.Projection` (default WGS84 for geographic, `Projection.None` for cartesian). Action-script parameters: plot table name, positional/geocoding table name (optional), x/y/geometry column names, color column. |
| Section 5 ("Shared Data Pipelines") | When the positional/geocoding info is a separate `DataTable` shared with the insight phase (e.g., a die-coordinate lookup, a geocoded address table), register it as a shared supporting table — same rule as [`read-only-analysis.md`](read-only-analysis.md). |
| Section 8 (Utilities) | Use `addMarkerLayer(map, table, axes, marking, options?)` and `addFeatureLayer(map, table, axes, marking, options?)` from `action-mods-api/utils/visualization.ts` for the standard case — the helpers make the entity-grouping axis (`axes.markerBy` / `axes.geometryBy`) and the `Data.MarkingReference` slot required by signature, removing two silent-failure modes caught by lint rules W010 / W013 on raw-API callers. Also uses `addOrFindPage`, `applyVizContext`, and `ensureRelation` (separate-tables case). Drop down to the raw `AddNewMarkerLayer` / `AddNewFeatureLayer` + `OutParam.create` form only when the script needs explicit layer-add ordering or `LayerVisibility` toggling. |

## API touch-points

- `MapChart` creation, sub-namespace import (`Spotfire.Dxp.Application.Visuals.Maps`), visual type identifier (`MapChart2`) → [snippets/action.md § MapChart Namespace and Identifier](../spotfire-api/guides/action/mapchart-namespace-and-identifier.md)
- Explicit layer creation: `addMarkerLayer` / `addFeatureLayer` helpers (recommended path — grouping axis and `MarkingReference` required by signature) or the raw `AddNewStandardTileLayer`, `AddNewMarkerLayer`, `AddNewFeatureLayer` API (fallback for explicit layer-add ordering / `LayerVisibility`); projection selection, single-table vs separate-table wiring (including `GeocodingTableReferences` for feature layers) → [snippets/visualizations.md § Map Chart layers — overview](../spotfire-api/guides/visualizations/map-chart-layers--overview.md)
- `OutParam.create(...)` for the second (out) parameter of `AddNewMarkerLayer` / `AddNewFeatureLayer` when using the raw API (absorbed by the `addMarkerLayer` / `addFeatureLayer` helpers) → [snippets/action.md § Working with Data Tables](../spotfire-api/guides/action/working-with-data-tables.md)
- Cross-table axis expressions on a marker layer (qualified `[OtherTable].[col]` when plot and positional data live in different tables) → [snippets/action.md § TablePlot details tables — single-table rule](../spotfire-api/guides/action/tableplot-details-tables--single-table-rule.md) (same `[OtherTable].[col]` rule, opposite direction — `MapChart` supports it)
- Per-viz `Title` / `Description` via `applyVizContext` → snippets/action.md § Visualization Title and Description

## Key considerations

- **Geographic vs cartesian is a hard design choice, not a runtime toggle.** Once the TDD commits to cartesian (`Projection.None`, no tile layer), the action script must not add `AddNewStandardTileLayer` — tile layers assume a geodetic projection and either fail to render or render at impossible zoom levels over a cartesian pane. Conversely, a geographic map without a tile layer leaves the markers floating over a blank canvas. Document the choice in Section 1.4 and reflect it in the action-script parameter list (no projection parameter — the action script is committed to one mode).
- **One `MapChart`, multiple layers, mutually independent data.** Each layer owns its own data table reference and its own axis/expression slots. The `MapChart.Data.DataTableReference` is essentially the "default" used when a layer doesn't specify its own; for any non-trivial map (separate plot vs positional/geocoding tables) the layer-level references are what actually drive rendering. Section 5 must list each layer separately, not collapse them into a single "data table" parameter.
- **Marker layer vs feature layer is dictated by the data, not the visual intent.** Point data (lat/lon columns, x/y columns) → marker layer; polygon/line data (single geometry column holding WKB or WKT) → feature layer. A BRS that says "show counties coloured by yield" is a feature layer (counties are polygons); a BRS that says "show wafer dies coloured by yield" is a marker layer (dies are points on a cartesian wafer pane). The two are not interchangeable — picking the wrong one forces a data reshape, not a visual config change.
- **Separate plot / positional table → register a `Relation` first.** When the plot data and positional/geocoding info live in different tables, the marker layer's `XAxis` / `YAxis` reach across the relation using `[PositionTable].[col]` expressions; the feature layer reaches across via `GeocodingTableReferences`. Either way, `document.Data.Relations.Add(plotTable, positionTable, joinExpr)` must run before the layer evaluates — same rule and same pitfall as [`read-only-analysis.md`](read-only-analysis.md) overlays.
- **Do not bind `MapChart` to a single table when the layers want different ones.** A common failure mode is calling `mapChart.Data.DataTableReference = plotTable` and then trying to add a marker layer that points at `positionTable` — the chart-level binding fights the layer-level binding and the runtime picks one inconsistently. Either leave the chart-level data unbound (preferred) or bind it to the plot table and rely on layer-level overrides explicitly.
