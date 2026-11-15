---
name: "datafunctions/input-parameter-types"
title: "Input Parameter Types"
version: "1.0.0"
---

## Input Parameter Types

Data functions support different input parameter types:

### Table Input (DataRowReader)
```typescript
// From a data flow
const dataFlow = dfb.Build();
const conn = dataFlow.Connect(context.ImportContext, DataSourcePromptMode.None);
const reader = conn.ExecuteQuery2();
invocationBuilder.AddInput("input_table", reader);

// From a data table directly
const dataSource = new DataTableDataSource(dataTable);
const conn = dataSource.Connect(context.ImportContext, DataSourcePromptMode.None);
const reader = conn.ExecuteQuery2();
invocationBuilder.AddInput("input_table", reader);
```

### Scalar Inputs (DataValue)
```typescript
const { DataValue } = Spotfire.Dxp.Data;

// String value
invocationBuilder.AddInput(
    System.String, 
    "column_name", 
    DataValue.Create(System.String, "Revenue")
);

// Integer value
invocationBuilder.AddInput(
    System.Int32, 
    "max_iterations", 
    DataValue.Create(System.Int32, 100)
);

// Double value
invocationBuilder.AddInput(
    System.Double, 
    "threshold", 
    DataValue.Create(System.Double, 0.95)
);

// Boolean value
invocationBuilder.AddInput(
    System.Boolean, 
    "normalize", 
    DataValue.Create(System.Boolean, true)
);
```
