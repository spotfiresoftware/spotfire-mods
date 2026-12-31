---
name: "dataflow/inspecting-columns-at-different-stages"
title: "Inspecting Columns at Different Stages"
version: "1.0.0"
---

## Inspecting Columns at Different Stages

Utility function to inspect available columns at any stage of the data flow.

```typescript
import { getImportContext } from "../../utils/services";

const { List } = System.Collections.Generic;
const { DataSourcePromptMode, DataColumnSignature } = Spotfire.Dxp.Data;

function getDataSourceColumns(
    dataSource: Spotfire.Dxp.Data.DataSource,
    importContext: Spotfire.Dxp.Data.Import.ImportContext
): Spotfire.Dxp.Data.DataColumnSignature[] {

    const conn = dataSource.Connect(importContext, DataSourcePromptMode.None);
    const reader = conn.ExecuteQuery2();
    const columns: Spotfire.Dxp.Data.DataColumnSignature[] = [];
    try {
        for (const col of reader.Columns) {
            columns.push(new DataColumnSignature(col.Name, col.DataType));
        }
    } finally {
        reader.Dispose();
        conn.Dispose();
    }
    return columns;
}

// Example usage: inspect columns after building a data flow
const columns = getDataSourceColumns(dfb.Build(), getImportContext(document));
console.log("Available columns:", columns.map(c => `${c.Name} (${c.DataType.Name})`));
```
