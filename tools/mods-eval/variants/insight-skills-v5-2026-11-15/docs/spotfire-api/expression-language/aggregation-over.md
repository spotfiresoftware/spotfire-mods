# Aggregation and OVER

## Rules

- Calculated column: `Sum([Amount]) OVER ([Group])`; with a year, filter inside `Sum(If(...))` or materialise a key column.
- `OVER (Intersect([Group], Year([Date])))` is invalid: `Intersect` takes columns, not expressions.
- `AllPrevious([Axis.X])`, `Previous`, `Parent` are for visualization axis expressions.

## Aggregation and OVER

### Use

```text
Sum([Sales]) OVER ([Region])
Sum(If(Year([OrderDate]) = 2026, [Sales], 0)) OVER ([Region])
Sum([Sales]) OVER (Intersect([Region], [YearKey]))
```

`OVER ([Region])` is a calculated-column window. For a year grouping, either filter inside
`Sum(If(...))` (the reliable pattern) or materialize `YearKey = Year([OrderDate])` and use
`Intersect([Region], [YearKey])`. The requested
`Sum([Sales]) OVER (Intersect([Region], Year([OrderDate])))` is **invalid** in a calculated
column: `Could not find method 'Year'`; scalar expressions are not accepted directly in that
`Intersect` grouping. `Previous([OrderDate])` and `Parent([Region])` did parse as calculated
columns in this fixture, but their meaning depends on row hierarchy/order; prefer explicit
keys for reusable calculations.

Axis/window expressions are distinct from calculated-column windows:

```text
// LineChart YAxis.Expression
Sum([Sales]) OVER (AllPrevious([Axis.X]))
Sum([Sales]) OVER (Previous([Axis.X]))
Sum([Sales]) OVER (Parent([Axis.X]))
```

**Verified:** axis assignments for `AllPrevious`, `Previous`, and `Parent` were accepted on a
LineChart; calculated `Sum(If(Year(...)=2026,...)) OVER ([Region])` returned 2026 West
`337373.11`, South `372144.62`, East `508760.70`, North `397389.01`, Central `389808.20`.
The corresponding 2025 values were West `361430.26`, South `391040.29`, East `457750.82`,
North `392486.52`, Central `366451.07`.
