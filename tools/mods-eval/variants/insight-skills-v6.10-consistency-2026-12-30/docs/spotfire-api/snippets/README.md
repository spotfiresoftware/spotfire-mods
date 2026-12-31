# Snippets

Small, complete scripts that compile against this project's API version. Look here for an
example before writing code: copy the pattern, not only the API calls.

- `tools/`: **read-only scripts** (AI tools). They read the analysis and return a result to the
  AI.
- `actions/`: **action scripts** that change the analysis. Spotfire's official action mod
  snippets, also published on the Spotfire Mods documentation site.
- `agents/`: monolithic **insight agents**. Only build these on explicit request.

Each snippet's manifest entry, with its parameters, is in `snippets-manifest.json`, the read-only
ones under `readOnlyScripts`. To use a snippet, add the entry to the same list of `mod-manifest.json`
(or create it with `npx mods-sdk add-script`, with `--read-only` for a read-only one),
copy the code to the matching `src/scripts/` folder and add the `capabilities` it needs. The
official snippets return nothing; when a script is run by the AI, return a result or
`{ error }` as the read-only snippets do. *API* is the lowest `apiVersion` the snippet needs.

**The action snippets show API calls, not this project's rules.** They were written as stand-alone examples,
so some add a page with `Pages.AddNew` on every run, catch errors to show a notification, add a chart without a
title or marking, or build a table from values with a typed writer. Where a snippet differs from the project rules in
`coding-agent/instructions.md` or from a guide, follow the rules: `addOrFindPage` for the mod's pages, `{ error }`
for a problem the user can fix, a title and the default marking on every chart, a fixed name per table rebuilt in
place, and `writeTable` (`utils/tables.ts`) for rows the script computed.

These files are documentation: `tsconfig.json` excludes `node_modules/@spotfire/mods-sdk/knowledge/`, so they are not compiled
with the project.

## Read-only scripts (tools/)

| Snippet | What it does | API | Capabilities |
| --- | --- | --- | --- |
| [find-data-table](tools/find-data-table.ts) | Looks up a data table by name and returns its row and column counts, or the names of the available tables. | 2.8 |  |
| [get-marked-rows](tools/get-marked-rows.ts) | Returns the number of marked rows in a data table, and the formatted values of up to 50 of them. | 2.8 |  |
| [list-pages-and-visuals](tools/list-pages-and-visuals.ts) | Lists the pages of the analysis, which one is active, and the title and type of each visualization on them. | 2.8 |  |
| [summarize-numeric-column](tools/summarize-numeric-column.ts) | Returns the count, the number of empty values, and the minimum, maximum and mean of a numeric column. | 2.8 |  |

## Action scripts (actions/)

| Snippet | What it does | API | Capabilities |
| --- | --- | --- | --- |
| [add-calculated-column](actions/add-calculated-column.ts) | Adds a calculated column based on an input column. | 2.1 |  |
| [add-hierarchy-column](actions/add-hierarchy-column.ts) | Adds a hierarchy column created from the column names. | 2.0 |  |
| [add-horizontal-bar-chart](actions/add-horizontal-bar-chart.ts) | Adds a bar chart visualization and configures its orientation to be horizontal. | 2.0 |  |
| [add-latest-mod-visualization](actions/add-latest-mod-visualization.ts) | Searches the library for mod visualizations with the ID specified by the user. Selects the latest version of all such available in the library and adds a new page with one such visualization. | 2.1 | LibraryRead |
| [add-mod-visualization-from-analysis](actions/add-mod-visualization-from-analysis.ts) | Adds a visualization mod that the analysis has, or that the user pinned, to a new page and maps one of its axes. Finds it with `ModManager.GetVisualizationModsIncludingPinned()`, without the library; use it for a mod of the same workspace. | 2.1 |  |
| [add-shapefile-to-active-map-chart](actions/add-shapefile-to-active-map-chart.ts) | Adds a feature layer to the active map chart visualization using a shapefile from the library. Useful when configured as an action trigger on a map chart visualization. | 2.0 | LibraryRead |
| [add-trend-lines-reference-layer](actions/add-trend-lines-reference-layer.ts) | Adds a reference layer to the visualization that displays trend lines. | 2.2 |  |
| [bar-chart-coloring](actions/bar-chart-coloring.ts) | Updates the categorical coloring of a bar chart visualization. | 2.0 |  |
| [configure-action-triggers](actions/configure-action-triggers.ts) | Adds a context menu item and a floating button to a visualization, each running another script in the mod when clicked. | 2.6 |  |
| [configure-curve-fit-parameters](actions/configure-curve-fit-parameters.ts) | Adds a Gaussian curve to the active scatter plot and fixes or bounds its fit parameters. | 2.6 |  |
| [create-probit-plot](actions/create-probit-plot.ts) | Creates a probit plot on the active page and configures its axes. | 2.5 |  |
| [create-table-using-stdf](actions/create-table-using-stdf.ts) | Creates a table using the STDF APIs. | 2.1 |  |
| [create-wafer-map](actions/create-wafer-map.ts) | Creates a wafer map and optionally adds layers for bin sort data and defects. | 2.6 |  |
| [data-function-with-data-view-definition](actions/data-function-with-data-view-definition.ts) | Adds a data function to the document and sets its input to the 'integerColumns' parameter. | 2.1 | LibraryRead |
| [embed-data-tables](actions/embed-data-tables.ts) | Updates the save settings of all tables in the analysis to be embedded in the analysis. | 2.0 |  |
| [enable-adaptive-time-labels](actions/enable-adaptive-time-labels.ts) | Enables adaptive date/time labels on a line chart's category axis. | 2.5 |  |
| [find-columns-with-predicate](actions/find-columns-with-predicate.ts) | This snippet shows how to use a predicate callback to find all time columns of a table and prints them to the debug output. | 2.0 |  |
| [insert-columns-with-column-match](actions/insert-columns-with-column-match.ts) | Inserts columns from one table to another using a custom column match. | 2.0 |  |
| [layout-and-rotate](actions/layout-and-rotate.ts) | Creates a layout where one visualization is enlarged and all others are stacked to its the right. On consecutive runs the enlarged visualization is rotated with one of the smaller ones. | 2.0 |  |
| [modify-all-visualized-expressions](actions/modify-all-visualized-expressions.ts) | Modify all expressions in every visualization on every page. | 2.1 |  |
| [notification-with-actions](actions/notification-with-actions.ts) | Adds a notification with buttons which run other scripts in the mod when clicked. | 2.6 |  |
| [pop-notification](actions/pop-notification.ts) | Notify the user via a notification. | 2.0 |  |
| [read-column-values](actions/read-column-values.ts) | Shows how to read the values of a data column. | 2.1 |  |
| [reference-layer-color-scale](actions/reference-layer-color-scale.ts) | Adds a reference layer to a bar chart and colors it independently of the parent chart. | 2.5 |  |
| [reference-layer-from-table](actions/reference-layer-from-table.ts) | Adds a reference layer to a bar chart that is driven by a separate data table and filter. | 2.5 |  |
| [remove-all-bookmarks](actions/remove-all-bookmarks.ts) | Removes all bookmarks from the document. | 2.0 |  |
| [remove-unreferenced-filtering-schemes](actions/remove-unreferenced-filtering-schemes.ts) | Removes all filtering schemes which are not referenced by a visualization. | 2.0 |  |
| [remove-unreferenced-markings](actions/remove-unreferenced-markings.ts) | Removes all markings which are not referenced by a visualization. | 2.0 |  |
| [replace-empty-values](actions/replace-empty-values.ts) | Replaces all the empty values of a column with another value. | 2.0 |  |
| [replace-table-with-library-data](actions/replace-table-with-library-data.ts) | Replaces a table in the analysis with data from an SBDF file saved in the library. | 2.0 | LibraryRead |
| [save-analysis-to-library](actions/save-analysis-to-library.ts) | Saves the current analysis to the library. | 2.0 | LibraryRead, LibraryWrite |
| [set-custom-date-format](actions/set-custom-date-format.ts) | Sets a custom date format for a specific column. | 2.0 |  |
| [set-document-property](actions/set-document-property.ts) | Sets a document property to a specific value, creating the property if it does not already exist. | 2.0 |  |
| [set-projection-for-mapchart-layer](actions/set-projection-for-mapchart-layer.ts) | Sets a projection for all layers in a mapchart. | 2.0 |  |
| [switch-cross-table-axis](actions/switch-cross-table-axis.ts) | Switches the axis expressions of a cross table visualization. | 2.0 |  |

## Insight agents (agents/)

| Snippet | What it does | API | Capabilities |
| --- | --- | --- | --- |
| [data-function-insight-agent](agents/data-function-insight-agent.ts) | Runs a registered data function with DataFunctionExecutorService during the insight phase. | 2.5 | LibraryRead |
| [dataflow-insight-agent](agents/dataflow-insight-agent.ts) | Computes a derived column with a data flow on the background thread, then reports a summary. | 2.5 |  |
| [mcp-insight-agent](agents/mcp-insight-agent.ts) | Collects the tools of the session's MCP servers and lets the AI model call them. | 2.6 | AI |
