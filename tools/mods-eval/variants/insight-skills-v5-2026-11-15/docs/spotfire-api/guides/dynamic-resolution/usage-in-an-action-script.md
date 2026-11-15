---
name: "dynamic-resolution/usage-in-an-action-script"
title: "Usage in an Action Script"
version: "1.0.0"
---

## Usage in an Action Script

Action scripts also receive resolved column names as parameters rather than hardcoding them.

```typescript
function build_production_chart({
    document, application, resources,
    dataTable, timeColumn, valueColumn, groupColumn, vizTitle, vizDescription
}: Build_production_chartParameters) {
    // Column names come from parameters — resolved dynamically by the insight phase
    const page = document.ActivePageReference!;
    const chart = page.Visuals.AddNew(ScatterPlot);
    chart.Data.DataTableReference = dataTable;
    chart.XAxis.Expression = `[${timeColumn}]`;
    chart.YAxis.Expression = `[${valueColumn}]`;
    chart.Trellis.PanelAxis.Expression = `[${groupColumn}]`;
    // Visualization-level annotation — describes THIS chart's intent + area of
    // interest. This is NOT the insight card's title/description (the card lives
    // on the recommendation panel and may launch several visuals from this one
    // script — each chart gets its own pair). See snippets/action.md
    // § "Visualization Title and Description".
    if (vizTitle) chart.Title = vizTitle;
    if (vizDescription) {
        chart.Description = vizDescription;
        chart.ShowDescription = true;
    }
}

RegisterEntryPoint(build_production_chart);
```
