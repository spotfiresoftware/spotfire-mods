---
name: "visualizations/map-chart-layers--overview"
title: "Map Chart layers — overview"
version: "1.0.0"
---

## Map Chart layers — overview

> **Design-level pattern:** see [`map-chart.md`](../../../design-patterns/map-chart.md) for when to apply this pattern and what the TDD must record (coordinate-system, geometry and table-split assumptions; explicit layer creation and the projection choice; under Computations, positional/geocoding tables shared with a read-only script).

`MapChart` is the only visual type built around **layers**: a stack of independent data + rendering bindings composed on a single pane. Unlike every other chart, the action script must add each layer explicitly — call `Layers.AddNewStandardTileLayer()` for a geographical base map, `Layers.AddNewMarkerLayer(table, out layer)` for point data (lat/lon or x/y columns), and `Layers.AddNewFeatureLayer(table, out layer)` for geometry data (WKB / WKT). The convenience method `mapChart.AutoConfigureLayers()` exists but should **not** be called: it picks layers heuristically and chooses the wrong ones for non-geographical panes (e.g., wafer maps, die layouts, floor plans) or for setups where plot data and positional/geocoding info live in separate tables. Always create the layers explicitly so the action-script intent matches the rendered output.

Namespace + visual-type identifier quirks (`Spotfire.Dxp.Application.Visuals.Maps`, identifier `MapChart2`) are covered in [action.md § MapChart Namespace and Identifier](../action/mapchart-namespace-and-identifier.md). Out-parameter mechanics (`OutParam.create(T)` + `.out` + `.value!`) are covered in [action.md § Working with Data Tables](../action/working-with-data-tables.md).
