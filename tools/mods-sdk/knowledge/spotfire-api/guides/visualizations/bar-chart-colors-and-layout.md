---
name: "visualizations/bar-chart-colors-and-layout"
title: "Bar charts: a fixed color per category, side by side or stacked, several measures"
version: "1.0.0"
---

## Rules

- A fixed color per category: color by that column, then
  `chart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey("East"), Color.FromArgb(0, 0, 255))`.
  `CategoryKey` comes from `spotfire/dxp/application/visuals`, `Color` from `system/drawing`. Coloring is on
  `chart.ColorAxis.Coloring`; a bar chart has no `Colorings`.
- Side by side or stacked: `chart.StackMode = StackMode.None` (side by side), `StackMode.Stack`,
  `StackMode.Stack100Percent`.
- Several measures on the value axis need `(Column Names)` (`<[Axis.Default.Names]>`) on the category or color axis,
  or the chart shows only an error message.
- The axes are `XAxis`, `YAxis`, `ColorAxis`; a bar chart has no `CategoryAxis` or `ValueAxis`. Its id is
  `chart.Visual?.Id`, its title `chart.Title`.

Every snippet below was run on Spotfire and the result read back or rendered.

## Categories side by side, each in its color

Products side by side within each region, each product always in the same color:

```typescript
import { BarChart, CategoryKey, StackMode } from "spotfire/dxp/application/visuals";
import { Color } from "system/drawing";

const COLORS: Record<string, [number, number, number]> = {
    Laptop: [31, 119, 180],
    Phone: [214, 39, 40],
    Tablet: [44, 160, 44]
};

const chart = page.Visuals.AddNew(BarChart);
chart.Title = "Sales by region";
chart.Data.DataTableReference = salesTable;
chart.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
chart.XAxis.Expression = "<[Region]>";
chart.YAxis.Expression = "Sum([Sales])";
chart.ColorAxis.Expression = "<[Product]>";
chart.StackMode = StackMode.None;
chart.ColorAxis.Coloring.Clear(); // rerun: replace the rules, don't add to them
for (const [product, [r, g, b]] of Object.entries(COLORS)) {
    chart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey(product), Color.FromArgb(r, g, b));
}
```

The category axis can be any categorical expression, e.g. a year from a date: `<BinByDateTime([OrderDate],"Year",0)>`.

Read back with `chart.ColorAxis.Coloring.GetColorForCategory(new CategoryKey("East"))` (`.R`, `.G`, `.B`). A category
without a color gets the default.

## Two measures side by side per category

```typescript
chart.XAxis.Expression = "<[Region]>";
chart.YAxis.Expression =
    "Sum(If(Year([OrderDate])=2025,[Sales])) as [2025], Sum(If(Year([OrderDate])=2026,[Sales])) as [2026]";
chart.ColorAxis.Expression = "<[Axis.Default.Names]>"; // required with several measures
chart.StackMode = StackMode.None;
```

Each measure gets a color from the default palette. Fixed colors per measure through `SetColorForCategory` on the
`(Column Names)` axis did **not** take effect when tried; to fix colors, color by a real column instead (as in the first
example) and put the other dimension on the category axis.

More: `../action/axis-trellis-and-color-axis-configuration.md`, `multi-measure-value-axis--column-names-partner-axis.md`,
`categorical-sort-order--datacolumnpropertiessetcustomsortorder.md` (the order of the bars).
