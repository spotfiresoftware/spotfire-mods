# Guides

Rules and worked code for building with the Action Mods API: how to configure each kind of visualization, how markings, filters, relations, document properties and bookmarks behave, and how to make a script safe to run again. Where [`../snippets/`](../snippets/README.md) shows small complete scripts, the guides explain the decisions and the mistakes to avoid. They come from a toolkit for building insight agents; see [Reading the guides](#reading-the-guides).

## How to use them

- **Before writing code,** find the topic below and read the guides about what you build. Each guide is short and covers one decision.
- **Helpers.** Many guides call helper functions such as `ensureMarking`, `addOrFindPage` or `categoricalAxis`. Their code is in [`utils/`](utils/). To use one, copy the file to `src/utils/<name>.ts` (it compiles in this project, together with the helper files it imports) and import it from `../../utils/<name>` in a script under `src/scripts/actions/` or `src/scripts/tools/`. Imports of other helpers (`llm`, `library`, `insights`, `executeMultiInputDataFunction`, `wellOutlier`) come from the toolkit's own projects and are not available.
- **Whole features,** such as a dashboard with drill-down, a parameter the user edits, or a reset button: start with the [design patterns](../../design-patterns/README.md), which link back to the guides.

## Reading the guides

The guides were written for a toolkit that built insight agents. In this project, a **skill** drives the work: it runs **read-only scripts** for every calculation and every read of the analysis, and **action scripts** for every change, and uses Spotfire's built-in capabilities only for what no script can do (see [the design patterns](../../design-patterns/README.md#start-here)). Read the guides' terms as follows:

| In the guides | In this project |
| --- | --- |
| Insight phase, insight script, the agent computing a metric | A **read-only script** the skill runs. It gets `document`, a snapshot of the analysis, and no `application`; it returns its findings as the script's result. Where a guide uses `context.ImportContext`, use `getImportContext(document)` from [`utils/services.ts`](utils/services.ts). |
| Action script, recommendation phase, live preview, accepting a card | An **action script** the skill runs, after confirming when the change is a decision. The skill can run it again, so the guides' rules for re-clicked cards apply. |
| Card text, `ReportResult`, `ActionModInsight`, insight image | The script's returned result, which the skill turns into its reply. Skip the card-building code. |
| Insight agent (`agents[]`), `context.UserInteraction.PromptUser`, the agent's own LLM loop | Built only on explicit request. A skill asks the user itself; scripts take parameters. |
| Built-in or orchestrator tools named in a guide (a query, applying an insight, configuring a document entity …) | Spotfire's built-in capabilities, which change between versions: use a script instead whenever one can do the step; see [builtin-capabilities.md](../../design-patterns/builtin-capabilities.md). Never name them in a `SKILL.md`. |
| TDD, BRS, "Section 1.4", "Section 5" | The design documents of that toolkit. Ignore the references; the rules themselves apply. |
| `T("key")`, text bundle | UI text from a translation bundle, which this project does not have: write the text as a string literal. |
| `const { BarChart } = Spotfire.Dxp.Application.Visuals;` | Works here too. The code in this project imports from modules instead: `import { BarChart } from "spotfire/dxp/application/visuals";`. |

## Topics

### action

Visualizations, pages, layout, markings, filters, bookmarks, document properties and action triggers, created and configured from an action script; making scripts safe to run again.

- [Accessing Document Services](action/accessing-document-services.md)
- [Action Triggers on Visualizations](action/action-triggers-on-visualizations.md)
- [Adding Data from Library](action/adding-data-from-library.md)
- [AutoConfigure call ordering after data table reference](action/autoconfigure-call-ordering-after-data-table-reference.md)
- [Axis, Trellis, and Color Axis Configuration](action/axis-trellis-and-color-axis-configuration.md)
- [Basic Action Script Structure](action/basic-action-script-structure.md)
- [Best Practices](action/best-practices.md)
- [Bookmarks](action/bookmarks.md)
- [Capability Requirements](action/capability-requirements.md)
- [Categorical vs continuous axes — choose the right wrapping](action/categorical-vs-continuous-axes--choose-the-right-wrapping.md)
- [Choosing AddNew vs As casts for visuals](action/choosing-addnew-vs-as-casts-for-visuals.md)
- [CombinationChart (Line + Bar)](action/combinationchart-line--bar.md)
- [Coordinating Markings Across Visualizations](action/coordinating-markings-across-visualizations.md)
- [Creating Visualizations](action/creating-visualizations.md)
- [Document Properties](action/document-properties.md) (split by topic in `action/document-properties/`)
- [Text Areas for Document Properties (what scripts can and cannot add)](action/text-area-property-controls.md)
- [Error Handling Pattern](action/error-handling-pattern.md)
- [Filters and Filtering Schemes](action/filters-and-filtering-schemes.md)
- [Marking rows from a script, and reading the marked rows](action/marking-rows-from-a-script.md)
- [Tag columns: labels the user puts on rows](action/tag-columns.md)
- [Histogram (BinByEvenDistribution)](action/histogram-binbyevendistribution.md)
- [Idempotency checklist](action/idempotency-checklist.md)
- [Idempotent marking helpers](action/idempotent-marking-helpers.md)
- [Idempotent Recommendation-Phase Helpers](action/idempotent-recommendation-phase-helpers.md)
- [MapChart Namespace and Identifier](action/mapchart-namespace-and-identifier.md)
- [Obtaining ImportContext in action scripts](action/obtaining-importcontext-in-action-scripts.md)
- [Page Layout — `TileMode` for symmetric pages, `LayoutDefinition` when reading order matters](action/page-layout--tilemode-for-symmetric-pages-layoutdefinition-when-reading-order-matters.md)
- [Page Management](action/page-management.md)
- [Pattern 1 — Related visualization (shared selection)](action/pattern-1--related-visualization-shared-selection.md)
- [Pattern 2 — Detail visualization (filter by source marking, own selection for drill-down)](action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md)
- [Pattern 3 — New page with multiple visualizations (page-context markings)](action/pattern-3--new-page-with-multiple-visualizations-page-context-markings.md)
- [Reading Script Arguments](action/reading-script-arguments.md)
- [ScatterPlot with Color and Trellis](action/scatterplot-with-color-and-trellis.md)
- [Sorting bars by value (categorical X axis)](action/sorting-bars-by-value-categorical-x-axis.md)
- [TablePlot Column Configuration](action/tableplot-column-configuration.md)
- [TablePlot details tables — single-table rule](action/tableplot-details-tables--single-table-rule.md)
- [TablePlot vs CrossTablePlot — pick by interaction shape](action/tableplot-vs-crosstableplot--pick-by-interaction-shape.md)
- [Use the `categoricalAxis` helper from `utils/axes.ts`](action/use-the-categoricalaxis-helper-from-utilsvisualizationts.md)
- [Visual Positioning with LayoutDefinition](action/visual-positioning-with-layoutdefinition.md)
- [Working with Data Tables](action/working-with-data-tables.md)

### dataflow

Changing and deriving data tables: calculated columns, transformations, joins, relations, reading dates, and the two ways to change a data table.

- [Reading Data Values in a Script: cursors, dates, types, two tables](dataflow/reading-data-values.md)
- [Basic DataFlow Structure](dataflow/basic-dataflow-structure.md)
- [Best Practices](dataflow/best-practices.md)
- [DataTable mutations: two paths](dataflow/datatable-mutations-two-paths.md)
- [Deriving Display Tables from an Existing DataTable](dataflow/deriving-display-tables-from-an-existing-datatable.md)
- [Entity-level columns on entity-period tables — composing them and aggregating them](dataflow/entity-level-columns-on-entity-period-tables.md)
- [Executing Data Functions with Multiple Inputs/Outputs](dataflow/executing-data-functions-with-multiple-inputsoutputs.md)
- [Inspecting Columns at Different Stages](dataflow/inspecting-columns-at-different-stages.md)
- [Joins and Unions Note](dataflow/joins-and-unions-note.md)
- [Multiple Table Imports: Naming & Conflict Prevention](dataflow/multiple-table-imports-naming--conflict-prevention.md)
- [On-Demand Data Table Configuration](dataflow/on-demand-data-table-configuration.md)
- [Overview](dataflow/overview.md)
- [Reading Date columns from a DataFlow](dataflow/reading-date-columns.md)
- [Resource Cleanup with Multiple Readers](dataflow/resource-cleanup-with-multiple-readers.md)
- [Sharing a builder between a read-only script and an action script](dataflow/sharing-a-builder-between-read-only-and-action-scripts.md)
- [Table Relations](dataflow/table-relations.md)
- [Transformations](dataflow/transformations.md)
- [Using Library Items as Data Sources](dataflow/using-library-items-as-data-sources.md)

### datafunctions

Running data functions (TERR/Python) from a script: inputs, outputs, persistent data functions and library definitions.

- [`addPersistentDataFunction` helper shape](datafunctions/addpersistentdatafunction-helper-shape.md)
- [Best Practices](datafunctions/best-practices.md)
- [Built-In Data Functions](datafunctions/built-in-data-functions.md)
- [Canonical Pattern (Single or Multiple Inputs/Outputs)](datafunctions/canonical-pattern-single-or-multiple-inputsoutputs.md)
- [Capability Requirements](datafunctions/capability-requirements.md)
- [Checking for Output Availability](datafunctions/checking-for-output-availability.md)
- [Complete Example: Feature Importance Analysis](datafunctions/complete-example-feature-importance-analysis.md)
- [Input Parameter Types](datafunctions/input-parameter-types.md)
- [Loading Data Function Definitions from Library](datafunctions/loading-data-function-definitions-from-library.md)
- [Overview](datafunctions/overview.md)
- [Persistent data function — multiple outputs](datafunctions/persistent-data-function--multiple-outputs.md)
- [Persistent data function — notes](datafunctions/persistent-data-function--notes.md)
- [Persistent data function — single output](datafunctions/persistent-data-function--single-output.md)
- [Reading Data Function Outputs](datafunctions/reading-data-function-outputs.md)
- [Reusable Multi-Input Execution Utility](datafunctions/reusable-multi-input-execution-utility.md)

### dynamic-resolution

Finding the tables and columns to use at run time instead of hard-coding names, and escaping them in expressions.

- [Complete Dynamic Resolution Pattern](dynamic-resolution/complete-dynamic-resolution-pattern.md)
- [Cross-table roles](dynamic-resolution/cross-table-roles.md)
- [Data-agnostic error messages](dynamic-resolution/data-agnostic-error-messages.md)
- [Enumerating Available Tables and Columns](dynamic-resolution/enumerating-available-tables-and-columns.md)
- [Escaping Identifiers in Expressions](dynamic-resolution/escaping-identifiers-in-expressions.md)
- [Extracting Visualization Configuration](dynamic-resolution/extracting-visualization-configuration.md)
- [Overview](dynamic-resolution/overview.md)
- [Passing Resolved Columns to Action Scripts](dynamic-resolution/passing-resolved-columns-to-action-scripts.md)
- [Passing Resolved Columns to Data Functions](dynamic-resolution/passing-resolved-columns-to-data-functions.md)
- [Usage in an Action Script](dynamic-resolution/usage-in-an-action-script.md)

### general-patterns

Coding patterns: .NET collections, reading rows, resources, errors, type conversions, building expressions.

- [Building Expressions: Always Escape Identifiers](general-patterns/building-expressions-always-escape-identifiers.md)
- [Code Organization: Utility Files](general-patterns/code-organization-utility-files.md)
- [Collection Access Patterns](general-patterns/collection-access-patterns.md)
- [Creating Script Invocations](general-patterns/creating-script-invocations.md)
- [Data Type Conversions](general-patterns/data-type-conversions.md)
- [DataColumnSignature Usage](general-patterns/datacolumnsignature-usage.md)
- [Error Handling Pattern](general-patterns/error-handling-pattern.md)
- [Getting Services](general-patterns/getting-services.md)
- [Progress Reporting](general-patterns/progress-reporting.md)
- [Reading Data from DataRowReader](general-patterns/reading-data-from-datarowreader.md)
- [Resource Management Pattern](general-patterns/resource-management-pattern.md)
- [Stream Reading](general-patterns/stream-reading.md)
- [Visual Context Structure](general-patterns/visual-context-structure.md)
- [Working with .NET Collections](general-patterns/working-with-net-collections.md)

### general

Essentials for every script: entry points, logging, notifications, and how document nodes behave as wrappers.

- [Best Practices](general/best-practices.md)
- [Common Pitfalls](general/common-pitfalls.md)
- [Diagnostic Logging](general/diagnostic-logging.md)
- [Document nodes are wrappers — compare by name, narrow by TypeId, never instanceof](general/document-nodes-are-wrappers.md)
- [Entry Point Registration](general/entry-point-registration.md)
- [Notification Service](general/notification-service.md)

### library

Searching, reading and saving Spotfire library items (needs the LibraryRead or LibraryWrite capability).

- [Best Practices](library/best-practices.md)
- [Capability Requirements](library/capability-requirements.md)
- [Creating Library Folders](library/creating-library-folders.md)
- [Getting Item by ID](library/getting-item-by-id.md)
- [Library Item Types](library/library-item-types.md)
- [Library Search](library/library-search.md)
- [LibraryItemRetrievalOption Flags](library/libraryitemretrievaloption-flags.md)
- [Opening Analysis Files](library/opening-analysis-files.md)
- [Saving a Copy](library/saving-a-copy.md)
- [Saving to Library](library/saving-to-library.md)
- [Using Library Items as Data Sources](library/using-library-items-as-data-sources.md)

### visualizations

Configuring each visualization type: histograms and binning, sort order, KPI charts, heat maps, maps and their layers, reference lines and overlays, number formatting, page layout.

- [Bar Charts: a fixed color per category, side by side or stacked, several measures](visualizations/bar-chart-colors-and-layout.md)
- [A chart that needs columns of two tables; tree maps](visualizations/chart-data-from-two-tables.md)
- [Binning Functions (BarChart as histogram, BinByDateTime for time aggregation)](visualizations/binning-functions-barchart-as-histogram-binbydatetime-for-time-aggregation.md)
- [Categorical sort order — `DataColumn.Properties.SetCustomSortOrder`](visualizations/categorical-sort-order--datacolumnpropertiessetcustomsortorder.md)
- [Cross-table overlays — `AddColumnValuesLine`](visualizations/cross-table-overlays--addcolumnvaluesline.md)
- [Cross-table overlays in a trellis — set a data relation](visualizations/cross-table-overlays-in-a-trellis--set-a-data-relation.md)
- [Feature layer — geometry data (single table)](visualizations/feature-layer--geometry-data-single-table.md)
- [Feature layer — separate plot / geocoding tables](visualizations/feature-layer--separate-plot--geocoding-tables.md)
- [Fitting Models: Reference Lines, Curves, and Cross-Table Overlays](visualizations/fitting-models-reference-lines-curves-and-cross-table-overlays.md)
- [cell measure (Z) and palette](visualizations/heatmap--cell-measure-z-and-palette.md)
- [KPI Chart — headline tiles with independent scales](visualizations/kpi-chart--headline-tiles-with-independent-scales.md)
- [Map Chart layers — overview](visualizations/map-chart-layers--overview.md)
- [Map Chart layers — pitfalls and references](visualizations/map-chart-layers--pitfalls-and-references.md)
- [Marker layer — point data (separate plot / positional tables)](visualizations/marker-layer--point-data-separate-plot--positional-tables.md)
- [Marker layer — point data (single table)](visualizations/marker-layer--point-data-single-table.md)
- [Marker-layer palette — own the gradient via `ColorAxis.Coloring`](visualizations/marker-layer-palette--own-the-gradient-via-coloraxiscoloring.md)
- [Multi-measure value axis — the (Column Names) partner axis](visualizations/multi-measure-value-axis--column-names-partner-axis.md)
- [Number formatting on visualizations](visualizations/number-formatting-on-visualizations.md)
- [Page Layout — `LayoutDefinition`](visualizations/page-layout--layoutdefinition.md)
- [Pre-rendered overlay tables for line/scatter charts](visualizations/pre-rendered-overlay-tables-for-linescatter-charts.md)
- [geographical (WebMercator with tile layer, WGS84 without) vs cartesian (None)](visualizations/projection--geographical-webmercator-with-tile-layer-wgs84-without-vs-cartesian-none.md)
- [Reference layers — `Layers.AddNewReferenceLayer()`](visualizations/reference-layers--layersaddnewreferencelayer.md)
- [Standard tile layer — geographical base map](visualizations/standard-tile-layer--geographical-base-map.md)
- [TablePlot per-column coloring — categorical and numeric (gradient) rules](visualizations/tableplot-per-column-coloring--categorical-and-numeric-gradient-rules.md)
- [Trellis: panel axis vs grid](visualizations/trellis-panel-axis-vs-grid.md)
- [Waterfall chart — subtotals and running-total colouring](visualizations/waterfall-chart--subtotals-and-running-total-colouring.md)
