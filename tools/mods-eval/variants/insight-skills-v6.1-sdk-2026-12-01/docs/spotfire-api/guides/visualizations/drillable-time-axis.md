---
name: "visualizations/drillable-time-axis"
title: "A drillable time axis: a date hierarchy with BinByDateTime"
---

## A drillable time axis: a date hierarchy with BinByDateTime

A time axis the user can drill (year → quarter → month, with the hierarchy slider under the axis) is **one date
column binned by `BinByDateTime`**, not several columns or functions nested together.

```ts
const { BarChart } = Spotfire.Dxp.Application.Visuals;

/** `[name]` with `]` escaped, for a column the script received as a parameter. */
function col(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
}

/**
 * Levels from coarse to fine, separated by dots; `shownLevel` is the index (0-based) of the level the axis opens on.
 * Year.Quarter.Month opening on Month is `shownLevel` 2.
 */
export function dateHierarchyAxis(dateColumn: string, levels = "Year.Quarter.Month", shownLevel = 2): string {
    return `<BinByDateTime(${col(dateColumn)},"${levels}",${shownLevel})>`;
}

// In an action script, with the table and both column names as script parameters:
// const chart = page.Visuals.AddNew(BarChart);            // or LineChart, CombinationChart
// chart.Data.DataTableReference = table;
// chart.XAxis.Expression = dateHierarchyAxis(dateColumn);  // <BinByDateTime([month],"Year.Quarter.Month",2)>
// chart.YAxis.Expression = `Sum(${col(valueColumn)})`;
```

- **Levels:** any of `Year`, `Quarter`, `Month`, `DayOfMonth`, `Hour`, `Minute`, … from coarse to fine. The axis shows
  one level at a time; the user moves the slider to drill up or down.
- **Opening level:** the third argument. Without it the axis opens on the coarsest level.
- **Not a date hierarchy:** `<Year([d]) NEST Quarter([d]) NEST Month([d])>` and `<[year] NEST [month]>` nest separate
  categories: the axis shows every combination at once and cannot be drilled. See the pitfall "A drillable time axis is
  not a NEST of date parts".
- The date column must be of a date or date-time type; a text column of dates needs a calculated column first
  (`Date([text])`).
- Running the script again sets the same expression on the chart it finds; it adds no second chart.
