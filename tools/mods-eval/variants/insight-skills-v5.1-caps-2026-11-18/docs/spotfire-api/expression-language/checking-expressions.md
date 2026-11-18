# Checking an expression

## Rules

- The Spotfire MCP server's function catalog tools (they list and describe the expression functions available for a
  table) say which functions exist for the table you will use.
- In a script, add the calculated column and read `IsValid`; an invalid expression doesn't fail the build.
- Error messages and their fixes: the table at the end.

## Check the catalog first

Functions are source-specific. Ask the MCP server's function catalog tools, with the table you will use: one lists
the functions (optionally filtered by name, section or category), the other describes the ones you name. Find them
among the server's tools by that description; their names and arguments change between Spotfire versions.

Live results: `SN`, `Year`, `DateDiff`, `$esc`, `$map` were present; `IsNull` and `Coalesce` returned no function.
The catalog checks names and signatures; it does not replace a table-specific validity probe (below).
## Preflight a calculated column

### Use

```typescript
import { CalculatedColumn } from "spotfire/dxp/data";

const column = table.Columns.AddCalculatedColumn(name, expression);
const valid = column.IsValid;
const stored = column.As(CalculatedColumn).Expression;
if (!valid) {
    table.Columns.Remove(column);
    return { error: `Invalid expression: ${expression}` };
}
table.Columns.Remove(column); // validation-only probe
```

The API declaration is exact: `AddCalculatedColumn(name, expression): DataColumn`,
`DataColumn.IsValid`, `DataColumn.As(CalculatedColumn)`, and `CalculatedColumn.Expression`.
A failed add can throw instead of returning an invalid column, so wrap it in `try/catch` and
report the exception. There is no separate expression-validation MCP tool; the catalog tools
check names/signatures, while this add/read/remove probe checks parsing against the actual table.

**Verified:** the probe returned `IsValid: true` for the examples above and `false` plus the
parser messages for all four nonexistent null functions and the invalid `Intersect(...Year...)`.
The verify tool (see `AGENTS.md`) rolled back the probe transaction.

## Common errors

| Message (live) | Cause / fix |
|---|---|
| `Could not find method 'IsNull'...` | Use `SN` or `Is Null`. |
| `Could not find method 'Coalesce'...` | Use `SN`. |
| `The document property 'Growth' does not exist.` | Register the property first. |
| `Growth is undefined in ${Growth}` | Property substitution is missing; use the bare registered name. |
| `Could not find method 'Year'` in `Intersect` | Materialize `YearKey`, or filter inside `Sum(If(...))`. |
| `Column 'Targets.Target' refers to a non existing table.` | Cross-table references require a valid relation/table context. |
| `Continuous expression not allowed.` | Remove `<...>` from a continuous axis; add it to categorical axes. |

## Verification boundary

Verified live: null-function failures and `SN`/`If`; conditional forms and `in`; all listed
date functions; calculated and axis `OVER`; all listed bins; categorical/continuous axes,
NEST, measures, aliases, escaped names, `$esc`/`$map` catalog signatures; property
recalculation; and the `IsValid` preflight API. Not directly verified here: a Central null
value in `Targets` (the row is absent), a rendered visual's final labels/ordering, or every
source-specific function on an in-database table. Re-run the catalog and preflight for the
actual table/source before generating an expression.
