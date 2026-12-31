---
name: "action/scatterplot-with-color-and-trellis"
title: "ScatterPlot with Color and Trellis"
version: "1.0.0"
---

## ScatterPlot with Color and Trellis

```typescript
const { ScatterPlot } = Spotfire.Dxp.Application.Visuals;

const scatter = page.Visuals.AddNew(ScatterPlot);
scatter.Title = "Measurements by position";
scatter.Data.DataTableReference = myTable;
scatter.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
scatter.XAxis.Expression = "[x_coordinate]";
scatter.YAxis.Expression = "[y_coordinate]";
scatter.ColorAxis.Expression = "[measurement_value]";
scatter.SizeAxis.Expression = "[severity]";

// Trellis by category (creates separate panels)
scatter.Trellis.PanelAxis.Expression = "<[wafer_id]>";

// Shape by column
scatter.ShapeAxis.Expression = "<[defect_type]>";
```
