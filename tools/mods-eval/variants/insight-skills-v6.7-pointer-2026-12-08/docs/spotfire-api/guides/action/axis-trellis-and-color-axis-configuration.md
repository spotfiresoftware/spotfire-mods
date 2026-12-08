---
name: "action/axis-trellis-and-color-axis-configuration"
title: "Axis, Trellis, and Color Axis Configuration"
version: "1.0.0"
---

## Axis, Trellis, and Color Axis Configuration

Configure axis expressions, trellis panels, color axes, and data filters on visualizations.

- Column names are wrapped in square brackets: `[column_name]`
- Multiple value expressions are comma-separated: `"StdDev([production]), Avg([production])"`
- Categorical (grouping) expressions are wrapped in `<>` and nested with `NEST`: `"<[country] NEST [entity_id]>"`
