---
name: "datafunctions/persistent-data-function--single-output"
title: "Persistent data function — single output"
version: "1.0.0"
---

## Persistent data function — single output

```typescript
const { ScatterPlot } = Spotfire.Dxp.Application.Visuals;

import { searchLibraryForDataFunction, addPersistentDataFunction } from "../../utils/datafunction";

function add_distribution_chart({
    document, application, sourceTable, valueColumns,
}: AddDistributionChartParameters) {
    const importContext = document.Context.GetService(Spotfire.Dxp.Data.Import.ImportContext);

    const definition = searchLibraryForDataFunction(
        importContext,
        "Distribution Stats",
        "Pump Health Agent", // display name from SFD <Description>, not the agent id
    );

    // Attach the data function to the document, bind inputs, configure each output
    // table, and execute synchronously. Returns one DataTable per output parameter.
    const outputs = addPersistentDataFunction(document, definition, {
        name: "distribution_stats",
        outputTables: { out_stats: "distribution_stats_results" },
        inputs: {
            columns: [{ paramName: "in_values", table: sourceTable, columns: valueColumns }],
        },
    });

    // Show the output in a scatter plot on the active page.
    const scatter = document.ActivePageReference!.Visuals.AddNew(ScatterPlot);
    scatter.Data.DataTableReference = outputs["out_stats"];
    scatter.AutoConfigure();
}

RegisterEntryPoint(add_distribution_chart);
```
