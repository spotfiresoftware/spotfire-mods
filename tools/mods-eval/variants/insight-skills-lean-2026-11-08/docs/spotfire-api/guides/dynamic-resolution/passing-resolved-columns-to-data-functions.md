---
name: "dynamic-resolution/passing-resolved-columns-to-data-functions"
title: "Passing Resolved Columns to Data Functions"
version: "1.0.0"
---

## Passing Resolved Columns to Data Functions

When invoking data functions, pass column name mappings as scalar string parameters rather than hardcoding them inside the Python script.

```typescript
// Data function receives column names as string parameters
const inputParams = [
    { name: "in_df", value: dataFlowSource },
    { name: "in_time_column", value: assignments.timeColumn.columnName },
    { name: "in_value_column", value: assignments.productionRate.columnName },
    { name: "in_group_column", value: assignments.wellIdentifier.columnName },
];
```
