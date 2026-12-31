# Dates

## Rules

- `Year([Date])`, `Month`, `Quarter`, `DatePart`, `DateDiff("day", a, b)`, `DateAdd`, `Date(y, m, d)`, `Today()`.
- Filter a year inside an aggregation: `Sum(If(Year([Date]) = 2026, [Amount]))`.
- In a script, a date value is a .NET `System.DateTime` with `.Year`, `.Month`: see `guides/dataflow/reading-data-values.md`.

## Dates

### Use

```text
Year([OrderDate])
Month([OrderDate])
Quarter([OrderDate])
DatePart("year", [OrderDate])
DateDiff("day", Date(2025, 1, 1), [OrderDate])
DateAdd("month", 1, [OrderDate])
Date(2025, 1, 1)
Today()
If(Year([OrderDate]) = 2026, [Sales], 0)
```

`DateDiff(part, start, stop)` is a numeric difference; the two-argument form returns a
TimeSpan. `Month` and `Quarter` are numeric underneath but may display as `Sep` and `Q3` under
regional formatting. `Today()` is service-local time, not necessarily the user's time zone.

**Verified:** all expressions were valid. On the live run, `Today()` displayed `11/9/2026`,
`Date(2025,1,1)` displayed `1/1/2025`, and `DateDiff("day",Date(2025,1,1),[OrderDate])`
returned `246.00` for a sampled 2025 row.
