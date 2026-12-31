---
name: spotfire-expressions
description: Use before writing any Spotfire expression - a calculated column, an axis, color or trellis expression, a where clause, a binning or banding rule, a year-over-year or running total, or anything that reads a document property. Lists the functions that exist, null handling, dates, OVER, binning and how to check an expression before using it.
---
<!-- Managed by @spotfire/mods-sdk 1.3.0: `npx mods-sdk coding-agent update` replaces this file. -->

# Spotfire expressions

Read the topic you need in `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/expression-language/` (the index is
`node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/expression-language.md`) before you write the expression. Every example in it
was checked in Spotfire.

Rules that agents broke:

- **Only functions that exist.** `IsNull`, `Coalesce`, `IFNULL` and `NVL` do not exist. Use
  `SN(value, fallback)`, `If([x] Is Null, ...)`, `[x] Is Not Null`.
- **Check a function before you rely on it:** Spotfire's tools that list and describe the functions available for a
  table (currently `list_available_functions` and `describe_functions`) give the functions and their signatures.
- **Check the expression before you ship it:** an invalid expression does not fail the build.
  `AddCalculatedColumn` throws on it, with the reason ("Could not find column ...", "Invalid type for method call
  ..."), and leaves the column in the table: uncaught, the script's transaction undoes it; caught, remove the column.
  `addOrUpdateCalculatedColumn` (`guides/utils/dataflow.ts`) does both and returns `{ error }`.
- **Years and periods:** filter inside the aggregation, `Sum(If(Year([Date]) = 2024, [Amount]))`,
  or materialise a key column first. `OVER (Intersect([Group], Year([Date])))` is invalid.
- **Axes:** categorical slots take `<[Column]>`, continuous ones a bare `[Column]` or an
  aggregation. `Continuous expression not allowed` means the brackets are wrong.
- **Categories from values** (`Case`, `If`, the `BinBy...` functions): labels sort as text, so
  give them an order (a prefix, or a custom sort order:
  `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/visualizations/categorical-sort-order--datacolumnpropertiessetcustomsortorder.md`).
- **A value the user changes:** a document property, read with `DocumentProperty("Name")` or
  `${Name}`; register it first. See the `spotfire-document-properties` skill.
- **Escape column names** you build into expressions: `]` doubles (`[A]]B]`). Use `columnRef(name)` from
  `utils/axes.ts`, or `NameEscapedForExpression` on a column or table.
