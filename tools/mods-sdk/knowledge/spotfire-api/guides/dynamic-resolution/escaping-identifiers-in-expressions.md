---
name: "dynamic-resolution/escaping-identifiers-in-expressions"
title: "Escaping Identifiers in Expressions"
version: "1.0.0"
---

## Escaping Identifiers in Expressions

**Never wrap a column or table name in `[...]` manually.** Identifiers may contain `]`, spaces, or other special characters; the Spotfire grammar requires each `]` inside a name to be doubled (`]]`). Hand-rolled `` `[${name}]` `` silently produces invalid expressions when the name contains those characters.

Use the API's escape helpers — they call `ExpressionUtilities.EscapeIdentifier` for you. Each helper escapes one identifier; to qualify a column with its table, concatenate the two escaped parts with a `.`:

| You have… | Use this | Returns |
| --- | --- | --- |
| A `DataColumn` object | `column.NameEscapedForExpression` | escaped column identifier (e.g., `[Sales]`) |
| A `DataTable` object | `table.NameEscapedForExpression` | escaped table identifier (e.g., `[Orders]`) |
| Only a `string` name (e.g., a dynamically resolved parameter) | `ExpressionUtilities.EscapeIdentifier(name)` | escaped identifier |

Neither `DataColumn.NameEscapedForExpression` nor `DataTable.NameEscapedForExpression` is qualified on its own — join them explicitly when the data function or expression needs a `[Table].[Column]` reference.

```typescript
const { ExpressionUtilities } = Spotfire.Dxp.Data.Expressions;

// Preferred — DataColumn object in scope; qualify with the table where needed.
const rateExpr = `${rateCol.NameEscapedForExpression}`;                       // [oil_rate]
const qualifiedRateExpr = `${sourceTable.NameEscapedForExpression}.${rateCol.NameEscapedForExpression}`;  // [Production].[oil_rate]
dfb.AddTransformation(new AddCalculatedColumnTransformation(
    "Rate_Normalized",
    `${rateExpr} / Max(${rateExpr})`,
));

// String parameter only — escape at the use site.
const escapedTime = ExpressionUtilities.EscapeIdentifier(timeColumn);
chart.XAxis.Expression = escapedTime as unknown as string;

// Unsafe — breaks if `valueColumn` contains `]` or other special characters.
// chart.YAxis.Expression = `[${valueColumn}]`;
```

When a string parameter will be embedded into expressions repeatedly, escape it once into a local and reuse the escaped form. When a `DataColumn` can be cheaply resolved (`table.Columns.Item.get(name)` / `TryGetValue`), prefer that and use `NameEscapedForExpression`.
