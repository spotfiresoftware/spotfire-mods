---
name: "dataflow/executing-data-functions-with-multiple-inputsoutputs"
title: "Executing Data Functions with Multiple Inputs/Outputs"
version: "1.0.0"
---

## Executing Data Functions with Multiple Inputs/Outputs

For data functions with multiple inputs/outputs, use `executeMultiInputDataFunction` from `src/utils/` (see **datafunctions.md § Reusable Multi-Input Execution Utility**) instead of inlining the builder logic.

```typescript
import { executeMultiInputDataFunction } from "../../utils/executeMultiInputDataFunction";

// Execute with mixed table + scalar inputs
const { invocation, dispose } = executeMultiInputDataFunction(
    dataFunctionDefinition,
    context.ImportContext,
    {
        tables: [
            { paramName: "in_target_df", table: targetTable },
            { paramName: "in_features_df", table: featuresTable }
        ],
        strings: [{ paramName: "in_target_column", value: "Target" }]
    }
);

try {
    const output = invocation.GetOutput("out_df");

    const cols: { [key: string]: Spotfire.Dxp.Data.DataRowReaderColumn } = {};
    for (const col of output.Columns) {
        cols[col.Name] = col;
    }
    while (output.MoveNext()) {
        const feature = cols["Feature"].Cursor.CurrentDataValue.ValidValue as string;
        const importance = cols["Importance"].Cursor.CurrentDataValue.ValidValue as number;
        // Process output data
    }
} finally {
    dispose();
}
```

### Handling Data Function Output by Phase

The output of a data function (`DataRowReader`) must be handled differently depending on the execution phase:

| Phase | Document writable? | Approach |
|-------|-------------------|----------|
| **Insight** | No (read-only) | Read the output in memory only. Do NOT import as a `DataTable`. |
| **Live Preview / Recommendation** | Yes | **Always** attach the data function persistently via the `addPersistentDataFunction` utility (wraps `document.Data.DataFunctions.AddNew()` + `TableOutputBuilder` + `ExecuteSynchronously()`). See datafunctions.md § Persistent Data Functions. |

#### Cross-phase parity: factor transformations into a shared helper

When the **same** aggregate (KPI tile value, headline number embedded in a thumbnail, etc.) is computed from the **same** data-function output in both the Insight phase (for thumbnails / live previews) and the Recommendation phase (for the embedded chart / KPI), the transformation chain MUST be factored into a single shared helper that both phases call. Computing the aggregate one way in JavaScript on the insight side (e.g. `rows.filter(r => r.is_underperformer).reduce(...)`) and a different way (e.g. via `PivotTransformation` over the persisted data-function output table) on the recommendation side is the natural generation default — and silently diverges the two phases on the value of the same KPI. The bug is invisible to type-checking and only surfaces in Spotfire at runtime, when the user notices the SVG thumbnail and the on-page KPI tile show different numbers for the same metric.

**Pattern.** A `addXxxSnapshotTransformations(dfb)` helper in `utils/<domain>.ts` is the **single source of truth** for the calc-column + `PivotTransformation` chain that produces the aggregate(s). Both phases call it against a `DataFlowBuilder` rooted at byte-identical source rows:

- The **Insight phase** roots the builder at the SBDF-backed `DataSource` returned from `readReaderAsSbdfStream(reader, dataManager).createSource()` (factory helper — see § "Re-using the SBDF buffer for multiple DataFlows" below for why a factory rather than `readRowsAsSbdfFileDataSource`'s single-use `DataSource`). The resulting one-row table feeds the SVG thumbnail or live-preview surface.
- The **Live Preview / Recommendation phase** roots the builder at `new DataTableDataSource(persistedTable)`, where `persistedTable` is the refreshable `DataTable` produced by `addPersistentDataFunction`. The resulting one-row table feeds the KPI tile / embedded chart.

Because both phases run the byte-identical transformation chain on the byte-identical row set, the thumbnail and the KPI tile show the same numbers. Any future change to the snapshot definition (new metric, filter tweak, etc.) is made in exactly one place.

```typescript
// utils/<domain>.ts — single source of truth for the snapshot computation.
export function addSnapshotTransformations(
    dfb: Spotfire.Dxp.Data.DataFlowBuilder,
): void {
    // ...AddCalculatedColumnTransformation(s) + PivotTransformation that
    // produces the one-row aggregate table consumed by both phases.
}

// scripts/<insight>.ts — Insight phase, transient DataFlows.
const reader = invocation.GetOutput("out_metrics");
const sbdf = readReaderAsSbdfStream(reader, dataManager);
try {
    // Flow 1 — typed rows for ranking / iteration.
    const rowsDfb = new DataFlowBuilder(sbdf.createSource(), context.ImportContext);
    const rows = buildAndExecuteFlow(rowsDfb, context.ImportContext);

    // Flow 2 — same source bytes, shared transformation helper for the snapshot.
    const snapshotDfb = new DataFlowBuilder(sbdf.createSource(), context.ImportContext);
    addSnapshotTransformations(snapshotDfb);
    const snapshot = buildAndExecuteFlow(snapshotDfb, context.ImportContext)[0];

    // ... feed `snapshot` into the SVG thumbnail.
} finally {
    sbdf.dispose();
}

// scripts/<recommendation>.ts — Live Preview / Recommendation phase,
// rooted at the persisted data-function output table.
const persistedTable = addPersistentDataFunction(document, definition, {
    name: "my_analysis",
    outputTables: { out_metrics: "field_health_metrics" },
    inputs: { /* ... */ },
})["out_metrics"];

const dfb = new DataFlowBuilder(
    new DataTableDataSource(persistedTable),
    importContext,
);
addSnapshotTransformations(dfb);  // ← byte-identical to the insight-phase call.
const snapshotTable = document.Data.Tables.Add("Field Health Snapshot", dfb.Build());
```

> **Design-level pattern:** see [`read-only-analysis.md`](../../../design-patterns/read-only-analysis.md) for when this pattern is mandatory in a TDD and which TDD sections it forces.

**Do not snapshot data function output via `Tables.Add(...)` in Live Preview / Recommendation phases.** That path:

- forces every output row into JavaScript memory and re-imports it as a CSV, which has a cost proportional to the output size;
- severs the data lineage — the resulting table is a one-shot import with no link back to the source columns, so the user cannot see how it was produced or refresh it when source data changes; and
- prevents the user from inspecting or adjusting the data function from *Data > Data Functions*.

Use `Tables.Add(...)` only for **fresh external data** (file/library imports, etc.) — never to materialize the output of a data function that just ran.

During the **Insight phase**, stream the output `DataRowReader` into an in-memory `DataSource` using `readRowsAsSbdfFileDataSource` from `utils/dataflow.ts`. The helper writes the reader into a `MemoryStream` via `DataManager.CreateDataWriter(SbdfDataWriter)` and wraps it in a `SbdfFileDataSource` you can feed into a new `DataFlowBuilder` without touching the document. SBDF preserves column data types and the rows are streamed directly — they are not first materialized as a JavaScript array.

> **Insight-phase only — do not hide this behind a builder that an action script calls.** `readRowsAsSbdfFileDataSource` produces a `SbdfFileDataSource` that has no link back to the data function. If an action script reaches it (directly, or via a `buildXxxDataFlow()` helper passed to `getOrCreateSupportingTable`), the resulting supporting table will be a one-shot SBDF import with no lineage — the user cannot inspect the computation from *Data > Data Functions* or refresh it when source data changes. Action scripts MUST use `addPersistentDataFunction` instead — see datafunctions.md § Persistent Data Functions and the paired-helper convention in § Sharing inputs between Insight and Action phases.
>
> The same constraint applies when the rows are **not** data-function output but are scalar values reduced from an existing DataTable in the document. Re-deriving them via `readRowsAsSbdfFileDataSource` produces a display table with no transformations and no lineage. Build the display table by rooting a fresh `DataFlowBuilder` at `new DataTableDataSource(existingTable)` instead — see [§ Deriving Display Tables from an Existing DataTable](#deriving-display-tables-from-an-existing-datatable).

**Usage — Insight phase (read output → feed into new DataFlow):**

```typescript
import { readRowsAsSbdfFileDataSource } from "../../utils/dataflow";

const reader = invocation.GetOutput("out_df");

// Stream the reader into an SBDF-backed in-memory DataSource that preserves
// column data types.
const ds = readRowsAsSbdfFileDataSource(reader, document.Data);
const dfb = new DataFlowBuilder(ds, context.ImportContext);
// ... add transformations, query further
```

**Usage — Live Preview / Recommendation phase (materialize as a refreshable document table):**

```typescript
import { addPersistentDataFunction, searchLibraryForDataFunction } from "../../utils/datafunction";

const definition = searchLibraryForDataFunction(importContext, "My Analysis", "Pump Health Agent");
const outputs = addPersistentDataFunction(document, definition, {
    name: "my_analysis",
    outputTables: { out_df: "analysis_results" },
    inputs: { columns: [{ paramName: "in_values", table: sourceTable, columns: valueCols }] },
});
// outputs["out_df"] is a refreshable DataTable preserving data lineage to its inputs.
```

#### Re-using the SBDF buffer for multiple DataFlows

`readRowsAsSbdfFileDataSource` is **single-use**: the returned `DataSource` can drive exactly one `DataFlow`. `SbdfFileDataSource` takes ownership of the underlying stream and closes it after the consuming `DataFlow` finishes, so building a second `DataFlowBuilder` against the same `DataSource` raises `Cannot access a closed Stream` on the second `Build().Connect(...)`.

When one data-function execution must feed multiple sequential `DataFlow`s — most commonly the cross-phase parity case above (Insight phase reads typed rows for ranking AND applies the shared `addXxxSnapshotTransformations` helper for headline aggregates) — use `readReaderAsSbdfStream(reader, dataManager)` instead. It captures the SBDF bytes once and returns `{ createSource, dispose }`, where each `createSource()` call wraps the captured bytes in a brand-new `MemoryStream`:

```typescript
import { readReaderAsSbdfStream } from "../../utils/dataflow";

const reader = invocation.GetOutput("out_metrics");
const sbdf = readReaderAsSbdfStream(reader, document.Data);
try {
    // Each createSource() returns a fresh, single-use SbdfFileDataSource
    // backed by an independent MemoryStream over the same captured bytes.
    const rowsDfb = new DataFlowBuilder(sbdf.createSource(), context.ImportContext);
    // ... read rows for ranking.

    const snapshotDfb = new DataFlowBuilder(sbdf.createSource(), context.ImportContext);
    addSnapshotTransformations(snapshotDfb);
    // ... read aggregates for the thumbnail.
} finally {
    sbdf.dispose();
}
```

> **ClearScript host-object pitfalls when copying byte buffers.** The Spotfire ambient `System.IO` typings only expose a small subset of the BCL — the obvious copy paths are not reachable from script and each fails differently at runtime:
>
> | Attempted call | Failure mode |
> |---|---|
> | `new System.IO.MemoryStream(byteArray, false)` | `Type 'System.IO.MemoryStream' has no constructor that matches the specified arguments` |
> | `byteArray.Length` | `The property get method is unavailable or inaccessible` |
> | `freshStream.Write(byteArray, 0, byteArray.Length)` | `Stream.Write is not a function` |
>
> The only path that works without `as any` casts is the `BinaryWriter` round-trip used inside `readReaderAsSbdfStream`:
>
> ```typescript
> const fresh = new System.IO.MemoryStream();
> const bw = new System.IO.BinaryWriter(fresh);
> bw.Write(bytes);   // BinaryWriter.Write(byte[]) — the one declared overload reachable from script.
> bw.Flush();
> fresh.Position = 0;
> ```
>
> Use the helper rather than re-implementing the copy at the call site.
