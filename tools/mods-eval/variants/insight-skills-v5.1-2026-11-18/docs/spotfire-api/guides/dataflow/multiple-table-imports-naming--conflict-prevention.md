---
name: "dataflow/multiple-table-imports-naming--conflict-prevention"
title: "Multiple Table Imports: Naming & Conflict Prevention"
version: "1.0.0"
---

## Multiple Table Imports: Naming & Conflict Prevention

DataTable names must be unique within a document. When importing multiple tables:

```typescript
// ✅ GOOD — use unique, descriptive names
document.Data.Tables.Add("wafer_test_raw", testDataSource);
document.Data.Tables.Add("wafer_metadata", metadataSource);

// ❌ BAD — duplicate names cause errors or silent overwrites
document.Data.Tables.Add("Data", source1);
document.Data.Tables.Add("Data", source2);

// Pattern: check existence and generate unique suffix
let baseName = "imported_data";
let finalName = baseName;
let suffix = 1;
while (document.Data.Tables.Contains(finalName)) {
    finalName = `${baseName} (${suffix})`;
    suffix++;
}
document.Data.Tables.Add(finalName, dataSource);
```
