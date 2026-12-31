---
name: "general-patterns/data-type-conversions"
title: "Data Type Conversions"
version: "2.0.0"
---

## Data Type Conversions

Common type conversions when working with the API.

JavaScript strings, numbers and booleans pass straight to API members that take .NET values (the API types those
parameters as `JsType<System.String> | System.String` and so on); don't annotate JavaScript values with .NET types
such as `System.Int32`, which don't compile. Where a member takes an untyped .NET `Object` (a data writer's
`WriteValue`, for one), a number arrives as the narrowest type that holds it (3 as `Int32`, 1.5 as `Single`), which a
`Double` column rejects. To write rows the script computed into a table, use `writeTable` (`utils/tables.ts`).

```typescript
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
