/**
 * Map chart marker and feature layers.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
import { categoricalAxis } from "./axes";
const { MarkerLayerVisualization, FeatureLayerVisualization, Projection } = Spotfire.Dxp.Application.Visuals.Maps;

/**
 * Axis configuration for {@link addMarkerLayer}. The grouping axis
 * `markerBy` is required because a marker layer without it folds every
 * bound-table row into a single collapsed marker for the entire pane.
 */
export interface MarkerLayerAxes {
    /**
     * Continuous X expression — longitude on a geographical map or x on a
     * cartesian pane. Use bare brackets: `[longitude]`. Wrapping in `<…>`
     * throws *"Continuous expression not allowed"* at runtime. For
     * cross-table positional data, wrap in an aggregation:
     * `` `Avg([PositionalTable].[${longitudeColumn}])` `` (W008 applies).
     */
    x: string;
    /** Continuous Y expression — latitude or cartesian y. Same rules as `x`. */
    y: string;
    /**
     * REQUIRED entity-grouping axis (categorical). Pass
     * `categoricalAxis(entityKeyColumn)`. Without this the layer treats the
     * bound table as having no group key and renders **one collapsed marker**
     * for the entire pane (every aggregation computed across the whole
     * table). One-row-per-entity tables mask this — the layer renders one
     * marker per row by accident — but per-window aggregates / time-series
     * collapse silently without it. Replaces lint rule W010 for callers
     * that go through this helper.
     */
    markerBy: string;
    /** Optional color axis. Use `categoricalAxis(col)` for categorical color-by. */
    color?: string;
    /** Optional size axis (continuous). */
    size?: string;
    /** Optional shape axis (categorical). Use `categoricalAxis(col)`. */
    shape?: string;
}

/**
 * Axis configuration for {@link addFeatureLayer}. The grouping axis
 * `geometryBy` is required for the same reason as `markerBy` on a marker
 * layer (`FeatureLayerVisualization` has no `MarkerByAxis` property — the
 * grouping axis is named differently per layer kind).
 */
export interface FeatureLayerAxes {
    /**
     * REQUIRED entity-grouping axis (categorical). Pass
     * `categoricalAxis(entityKeyColumn)`. Without this the layer treats the
     * bound table as having no group key and renders **one collapsed
     * feature** for the entire pane. Replaces lint rule W010 for callers
     * that go through this helper.
     */
    geometryBy: string;
    /** Optional color axis (per-feature metric, typically `Avg([metric])`). */
    color?: string;
}

/**
 * Options shared by {@link addMarkerLayer} and {@link addFeatureLayer}.
 */
export interface MapLayerOptions {
    /**
     * Optional `Data.WhereClauseExpression` to scope the layer's rows. Same
     * semantics as on any other Visualization. The expression is a Spotfire
     * expression string (e.g., `` `[${entityKey}] in (${idList})` ``).
     */
    whereClause?: string;
}

/**
 * Feature-layer-only options (in addition to {@link MapLayerOptions}).
 */
export interface FeatureLayerOptions extends MapLayerOptions {
    /**
     * Geocoding table to add to `layer.GeocodingTableReferences` when plot
     * data and geometry data live in separate tables. The bound `table`
     * argument stays the **aggregate-driver** (per-region metrics) table;
     * the geocoding side supplies the geometry column. A `DataRelation`
     * joining the two tables on the region-key column(s) must be registered
     * separately (via `ensureRelation`) before this helper is called.
     */
    geocodingTable?: Spotfire.Dxp.Data.DataTable;
}

/**
 * Add a marker layer to `map`, bound to `table`, with the axis assignments
 * and brush-and-link marking required to participate in the page's marking
 * coordination. Pass `marking = null` to explicitly opt out — the layer
 * still renders but does not highlight on marking selections.
 *
 * Removes three traps the raw `MarkerLayerVisualization` API silently
 * accepts:
 *
 *  - **`MarkerByAxis` is required.** `axes.markerBy` is a required field —
 *    forgetting it is a compile error. Without it, the raw API renders one
 *    collapsed marker per pane with every aggregation computed across the
 *    whole bound table (lint rule W010 catches this on raw-API callers).
 *  - **`Data.MarkingReference` is required.** Marker layers have no
 *    `AutoConfigure()` step, so the "after `AutoConfigure()`" rule from
 *    `snippets/action.md` § Coordinating Markings Across Visualizations has
 *    no anchor to apply to; the layer's default `MarkingReference` is
 *    **unset** (NOT the document default), so omitting the assignment
 *    silently disengages the layer from brush-and-link while peer non-map
 *    visuals on the same page wire markings correctly. The `marking`
 *    parameter is required positionally — pass `null` to opt out
 *    explicitly (lint rule W013 catches this on raw-API callers).
 *  - **`OutParam.create + .value!` ceremony.** Hidden by the helper; the
 *    typed `MarkerLayerVisualization` is the return value.
 *
 * The caller still picks which table to bind. For the separate-tables case
 * (plot data in one table, positional info in another), pass the
 * **aggregate-driver** table (one row per marker → typically the table
 * holding the metric values that drive size / color / shape) — NOT the
 * positional table — and reference positional columns via qualified
 * `Avg([PositionalTable].[col])` axes after registering the relation with
 * `ensureRelation(document, aggregateTable, positionalTable, expr)`. See
 * `snippets/visualizations.md` § "Marker layer — point data (separate plot
 * / positional tables)" for the worked example.
 *
 * See `snippets/visualizations.md` § "Map Chart layers" for the design
 * pattern and a raw-API equivalent for callers who need explicit layer-add
 * ordering or `LayerVisibility` toggling.
 */
export function addMarkerLayer(
    map: Spotfire.Dxp.Application.Visuals.Maps.MapChart,
    table: Spotfire.Dxp.Data.DataTable,
    axes: MarkerLayerAxes,
    marking: Spotfire.Dxp.Data.DataMarkingSelection | null,
    options?: MapLayerOptions,
): Spotfire.Dxp.Application.Visuals.Maps.MarkerLayerVisualization {
    const out = OutParam.create(MarkerLayerVisualization);
    // AddNewMarkerLayer out-params the rendering MarkerLayerVisualization
    // AND returns the owning MapChartDataLayer (which extends
    // MapChartLayer). The two carry different properties: axis / marking /
    // shape live on the MarkerLayerVisualization (the out-param); the
    // per-layer Projection lives on the MapChartLayer (the return value),
    // because `Projection` is defined on `MapChartLayer` — not on
    // `LayerVisualization`, which is what `MarkerLayerVisualization`
    // extends. We capture both.
    const dataLayer = map.Layers.AddNewMarkerLayer(table, out.out);
    const layer = out.value!;
    layer.XAxis.Expression = axes.x;
    layer.YAxis.Expression = axes.y;
    layer.MarkerByAxis.Expression = axes.markerBy;
    if (axes.color !== undefined) {
        layer.ColorAxis.Expression = axes.color;
    }
    if (axes.size !== undefined) {
        layer.SizeAxis.Expression = axes.size;
    }
    if (axes.shape !== undefined) {
        layer.ShapeAxis.Expression = axes.shape;
    }
    if (options?.whereClause !== undefined) {
        layer.Data.WhereClauseExpression = options.whereClause;
    }
    // Per-layer projection: each MapChartLayer carries its OWN Projection
    // that defaults to Projection.Wgs84. Setting map.Projection = None does
    // NOT propagate to layers, so a cartesian MapChart (wafer map, die
    // layout, floor plan) raises "Could not project EPSG:4326 to None" at
    // render time unless every layer is also pinned to None. Mirror the
    // chart's projection here so callers going through the helper get the
    // rule for free; raw-API callers must do this themselves. The property
    // lives on the MapChartDataLayer captured above, NOT on the
    // MarkerLayerVisualization out-param. See `snippets/visualizations.md`
    // § "Cartesian MapChart requires three projection assignments, not
    // one".
    if (map.Projection === Projection.None) {
        dataLayer.Projection = Projection.None;
    }
    // MarkingReference assignment is unconditional and last — marker layers
    // have no AutoConfigure() to reset it, but ordering still matters
    // relative to any future API changes (e.g., a layer-level convenience
    // method that might reset the slot). Last-write-wins is the safest
    // shape and mirrors the post-AutoConfigure() pattern used by every
    // chart-level visual in `snippets/action.md`.
    layer.Data.MarkingReference = marking;
    return layer;
}

/**
 * Add a feature layer to `map`, bound to `table`, with axis assignments and
 * brush-and-link marking. Same trap-removal contract as
 * {@link addMarkerLayer} — `axes.geometryBy` is required (lint rule W010),
 * `marking` is required positionally with `null` opt-out (lint rule W013),
 * and the `OutParam.create + .value!` ceremony is hidden.
 *
 * For the separate-tables case (per-region metrics in one table, polygon
 * geometry in another), bind `table` to the **aggregate-driver** (per-region
 * metrics) table and pass the geometry table as `options.geocodingTable` —
 * the helper adds it to `layer.GeocodingTableReferences`. A `DataRelation`
 * joining the two tables on the region-key column(s) must be registered
 * separately (via `ensureRelation`) before this helper is called.
 *
 * See `snippets/visualizations.md` § "Feature layer — separate plot /
 * geocoding tables" for the worked example.
 */
export function addFeatureLayer(
    map: Spotfire.Dxp.Application.Visuals.Maps.MapChart,
    table: Spotfire.Dxp.Data.DataTable,
    axes: FeatureLayerAxes,
    marking: Spotfire.Dxp.Data.DataMarkingSelection | null,
    options?: FeatureLayerOptions,
): Spotfire.Dxp.Application.Visuals.Maps.FeatureLayerVisualization {
    const out = OutParam.create(FeatureLayerVisualization);
    // See addMarkerLayer above: capture both the MapChartDataLayer return
    // value (carries Projection) and the FeatureLayerVisualization
    // out-param (carries the axis / marking / geocoding slots).
    const dataLayer = map.Layers.AddNewFeatureLayer(table, out.out);
    const layer = out.value!;
    if (options?.geocodingTable !== undefined) {
        layer.GeocodingTableReferences.Add(options.geocodingTable);
    }
    layer.GeometryByAxis.Expression = axes.geometryBy;
    if (axes.color !== undefined) {
        layer.ColorAxis.Expression = axes.color;
    }
    if (options?.whereClause !== undefined) {
        layer.Data.WhereClauseExpression = options.whereClause;
    }
    // Mirror the chart's Projection.None down to the layer — see the
    // identical block in `addMarkerLayer` above for the rationale (the
    // property is defined on MapChartLayer, not on LayerVisualization,
    // so it must be set on dataLayer rather than on layer).
    if (map.Projection === Projection.None) {
        dataLayer.Projection = Projection.None;
    }
    layer.Data.MarkingReference = marking;
    return layer;
}
