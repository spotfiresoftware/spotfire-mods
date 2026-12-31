---
name: "action/histogram-binbyevendistribution"
title: "Histogram (BinByEvenDistribution)"
version: "1.0.0"
---

## Histogram (BinByEvenDistribution)

```typescript
const { BarChart } = Spotfire.Dxp.Application.Visuals;

const histogram = page.Visuals.AddNew(BarChart);
histogram.Title = "Distribution of measurements";
histogram.Data.DataTableReference = myTable;
histogram.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
histogram.XAxis.Expression = "BinByEvenDistribution([measurement_value], 20)";
histogram.YAxis.Expression = "Count()";
histogram.ColorAxis.Expression = "<[site_category]>";
```
