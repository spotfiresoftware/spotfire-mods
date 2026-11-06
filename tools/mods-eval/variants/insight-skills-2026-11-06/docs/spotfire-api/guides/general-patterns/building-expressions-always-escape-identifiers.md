---
name: "general-patterns/building-expressions-always-escape-identifiers"
title: "Building Expressions: Always Escape Identifiers"
version: "1.0.0"
---

## Building Expressions: Always Escape Identifiers

When emitting Spotfire expressions, **never wrap a column or table name in `[...]` manually**. Names may contain `]`, spaces, or other special characters that require proper escaping (each `]` doubled). Use the API helpers, which delegate to `ExpressionUtilities.EscapeIdentifier`:

| You have… | Use this |
| --- | --- |
| A `DataColumn` object | `column.NameEscapedForExpression` |
| A `DataTable` object | `table.NameEscapedForExpression` |
| Only a `string` name | `Spotfire.Dxp.Data.Expressions.ExpressionUtilities.EscapeIdentifier(name)` |

Each helper escapes one identifier. To produce a qualified `[Table].[Column]` reference, concatenate the two escaped parts with a `.` — `NameEscapedForExpression` is **not** self-qualifying.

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
> Lint rule `E012` flags any `[${...NameEscapedForExpression}]` shape inside a template literal.

```typescript
// Preferred — DataColumn / DataTable in scope.
chart.XAxis.Expression = timeCol.NameEscapedForExpression as unknown as string;
const qualified = `${table.NameEscapedForExpression}.${timeCol.NameEscapedForExpression}`;  // [Orders].[OrderDate]

// String parameter only (e.g., dynamically resolved column name).
const { ExpressionUtilities } = Spotfire.Dxp.Data.Expressions;
chart.YAxis.Expression = ExpressionUtilities.EscapeIdentifier(valueColumn) as unknown as string;

// Unsafe — silently breaks for names with `]` / special characters.
// chart.YAxis.Expression = `[${valueColumn}]`;
```

See `dynamic-resolution.md` for examples in the dynamic-column-resolution flow.
