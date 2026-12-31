---
name: "dataflow/basic-dataflow-structure"
title: "Basic DataFlow Structure"
version: "2.0.0"
---

## Basic DataFlow Structure

The basic program structure for using the DataFlow API: create a data flow, execute it and read the results. In
practice, use `buildAndExecuteFlow` from [`utils/dataflow.ts`](../utils/dataflow.ts), which does the reading and
the cleanup.

```typescript
import { getImportContext } from "../../utils/services";

const { DataTableDataSource } = Spotfire.Dxp.Data.Import;
const { DataFlowBuilder, DataSourcePromptMode } = Spotfire.Dxp.Data;

/** A read-only script: it reads a snapshot of the analysis and returns its result. */
function count_by_id({ document, dataTable }: Count_by_idParameters) {
    const importContext = getImportContext(document);

    // Create a data flow starting from the table the user chose.
    const dfb = new DataFlowBuilder(new DataTableDataSource(dataTable), importContext);

    // Add transformations and chain them together (filtering, grouping, pivoting, etc.)
    // dfb.AddTransformation(someTransformation);

    const dataFlow = dfb.Build();
    const conn = dataFlow.Connect(importContext, DataSourcePromptMode.None);
    const reader = conn.ExecuteQuery2();
    try {
        // Map the reader's columns by name for easy access.
        const cols: { [key: string]: Spotfire.Dxp.Data.DataRowReaderColumn } = {};
        for (const col of reader.Columns) {
            cols[col.Name] = col;
        }

        const counts: { id: string; count: number }[] = [];
        while (reader.MoveNext()) {
            counts.push({
                id: cols["ID"].Cursor.CurrentDataValue.ValidValue as string,
                count: cols["Count"].Cursor.CurrentDataValue.ValidValue as number,
            });
        }
        return { counts };
    } finally {
        reader.Dispose();
        conn.Dispose();
    }
}

RegisterEntryPoint(count_by_id);
```
