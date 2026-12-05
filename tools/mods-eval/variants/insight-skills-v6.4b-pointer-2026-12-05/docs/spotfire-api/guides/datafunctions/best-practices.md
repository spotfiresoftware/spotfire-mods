---
name: "datafunctions/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Match the pattern to the script.** Read-only script → `executeMultiInputDataFunction` (transient, in-memory output). Action script that needs a refreshable output table on the document → `addPersistentDataFunction` (wraps `document.Data.DataFunctions.AddNew()` + `TableOutputBuilder` + `ExecuteSynchronously()`).
- **Read-only script: always go through `executeMultiInputDataFunction`** — the utility centralises reader management and `dispose()` cleanup.
- **Pass column names as scalar string inputs** — `in_time_column`, `in_value_column`, etc.; see [Column names as parameters](#column-names-as-parameters). The Python function reads `df[in_time_column]`, never `df["DateColumn"]`.
- **Multi-input as the read-only script's join surface** — the DataFlow API has no `JoinTransformation` / `UnionTransformation`, so a read-only script combines two tables by writing the join/union inside the Python data function and passing both tables via the `tables` array. (In the action script, `DataTable.AddColumns()` / `DataTable.AddRows()` are also available — see [dataflow.md § Joins and Unions Note](../dataflow/joins-and-unions-note.md).)
- **Resource cleanup** — for the transient path always call the returned `dispose()` in a `finally` block. The persistent path manages reader lifecycle internally; `ExecuteSynchronously()` returns when the output table is fully written.
- **Idempotency for persistent data functions** — `addPersistentDataFunction` reuses an existing output table by name. Pass `replaceExisting: true` only when inputs have actually changed and the function must be rebuilt.
- **Error handling** — check that the library item exists before loading the `DataFunctionDefinition` (the `searchLibraryForDataFunction` utility throws if not found).
- **Input validation** — verify input parameter names match the data function definition.
- **Built-in functions** — use `BuiltInDataFunction` constants when available; they still go through `executeMultiInputDataFunction` (pass the constant as the `definition` argument).
- **Output handling** — for the transient path, use `TryGetOutput()` for optional outputs.

## Column names as parameters

A data function never names a column of the user's data. The script receives each column name as a parameter (see [roles, not names](../../../design-patterns/roles-not-names.md)) and passes it on as a scalar string input, rather than hardcoding it inside the Python script.

```typescript
// Data function receives column names as string parameters.
// timeColumn, valueColumn and groupColumn are the script's own column parameters.
const inputParams = [
    { name: "in_df", value: dataFlowSource },
    { name: "in_time_column", value: timeColumn },
    { name: "in_value_column", value: valueColumn },
    { name: "in_group_column", value: groupColumn },
];
```
