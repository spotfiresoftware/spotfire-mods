---
name: "datafunctions/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Match the pattern to the phase.** Insight phase → `executeMultiInputDataFunction` (transient, in-memory output). Live Preview / Recommendation phase that needs a refreshable output table on the document → `addPersistentDataFunction` (wraps `document.Data.DataFunctions.AddNew()` + `TableOutputBuilder` + `ExecuteSynchronously()`).
- **Insight phase: always go through `executeMultiInputDataFunction`** — the utility centralises reader management and `dispose()` cleanup. For the closed-set rule that bans direct `DataFunctionInvocationBuilder` construction and `DataFunctionTransformation` inside a `DataFlowBuilder` (with the three motivations behind it), see `dataflow.md` § "DataFunctionTransformation — do not use"; lint rules `E004` / `E005` enforce both halves.
- **Pass column names as scalar string inputs** — `in_time_column`, `in_value_column`, etc. — per the dynamic-resolution rule. The Python function reads `df[in_time_column]`, never `df["DateColumn"]`.
- **Multi-input as the insight-phase join surface** — the DataFlow API has no `JoinTransformation` / `UnionTransformation`, so the insight phase combines two tables by writing the join/union inside the Python data function and passing both tables via the `tables` array. (In the action script, `DataTable.AddColumns()` / `DataTable.AddRows()` are also available — see [dataflow.md § Joins and Unions Note](../dataflow/joins-and-unions-note.md).)
- **Resource cleanup** — for the transient path always call the returned `dispose()` in a `finally` block. The persistent path manages reader lifecycle internally; `ExecuteSynchronously()` returns when the output table is fully written.
- **Idempotency for persistent data functions** — `addPersistentDataFunction` reuses an existing output table by name. Pass `replaceExisting: true` only when inputs have actually changed and the function must be rebuilt.
- **Error handling** — check that the library item exists before loading the `DataFunctionDefinition` (the `searchLibraryForDataFunction` utility throws if not found).
- **Input validation** — verify input parameter names match the data function definition.
- **Built-in functions** — use `BuiltInDataFunction` constants when available; they still go through `executeMultiInputDataFunction` (pass the constant as the `definition` argument).
- **Output handling** — for the transient path, use `TryGetOutput()` for optional outputs.
