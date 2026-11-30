---
name: "datafunctions/addpersistentdatafunction-helper-shape"
title: "`addPersistentDataFunction` helper shape"
version: "1.0.0"
---

## `addPersistentDataFunction` helper shape

The utility lives in `src/utils/datafunction.ts` and accepts the same scalar categories as `executeMultiInputDataFunction`, plus dedicated `tables` and `columns` categories for data-bound inputs:

```typescript
addPersistentDataFunction(document, definition, {
    name: "df_on_document",                 // data function name shown in the UI
    outputTables: {                         // one entry per table output parameter
        out_main:   "main_results",
        out_extras: "extra_results",
    },
    inputs: {
        tables:   [{ paramName: "in_df",     table: someTable }],
        columns:  [{ paramName: "in_values", table: someTable, columns: [colA, colB] }],
        strings:  [{ paramName: "in_target_column", value: "Revenue" }],
        integers: [{ paramName: "max_iter",  value: 100 }],
        reals:    [{ paramName: "threshold", value: 0.85 }],
        booleans: [{ paramName: "normalize", value: true }],
    },
    // replaceExisting: true,  // optional — defaults to reusing existing output tables
}); // -> Record<paramName, Spotfire.Dxp.Data.DataTable>
```
