# Issues in the insight-agent-skills snippets

Found while writing the reference solutions, by checking each snippet against
`tools/mods-api/action-mods/api.d.ts` (mods-api 2.6) and compiling the result. Paths are relative to
`insight-agent-skills/skills/action-mods-api/snippets/`. Fix these before porting the snippets into a
knowledge variant, or the variant will teach the agent code that does not compile or does not work.

| Snippet | Issue | What `api.d.ts` has |
| --- | --- | --- |
| `action/filters-and-filtering-schemes.md` | Uses `viz.Data.FilterCollection.Clear()` / `.Add(scheme)`. | No such member. A visualization's filtering is `Data.Filterings` (`VisualizationFilteringCollection`: `Add`, `Remove`, `RemoveAt`, `ReplaceAll`, no `Clear`), and it takes a `DataSelection`, not a `FilteringScheme`. |
| `action/filters-and-filtering-schemes.md` | Creates a scheme with `document.FilteringSchemes.Add(name)`. | `FilteringSchemeCollection` has no `Add`. A filtering selection is created with `document.Data.Filterings.Add(name)` (`DataFilteringSelectionCollection`). |
| `action/filters-and-filtering-schemes.md` | Does not mention how to make a visualization ignore the filter panel. | `Data.UseActiveFiltering = false`: "By setting it to false, the visualization data is no longer filtered by the filter panel". This is what the filtered-vs-all task needs. |
| `action/filters-and-filtering-schemes.md` | Imports from `"Spotfire.Dxp.Application.Filters"`. | Modules are lower-case paths: `"spotfire/dxp/application/filters"`. |
| `action/bookmarks.md` | Takes `BookmarkComponentFlags` from `Spotfire.Dxp.Application.AnalyticItems`. | It is `Spotfire.Dxp.Application.BookmarkComponentFlags`, module `"spotfire/dxp/application"`. Only `BookmarkManager` is in `"spotfire/dxp/application/analyticitems"`. |
| `visualizations/kpi-chart--headline-tiles-with-independent-scales.md` | Says `ShowTitlesForKpis` "only takes effect when `NewRowPerKpi` is `false`". | The opposite: "Has no effect if `NewRowPerKpi` is false." |
| `dataflow/table-relations.md` | Says the relation expression must qualify columns with the table names, `[LeftTable].[col] = [RightTable].[col]`. | `api.d.ts` does not document the expression syntax. Baseline agents write `[Left].[col] = [Right].[col]`. Check both forms in a live run and state which ones work. |
| Most snippets | Call helpers that the ai-plugin template does not have: `utils/visualization.ts` (`categoricalAxis`, `addKpiChart`, `applyNumberFormat`, `isBoundToTable`), `utils/markings.ts` (`ensureMarking`, `ensureFilteringMarking`), `utils/relations.ts` (`ensureRelation`), `utils/page.ts` (`addOrFindPage`, `clearPageVisuals`), `utils/dataflow.ts`, `utils/datafunction.ts`, text bundles (`T(...)`). | Port the helper with the snippet, or inline its body. The reference solutions inline them. |
| Many snippets | Destructure types from the global namespace, e.g. `const { BarChart } = Spotfire.Dxp.Application.Visuals;`. | The template and its baseline snippets import from modules (`import { BarChart } from "spotfire/dxp/application/visuals";`). Use one style in a variant. |

## Names that do not exist in the API

`mods-eval knowledge variants/insight-skills-2026-11-06` lists the names used in the variant's code that appear nowhere in `api.d.ts`; each was checked by hand. An agent that copies this code learns a name that does not exist. Paths are relative to the variant.

| Names | Where | Notes |
| --- | --- | --- |
| `HierarchicalClustering`, `LinkageMethod`, `Ward`, `DistanceMeasure`, `Correlation`, `ZScore` | `guides/visualizations/heatmap--cell-measure-z-and-palette.md` | The clustering section; the API has dendrogram types (`Dendrogram`) instead. |
| `MarkerSizeAxis` | `guides/action/scatterplot-with-color-and-trellis.md` | The scatter plot's size axis is `SizeAxis`. |
| `SetInputBinding`, `RefreshBehavior`, `CacheBehavior` | `guides/dataflow/on-demand-data-table-configuration.md` | |
| `GetRowReader` | `guides/datafunctions/reusable-multi-input-execution-utility.md` | |
| `SubtotalDefinitions` | `guides/visualizations/waterfall-chart--subtotals-and-running-total-colouring.md` | |
| `AnalysisFile` | `guides/library/library-item-types.md` | |
| `KeyValuePair.Of` | `guides/general-patterns/working-with-net-collections.md` | |
| `StackTrace` | `guides/utils/notifications.ts` | Read from an exception typed as `any`, so it compiles; the API declares no such member. |

All 15 are fixed in `variants/insight-skills-fixed-2026-11-07`, which also corrects names the count does not catch, because they exist elsewhere in the API:

- `guides/dataflow/on-demand-data-table-configuration.md` builds an on-demand table with `new InformationLinkOnDemandOperation(...)`, `SetInputBinding`, `RefreshBehavior` and `CacheBehavior`. The constructor throws and the members do not exist: a script cannot create an on-demand table or bind its trigger, only find one and call `RefreshOnDemandData()`.
- `guides/visualizations/heatmap--cell-measure-z-and-palette.md` sets `HierarchicalClustering.LinkageMethod` and `DistanceMeasure`. A dendrogram's `ClusteringSettings` (`HierarchicalClusteringSettings`) has no members, so scripts cannot choose linkage or distance; they can set `RowDendrogram` / `ColumnDendrogram` `Visible` and `Normalization`.
- `guides/visualizations/waterfall-chart--subtotals-and-running-total-colouring.md` marks anchor bars by name with `SubtotalDefinitions`. Waterfall subtotals come from the X axis hierarchy: `TotalBarVisibility`, `TotalBarLevel`, `RootLevelTotalBarName`.
- `guides/general-patterns/working-with-net-collections.md` builds script arguments with `KeyValuePair.Of(...)` and `ActionModScriptArgument.Create(...)`; neither exists, and `ActionModScriptArgument` cannot be constructed.
- `guides/datafunctions/reusable-multi-input-execution-utility.md` uses `Spotfire.Dxp.Application.ImportContext` (it is `Spotfire.Dxp.Data.Import.ImportContext`), takes `DataValue` from `DataFunctions` (it is in `Spotfire.Dxp.Data`), and reads a table with `GetRowReader()`, which `DataTable` does not have (read it through a `DataFlowBuilder` and `ExecuteQuery2()`).
Not snippet mistakes, but easy to get wrong:

- `CalculatedColumn` is not a `DataColumn` subtype in the TypeScript surface: `column.TryCast(CalculatedColumn)` does not compile. Use `column.As(CalculatedColumn)`, as its documentation says.
- `.NET` flag enums combine with `System.Enum`'s `Or(...)`, e.g. `BookmarkComponentFlags.FilterSettings.Or(BookmarkComponentFlags.MarkedRecords)`, not with `|`.
- Document properties are created with OutParam wrappers on purpose: both the baseline's `snippets/actions/set-document-property.ts` and the prototype's `utils/documentProperties.ts` pass the `OutParam` itself to `AddProperty` and set `Value` on it, and the runtime unwraps it. The prototype also warns that the 5-argument `CreateCustomPrototype(name, description, defaultValue, …)` overload passes a whole number as `Int32`, which Spotfire rejects as an invalid default. An earlier version of this list called the wrapper idiom a bug, and the editable-threshold-property reference used the 5-argument overload; both are corrected.
## Verified in live Spotfire

Run against Spotfire Analyst 74.0.22602 through `run_verification` (a probe script that logs each behavior, and the reference solutions). These settle questions `api.d.ts` cannot answer, and show where the knowledge is wrong:

| Behavior | Result | What it means |
| --- | --- | --- |
| `table.Columns.Item.get(name)` and `document.Data.Tables.Item.get(name)` for a name that does not exist | **Throw** ("The column 'X' does not exist in the collection"). `Columns.Contains(name)` returns `false`. | The baseline's `docs/spotfire-api/pitfalls.md` (from the mods-sdk template) says `Item.get` "returns `null` when the key does not exist" and shows `if (!sales)`: that check never runs, the script throws. Check with `Contains` or `TryGetValue` first. Two reference solutions had this bug and failed when executed. |
| A new bar chart's `YAxis.Scale.Formatting` formatter slots, after `AutoConfigure()` and the axis expressions | **`null`** (`RealFormatter`, `IntegerFormatter`) | The variant's `applyIntegerFormat`/`applyNumberFormat` helpers and `number-formatting-on-visualizations.md` change only the slots that exist and skip null ones, so they change nothing on a new chart. All three insight-skills trials of axis-number-format followed them and failed. |
| Assigning a formatter from `DataType.Real.CreateLocalizedFormatter().Cast(NumberFormatter)` to `Formatting.RealFormatter` | **Works**; the value reads back. | The variant's "the only way to obtain a writable formatter is to mutate the existing slot in place" is wrong. |
| Assigning a formatter of another data type to a slot, e.g. a Real formatter to `IntegerFormatter`, `LongIntegerFormatter` or `SingleRealFormatter` | **Debug builds freeze Spotfire**: the setter's `Debug.Assert` ("Expected IntNumberFormatter.", `Formatting.cs`) shows a modal dialog on the application thread, every MCP call waits behind it, and closing it ends Spotfire. Release builds skip the check and keep the wrong formatter. | Create each slot's formatter from the slot's own type (`DataType.Integer.CreateLocalizedFormatter()` for `IntegerFormatter`, …); for the sum of a Real column, `RealFormatter` alone is enough. An insight-skills trial of axis-number-format did this in run `knowledge-20261106-200611` and stopped the experiment. Spotfire should throw `ArgumentException` instead of asserting. |
| `KpiChart` from `page.Visuals.AddNew(KpiChart)` | **No KPIs** (`KpiCollection.Count` is 0); a KPI from `KpiCollection.AddNew()` has `TileAxis.Expression` `"<>"`. | No default KPI to clear. The kpi-tiles rubric required `Clear()` or reuse, so every agent failed it; corrected. |
| `kpi.TileAxis.Expression = ""` | **Throws** "Continuous expression not allowed." | The kpi-tiles reference set it; removed. |
| 5-argument `DataProperty.CreateCustomPrototype(name, description, 1000, DataType.Real, attributes)` + `AddProperty` | **Throws** "Invalid default value for property." | The prototype's warning was right: a JavaScript number passes as an integer. Convert the default to a Real first (e.g. `DataType.Real.Formatter.TryParse`). |
| `run_verification` on a read-only script | Before sf-engr-dxp `8d95543`: **refused** (`unverifiable`); a read-only script may not declare `wrapInTransaction`. From `8d95543` (dev/AnalystMCP, 2026-11-06): **runs on a snapshot** (`RanOnSnapshot: true`) and returns what the script returned in `Script.Result`. A script that returns `{ error }` still has `Passed: true`. | Checked on 2026-11-07 with the insight-skills-fixed guide's `margin-by-entity` script: its margins match an independent computation from the fixture's generator. Tasks can now check a read-only script's figures (`json.Script.Result…`), and must check for a returned `error` themselves. The 7 read-only targeted tasks still check statically, so that their runs stay comparable. |
| Relation expression `[Sales].[Region] = [Targets].[Region]` | **Works** (linked-cross-table-charts reference). | The other form, `[Left].[col] = [Right].[col]`, is still unchecked. |
| `table.AddColumns(new DataTableDataSource(right), new AddColumnsSettings(map, JoinType.LeftOuterJoin, ignored))` with the right-hand join key in `ignored` | **Empties the table**: no columns and 0 rows afterwards, with no error. Without the key in `ignored`, the table keeps one `Region` and gains only the other right-hand columns (here `Target`); the key is merged by itself. | The doc comment of the variant's `ensureColumnsJoinedOntoTable` in `guides/utils/dataflow.ts`, and the `join-flags-on-source.md` pattern, tell agents to put "the right-hand join key, which would duplicate the destination's key" in `ignoredColumns`; the helper's own code keeps the key out. An insight-skills trial of tableplot-with-target did this in run `knowledge-20261107-104900` and failed with "The column 'Region' does not exist". Verified with a probe through `run_verification`, both ways, on the fixture tables. Leave the key out of `ignoredColumns`. |

## Out of date with Spotfire

Statements of the insight-agent-skills prototype (commit `6ebb94b`) that Spotfire has moved past, checked against the
sf-engr-dxp source and the live `tools/list` on 2026-11-07. The fixed variant corrects them; see
[The fixed candidate](../knowledge/README.md#skills-built-in-capabilities-and-read-only-scripts).

| Statement | Where | Now |
| --- | --- | --- |
| No built-in adds a data table, a calculated column or a document property; such outcomes must be insight cards. | `patterns/agent-vs-builtin-tools.md` (decision matrix), `patterns/skill-runbook-over-agents.md` | The document verbs include `add_calculated_column`, `add_data_table`, `add_columns`, `add_rows`, `add_transformation`, `add_relation`, `add_document_property` and `set_property_value` (`src/Application/Ai/Tools/Reflection/Knowledge/EntityVerbs.cs`, `PropertyVerbs.cs`). |
| `create_document_entity` creates entities. | `patterns/agent-vs-builtin-tools.md`, `skill-runbook-over-agents.md` | Not a tool any more: entities are added through verbs (`add_page`, `add_visualization`, `add_layer`, …). |
| `invoke_document_verb` has sixteen verbs. | `patterns/agent-vs-builtin-tools.md` | Each entity lists its own verbs when described; there are more than 40. |
| A custom agent is needed for ranked findings, mid-run prompts and statistics beyond SQL. | `patterns/agent-vs-builtin-tools.md` | Read-only scripts compute and return results to the AI (`run_action` returns a ReadOnly script's Result), and a skill asks the user itself. |
| `run_sql` on the tool log is the auditable way to compute figures. | `patterns/agent-vs-builtin-tools.md`, `bundled-numerical-utility.md` | The fixed variant keeps every reported figure in a deterministic script, and leaves querying to exploration. |
| Library data functions can only run through action scripts. | (implied) | `describe_data_function`, `run_data_function` and `save_data_function` came with sf-engr-dxp `98d2a5c` (dev/AnalystMCP), and are in the live list of a Spotfire rebuilt from it. |
