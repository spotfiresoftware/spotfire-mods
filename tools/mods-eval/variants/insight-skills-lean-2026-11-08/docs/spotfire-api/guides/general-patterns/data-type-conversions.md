---
name: "general-patterns/data-type-conversions"
title: "Data Type Conversions"
version: "1.0.0"
---

## Data Type Conversions

Common type conversions when working with the API.

```typescript
// String to .NET String
const netString: System.String = "my string";

// JavaScript number to .NET numeric types
const netInt: System.Int32 = 42;
const netDouble: System.Double = 3.14;

// Parse GUID
const guid = System.Guid.Parse("12345678-1234-1234-1234-123456789abc");

// Create DataValue for data function inputs
const { DataValue } = Spotfire.Dxp.Data;
const stringValue = DataValue.Create(System.String, "my value");
const intValue = DataValue.Create(System.Int32, 42);

// Read from DataValue
const dataValue: Spotfire.Dxp.Data.DataValue = /* from cursor */;
if (dataValue.HasValidValue) {
    const value = dataValue.ValidValue;
}
```
