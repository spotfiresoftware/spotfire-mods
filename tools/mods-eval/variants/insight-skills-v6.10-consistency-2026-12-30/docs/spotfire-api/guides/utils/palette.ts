/**
 * Continuous color palettes.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
const { HeatMap } = Spotfire.Dxp.Application.Visuals;

/**
 * Apply a continuous gradient palette to a `Coloring` instance —
 * either `hm.Colorings.AddNew(name)` on a `HeatMap` (where
 * `Coloring` is a member of a per-visual `ColoringCollection` keyed
 * on `CategoryKey`) or `<marker|feature>.ColorAxis.Coloring` on a
 * map layer (where `Coloring` is the singular coloring on a
 * `ColorAxis`). Both surfaces return the same `Coloring` class and
 * accept the same `AddContinuousColorRule()` recipe, so the same
 * helper drives both.
 *
 * Closes off three silent-failure traps in the raw API that the
 * `AddContinuousColorRule()` shape leaves open:
 *
 *  - **Auto-anchored breakpoints.** `ConditionValue` exposes four
 *    factories: `CreateLiteral`, `MinValue`, `MaxValue`, and
 *    `CreatePercentileValue`. The latter three anchor the colour
 *    story to the rendered data range, so the same value renders
 *    a different shade across runs (or across two visuals with
 *    different rendered ranges — the failure mode that motivated
 *    this helper). The helper's `at: number` parameter forces
 *    `CreateLiteral` and removes the three auto-anchor factories
 *    from the call surface.
 *  - **Default `IntervalMode`.** A freshly-created continuous
 *    rule renders as discrete colour bands until `IntervalMode`
 *    is set to `Gradient`. The default produces step rendering
 *    that looks intentional and is easy to miss. The helper
 *    sets `IntervalMode.Gradient` unconditionally.
 *  - **Pre-existing breakpoints.** `AddContinuousColorRule()` may
 *    carry default breakpoints that blend with caller-added ones;
 *    the helper calls `Breakpoints.Clear()` before adding.
 *
 * The helper is the mechanical-boilerplate layer. Project-specific
 * palettes (e.g. a four-stop severity palette pinned to a BRD
 * threshold parameter) stay in the calling script as a thin
 * function that calls this helper with domain-specific stops — see
 * `visualizations/marker-layer-palette--own-the-gradient-via-coloraxiscoloring.md` (own the
 * gradient via `ColorAxis.Coloring`" for the
 * `applySeverityPalette(coloring, threshold)` pattern.
 *
 * Caller obtains the `Coloring` instance via the visual-type-
 * specific access path:
 *  - `HeatMap`: `hm.Colorings.Clear(); const c = hm.Colorings.AddNew(name); ...; hm.Colorings.DefaultNumericReference = c;`
 *  - Marker / feature layer: `layer.ColorAxis.Coloring.Clear(); ...`
 *
 * @param coloring — the target `Coloring` instance (already cleared
 *   of any prior rules by the caller; the helper clears only the
 *   new rule's `Breakpoints` collection).
 * @param stops — ordered list of `(at, color)` breakpoints. Order
 *   matches the rendered gradient direction: lowest `at` first.
 *   Use the same numeric domain as the bound `ColorAxis.Expression`
 *   (or `MeasureAxis.Expression` for `HeatMap`) — a `gap_pct`
 *   column carrying fractions like `0.27` takes literal stops at
 *   `0.0`, `0.20`, etc., **not** at `0`, `20`.
 */
export function applyContinuousPalette(
    coloring: Spotfire.Dxp.Application.Visuals.ConditionalColoring.Coloring,
    stops: ReadonlyArray<{ at: number; color: JsType<System.Drawing.Color> }>,
): void {
    const { IntervalMode, ConditionValue } = Spotfire.Dxp.Application.Visuals.ConditionalColoring;
    const rule = coloring.AddContinuousColorRule();
    rule.IntervalMode = IntervalMode.Gradient;
    rule.Breakpoints.Clear();
    for (const stop of stops) {
        rule.Breakpoints.Add(ConditionValue.CreateLiteral(stop.at), stop.color);
    }
}
