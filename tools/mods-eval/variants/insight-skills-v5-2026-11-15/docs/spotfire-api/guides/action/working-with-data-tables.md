---
name: "action/working-with-data-tables"
title: "Working with Data Tables"
version: "1.0.0"
---

## Working with Data Tables

Access and manipulate data tables in the recommendation phase. Look up tables/columns by name through the `utils/tables.ts` helpers (`getTableByName`, `getColumnByName`, plus `tryGet*` non-throwing variants) — they wrap the `OutParam.create(...)` + `TryGetValue` pattern and produce a useful error listing available names.

```typescript
import { getTableByName, tryGetTableByName } from "../../utils/tables";

function my_action({ document, application, resources, dataTable, tableName }: My_actionParameters) {
    // If a DataTable parameter is defined in the manifest, it's passed directly
    console.log(`Table: ${dataTable.Name}`);
    console.log(`Row count: ${dataTable.RowCount}`);
    console.log(`Columns: ${dataTable.Columns.Count}`);

    // List column names
    for (const column of dataTable.Columns) {
        console.log(`  - ${column.Name} (${column.DataType.Name})`);
    }

    // Throwing lookup (preferred when the table MUST be present).
    const otherTable = getTableByName(document, tableName);

    // Non-throwing variant when absence is recoverable.
    const maybeOther = tryGetTableByName(document, "optional_supporting_table");
    if (maybeOther == null) {
        console.log("[my_action] Optional supporting table missing — skipping enrichment.");
    }
}

RegisterEntryPoint(my_action);
```
