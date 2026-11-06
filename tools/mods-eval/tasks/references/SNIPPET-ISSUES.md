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
Not snippet mistakes, but easy to get wrong:

- `CalculatedColumn` is not a `DataColumn` subtype in the TypeScript surface: `column.TryCast(CalculatedColumn)` does not compile. Use `column.As(CalculatedColumn)`, as its documentation says.
- `.NET` flag enums combine with `System.Enum`'s `Or(...)`, e.g. `BookmarkComponentFlags.FilterSettings.Or(BookmarkComponentFlags.MarkedRecords)`, not with `|`.
- Document properties are created with OutParam wrappers on purpose: both the baseline's `snippets/actions/set-document-property.ts` and the prototype's `utils/documentProperties.ts` pass the `OutParam` itself to `AddProperty` and set `Value` on it, and the runtime unwraps it. The prototype also warns that the 5-argument `CreateCustomPrototype(name, description, defaultValue, …)` overload passes a whole number as `Int32`, which Spotfire rejects as an invalid default. An earlier version of this list called the wrapper idiom a bug, and the editable-threshold-property reference used the 5-argument overload; both are corrected.
