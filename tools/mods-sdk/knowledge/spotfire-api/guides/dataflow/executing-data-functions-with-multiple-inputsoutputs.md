---
name: "dataflow/executing-data-functions-with-multiple-inputsoutputs"
title: "Executing Data Functions with Multiple Inputs/Outputs"
version: "2.0.0"
---

## Executing Data Functions with Multiple Inputs/Outputs

Use the utilities in [`utils/datafunction.ts`](../utils/datafunction.ts) instead of inlining the builder logic. Which one
depends on the script:

| Script | Document | Approach |
|-------|-------------------|----------|
| **Read-only script** | Not changed | Run the data function with `executeMultiInputDataFunction` and read its output in memory. Do not add a `DataTable`. |
| **Action script** that shows the output | Changed | Attach the data function with `addPersistentDataFunction`, so its outputs are refreshable tables the user can inspect under *Data > Data function properties*. |

### Read-only script: run it and read the output

```typescript
import { executeMultiInputDataFunction, readInvocationOutput } from "../../utils/datafunction";
import { getImportContext } from "../../utils/services";

const importContext = getImportContext(document);
const { invocation, dispose } = executeMultiInputDataFunction(definition, importContext, {
    tables: [
        { paramName: "in_target_df", table: targetTable },
        { paramName: "in_features_df", table: featuresTable },
    ],
    strings: [{ paramName: "in_target_column", value: "Target" }],
});
try {
    const rows = readInvocationOutput(invocation, "out_df"); // [{ Feature: "...", Importance: 0.42 }, ...]
    // Rank, filter or summarize the rows, and return a compact result.
} finally {
    dispose();
}
```

To run transformations over the output without touching the document, stream the output `DataRowReader` into an
in-memory `DataSource` with `readRowsAsSbdfFileDataSource(reader, document.Data)` from
[`utils/dataflow.ts`](../utils/dataflow.ts), and root a new `DataFlowBuilder` at it. SBDF keeps the column types, and
the rows are never copied into a JavaScript array.

### Action script: attach the data function

```typescript
import { addPersistentDataFunction, searchLibraryForDataFunction } from "../../utils/datafunction";
import { getImportContext } from "../../utils/services";

const definition = searchLibraryForDataFunction(getImportContext(document), "My Analysis");
if ("error" in definition) return definition;
const outputs = addPersistentDataFunction(document, definition, {
    name: "My analysis",
    outputTables: { out_df: "Analysis results" },
    inputs: { columns: [{ paramName: "in_values", table: sourceTable, columns: valueColumns }] },
    replaceExisting: true, // the inputs come from this run's arguments
});
// outputs["out_df"] is a refreshable DataTable linked to its inputs.
```

On a rerun with `replaceExisting: true` the helper writes into the existing output tables, so the charts on them stay
bound. Never remove an output table to add it again.

Do not copy a data function's output into a new table with `Tables.Add(...)` in an action script. That path:

- reads every output row into the script and imports it again, at a cost proportional to the output size;
- cuts the lineage: the table is a one-time import with no link to its inputs, so the user cannot see how it was
  produced or refresh it when the source data changes; and
- hides the data function from the user.

The same holds for an action script that reaches `readRowsAsSbdfFileDataSource`, directly or through a shared builder:
its table is a one-time import too. Use `addPersistentDataFunction`. When the rows are not data-function output but come
from an existing table, root a `DataFlowBuilder` at `new DataTableDataSource(existingTable)` instead: see
[Deriving display tables from an existing DataTable](deriving-display-tables-from-an-existing-datatable.md).

### The same figures in a read-only and an action script

When a read-only script and an action script show the same figure computed from the same data-function output, put the
transformations in one helper, `addXxxTransformations(dfb)` in `utils/<domain>.ts`, and call it from both scripts.
Computing the figure in JavaScript in one script and with transformations in the other gives two numbers for the same
figure, and type checks don't catch it.

- The read-only script roots its builder at the in-memory output (`readReaderAsSbdfStream(...).createSource()`).
- The action script roots its builder at `new DataTableDataSource(outputs["out_df"])`, the table
  `addPersistentDataFunction` returned, and adds the result with `addOrReplaceTable` from
  [`utils/tables.ts`](../utils/tables.ts), under a fixed name.

See [`read-only-analysis.md`](../../../design-patterns/read-only-analysis.md) for when to split a feature this way.

### Re-using the SBDF buffer for multiple DataFlows

`readRowsAsSbdfFileDataSource` is **single-use**: the returned `DataSource` can drive exactly one `DataFlow`.
`SbdfFileDataSource` takes ownership of the underlying stream and closes it after the consuming `DataFlow` finishes, so
a second `DataFlowBuilder` on the same `DataSource` raises `Cannot access a closed Stream` on the second
`Build().Connect(...)`.

When one data-function run feeds several `DataFlow`s, use `readReaderAsSbdfStream(reader, document.Data)` instead. It
captures the SBDF bytes once and returns `{ createSource, dispose }`; each `createSource()` wraps the bytes in a new
`MemoryStream`:

```typescript
import { buildAndExecuteFlow, readReaderAsSbdfStream } from "../../utils/dataflow";

const sbdf = readReaderAsSbdfStream(invocation.GetOutput("out_metrics"), document.Data);
try {
    const rows = buildAndExecuteFlow(new DataFlowBuilder(sbdf.createSource(), importContext), importContext);

    const summaryDfb = new DataFlowBuilder(sbdf.createSource(), importContext);
    addSummaryTransformations(summaryDfb);
    const summary = buildAndExecuteFlow(summaryDfb, importContext)[0];
} finally {
    sbdf.dispose();
}
```

> **Copying byte buffers.** The `System.IO` types the API exposes are a small subset, and the obvious copy paths fail
> at run time:
>
> | Attempted call | Failure |
> |---|---|
> | `new System.IO.MemoryStream(byteArray, false)` | `Type 'System.IO.MemoryStream' has no constructor that matches the specified arguments` |
> | `byteArray.Length` | `The property get method is unavailable or inaccessible` |
> | `freshStream.Write(byteArray, 0, byteArray.Length)` | `Stream.Write is not a function` |
>
> The path that works is the `BinaryWriter` round-trip inside `readReaderAsSbdfStream`. Use the helper rather than
> copying at the call site.
