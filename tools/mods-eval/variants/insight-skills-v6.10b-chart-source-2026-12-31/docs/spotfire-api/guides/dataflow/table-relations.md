---
name: "dataflow/table-relations"
title: "Table Relations"
version: "1.0.0"
---

## Table Relations

Create relations between data tables. Relations use expression strings (not column objects).

```typescript
const { DataTable } = Spotfire.Dxp.Data;

// Relations.Add signature: (leftTable, rightTable, relationExpression: string)
// The expression must qualify each column with its table name:
//   [LeftTable].[LeftColumn] = [RightTable].[RightColumn]
// Unqualified "[col] = [col]" is invalid and will fail at runtime.

// Single-column relation (table names must match the DataTable.Name of each side)
document.Data.Relations.Add(mainTable, relatedTable,
    "[wafer_test_raw].[wafer_id] = [wafer_metadata].[wafer_id]");

// Multi-column relation (AND-joined)
document.Data.Relations.Add(mainTable, relatedTable,
    "[wafer_test_raw].[wafer_id] = [wafer_metadata].[wafer_id] AND [wafer_test_raw].[site_number] = [wafer_metadata].[site_number]");

// Finding existing relations (check before adding to avoid duplicates)
const existingRelation = document.Data.Relations.FindRelation(mainTable, relatedTable);
if (existingRelation != null) {
    console.log("Relation already exists — skipping.");
} else {
    document.Data.Relations.Add(mainTable, relatedTable,
        `${mainTable.NameEscapedForExpression}.[wafer_id] = ${relatedTable.NameEscapedForExpression}.[wafer_id]`);
}
```

⚠️ **Common mistake:** Do NOT use column objects or `DataRelationKeyType` — the API takes a string expression.
