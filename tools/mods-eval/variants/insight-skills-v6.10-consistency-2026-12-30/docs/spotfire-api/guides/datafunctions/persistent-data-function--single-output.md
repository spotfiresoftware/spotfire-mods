---
name: "datafunctions/persistent-data-function--single-output"
title: "Persistent data function — single output"
version: "1.0.0"
---

## Persistent data function — single output

```typescript
const { ScatterPlot } = Spotfire.Dxp.Application.Visuals;

import { searchLibraryForDataFunction, addPersistentDataFunction } from "../../utils/datafunction";
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { getImportContext } from "../../utils/services";

function add_distribution_chart({ document, sourceTable, valueColumns }: AddDistributionChartParameters) {
    const definition = searchLibraryForDataFunction(getImportContext(document), "Distribution Stats");
    if ("error" in definition) return definition;

    // Attach the data function to the document, bind inputs, configure each output
    // table, and execute synchronously. Returns one DataTable per output parameter.
    const outputs = addPersistentDataFunction(document, definition, {
        name: "distribution_stats",
        outputTables: { out_stats: "distribution_stats_results" },
        inputs: {
            columns: [{ paramName: "in_values", table: sourceTable, columns: valueColumns }],
        },
        replaceExisting: true, // the inputs come from this run's arguments
    });

    // Show the output on the mod's own page, rebuilt on every run.
    const page = addOrFindPage(document, "Distribution stats");
    clearPageVisuals(page);
    const scatter = page.Visuals.AddNew(ScatterPlot);
    scatter.Title = "Distribution stats";
    scatter.Data.DataTableReference = outputs["out_stats"];
    scatter.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
    scatter.AutoConfigure();
}

RegisterEntryPoint(add_distribution_chart);
```
