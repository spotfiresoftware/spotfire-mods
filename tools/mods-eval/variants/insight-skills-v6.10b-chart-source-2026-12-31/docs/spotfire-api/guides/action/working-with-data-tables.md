---
name: "action/working-with-data-tables"
title: "Working with Data Tables"
version: "1.0.0"
---

## Working with Data Tables

Look up tables and columns by name through the `utils/tables.ts` helpers — they wrap the `OutParam.create(...)` + `TryGetValue` pattern. For a name that comes from the user (a parameter), use `tryGetTableByName` / `tryGetColumnByName` and return `{ error }` that lists what exists (`availableNames`). The throwing `getTableByName` / `getColumnByName` are for names the mod owns, where a miss is a bug.

```typescript
import { availableNames, tryGetTableByName } from "../../utils/tables";

function my_action({ document, dataTable, tableName }: My_actionParameters) {
    // If a DataTable parameter is defined in the manifest, it's passed directly
    console.log(`Table: ${dataTable.Name}`);
    console.log(`Row count: ${dataTable.RowCount}`);
    console.log(`Columns: ${dataTable.Columns.Count}`);

    // List column names
    for (const column of dataTable.Columns) {
        console.log(`  - ${column.Name} (${column.DataType.Name})`);
    }

    // A name from the user: a miss is a result the caller can fix.
    const otherTable = tryGetTableByName(document, tableName);
    if (otherTable == null) {
        return { error: `There is no table '${tableName}'. The tables: ${availableNames(document.Data.Tables)}.` };
    }

    // A table the mod builds: absent means "not built yet".
    const summary = tryGetTableByName(document, SUMMARY_TABLE_NAME);
    if (summary == null) {
        console.log("[my_action] Summary table not built yet — skipping.");
    }
}

RegisterEntryPoint(my_action);
```
