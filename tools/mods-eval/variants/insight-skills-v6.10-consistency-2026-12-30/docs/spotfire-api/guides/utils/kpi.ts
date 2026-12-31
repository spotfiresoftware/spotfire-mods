/**
 * KPI charts with one tile per measure.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
const { BarChart, KpiChart } = Spotfire.Dxp.Application.Visuals;

/**
 * One KPI tile in a {@link addKpiChart} call. Each tile becomes a
 * `KpiContent` whose inner `KpiVisualization` binds to its own copy of
 * `table` and renders a single aliased aggregation on its own Y scale.
 */
export interface KpiTile {
    /** Tile title shown above the value. Requires `showTitlesForKpis` (the helper default). */
    title: string;
    /**
     * Single aggregated Y-axis expression. MUST include `as [Display Name]` —
     * the helper throws otherwise, because without the alias the tile label
     * renders as the raw expression string.
     *
     * The comma-joined multi-measure alias syntax used on `BarChart` Y axes
     * (`Sum([a]) as [A], Sum([b]) as [B], ...`) does NOT apply here — each
     * tile takes a single aliased aggregate. Pass one `KpiTile` per metric.
     * Commas *inside* a function call or a bracketed column name are fine
     * (`Count(If([c] = "A", [k])) as [T]`, `Sum([Revenue, net]) as [R]`);
     * only a comma at bracket depth zero is rejected, because that is the
     * multi-measure alias syntax.
     */
    expression: string;
    /**
     * Optional flat tile color, applied via `viz.ColorAxis.DefaultColor`.
     * Use when there is no color-by column and the tile's `CustomIcon` SVG
     * thumbnail uses a coordinated palette (the thumbnail and the
     * visualization the action script places must be visually coherent).
     */
    color?: JsType<System.Drawing.Color>;
    /**
     * Override the helper's default `ShowSparkline = false`. Only set to
     * `true` when the bound table has a time dimension worth plotting beneath
     * the headline number — for single-row snapshot tables (the common KPI
     * card shape), the API default `true` reserves vertical space for an
     * empty sparkline area and the tile's number floats inside a half-empty
     * box.
     */
    showSparkline?: boolean;
}

/**
 * Options for the outer {@link Spotfire.Dxp.Application.Visuals.KpiChart}.
 */
export interface KpiChartOptions {
    /**
     * Show each tile's `KpiContent.Title` above the value. Defaults to `true`.
     *
     * The helper always re-asserts this on the chart after applying
     * `newRowPerKpi`, because the underlying property only takes effect when
     * `NewRowPerKpi` is `false` (also the API default) — flipping
     * `newRowPerKpi` to `true` to stack tiles vertically silently drops the
     * per-tile titles unless `showTitlesForKpis` is re-asserted.
     */
    showTitlesForKpis?: boolean;
    /**
     * Group tiles for each KPI on their own row. Defaults to `false` (the API
     * default — tiles flow left-to-right and wrap).
     */
    newRowPerKpi?: boolean;
}

/**
 * A comma outside every bracket — the BarChart multi-measure alias syntax
 * (`Sum([a]) as [A], Sum([b]) as [B]`). Commas inside a function call
 * (`If(...)`, `Case ...`, `Substitute(...)`, `Percentile(...)`) or inside a
 * bracketed column name (`[Revenue, net]` is legal in Spotfire) are at depth
 * ≥ 1 and pass. Module-private on purpose: it encodes `addKpiChart`'s guard
 * contract, not a general expression parser.
 */
function hasTopLevelComma(expression: string): boolean {
    let depth = 0;
    for (const ch of expression) {
        if (ch === "(" || ch === "[") depth += 1;
        else if (ch === ")" || ch === "]") depth -= 1;
        else if (ch === "," && depth === 0) return true;
    }
    return false;
}

/**
 * Construct a {@link Spotfire.Dxp.Application.Visuals.KpiChart} with one
 * tile per metric, binding `table` to every inner `KpiVisualization`.
 *
 * Use a KpiChart (not a BarChart with `<[Axis.Default.Names]>` on X and a
 * comma-aliased multi-measure Y) when the headline metrics have mixed units
 * — counts vs. rates vs. percentages vs. currency. A BarChart forces every
 * Y measure onto one shared scale, so any single large-magnitude metric
 * crushes the others into near-zero slivers. Each KPI tile gets its own Y
 * scale by construction.
 *
 * Removes four traps the raw API silently accepts:
 *
 *  - **The outer `Data` node is not the panel's data node.** The API exposes
 *    `KpiChart.Data`, but each tile owns its own `VisualizationData`; the
 *    outer node is only a two-way mirror of the *active* tile's `Data`
 *    (`KpiChart.SyncDataToKpiVisualization` → `ActiveKpi.Data.InitFrom(Data)`,
 *    which copies `DataTableReference`, `MarkingReference`, `Filterings`,
 *    `WhereClauseExpression`, `MarkingCombinationMethod`;
 *    `LimitingMarkingsEmptyBehavior` / `…Message` are not mirrored at all).
 *    So `kpi.Data.DataTableReference = …`, `kpi.Data.Filterings.Add(marking)`,
 *    `kpi.Data.WhereClauseExpression = …` compile, throw nothing, and reach
 *    at most ONE tile — never the others — while a sibling chart wired the
 *    same way narrows correctly. The helper applies `table` only to inner
 *    `content.Visualization`; apply markings, filterings and where clauses
 *    the same way, per tile:
 *
 *        for (const tile of kpi.KpiCollection) {
 *            ensureFilteringMarking(tile.Visualization, marking);
 *            tile.Visualization.Data.LimitingMarkingsEmptyBehavior =
 *                LimitingMarkingsEmptyBehavior.ShowAll;
 *        }
 *
 *  - **No `AutoConfigure()` call.** `kpi.AutoConfigure()` adds one tile
 *    with a measure Spotfire picks (checked in Spotfire), not the measures
 *    the design asks for; the helper adds the tiles explicitly from
 *    `tiles[]`.
 *  - **One tile per metric.** `tiles: KpiTile[]` (one Y expression per
 *    `KpiTile`) makes the per-tile-Y-scale shape the only shape — there is
 *    no comma-joined multi-measure Y slot to misuse.
 *  - **`ShowSparkline` flipped to the common-case default.** Helper default
 *    is `false` (opposite of the API default), matching single-row snapshot
 *    tables; opt in per-tile when a series is actually worth plotting.
 *
 * Runtime guards reject the two failure modes that compile but render badly:
 *
 *  - `tiles.length === 0` — raw API produces an empty KpiChart silently.
 *  - `expression` missing ` as [` — tile label would render as the raw
 *    expression string (e.g., `Sum([Below target]) as ...`).
 *  - `expression` containing a top-level comma (bracket depth zero — see
 *    `hasTopLevelComma`; commas inside `If(...)`, `Case ...`, `Substitute(...)`
 *    or a `[Revenue, net]` column name are legal and pass) — almost certainly
 *    the BarChart multi-measure alias syntax mistakenly pasted into one tile;
 *    the hint points at the per-tile array.
 *
 * See `visualizations/kpi-chart--headline-tiles-with-independent-scales.md` for the design pattern
 * (`design-patterns/kpi-card.md`) and a raw-API equivalent for callers
 * who need full expression flexibility.
 */
export function addKpiChart(
    page: Spotfire.Dxp.Application.Page,
    table: Spotfire.Dxp.Data.DataTable,
    tiles: KpiTile[],
    options?: KpiChartOptions,
): Spotfire.Dxp.Application.Visuals.KpiChart {
    if (tiles.length === 0) {
        throw new Error("addKpiChart: at least one tile is required.");
    }
    for (const tile of tiles) {
        if (!tile.expression.includes(" as [")) {
            throw new Error(
                `addKpiChart: tile "${tile.title}" expression must include ` +
                `\` as [Display Name]\` — got: ${tile.expression}`,
            );
        }
        if (hasTopLevelComma(tile.expression)) {
            throw new Error(
                `addKpiChart: tile "${tile.title}" expression contains a comma — ` +
                `the BarChart multi-measure alias syntax does not apply to KpiChart. ` +
                `Pass one tile per metric in the \`tiles\` array instead. Got: ${tile.expression}`,
            );
        }
    }

    const kpi = page.Visuals.AddNew(KpiChart);
    // Apply NewRowPerKpi first because ShowTitlesForKpis only takes effect
    // when NewRowPerKpi is false (the API default); the API silently drops
    // ShowTitlesForKpis when NewRowPerKpi is flipped later. We always
    // re-assert ShowTitlesForKpis after NewRowPerKpi to make the order
    // irrelevant for callers.
    if (options?.newRowPerKpi !== undefined) {
        kpi.NewRowPerKpi = options.newRowPerKpi;
    }
    kpi.ShowTitlesForKpis = options?.showTitlesForKpis ?? true;

    for (const tile of tiles) {
        const content = kpi.KpiCollection.AddNew();
        content.Title = tile.title;
        const viz = content.Visualization;
        viz.Data.DataTableReference = table;
        viz.YAxis.Expression = tile.expression;
        viz.ShowSparkline = tile.showSparkline ?? false;
        if (tile.color !== undefined) {
            viz.ColorAxis.DefaultColor = tile.color;
        }
    }

    return kpi;
}
