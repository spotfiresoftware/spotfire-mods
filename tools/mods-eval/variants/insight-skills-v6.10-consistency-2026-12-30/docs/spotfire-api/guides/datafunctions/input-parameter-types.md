---
name: "datafunctions/input-parameter-types"
title: "Input Parameter Types"
version: "1.0.0"
---

## Input Parameter Types

Data functions support different input parameter types:

### Table Input (DataRowReader)
```typescript
import { getImportContext } from "../../utils/services";

// From a data flow
const dataFlow = dfb.Build();
const flowConnection = dataFlow.Connect(getImportContext(document), DataSourcePromptMode.None);
invocationBuilder.AddInput("input_table", flowConnection.ExecuteQuery2());

// From a data table directly
const dataSource = new DataTableDataSource(dataTable);
const tableConnection = dataSource.Connect(getImportContext(document), DataSourcePromptMode.None);
invocationBuilder.AddInput("other_table", tableConnection.ExecuteQuery2());

// Dispose the readers and connections after the invocation ran:
// executeMultiInputDataFunction in utils/datafunction.ts does this for you.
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
