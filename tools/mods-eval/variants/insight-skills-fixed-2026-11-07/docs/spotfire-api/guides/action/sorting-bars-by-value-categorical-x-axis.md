---
name: "action/sorting-bars-by-value-categorical-x-axis"
title: "Sorting bars by value (categorical X axis)"
version: "1.0.0"
---

## Sorting bars by value (categorical X axis)

When `BarChart.XAxis` is categorical (a `<[col]>` expression via `categoricalAxis(...)`, or a `NEST` of categoricals), the visual bar order is independent of the underlying data's row order. Bars render in the categorical axis's natural order (typically encounter order) unless you opt in to value-based sorting:

**Trigger:** any TDD card whose Title/Description text — or the upstream BRS card description, **or the text-bundle fallback string the action script resolves for this visual's slot** — contains ordering vocabulary: any phrase that makes a claim about bar order, including but not limited to "ranked", "stack ranked", "sorted", "top N", "worst-first", "worst first", "highest first", "largest first", "lowest first", "descending", or "leaderboard". The distinguishing question is whether the description asserts an order — not whether it uses a listed word. The categorical X axis precondition is necessary but not sufficient; the description vocabulary is what flips the decision from "leave default" to "must set". This is the back-link of the order-vocabulary clause in [§ AutoConfigure call ordering](#autoconfigure-call-ordering-after-data-table-reference) item 3 (Description).

> **Read the bundle value, not just the TypeScript.** In projects that externalise UI text (every project scaffolded by `init-project` ≥ 1.9.0), the description the reader actually sees lives in `resources/text/strings.en.json` under the viz slot's `.description` key — the `.ts` file contains only a parameter name (`assetBarDescription`) and the word "highest first" appears in no source file. An author who checks only the TypeScript for trigger vocabulary sees none and wrongly concludes this rule does not apply. The same blind spot applies to any snippet whose trigger is phrased in terms of card or chart prose. No lint rule covers this case — an in-file check would pass the externalised shape and give false confidence — so it is a review-time obligation: for every `BarChart` on a categorical X axis, open the slot's bundle entry before deciding.

```typescript
const bar = page.Visuals.AddNew(BarChart);
bar.Data.DataTableReference = metricsTable;
bar.XAxis.Expression = categoricalAxis("well_id");
bar.YAxis.Expression = "Sum([gap_pct])";
bar.SortedBars = true;             // sort bars by the YAxis aggregate
// bar.SortBy = ...;               // optional — pick a single stacked segment
```

Set `SortedBars = true` whenever the TDD asks for a "ranked" or "sorted" bar chart on a categorical X axis. The ascending/descending direction follows the YAxis aggregate's sign — for "most-negative leftmost" use the value directly; for "largest first" you can pre-negate the aggregate or use a calculated column. `SortBy` only applies when the bars are stacked and you want to sort by one segment; leave it unset for the common single-segment case.

When the description promises a direction `SortedBars` cannot produce directly, **do not ship the mismatch**. Either change the aggregate so the desired order falls out of the value's sign, or reword the description (in the bundle) to state what the chart actually shows. A chart whose description asserts an ordering it does not have is a correctness defect, not a cosmetic one — a reader scanning the leftmost bars draws a conclusion about the worst-affected items that the visual does not support, which is worse than having no ordering claim at all.

`BarChart.XAxis` can also be continuous (for example, a binned numeric column). In that case `SortedBars` is a no-op — `api.d.ts` is explicit: *"This property applies only when the X axis is categorical. A continuous axis cannot be sorted."* If the TDD asks for ordering on a continuous-X bar chart, achieve it by binning/grouping into a categorical column first, or by reshaping the data so the desired order is the categorical encounter order. This rule is a sibling of the `categoricalAxis` helper rule above — both exist because the Spotfire API lets bar charts compile and run with surprising visual defaults.
