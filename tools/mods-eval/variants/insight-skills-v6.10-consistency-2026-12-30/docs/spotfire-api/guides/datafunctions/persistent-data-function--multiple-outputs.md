---
name: "datafunctions/persistent-data-function--multiple-outputs"
title: "Persistent data function — multiple outputs"
version: "1.0.0"
---

## Persistent data function — multiple outputs

A data function with several table-typed output parameters maps each one to a separate `DataTable` on the document. Provide one `outputTables` entry per output parameter; missing or unknown keys throw.

```typescript
const outputs = addPersistentDataFunction(document, definition, {
    name: "feature_importance",
    outputTables: {
        out_scores:     "feature_scores",
        out_residuals:  "feature_residuals",
        out_confusion:  "confusion_matrix",
    },
    inputs: {
        tables: [{ paramName: "in_df", table: sourceTable }],
        strings: [{ paramName: "in_target_column", value: "Defect" }],
    },
});

const scoresViz   = page.Visuals.AddNew(BarChart);
scoresViz.Title = "Scores";
scoresViz.Data.DataTableReference = outputs["out_scores"];
scoresViz.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;

const matrixViz   = page.Visuals.AddNew(HeatMap);
matrixViz.Title = "Confusion matrix";
matrixViz.Data.DataTableReference = outputs["out_confusion"];
matrixViz.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
```
