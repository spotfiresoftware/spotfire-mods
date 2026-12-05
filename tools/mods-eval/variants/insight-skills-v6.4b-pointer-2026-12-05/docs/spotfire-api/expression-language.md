# Spotfire expression language for action-mod agents

**Live-verified 2026-11-09** against the open fixture with `@spotfire/mods-api` 2.8:
`Sales` (1,200 rows; `Region`, `Product`, `OrderDate`, `Quantity`, `Sales`, `Cost`) and
`Targets` (four regional rows; no Central row). `run_verification` rolled back every probe.
Expressions are case-insensitive in the parser, but preserve the spelling shown by the catalog.

Read only the topic you need. Every example was checked on Spotfire against the fixture.

## Rules

- Only functions that exist: there is no `IsNull`, `Coalesce`, `IFNULL` or `NVL`; use `SN(value, fallback)` or
  `If([x] Is Null, fallback, [x])`. Check a function with Spotfire's tools that list and describe the functions available
  for a table (currently `list_available_functions` and `describe_functions`).
- Check an expression before you rely on it: add the calculated column in a script and read `IsValid`.
- Years: `Sum(If(Year([Date]) = 2026, [Amount]))`; `OVER (Intersect([Group], Year([Date])))` is invalid.
- Axes: categorical `<[Column]>`, continuous `[Column]` or an aggregation; several measures need
  `<[Axis.Default.Names]>` on the category or color axis.
- A value the user changes: `DocumentProperty("Name")` or `${Name}`, registered first.

## Topics

| Topic | File |
| --- | --- |
| nulls, `If`, `Case`, `in` | [expression-language/nulls-and-conditions.md](expression-language/nulls-and-conditions.md) |
| dates: `Year`, `Month`, `DateDiff`, `DateAdd` | [expression-language/dates.md](expression-language/dates.md) |
| aggregation and `OVER` | [expression-language/aggregation-over.md](expression-language/aggregation-over.md) |
| binning and bands | [expression-language/binning.md](expression-language/binning.md) |
| axis expressions, escaping names | [expression-language/axis-expressions.md](expression-language/axis-expressions.md) |
| document properties in expressions | [expression-language/document-properties-in-expressions.md](expression-language/document-properties-in-expressions.md) |
| checking an expression: function catalog, `IsValid`, common errors | [expression-language/checking-expressions.md](expression-language/checking-expressions.md) |
