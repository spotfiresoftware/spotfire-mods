# Spotfire expression language for action-mod agents

**Live-verified 2026-11-09** against the open fixture with `@spotfire/mods-api` 2.8:
`Sales` (1,200 rows; `Region`, `Product`, `OrderDate`, `Quantity`, `Sales`, `Cost`) and
`Targets` (four regional rows; no Central row). `run_verification` rolled back every probe.
Expressions are case-insensitive in the parser, but preserve the spelling shown by the catalog.

## Check the catalog first

Functions are source-specific. Ask the MCP server for the table you will use:

```text
mcp__spotfire__list_available_functions
  { "TableName": "Sales", "NameFilter": "SN" }
mcp__spotfire__describe_functions
  { "TableName": "Sales", "Names": ["SN", "Year", "DateDiff"] }
```

`list_available_functions` requires `TableName`; optional `NameFilter`, `SectionFilter`, and
`CategoryFilter` narrow names. `describe_functions` requires `TableName` and a `Names` array.
Live results: `SN`, `Year`, `DateDiff`, `$esc`, `$map` were present; `IsNull` and `Coalesce`
returned “No functions found matching the filters.” These tools list/describe functions; they
do not replace a table-specific validity probe.

**Verified:** `list_available_functions` returned no `IsNull` or `Coalesce`, and `describe_functions` returned the live descriptions for `SN`, `Year`, `DateDiff`, `$esc`, and `$map`.

## Nulls and conditional logic

### Use

```text
SN([Target], 0)
If([Target] Is Null, 0, [Target])
If([Target] Is Not Null, 1, 0)
If([Sales] > 400, If([Sales] > 800, "high", "mid"), "low")
Case [Region] when "West" then "W" else "Other" end
Case when [Sales] < 500 then "1. Under 500"
     when [Sales] < 2000 then "2. 500-1,999"
     else "3. 2,000+" end
If([Region] in ("West", "East"), 1, 0)
```

Do **not** use `IsNull`, `Coalesce`, `IFNULL`, or `NVL`. They were invalid on `Sales`, each
throwing `Could not find method '<name>' on line 1, column 1.` Use `SN(value, fallback)` or
`If(value Is Null, fallback, value)`. `in (...)`, string comparisons, nested `If`, simple
`Case`, and searched `Case when` all parsed successfully. Prefix band labels with numbers for
stable lexical order; do not rely on locale-specific labels.

**Verified:** `SN([Target],0)`, `If([Target] Is Null,0,[Target])`, and `Is Not Null` were valid;
`Case` returned `2. 500-1,999` and `in` returned 0 for a nonmatching South row. The null
fallback value itself was not observed: the `Targets` table has no Central row, rather than a
materialized Central null.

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

## Binning and banding

### Use

```text
Case when [Sales] < 500 then "1. Under 500"
     when [Sales] < 2000 then "2. 500-1,999"
     else "3. 2,000+" end
BinByEvenIntervals([Sales], 3)
BinBySpecificLimits([Sales], 1000, 2000, 3000)
BinByDateTime([OrderDate], "Year.Month", 1)
```

`BinByEvenIntervals` divides the value range into equal-width intervals. Specific limits are
the break points. `BinByDateTime` takes a hierarchy string and pruning level; examples include
`"Year"`, `"Year.Quarter"`, and `"Year.Month"`. The catalog also has `BinByEvenDistribution`;
do not assume “even” names mean the same binning strategy—ask `describe_functions` for the
source table.

**Verified:** all three bin functions were valid; sampled outputs included `x < 6376.87`,
`1000.00 < x ≤ 2000.00`, and `2025.Sep`.

## Axis expressions

### Use

```typescript
bar.XAxis.Expression = "<[Region]>";                         // categorical
bar.XAxis.Expression = "<[Region] NEST [Product]>";          // nested categorical
bar.YAxis.Expression = "Sum([Sales])";                       // continuous
bar.YAxis.Expression = "Sum([Sales]) As [Sales Total], Avg([Sales]) As [Sales Average]";
line.XAxis.Expression = "[OrderDate]";                       // continuous
line.YAxis.Expression = "Sum([Sales]) OVER (AllPrevious([Axis.X]))";
```

Use `<...>` for categorical/grouping slots (BarChart X, color, trellis); use bare `[Column]`
for continuous columns and aggregate value axes. Do not put `<...>` around a continuous
measure. `As [Display name]` labels a measure; multiple measures are comma-separated.
Column names with spaces are `[Order Date]`; a literal `]` is doubled: a column named `A]B`
is `[A]]B]`.

`$esc` and `$map` are **real Spotfire property functions**, not TypeScript helpers:
`$esc(${property})` brackets a property value and doubles `]`; `$map("[${PropertyName}]",
" NEST")` maps a list-valued property into one expression. Their catalog signatures were
verified on `Sales`. For a column name known in TypeScript, prefer an API escape helper or
`name.replaceAll("]", "]]" )` before wrapping it; never concatenate unescaped names.

**Verified:** a live BarChart accepted `<[Region]>`, `<[Region] NEST [Product]>`,
`Sum([Sales])`, both `As` measures, `[Order Date]`, and `[A]]B]`; a LineChart accepted the
continuous date and axis windows above.

## Document properties

### Use

```text
[Sales] * (1 + DocumentProperty("Growth"))
[Sales] * (1 + ${Growth})
```

`DocumentProperty("Growth")` is an expression function. `${Growth}` is bare property
substitution resolved while the expression is parsed. In a TypeScript template literal,
prefer `DocumentProperty("Growth")` or escape the dollar (`\${Growth}`); never write
`${DocumentProperty("Growth")}`.

Register a typed property before using it, then set the live value when this run owns it:

```typescript
import { DataProperty, DataPropertyClass, DataType } from "spotfire/dxp/data";

const p = OutParam.create(DataProperty);
if (!document.Data.Properties.TryGetProperty(DataPropertyClass.Document, "Growth", p.out)) {
    const created = OutParam.create(DataProperty);
    created.value = DataProperty.CreateCustomPrototype(
        "Growth", DataType.Real, DataProperty.DefaultAttributes,
    );
    document.Data.Properties.AddProperty(DataPropertyClass.Document, created);
}
document.Properties.Set("Growth", 0.10);
const c = table.Columns.AddCalculatedColumn("Adjusted", 
    '[Sales] * (1 + DocumentProperty("Growth"))');
```

**Verified:** after setting `Growth` to `0.10`, then `0.20`, the same calculated column
recomputed (sample `1560.45 → 1716.50 → 1872.54`); its `IsValid` stayed true. Unregistered
`DocumentProperty("Growth")` failed with `The document property 'Growth' does not exist.`;
`${Growth}` failed with `Growth is undefined in ${Growth}`.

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
`run_verification` rolled back the probe transaction.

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