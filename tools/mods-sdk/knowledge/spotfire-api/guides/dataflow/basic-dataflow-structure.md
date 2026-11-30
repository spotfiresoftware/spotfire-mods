---
name: "dataflow/basic-dataflow-structure"
title: "Basic DataFlow Structure"
version: "1.0.0"
---

## Basic DataFlow Structure

This snippet demonstrates the basic program structure for using the DataFlow API. It includes how to create a data flow, execute it, and read the results.

```typescript
const { List } = System.Collections.Generic;
const { DataTableDataSource } = Spotfire.Dxp.Data.Import;
const { DataFlowBuilder, DataSourcePromptMode } = Spotfire.Dxp.Data;
const { ActionModInsight } = Spotfire.Dxp.Application.Insights;

function my_insight({ context, resources, utils }: VisualContext) {
    const insights = new List(ActionModInsight);
    
    // Get the main data table from the visual's data context
    const visualization = context.Visual.As(Spotfire.Dxp.Application.Visuals.Visualization)!;
    const mainTable = visualization.Data.DataTableReference;
    if (mainTable == null) {
        throw new Error("Failed to get main data table from visual.");
    }

    // Create a data flow starting from the main data table
    const ds = new DataTableDataSource(mainTable);
    const dfb = new DataFlowBuilder(ds, context.ImportContext);

    // Add transformations and chain them together (filtering, grouping, pivoting, etc.)
    // dfb.AddTransformation(someTransformation);

    const dataFlow = dfb.Build();
    const conn = dataFlow.Connect(context.ImportContext, DataSourcePromptMode.None);
    const reader = conn.ExecuteQuery2();

    try {
        const cols: { [key: string]: Spotfire.Dxp.Data.DataRowReaderColumn } = {};
        // Map the columns from the reader to a dictionary for easy access
        for (const col of reader.Columns) {
            cols[col.Name] = col;
        }

        while (reader.MoveNext()) {
            // Read data from the reader
            const id = cols["ID"].Cursor.CurrentDataValue.ValidValue as string;
            const rowCount = cols["Count"].Cursor.CurrentDataValue.ValidValue as number;

            // Process the data as needed for insights generation
            // insights.Add(new ActionModInsight(...));
        }

        // Report the insight results
        context.ReportResult("My insight title", "A summary of the insight", insights);
    } finally {
        reader.Dispose();
        conn.Dispose();
    }
}

RegisterEntryPoint(my_insight);
```
