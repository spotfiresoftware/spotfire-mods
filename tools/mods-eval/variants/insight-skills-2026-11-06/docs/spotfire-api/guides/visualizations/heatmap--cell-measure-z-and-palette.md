---
name: "visualizations/heatmap--cell-measure-z-and-palette"
title: "HeatMap — cell measure (Z) and palette"
version: "1.0.0"
---

## HeatMap — cell measure (Z) and palette

`HeatMap` is built around a **measure axis** that drives cell colour. Rows × cols × measure is its native shape; colour is the encoding of the measure, not an orthogonal channel. Two rules follow — both different from every other chart in the catalogue, both silent at the wrong default.

**Cell colour (Z value) — `MeasureAxis.Expression`, not `ColorAxis.Expression`.** Every other chart in this skill (`BarChart`, `LineChart`, `ScatterPlot`, `MarkerLayerVisualization`, `KpiChart`, …) exposes the colour-encoding measure as `ColorAxis.Expression`. `HeatMap` is the conspicuous outlier — it has no `ColorAxis` property at all and TypeScript rejects `hm.ColorAxis.Expression = ...` with `Property 'ColorAxis' does not exist on type 'HeatMap'`. Always set `MeasureAxis.Expression` explicitly; never rely on `AutoConfigure()` alone to pick a default, which silently lands on the bound table's first numeric column and changes meaning whenever the column order changes.

```typescript
import { categoricalAxis } from "../../utils/visualization";
const { HeatMap } = Spotfire.Dxp.Application.Visuals;

const hm = page.Visuals.AddNew(HeatMap);
hm.Data.DataTableReference = table;
hm.AutoConfigure();
hm.XAxis.Expression       = `<BinByDateTime([${dateColumn}], "Year.Month", 1)>`;
hm.YAxis.Expression       = categoricalAxis(wellIdColumn);
hm.MeasureAxis.Expression = `Avg([${gapPctDailyColumn}])`;   // ← NOT ColorAxis
```

**Cell palette — own the gradient via `Colorings.DefaultNumericReference`.** With `MeasureAxis.Expression` pinned, the chart still inherits its cell-colour palette from the document-default numeric `Coloring` — an engine-decided gradient whose anchor points depend on the rendered data range (Spotfire's auto-anchors typically map to the rendered set's `MinValue` / `MaxValue`, locale / version dependent). A cell that crosses a script-named threshold (e.g. a BRS underperformer line) will not necessarily render in a warning tone, and re-running with different data silently re-anchors the scale. Own the palette in script using literal breakpoints tied to the same threshold parameter the data function consumes.

**Recommended:** use `applyContinuousPalette(coloring, stops)` from [`utils/visualization.ts`](../utils/visualization.ts). The helper closes off three silent-failure traps the raw `AddContinuousColorRule()` shape leaves open (auto-anchored breakpoints, the default `IntervalMode` that renders as discrete bands, and pre-existing breakpoints on a fresh rule). The same helper drives `hm.Colorings.AddNew(...)` on a heatmap and `<marker|feature>.ColorAxis.Coloring` on a map layer — see [Marker-layer palette — own the gradient via `ColorAxis.Coloring`](#marker-layer-palette--own-the-gradient-via-coloraxiscoloring) below for the cross-visual case.

```typescript
import { applyContinuousPalette } from "../../utils/visualization";

const { Color } = System.Drawing;
const PALE   = Color.FromArgb(255, 246, 230);
const AMBER  = Color.FromArgb(255, 178,  76);
const ORANGE = Color.FromArgb(255, 120,  40);
const RED    = Color.FromArgb(200,   0,   0);

hm.Colorings.Clear();
const coloring = hm.Colorings.AddNew("Daily gap to forecast");
applyContinuousPalette(coloring, [
    { at: 0.0,                 color: PALE },
    { at: gapPctThreshold,     color: AMBER },
    { at: 2 * gapPctThreshold, color: ORANGE },
    { at: 0.50,                color: RED },
]);
hm.Colorings.DefaultNumericReference = coloring;
```

> **`AddNew` builds the palette; `DefaultNumericReference` is what makes the chart use it. Omit the second and the first is dead code** — the chart renders in the document-default gradient with no error. The shape that drops the binding is passing the fresh coloring straight into the helper (`applyContinuousPalette(hm.Colorings.AddNew("x"), [...])`): it reads as complete, but the binding line has no syntactic home. Hoist the `AddNew` result into a local as above. Lint rule `W019(c)` fires when a `HeatMap` has no `DefaultNumericReference =` assignment and no `AddMapping(...)` call — creating or clearing colorings alone does not satisfy it.

**Raw API form** — use only when the call site needs a feature the helper does not expose (e.g., a non-gradient `IntervalMode`, an explicit `ConditionValue.CreatePercentileValue` anchor when the colour story really *should* track the rendered range). Re-takes responsibility for the three traps named above:

```typescript
const { IntervalMode, ConditionValue } = Spotfire.Dxp.Application.Visuals.ConditionalColoring;

hm.Colorings.Clear();
const coloring = hm.Colorings.AddNew("Daily gap to forecast");
const rule = coloring.AddContinuousColorRule();
rule.IntervalMode = IntervalMode.Gradient;
rule.Breakpoints.Clear();
rule.Breakpoints.Add(ConditionValue.CreateLiteral(0.0),                   PALE);
rule.Breakpoints.Add(ConditionValue.CreateLiteral(gapPctThreshold),       AMBER);
rule.Breakpoints.Add(ConditionValue.CreateLiteral(2 * gapPctThreshold),   ORANGE);
rule.Breakpoints.Add(ConditionValue.CreateLiteral(0.50),                  RED);
hm.Colorings.DefaultNumericReference = coloring;
```

Three reasons to prefer this shape over the alternatives:

- **Literal `ConditionValue.CreateLiteral(...)` anchors keep the colour story stable across re-runs.** A cell that has crossed the amber line means the same thing every run — `ConditionValue.MinValue` / `MaxValue` / `CreatePercentileValue` anchors shift with the rendered data range and the threshold meaning silently moves with them.
- **Anchor on the same script parameter the data function consumes** (here `gapPctThreshold`), not hard-coded magic numbers. The same value that drives the `is_underperformer` boolean in the data function drives the visual cut-line — when the engineer tunes the threshold, both surfaces stay in sync.
- **`Colorings.DefaultNumericReference` is the shortest portable route** to a custom palette on a heatmap's measure. The explicit `Colorings.AddMapping(new CategoryKey(), coloring)` route works too, but the empty `CategoryKey` is not exported as a static so the default-reference slot is shorter and reads more clearly.

The same `Coloring` class drives `marker.ColorAxis.Coloring` on `MarkerLayerVisualization` and `featureLayer.ColorAxis.Coloring` on `FeatureLayerVisualization`. When the script paints two such visuals from the same severity threshold, wrap `applyContinuousPalette` in a thin domain-specific helper (named once, called twice) so the two surfaces cannot drift apart — see [Marker-layer palette — own the gradient via `ColorAxis.Coloring`](#marker-layer-palette--own-the-gradient-via-coloraxiscoloring) below.

Heatmaps that intentionally want the document-default palette can opt out of the palette half of W019 with a trailing `// lint:keep-default-palette` comment on the `Visuals.AddNew(HeatMap)` line — the `MeasureAxis.Expression` and `ColorAxis` checks have no opt-out because the first is required for the chart to mean what its name implies and the second is a compile error.

### HeatMap dendrograms and clustering

> **Design-level pattern:** see [`brs-to-tdd/patterns/heatmap-pattern-discovery.md`](../../../design-patterns/heatmap-pattern-discovery.md) for when clustering matters (Section 1.4 records the row × column shape + normalisation strategy + clustering-on-or-off; Section 4 cites linkage + distance when clustering ran).

When the row / column order carries no domain meaning and the analytical goal is emergent grouping ("which entities behave similarly?"), enable dendrograms to have the heat map re-order both axes by hierarchical clustering. The emergent order IS the analytical output — same-cluster rows appear adjacent, blocks of similar-coloured cells reveal cohorts.

```typescript
import { HierarchicalClustering, HeatMapNormalization } from "Spotfire.Dxp.Application.Visuals";
const { LinkageMethod, DistanceMeasure } = Spotfire.Dxp.Application.Visuals;

const heatMap = /* HeatMap created earlier via Visuals.AddNew(HeatMap) */;

// 1. Normalise BEFORE clustering — otherwise scale dominates similarity.
//    Per-column z-score is the safe default for correlation-style layouts;
//    per-row z-score is right for entity-profile comparisons.
heatMap.MeasureAxis.Normalization = HeatMapNormalization.ZScore;

// 2. Row dendrogram — cluster entities by their profile across columns.
heatMap.YAxis.HierarchicalClustering.Enabled = true;
heatMap.YAxis.HierarchicalClustering.LinkageMethod = LinkageMethod.Ward;
heatMap.YAxis.HierarchicalClustering.DistanceMeasure = DistanceMeasure.Correlation;

// 3. Column dendrogram — cluster metrics by their profile across entities.
heatMap.XAxis.HierarchicalClustering.Enabled = true;
heatMap.XAxis.HierarchicalClustering.LinkageMethod = LinkageMethod.Ward;
heatMap.XAxis.HierarchicalClustering.DistanceMeasure = DistanceMeasure.Correlation;
```

**Linkage-method choice:**
- `Ward` — minimises within-cluster variance. Best default for well-separated cohorts.
- `Complete` — maximum distance between cluster members. Produces compact clusters.
- `Average` (UPGMA) — mean pairwise distance. Balanced; less extreme than Ward or Complete.
- `Single` — minimum pairwise distance. Prone to chaining; use only for chain-structured data.

**Distance-measure choice:**
- `Euclidean` — geometric distance in the normalised space. Default for continuous, comparably-scaled data.
- `Correlation` — 1 minus Pearson correlation. Compares *shape* rather than magnitude — right when the goal is "profile similarity" independent of overall level.
- `Cosine` — angle between vectors. Direction-only similarity; useful for sparse or count-based data.
- `CityBlock` (Manhattan) — sum of absolute differences. Less sensitive to outliers than Euclidean.

**Reproducibility:** clustering results depend on the row/column set at render time — if the source table's row set changes (filter change, on-demand refresh), the clustering re-computes and the visual order shifts. For deterministic reproducibility across runs, disable clustering and provide the sorted column list explicitly.
