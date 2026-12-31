---
name: "dataflow/reading-data-values"
title: "Reading data values in a script: cursors, dates, types, two tables"
version: "1.0.0"
---

## Rules

- Read values with a **typed cursor** and its `CurrentValue`: `CreateNumeric` (number), `CreateFormatted` (text),
  `CreateTime` (dates: a .NET `System.DateTime`). The generic `DataValueCursor.Create(col)` has **no `CurrentValue`**:
  use `cursor.CurrentDataValue.ValidValue`.
- Check `cursor.IsCurrentValueValid` before using a value: false for an empty value.
- A date is a .NET `System.DateTime`, not a JS `Date`: `.Year`, `.Month` (1–12), `.Day`. There is no `getFullYear()`.
- Read several columns in one pass: `table.GetRows(rows, cursorA, cursorB, ...)`.
- Rows: all `new IndexSet(table.RowCount, true)`; filtered `document.ActiveFilteringSelectionReference`; marked
  `document.ActiveMarkingSelectionReference`.
- Column types: `col.Properties.DataType === DataType.Date`; `DataType.IsNumeric`, `DataType.IsTime`. There is no
  `IsDate`, `IsDateTime` or `IsDateOrDateTime`.

Every snippet below was run on Spotfire; the figures are the Sales fixture's.

## Totals by group and year

```typescript
import { DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

/**
 * Sales per region in one year. The column names are the script's parameters; the script checked
 * that they exist (`Contains`) and returned { error } otherwise, so the lookups can't miss.
 */
function salesByRegion(
    table: DataTable,
    columns: { region: string; sales: string; date: string },
    year: number
): Record<string, number> {
    const region = DataValueCursor.CreateFormatted(table.Columns.Item.get(columns.region)!);
    const sales = DataValueCursor.CreateNumeric(table.Columns.Item.get(columns.sales)!);
    const date = DataValueCursor.CreateTime(table.Columns.Item.get(columns.date)!);
    const totals: Record<string, number> = {};
    for (const _row of table.GetRows(new IndexSet(table.RowCount, true), region, sales, date)) {
        if (!sales.IsCurrentValueValid || !date.IsCurrentValueValid) {
            continue; // an empty value
        }
        if (date.CurrentValue.Year === year) {
            totals[region.CurrentValue] = (totals[region.CurrentValue] ?? 0) + sales.CurrentValue;
        }
    }
    return totals;
}
```

Verified: 2026 West 337373.11, East 508760.70; 2025 East 457750.82. Round only what you return
(`Math.round(x * 100) / 100`), never the running sums.

## The cursors

| Create | Value | Type |
| --- | --- | --- |
| `DataValueCursor.CreateNumeric(col)` | `cursor.CurrentValue` | `number` (Integer, Real, Currency, ...) |
| `DataValueCursor.CreateFormatted(col)` | `cursor.CurrentValue` | `string`, as Spotfire formats it |
| `DataValueCursor.CreateTime(col)` | `cursor.CurrentValue` | `System.DateTime`: `.Year`, `.Month`, `.Day`, `.Date` |
| `DataValueCursor.Create(col)` | `cursor.CurrentDataValue.ValidValue` | `unknown`: cast, e.g. `as number`, `as System.DateTime` |

All have `IsCurrentValueValid`. With the generic cursor, `cursor.CurrentDataValue.HasValidValue` says the same.
`String(dateTime)` gives `[object Object]`: use `dateTime.ToString()`, or build the text from `.Year` and `.Month`.

## By month

```typescript
const months = new Array<number>(12).fill(0); // January = 0
for (const _row of table.GetRows(new IndexSet(table.RowCount, true), sales, date)) {
    if (sales.IsCurrentValueValid && date.IsCurrentValueValid && date.CurrentValue.Year === year) {
        months[date.CurrentValue.Month - 1] += sales.CurrentValue;
    }
}
```

## Two tables: a value per key from another table

Read the small table into a `Map` first, then look each key up while reading the large one. A key the small table
doesn't have is `undefined` in the map: report it as such, don't treat it as 0.

```typescript
/** `key` and `value` are column names the script checked with `Contains`. */
function valuesByKey(table: DataTable, key: string, value: string): Map<string, number> {
    const k = DataValueCursor.CreateFormatted(table.Columns.Item.get(key)!);
    const v = DataValueCursor.CreateNumeric(table.Columns.Item.get(value)!);
    const out = new Map<string, number>();
    for (const _row of table.GetRows(new IndexSet(table.RowCount, true), k, v)) {
        if (v.IsCurrentValueValid) {
            out.set(k.CurrentValue, v.CurrentValue);
        }
    }
    return out;
}
// const prices = valuesByKey(priceList, "Product", "Price");
// const price = prices.get(product); // undefined: the price list has no row for this product
```

A script reads tables directly; it needs no relation between them. Add a relation only when the analysis needs one,
e.g. for markings across tables (`table-relations.md`).

## Which rows

```typescript
const all = new IndexSet(table.RowCount, true);
const filtering = document.ActiveFilteringSelectionReference; // the rows the user's filters let through
const filtered = filtering ? filtering.GetSelection(table).AsIndexSet() : all;
const marking = document.ActiveMarkingSelectionReference; // the rows the user marked
const marked = marking ? marking.GetSelection(table).AsIndexSet() : null;
```

Say in the result which rows were used. A read-only script gets a snapshot of the document; reading is the same.

## Column types

```typescript
import { DataType } from "spotfire/dxp/data";
const t = column.Properties.DataType; // or column.DataType
if (t === DataType.Date || t === DataType.DateTime) { /* a date */ }
if (t.IsNumeric) { /* Integer, Real, ... */ }
if (t.IsTime) { /* Date, DateTime or Time */ }
```

`t.Name` is "String", "Real", "Date", ... The types: `Binary, Boolean, Currency, Date, DateTime, Integer,
LongInteger, Real, SingleReal, String, Time, TimeSpan, Undefined`.

## Where to calculate

- **A figure the AI reports:** in a read-only script, with cursors as above: one pass, exact, testable with
  `run_verification`.
- **A figure on a chart or in a column:** an expression (`Sum([Sales]) OVER ([Region])`); see the skill
  `spotfire-expressions`.
- **A table to add:** a data flow (`basic-dataflow-structure.md`, `deriving-display-tables-from-an-existing-datatable.md`).
- **Both a reported figure and an added table:** one builder shared by both scripts
  (`sharing-a-builder-between-read-only-and-action-scripts.md`).

Dates from a data flow reader (not a cursor) arrive as `System.DateTime` values too; see `reading-date-columns.md`.
