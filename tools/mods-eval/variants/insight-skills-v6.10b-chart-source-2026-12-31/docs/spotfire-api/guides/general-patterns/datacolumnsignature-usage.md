---
name: "general-patterns/datacolumnsignature-usage"
title: "DataColumnSignature Usage"
version: "1.0.0"
---

## DataColumnSignature Usage

Create column signatures for transformations.

```typescript
const { DataColumnSignature, DataType } = Spotfire.Dxp.Data;
const { List } = System.Collections.Generic;

// Create a single column signature
const columnSig = new DataColumnSignature("Revenue", DataType.Real);

// Create a list of column signatures
const columns = new List(DataColumnSignature);
columns.Add(new DataColumnSignature("ID", DataType.String));
columns.Add(new DataColumnSignature("Value", DataType.Real));
columns.Add(new DataColumnSignature("Date", DataType.DateTime));
```
