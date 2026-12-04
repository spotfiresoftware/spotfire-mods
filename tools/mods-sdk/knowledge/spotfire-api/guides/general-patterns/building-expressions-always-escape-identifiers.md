---
name: "general-patterns/building-expressions-always-escape-identifiers"
title: "Building Expressions: Always Escape Identifiers"
version: "1.0.0"
---

## Building Expressions: Always Escape Identifiers

When emitting Spotfire expressions, **never wrap a column or table name in `[...]` manually**. Names may contain `]`, spaces, or other special characters; the expression grammar requires each `]` inside a name to be doubled (`]]`). A hand-rolled `` `[${name}]` `` silently produces an invalid expression when the name contains those characters. Use the API helpers, which delegate to `ExpressionUtilities.EscapeIdentifier`:

| You have… | Use this | Returns |
| --- | --- | --- |
| A `DataColumn` object | `column.NameEscapedForExpression` | escaped column identifier (e.g., `[Sales]`) |
| A `DataTable` object | `table.NameEscapedForExpression` | escaped table identifier (e.g., `[Orders]`) |
| Only a `string` name (e.g., a column parameter) | `Spotfire.Dxp.Data.Expressions.ExpressionUtilities.EscapeIdentifier(name)` | escaped identifier |

- **Each helper escapes one identifier.** To produce a qualified `[Table].[Column]` reference, concatenate the two escaped parts with a `.` — `NameEscapedForExpression` is **not** self-qualifying.
- **Prefer the `DataColumn`.** When the column can be cheaply looked up (`table.Columns.Item.get(name)` / `TryGetValue`), do that and use `NameEscapedForExpression`.
- **Escape a string once.** When a string parameter is embedded into several expressions, escape it once into a local and reuse the escaped form.

> **Never wrap `NameEscapedForExpression` in additional `[...]` brackets.** It already returns a bracket-escaped identifier (e.g., `[summary_fits]`). Wrapping it produces `[[summary_fits]]`, which Spotfire rejects at runtime — most visibly inside a relation expression with `The relation with expression "[[a]].[k] = [[b]].[k]" could not be created. A relation expression should only contain references to two tables.` The trap shows up in mixed expressions that combine a `DataColumn` / `DataTable` reference with a raw string join key, because only the raw string needs manual `[...]` wrapping:
>
> ```typescript
> // CORRECT — NameEscapedForExpression bare, raw string key in brackets.
> `${table.NameEscapedForExpression}.[${joinKey}] = ${otherTable.NameEscapedForExpression}.[${joinKey}]`
>
> // WRONG — double brackets on the table name.
> `[${table.NameEscapedForExpression}].[${joinKey}] = [${otherTable.NameEscapedForExpression}].[${joinKey}]`
> ```
>

```typescript
const { ExpressionUtilities } = Spotfire.Dxp.Data.Expressions;

// Preferred — DataColumn / DataTable in scope.
chart.XAxis.Expression = timeCol.NameEscapedForExpression as unknown as string;
const qualified = `${table.NameEscapedForExpression}.${timeCol.NameEscapedForExpression}`;  // [Orders].[OrderDate]

// In a calculated column — reuse the escaped form.
const rateExpr = `${rateCol.NameEscapedForExpression}`;                       // [oil_rate]
dfb.AddTransformation(new AddCalculatedColumnTransformation(
    "Rate_Normalized",
    `${rateExpr} / Max(${rateExpr})`,
));

// String parameter only (e.g., a column parameter) — escape at the use site.
chart.YAxis.Expression = ExpressionUtilities.EscapeIdentifier(valueColumn) as unknown as string;

// Unsafe — silently breaks for names with `]` / special characters.
// chart.YAxis.Expression = `[${valueColumn}]`;
```

Scripts get these column names as parameters; see [roles, not names](../../../design-patterns/roles-not-names.md).