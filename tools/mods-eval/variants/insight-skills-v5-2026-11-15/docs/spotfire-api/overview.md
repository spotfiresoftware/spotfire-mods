# Object model overview

## Entry point

A script is a function registered with `RegisterEntryPoint`. Its single parameter is an object
with `document`, `application` (not for read-only scripts) and the parameters declared in the
manifest, typed by the generated `env.d.ts`:

```ts
import { DataTable } from "spotfire/dxp/data";

function myScript({ document, dataTable }: MyScriptParameters) {
    // ...
}

RegisterEntryPoint(myScript);
```

## Navigation

```text
document                                  Spotfire.Dxp.Application.Document
├─ Data                                   DataManager
│  ├─ Tables                              DataTableCollection → DataTable
│  │  └─ table.Columns                    DataColumnCollection → DataColumn
│  │     ├─ column.DataType               DataType (Name, IsNumeric, …)
│  │     └─ column.Properties             DataColumnProperties (CalculatedExpression, …)
│  ├─ Markings                            DataMarkingSelectionCollection → DataMarkingSelection
│  ├─ DataFunctions                       DataFunctionCollection
│  └─ Properties                          DataPropertyRegistry (property definitions)
├─ Properties                             DocumentProperties (document property values)
├─ FilteringSchemes                       FilteringSchemeCollection
├─ Pages                                  PageCollection → Page
│  └─ page.Visuals                        VisualCollection → Visual
│     └─ visual.As(BarChart)              the typed visualization, or null
├─ ActivePageReference                    Page | null
├─ ActiveVisualReference                  Visual | null
├─ ActiveDataTableReference               DataTable | null
├─ ActiveMarkingSelectionReference        DataMarkingSelection | null
└─ ActiveFilteringSelectionReference      DataFilteringSelection | null
```

- `Active…Reference` members are `null` when there is nothing active, e.g. an analysis with no
  pages. Handle `null` with `?.` or an early `return { error: "…" }`.
- Rows are selected with index sets: `marking.GetSelection(table)` returns a `RowSelection`, and
  `AsIndexSet()` turns it into the rows to read.
- Values are read with cursors: create a `DataValueCursor` for each column, then iterate
  `table.GetRows(…)`.

## Modules

Import types from the ES module that matches their .NET namespace, lower-cased:
`Spotfire.Dxp.Data.Transformations` → `"spotfire/dxp/data/transformations"`. The main ones:

| Module | What is in it |
| --- | --- |
| `spotfire/dxp/application` | `Document`, `Page`, `Visual`, `DocumentProperties`, the application |
| `spotfire/dxp/application/visuals` | Visualization types (`BarChart`, `ScatterPlot`, `CrossTablePlot`, …), axes, coloring |
| `spotfire/dxp/application/visuals/*` | Reference lines, maps, layers, styles, value renderers, wafer maps |
| `spotfire/dxp/application/filters` | Filters and filtering schemes |
| `spotfire/dxp/application/insights` | Insight agents and user interaction |
| `spotfire/dxp/application/layout` | Page layout |
| `spotfire/dxp/data` | `DataTable`, `DataColumn`, `DataType`, markings, row selections, cursors, `DataColumnSignature` |
| `spotfire/dxp/data/transformations` | Pivot, unpivot and other data table transformations |
| `spotfire/dxp/data/datafunctions` | Data functions |
| `spotfire/dxp/data/import` | Data sources, e.g. adding a table from the library |
| `spotfire/dxp/data/expressions` | Expression helpers |
| `spotfire/dxp/framework/documentmodel` | `DocumentNode`, transactions |
| `spotfire/dxp/framework/library` | The Spotfire library (needs `LibraryRead`/`LibraryWrite`) |
| `spotfire/dxp/framework/ai` | AI services (needs `AI`) |
| `system`, `system/collections/generic`, `system/drawing` | .NET types: `Guid`, `DateTime`, `Action`, `Predicate`, `List`, `Color`, … |

All modules are declared at the end of `api.d.ts`: grep for `declare module "spotfire/`.

## Global helpers

These are available without import:

| Helper | Use |
| --- | --- |
| `RegisterEntryPoint(fn)` | Registers the script's function |
| `OutParam.create(Type)` | .NET `out` parameters, e.g. `TryGetValue` |
| `RefParam.create(Type)` | .NET `ref` parameters |
| `TypedArray.create(Type, items)` | A typed .NET array, where the API expects an array or `IEnumerable<T>` |
| `x.Cast(Type)`, `x.TryCast(Type)` | Casts a .NET object to another type |
| `collection.Item.get(key)` | .NET indexers |
| `console.log(…)` | Logging |

## Manifest parameter types

Script parameters are declared in the manifest with these types, and arrive as the
TypeScript types shown:

| Manifest type | TypeScript type |
| --- | --- |
| `String`, `Boolean` | `string`, `boolean` |
| `Integer`, `Real`, `SingleReal`, `Currency` | `number` |
| `LongInteger` | `BigInt` |
| `DateTime`, `Date`, `Time`, `TimeSpan` | `System.DateTime`, `System.TimeSpan` |
| `DataTable`, `DataColumn` | `Spotfire.Dxp.Data.DataTable`, `DataColumn` |
| `Page`, `Visualization` | `Spotfire.Dxp.Application.Page`, `Visual` |
| `DataViewDefinition` | `ActionDataViewDefinition` |

Prefer `DataTable` and `DataColumn` to a `String` with a name: Spotfire resolves them, and the
script gets a valid object.
