---
name: "general-patterns/collection-access-patterns"
title: "Collection Access Patterns"
version: "1.0.0"
---

## Collection Access Patterns

The Spotfire API uses `TryGetValue()` + `OutParam.create()` for safe collection lookups. Do **not** use `.Item()` — it is not callable in the TypeScript API.

### Understanding the OutParam Pattern

`OutParam` is the TypeScript workaround for .NET `out` parameters (reference types passed by reference). TypeScript doesn't natively support `out` parameters, so `OutParam` wraps the pattern:

```typescript
// OutParam.create(Type) creates a typed wrapper
// .out extracts the actual out-parameter reference for the .NET call
// After the call, access the value via .value (may be null if not found)
const tableOut = OutParam.create(Spotfire.Dxp.Data.DataTable);
if (!document.Data.Tables.TryGetValue(tableName, tableOut.out)) {
    return { error: `There is no table '${tableName}'.` };  // a name from the user: a result, not a throw
}
const table = tableOut.value!;  // ← Non-null assertion right after a successful TryGetValue
```

**Why not just use nullable return types?** The underlying .NET API uses `bool TryGetValue(key, out T value)` — the boolean return indicates success/failure, while the out parameter receives the value. OutParam bridges this to TypeScript.

### Getting a DataTable by name

```typescript
const { DataTable } = Spotfire.Dxp.Data;

const tableOut = OutParam.create(DataTable);
if (!document.Data.Tables.TryGetValue(SUMMARY_TABLE_NAME, tableOut.out)) {
    // A table the mod builds: absent means the script that builds it hasn't run yet.
    return { error: `Build the summary first: there is no table '${SUMMARY_TABLE_NAME}'.` };
}
const table = tableOut.value!;
```

### Getting a DataColumn by name

```typescript
const { DataColumn } = Spotfire.Dxp.Data;

const colOut = OutParam.create(DataColumn);
if (!dataTable.Columns.TryGetValue("site_number", colOut.out)) {
    throw new Error("Column 'site_number' not found.");
}
const col = colOut.value!;
```

### Checking existence without fetching

```typescript
// Tables
if (document.Data.Tables.Contains("wafer_metadata")) {
    // table exists
}

// Columns
if (dataTable.Columns.Contains("measurement_value")) {
    // column exists
}
```

### Iterating collections

```typescript
// Iterate all tables
for (const table of document.Data.Tables) {
    console.log(table.Name);
}

// Iterate all columns
for (const col of dataTable.Columns) {
    console.log(`${col.Name} (${col.DataType.Name})`);
}
```
