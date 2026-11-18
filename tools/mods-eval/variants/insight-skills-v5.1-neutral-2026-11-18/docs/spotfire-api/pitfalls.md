# Pitfalls

The mistakes that are easy to make with the Action Mods API, and how to avoid them. Most come from
the API being .NET under a TypeScript surface. Based on the
[action mods FAQ](https://spotfiresoftware.github.io/spotfire-mods/docs/action-mods/faq/).
Add new pitfalls here when you find them.

## Names that don't exist

Agents keep guessing these. Each guess fails to compile (`error TS2339` or `TS2551`); the right code, copy-ready, is in
the guide linked.

| Guess | Use | Code |
| --- | --- | --- |
| `DataValueCursor.Create(col).CurrentValue` | a typed cursor (`CreateNumeric`, `CreateFormatted`, `CreateTime`) and `CurrentValue`, or the generic cursor's `CurrentDataValue.ValidValue` | [reading-data-values](guides/dataflow/reading-data-values.md) |
| `cursor.HasValue` | `cursor.IsCurrentValueValid` | same |
| `dateTime.getFullYear()`, a JS `Date` | a .NET `System.DateTime`: `.Year`, `.Month`, `.Day` | same |
| `DataType.IsDate`, `IsDateTime`, `IsDateOrDateTime` | `dataType === DataType.Date` (or `DataType.DateTime`), `dataType.IsTime`, `dataType.IsNumeric` | same |
| `chart.Colorings`, a `CategoryKey` from `spotfire/dxp/data` | `chart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey(...), Color.FromArgb(...))`, `CategoryKey` from `spotfire/dxp/application/visuals`, `Color` from `system/drawing` | [bar-chart-colors-and-layout](guides/visualizations/bar-chart-colors-and-layout.md) |
| `BarLayout`, `SideBySide`, `ClusteredBars` | `chart.StackMode = StackMode.None` (side by side), `StackMode.Stack` | same |
| `chart.CategoryAxis`, `chart.ValueAxis`, `chart.Id` | `chart.XAxis`, `chart.YAxis`, `chart.Visual?.Id` | same |
| `document.Properties.SetProperty`, `GetProperty` | `document.Properties.Set(name, value)`, `.Get(name)`, once the property is registered | [document properties](guides/action/document-properties.md) |
| `IsNull`, `Coalesce` in an expression | `SN(value, fallback)`, `If([x] Is Null, ...)` | [expression language](expression-language.md) |
| `bookmark.Name` on an item of `document.Bookmarks` (`Property 'Name' does not exist on type 'Bookmark'`) | the `BookmarkManager`'s bookmarks: `application.GetService(BookmarkManager).GetBookmarks()` returns `AnalyticItems.Bookmark`, which has `Name`; the `document.Bookmarks` items are another class | [bookmarks](guides/action/bookmarks.md) |
| `document.Properties.Contains(name)`, `DataPropertyRegistry.Contains` | `document.Data.Properties.TryGetProperty(DataPropertyClass.Document, name, out)`, or the helpers in `utils/documentProperties.ts` | [document properties](guides/action/document-properties.md) |
| `axis.Scale.Reverse` | `axis.Reversed` (on the axis, e.g. `chart.YAxis.Reversed = true`) | — |
| `chart.XAxis.LabelOrientation` | `barChart.LabelOrientation` (on the bar chart) | — |
| `LimitingMarkingsEmptyBehavior.ShowNothing` | `ShowEmpty`, `ShowMessage` (with a message) or `ShowAll` | [drill-down](guides/action/pattern-2--detail-visualization-filter-by-source-marking-own-selection-for-drill-down.md) |
| `page.ActiveVisualReference = treemap` ("Invalid property assignment") | `page.ActiveVisualReference = treemap.Visual!` | [chart-data-from-two-tables](guides/visualizations/chart-data-from-two-tables.md) |
| `treemap.ColorAxis.Expression = "[status]"` ("Categorical expression not allowed") | an aggregate: `"First([status])"` | same |
| `Sum([other_table].[col])` on an axis of a chart of another table | accepted, then ignored: bring the column into the chart's table first | same |
| a tag stored in a document property and parsed by a calculated column | a tag column: `table.Columns.AddTagsColumn(name, values)`, `column.As(TagsColumn).Tag(value, rows)` | [tag-columns](guides/action/tag-columns.md) |

## .NET collections are not JavaScript arrays

Collections such as `DataColumnCollection`, `PageCollection` or `VisualCollection` can be iterated,
but not indexed with `[i]`, and they have no `map`, `filter` or `length`. Use `for...of`, or
`Array.from` to make a JavaScript array:

```ts
for (const column of table.Columns) { /* ... */ }

const names = Array.from(table.Columns, (column) => column.Name);
const firstVisual = Array.from(page.Visuals)[0];
```

## Indexers are `Item.get` and `Item.set`

A C# indexer, `collection[key]`, is the `Item` property. For a key that does not exist, `get`
**throws**, e.g. "The column 'Sales' does not exist in the collection" (verified in Spotfire 74.0
for `Columns` and `Tables`). Check first with `Contains`, or use `TryGetValue` (below):

```ts
if (!table.Columns.Contains("Sales")) {
    return { error: "The table has no column named Sales." };
}
const sales = table.Columns.Item.get("Sales")!;
```

## `out` parameters need `OutParam`

C# `Try...` methods return `false` and set an `out` parameter. Create an `OutParam` of the target
type, pass its `out` field, and read `value`:

```ts
import { DataTable } from "spotfire/dxp/data";

const table = OutParam.create(DataTable);
if (document.Data.Tables.TryGetValue("Sales", table.out)) {
    console.log(table.value.RowCount);
}
```

`RefParam.create(Type)` works the same way for `ref` parameters, with `.ref` instead of `.out`.

## Typed arrays where the API expects an array or `IEnumerable<T>`

.NET arrays are typed and JavaScript arrays are not. Where the API expects an array or
`IEnumerable<T>`, create one with `TypedArray.create`:

```ts
import { DataColumnSignature } from "spotfire/dxp/data";

pivot.IdentityColumns = TypedArray.create(DataColumnSignature, [new DataColumnSignature(column)]);
```

## Callbacks are .NET delegates

Where the API expects a callback, construct the delegate type with the type arguments first and
the JavaScript function last:

```ts
import { DataColumn } from "spotfire/dxp/data";

const numeric = table.Columns.FindAll(new System.Predicate(DataColumn, (c) => c.DataType.IsNumeric));
```

## Casting

`Cast(Type)` and `TryCast(Type)` change a .NET object to a more specific type. `TryCast` returns
`null` when the object is not of that type, and `Cast` throws. For visuals, use `As(Type)`:

```ts
import { DataMarkingSelection } from "spotfire/dxp/data";
import { BarChart } from "spotfire/dxp/application/visuals";

const barChart = visual.As(BarChart);           // null if the visual is not a bar chart
const marking = selection.TryCast(DataMarkingSelection);
```

Values typed as `unknown` or `object`, such as `DataProperty.Value`, are narrowed with `typeof`
instead.

## Things can be `null`

Members such as `ActivePageReference` or `ActiveDataTableReference` are `null` in some analyses,
e.g. one without pages. Handle `null` with `?.` or an early return instead of `!`, and do not turn
off `strict` in `tsconfig.json`:

```ts
const page = document.ActivePageReference;
if (!page) {
    return { error: "The analysis has no active page." };
}
```

## Transactions

- A script runs in a transaction by default (`wrapInTransaction`, default `true`): all its changes
  are one undo step, and an unhandled error rolls them back.
- Some methods, such as `application.Save` and `ExecuteInvisibleTransaction`, are not allowed in a
  transaction. Their documentation says so. A script that calls them sets
  `"wrapInTransaction": false` and groups its changes with
  `document.Transactions.ExecuteTransaction(new System.Action(() => { ... }))`.
- Read-only scripts run on a snapshot, get no `application` and never set `wrapInTransaction`.

## Capabilities

Members tagged with an extended capability need it in the manifest `capabilities` array: for
example `LibraryRead` for searching the library, `LibraryWrite` for saving to it, and `AI` for
AI services. The user is told about these capabilities when asked to trust the mod.

## What the API does not have

The API is a subset of the Spotfire .NET API. For security and stability there is:

- no file I/O, no HTTP, no reflection and no threads;
- no event handlers, and no IronPython or JavaScript scripting APIs;
- no browser APIs, such as `setTimeout`, `fetch` or `localStorage`;
- no `async`/`await`: scripts are synchronous and have a time limit.

If something is not in `docs/spotfire-api/index/`, it does not exist. Tell the user instead of
working around it.

## Porting IronPython

The type and member names are the same as in IronPython. The differences:

| IronPython | TypeScript |
| --- | --- |
| `from Spotfire.Dxp.Data import DataTable` | `import { DataTable } from "spotfire/dxp/data";` |
| Global `Document`, `Application` | `document` and `application` parameters of the script function |
| Script parameters | `parameters` in the manifest, typed in the generated `env.d.ts` |
| `visual.As[BarChart]()` | `visual.As(BarChart)` |
| `coll[key]` | `coll.Item.get(key)` |
| `found, t = coll.TryGetValue(key)` | `OutParam`, see above |
| `List[T]([a, b])` | `TypedArray.create(T, [a, b])` |
| `print(x)` | `console.log(x)` |

## Results returned to the AI

- Return plain JavaScript values: numbers, strings, booleans, arrays and objects. Convert .NET
  values first, e.g. `column.DataType.Name` instead of `column.DataType`.
- Keep results small. Cap the number of rows, as `snippets/tools/get-marked-rows.ts` does, and
  do not return whole tables.
- Return `{ error: "..." }` with what the AI should do differently, rather than throwing.
