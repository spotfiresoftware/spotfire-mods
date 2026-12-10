---
name: "action/creating-visualizations"
title: "Creating Visualizations"
version: "1.0.0"
---

## Creating Visualizations

### Rules

- `page.Visuals.AddNew(BarChart)` (the class, imported from `spotfire/dxp/application/visuals`) returns the typed chart.
- Set `Data.DataTableReference` before `AutoConfigure()` and before the axes.
- **Set `Data.MarkingReference`** on every visualization you add: `Visuals.AddNew` leaves it unset (`AutoConfigure()`
  sets the default marking, but not when you configure the axes yourself without it), and a chart without a marking
  can't be selected in. Use the analysis's default marking
  (`document.Data.Markings.DefaultMarkingReference`), as Spotfire does for a chart the user adds, unless the design
  gives the chart another marking (a drill-down detail: its own).
- Axes are `XAxis`, `YAxis`, `ColorAxis`: categorical `<[Column]>`, continuous `[Column]` or an aggregation.
- Bar colors and layout: `../visualizations/bar-chart-colors-and-layout.md`.


Add visualizations to the document.

```typescript
const { BarChart, TablePlot } = Spotfire.Dxp.Application.Visuals;
const { DataTable } = Spotfire.Dxp.Data;

function add_visualization({ document, application, resources, tableName, vizType }: Add_visualizationParameters) {
     // Get the active page or create a new one
    const page = document.ActivePageReference;
    if (page == null) {
        console.log("No active page found");
        return;
    }

    // Get the data table
    const tableOut = OutParam.create(DataTable);
    if (!document.Data.Tables.TryGetValue(tableName, tableOut.out)) {
        console.log(`Table not found: ${tableName}`);
        return;
    }
    const dataTable = tableOut.value!;

    // Create visualization based on type
    let visual = null;

    switch (vizType) {
        case "bar":
            visual = page.Visuals.AddNew(BarChart);
            break;
        case "table":
            visual = page.Visuals.AddNew(TablePlot);
            break;
        default:
            console.log(`Unknown visualization type: ${vizType}`);
            return;
    }

    // Configure the visualization
    if (visual != null) {
        visual.Data.DataTableReference = dataTable;
        visual.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference; // selectable, as a user's chart
        visual.AutoConfigure(); // immediately after the data table — before any explicit config
        console.log(`Created ${vizType} visualization for ${tableName}`);
    }
}

RegisterEntryPoint(add_visualization);
```

### Destructured class symbols from `Spotfire.Dxp.Application.Visuals` are values, not types

The convention `const { BarChart, LineChart } = Spotfire.Dxp.Application.Visuals;` at the top of an action script is correct for *calling* `page.Visuals.AddNew(LineChart)`, but the destructured name does **not** create a type alias — `let chart: LineChart | null = null;` fails to compile with `'LineChart' refers to a value, but is being used as a type here`. Destructuring a namespace member preserves the value half (the class constructor) only; the instance type is *not* in scope under the short name. For type annotations — variable declarations hoisted above an `if`, function parameter types, return types, field types, generic type arguments — use the full namespace path:

```typescript
const { BarChart, LineChart } = Spotfire.Dxp.Application.Visuals;

// Value position — destructured short name (idiomatic).
const bar = page.Visuals.AddNew(BarChart);

// Type position — full namespace path (required).
// Common case: a chart that only exists conditionally has to be declared
// above the `if` so it remains in scope for later use (e.g. `LayoutDefinition`).
let gapLine: Spotfire.Dxp.Application.Visuals.LineChart | null = null;
if (haveForecast) {
    gapLine = page.Visuals.AddNew(LineChart);   // value-position use — fine
    // …configure gapLine…
}
```

TypeScript's auto-suggested fix `typeof LineChart` is **wrong** — that gives the class constructor type, not the instance type. The full namespace path is the only correct workaround. The same rule applies to every namespace-destructured class symbol on the API surface (`BarChart`, `LineChart`, `ScatterPlot`, `KpiChart`, `MapChart`, `CrossTablePlot`, `TablePlot`, `HeatMap`, `CombinationChart`, …) — and to symbols destructured from sub-namespaces such as `Spotfire.Dxp.Application.Visuals.Maps` (e.g. `MapChart`) or `Spotfire.Dxp.Application.Layout` (e.g. `LayoutDefinition`).
