---
name: "datafunctions/complete-example-feature-importance-analysis"
title: "Complete Example: Feature Importance Analysis"
version: "2.0.0"
---

## Complete Example: Feature Importance Analysis

A read-only script that runs a library data function and returns the five most important features to the AI. It
passes the source table to the data function (the Python side picks the columns it needs) and the target column's
name as a string input, so the data function never names a column of the user's data.

```typescript
import { executeMultiInputDataFunction, readInvocationOutput, searchLibraryForDataFunction } from "../../utils/datafunction";
import { getImportContext } from "../../utils/services";
import { availableNames, tryGetColumnByName } from "../../utils/tables";

/** A read-only script: it reads a snapshot of the analysis and returns its result to the AI. */
function featureImportance({ document, dataTable, targetColumn }: FeatureImportanceParameters) {
    if (tryGetColumnByName(dataTable, targetColumn) == null) {
        return { error: `The target column '${targetColumn}' is not in '${dataTable.Name}'. Its columns: ${availableNames(dataTable.Columns)}.` };
    }

    const importContext = getImportContext(document);
    const definition = searchLibraryForDataFunction(importContext, "Feature Importance");
    if ("error" in definition) return definition;

    const { invocation, dispose } = executeMultiInputDataFunction(definition, importContext, {
        tables: [
            { paramName: "target_data", table: dataTable },
            { paramName: "features_data", table: dataTable },
        ],
        strings: [{ paramName: "target_column", value: targetColumn }],
    });
    try {
        const scores = readInvocationOutput(invocation, "importance_scores").map((row) => ({
            feature: String(row["Feature"]),
            importancePercent: Math.round((row["Importance"] as number) * 1000) / 10,
        }));
        scores.sort((a, b) => b.importancePercent - a.importancePercent);
        return { featureCount: scores.length, top: scores.slice(0, 5) };
    } finally {
        dispose();
    }
}

RegisterEntryPoint(featureImportance);
```

The manifest declares `dataTable` as a `DataTable` parameter and `targetColumn` as a `String`. An action script that
shows the scores as a table the user can chart uses `addPersistentDataFunction` instead: see
[Persistent data function — single output](persistent-data-function--single-output.md).
