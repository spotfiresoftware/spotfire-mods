---
name: "insight-agents/dynamic-resolution/enumerating-available-tables-and-columns"
title: "Enumerating Available Tables and Columns"
version: "1.0.0"
---

> **Only for an insight agent script, built when the user asks for one.** Skills, read-only scripts and action scripts take the tables and columns as parameters instead; see [roles, not names](../../../../design-patterns/roles-not-names.md).

## Enumerating Available Tables and Columns

Build a structured summary of all tables and their columns for LLM context.

> **Cap columns per table.** Production tables routinely carry 100+ columns. Iterating every one of them is doubly expensive: (a) each `col.Name` / `col.DataType.Name` access on a .NET-backed `Column` object marshals back to the UI thread (a 147-column table costs ~294 UI hops inside the front-load block), and (b) the resulting `tableSchemas` payload bloats the column-resolution LLM prompt (~40 chars per column entry → ~6 KB per 150-column table, which is roughly half the prompt budget gone before the system message is even appended). Default the helper to `maxColumnsPerTable = 60` — enough for the LLM to identify the semantic roles it was asked to find; if a target column lies past the cap, the resolver returns `< 0.7` confidence and the role-keyed error message (see [Error messages name the role](../../general-patterns/error-messages-name-the-role.md)) tells the user which role could not be identified rather than silently mis-resolving.

```typescript
interface TableSchema {
    tableName: string;
    rowCount: number;
    columns: { name: string; dataType: string }[];
}

function getDocumentTableSchemas(
    document: Spotfire.Dxp.Application.Document,
    maxColumnsPerTable: number = 60,
): TableSchema[] {
    const schemas: TableSchema[] = [];

    for (const table of document.Data.Tables) {
        const cols: { name: string; dataType: string }[] = [];
        let collected = 0;
        for (const col of table.Columns) {
            if (collected >= maxColumnsPerTable) break;
            cols.push({
                name: col.Name as string,
                dataType: col.DataType.Name as string,
            });
            collected++;
        }
        schemas.push({
            tableName: table.Name as string,
            rowCount: table.RowCount as number,
            columns: cols,
        });
    }

    return schemas;
}
```

Use the default cap for every insight agent; only raise it when the BRD explicitly calls for resolving a column buried past the 60-column mark (rare). Do **not** drop the cap entirely "to be safe" — the V8 marshal cost is real and grows linearly with the column count, and it freezes the UI.
