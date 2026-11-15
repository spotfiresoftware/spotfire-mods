---
name: "general-patterns/error-handling-pattern"
title: "Error Handling Pattern"
version: "1.0.0"
---

## Error Handling Pattern

```typescript
function my_insight({ context, resources, utils }: VisualContext) {
    try {
        // Validate prerequisites
        const visualization = context.Visual.As(Spotfire.Dxp.Application.Visuals.Visualization);
        if (visualization == null) {
            throw new Error("Could not get visualization from context");
        }
        
        const mainTable = visualization.Data.DataTableReference;
        if (mainTable == null) {
            throw new Error("No data table associated with visualization");
        }
        
        // Main logic here
        
    } catch (error) {
        // Log error for debugging
        console.log("Insight generation failed:", error);
        
        // Report empty results with error information
        const { List } = System.Collections.Generic;
        const { ActionModInsight } = Spotfire.Dxp.Application.Insights;
        
        const emptyInsights = new List(ActionModInsight);
        context.ReportResult(
            "Error",
            `Failed to generate insights: ${error instanceof Error ? error.message : "Unknown error"}`,
            emptyInsights
        );
    }
}

RegisterEntryPoint(my_insight);
```
