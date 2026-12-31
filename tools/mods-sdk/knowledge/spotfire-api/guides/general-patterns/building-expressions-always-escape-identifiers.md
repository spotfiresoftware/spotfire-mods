---
name: "general-patterns/building-expressions-always-escape-identifiers"
title: "Building Expressions: Always Escape Identifiers"
version: "2.0.0"
---

## Building Expressions: Always Escape Identifiers

When a script builds a Spotfire expression, **never wrap a column or table name in `[...]` by hand**. Names may
contain `]`, spaces or other characters; the expression grammar needs each `]` inside a name doubled (`]]`). A
hand-written `` `[${name}]` `` gives an invalid expression for such a name, at run time, not at build.

| You have… | Use this | Returns |
| --- | --- | --- |
| A `DataColumn` | `column.NameEscapedForExpression` | escaped column reference, e.g. `[Sales]` |
| A `DataTable` | `table.NameEscapedForExpression` | escaped table reference, e.g. `[Orders]` |
| Only a name (e.g. a column parameter) | `columnRef(name)` from `utils/axes.ts` | escaped reference |

- **Each escapes one identifier.** A qualified `[Table].[Column]` is two escaped parts joined with a `.`.
- **Never wrap an escaped name in more brackets.** `NameEscapedForExpression` and `columnRef` already include them;
  `[${table.NameEscapedForExpression}]` gives `[[Orders]]`, which Spotfire rejects. In a relation expression the
  error reads `The relation with expression "[[a]].[k] = [[b]].[k]" could not be created. A relation expression should
  only contain references to two tables.`
- **Escape once, reuse.** When a name goes into several expressions, keep the escaped form in a local.

```typescript
import { columnRef } from "../../utils/axes";

const { AddCalculatedColumnTransformation } = Spotfire.Dxp.Data.Transformations;

// A DataColumn or DataTable in scope.
chart.XAxis.Expression = timeCol.NameEscapedForExpression as unknown as string;
const qualified = `${table.NameEscapedForExpression}.${timeCol.NameEscapedForExpression}`; // [Orders].[OrderDate]

// Only names (script parameters): a relation on a key column the user named.
const key = columnRef(joinKey);
const relation = `${table.NameEscapedForExpression}.${key} = ${otherTable.NameEscapedForExpression}.${key}`;

// A calculated column: escape once, use twice.
const rate = columnRef(rateColumn);
dfb.AddTransformation(new AddCalculatedColumnTransformation("Rate normalized", `${rate} / Max(${rate})`));

// Wrong: breaks for a name with `]`.
// chart.YAxis.Expression = `[${valueColumn}]`;
```

Scripts get these column names as parameters; see [roles, not names](../../../design-patterns/roles-not-names.md).
