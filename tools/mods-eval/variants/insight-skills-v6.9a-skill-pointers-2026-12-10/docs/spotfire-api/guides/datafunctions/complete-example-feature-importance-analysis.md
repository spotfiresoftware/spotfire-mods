---
name: "datafunctions/complete-example-feature-importance-analysis"
title: "Complete Example: Feature Importance Analysis"
version: "1.0.0"
---

## Complete Example: Feature Importance Analysis

This example passes the two source tables straight to the data function (the Python side projects the columns it needs) and supplies the target column name as a scalar string \u2014 the dynamic-column-resolution pattern.

```typescript
const { List } = System.Collections.Generic;
const { ActionModInsight, InsightImage } = Spotfire.Dxp.Application.Insights;

import { executeMultiInputDataFunction } from "../../utils/executeMultiInputDataFunction";
import { searchLibraryForDataFunction, readInvocationOutput } from "../../utils/datafunction";

function featureImportanceAnalysis({ context, resources, utils }: VisualContext) {
    const insights = new List(ActionModInsight);

    // Get visualization and data table
    const visualization = context.Visual.As(Spotfire.Dxp.Application.Visuals.Visualization)!;
    const dataTable = visualization.Data.DataTableReference!;

    // Resolve the target column dynamically (see insight-agents/dynamic-resolution/overview.md).
    const targetColumnName = /* resolved at runtime */ "Target";

    // Load feature importance data function from library.
    // The third argument is the agent display name as it appears in the SFD <Description>.
    const featureImportanceDFD = searchLibraryForDataFunction(
        context.ImportContext,
        "Feature Importance",
        "Pump Health Agent"
    );

    // Pass the same table twice \u2014 the Python function projects target/features
    // internally based on the scalar `in_target_column` value.
    const { invocation, dispose } = executeMultiInputDataFunction(
        featureImportanceDFD,
        context.ImportContext,
        {
            tables: [
                { paramName: "target_data",   table: dataTable },
                { paramName: "features_data", table: dataTable }
            ],
            strings: [
                { paramName: "target_column", value: targetColumnName }
            ]
        }
    );

    try {
        const featureScores = readInvocationOutput(invocation, "importance_scores")
            .map(row => ({
                feature: row["Feature"] as string,
                importance: row["Importance"] as number,
            }));

        featureScores.sort((a, b) => b.importance - a.importance);
        for (const score of featureScores.slice(0, 5)) {
            // Create insight for each top feature
            // ... create ActionModInsight
        }

        context.ReportResult(
            "Feature Analysis",
            `Top feature: ${featureScores[0].feature} (${(featureScores[0].importance * 100).toFixed(1)}%)`,
            insights
        );
    } finally {
        dispose();
    }
}

RegisterEntryPoint(featureImportanceAnalysis);
```
