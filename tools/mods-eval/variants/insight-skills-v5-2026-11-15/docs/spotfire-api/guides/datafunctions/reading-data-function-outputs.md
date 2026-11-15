---
name: "datafunctions/reading-data-function-outputs"
title: "Reading Data Function Outputs"
version: "1.0.0"
---

## Reading Data Function Outputs

Prefer `readInvocationOutput` (from `utils/datafunction.ts`) for the common case — it reads one named table output into an array of plain row objects, handling the `DataRowReader` column-map + `MoveNext` loop and the `HasValidValue` / `ValidValue` extraction internally.

```typescript
import { readInvocationOutput } from "../../utils/datafunction";

const rows = readInvocationOutput(invocation, "result_table");
for (const row of rows) {
    const feature = row["Feature"] as string;
    const importance = row["Importance"] as number;
    // …
}
```

For advanced cases (streaming very large outputs, custom DataValue handling, multiple outputs in one pass) you can drop down to the underlying `DataRowReader` API:

```typescript
function readDataFunctionOutput(invocation: Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocation) {
    // Get output by name
    const output = invocation.GetOutput("result_table");
    
    // Build column map for easy access
    const cols: { [key: string]: Spotfire.Dxp.Data.DataRowReaderColumn } = {};
    for (const col of output.Columns) {
        cols[col.Name] = col;
    }
    
    const results: any[] = [];
    
    while (output.MoveNext()) {
        const row: any = {};
        
        for (const colName of Object.keys(cols)) {
            const dataValue = cols[colName].Cursor.CurrentDataValue;
            
            // Use .HasValidValue (NOT .IsValid — they behave differently)
            if (dataValue.HasValidValue) {
                row[colName] = dataValue.ValidValue;
            } else {
                row[colName] = null;
            }
        }
        
        results.push(row);
    }
    
    return results;
}
```

### When NOT to use `readInvocationOutput` — streaming aggregates over large outputs

`readInvocationOutput` materializes the named output table into a plain-JS array of row objects: every cell crosses the CLR/JS boundary individually. This is the right primitive when the output is small (rule of thumb: ≲ 5 000 rows × ≲ 10 columns) **and** the consumer genuinely needs the full table.

For larger outputs where the consumer only needs an aggregate (a count, a `Set` of distinct ids, a min/max, a top-k, …), do **not** materialize the table. Stream the underlying `DataRowReader` and touch only the columns your aggregate needs. The rest of the columns never have their per-row `Cursor.CurrentDataValue` read, so the boundary cost stays proportional to `rows × columns-actually-read` instead of `rows × allColumns`.

Use `withInvocationOutputReader` (from `utils/datafunction.ts`) to manage the reader lifecycle — it opens `invocation.GetOutput(outputName)`, hands the `DataRowReader` to your callback, and `Dispose()`s it on exit (including on exception). The callback resolves the columns it cares about from `reader.Columns` and reads only those `Cursor.CurrentDataValue`s inside the `MoveNext()` loop.

```typescript
import { withInvocationOutputReader } from "../../utils/datafunction";

const ids = new Set<unknown>();
const rowCount = withInvocationOutputReader(invocation, "<output_name>", reader => {
    // Sparse column lookup — resolve only the columns the aggregate needs.
    // (Do NOT iterate `reader.Columns` to build a full {name → column} map for
    // large outputs; that resolves every column even though most are unused.)
    let waferIdCol: Spotfire.Dxp.Data.DataRowReaderColumn | undefined;
    let flagCol: Spotfire.Dxp.Data.DataRowReaderColumn | undefined;
    for (const col of reader.Columns) {
        const name = col.Name as unknown as string;
        if (name === opts.waferIdColumn) { waferIdCol = col; }
        else if (name === "is_flagged") { flagCol = col; }
    }
    if (!waferIdCol || !flagCol) {
        throw new Error("Required output columns are missing.");
    }

    let n = 0;
    while (reader.MoveNext()) {
        n++;
        const flag = flagCol.Cursor.CurrentDataValue;
        if (flag.HasValidValue && flag.ValidValue === 1) {
            const id = waferIdCol.Cursor.CurrentDataValue;
            if (id.HasValidValue) { ids.add(id.ValidValue); }
        }
    }
    return n;
});
```

**Sizing rule.** If the data function's output table can grow with user data (one row per measurement, per part, per second, per pixel — anything that scales with input cardinality), assume the streaming path is required. `readInvocationOutput` is acceptable for small fixed-size outputs (a single ranked-features table, a single coefficients vector, an N-row summary where N is bounded by, say, the number of equipment chambers).

**Pitfall — `readInvocationOutput` hangs on large outputs.** Every cell crosses the CLR/JS boundary individually. A 300 000-row × 17-column output materializes ~5 M boundary crossings and appears to hang for minutes (no log output, no error — the mod-runner appears frozen). A toy-data smoke test will not surface this: the failure only reproduces against realistic data volumes. If the consumer only needs an aggregate, stream the `DataRowReader` directly and touch only the columns the aggregate needs.
