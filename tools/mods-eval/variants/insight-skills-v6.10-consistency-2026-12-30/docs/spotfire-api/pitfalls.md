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

## Runtime environment

A script runs in a bare, isolated V8 engine with **no host runtime APIs**: no browser or DOM, no Node.js, no Web APIs;
only the standard ECMAScript built-ins, the Spotfire API and the script's arguments.

- **Logging:** only `console.log()` is there; `console.error`, `console.warn` and the others are not.
- **No "universal" Web APIs:** globals that browsers and Node share, such as `setTimeout`, `fetch`, `URL`,
  `TextEncoder`, `crypto`, `structuredClone` and `atob`/`btoa`, are undefined. Keep the code self-contained,
  plain ECMAScript.
- **Numbers cross into .NET as the narrowest type that holds them:** 3 as `Int32`, 1.5 as `Single`, 2.7 as
  `Double`. A .NET member typed `any` or `object` that checks the type rejects them: `StdfTableWriter.WriteValue`
  into a Double column throws "Cannot assign 3 to an object of type DoubleType". Write a table of computed values with
  `writeTable` (`guides/utils/tables.ts`).

## What the API does not have

The API is a subset of the Spotfire .NET API. For security and stability there is:

- no file I/O, no HTTP, no reflection and no threads;
- no event handlers, and no IronPython or JavaScript scripting APIs;
- no `async`/`await`: scripts are synchronous and have a time limit.

If something is not in `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/index/`, it does not exist. Tell the user instead of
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

## Expressions on chart axes

- **A drillable time axis is not a NEST of date parts.** `<Year([d]) NEST Quarter([d]) NEST Month([d])>` or
  `<[year] NEST [month]>` shows every combination at once and has no hierarchy slider. Bin one date column:
  `<BinByDateTime([d],"Year.Quarter.Month",2)>`, where `2` opens it on Month
  ([drillable time axis](guides/visualizations/drillable-time-axis.md)).
- **An aggregate inside an aggregate fails on an axis.** `Sum([value] / Count() OVER ([entity_id]))` evaluates in a
  calculated column, but on a value axis Spotfire draws "The expression is not valid." Put the inner part in a calculated
  column (e.g. a per-row weight `1 / Count() OVER ([entity_id])`), and aggregate that column on the axis:
  `Sum([value] * [Row share])`. Render the chart (`run_verification` with `render`) to see it: `RenderError` stays empty.