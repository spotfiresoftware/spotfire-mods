---
name: "action/combinationchart-line--bar"
title: "CombinationChart (Line + Bar)"
version: "1.0.0"
---

## CombinationChart (Line + Bar)

```typescript
const { CombinationChart } = Spotfire.Dxp.Application.Visuals;

const combo = page.Visuals.AddNew(CombinationChart);
combo.Title = "Revenue and target by date";
combo.Data.DataTableReference = myTable;
combo.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
combo.XAxis.Expression = "[date]";
combo.YAxis.Expression = "Sum([revenue]), Avg([target])";
// First series as bars, second as line (configured via Series properties)
```
