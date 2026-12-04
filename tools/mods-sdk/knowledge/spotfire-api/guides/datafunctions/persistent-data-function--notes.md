---
name: "datafunctions/persistent-data-function--notes"
title: "Persistent data function — notes"
version: "1.0.0"
---

## Persistent data function — notes

- **Output coverage is enforced.** Every table-typed output parameter on the definition must appear as a key in `outputTables`; unknown keys also throw. This catches drift between the data function's signature in the library and the action script.
- **Column bindings require their source table.** `columns: [{ paramName, table, columns }]` — `DataColumn.NameEscapedForExpression` escapes only the local column identifier, so the utility prepends `table.NameEscapedForExpression` to produce the fully qualified `[Table].[Column]` form required by the data function. All columns in a single binding must therefore belong to the same table.
- **`tables`** binds every column of the supplied table; pass a pre-filtered `DataTable` if you need a narrower view.
- **Scalar inputs** are converted to literal expressions internally (strings quoted and escaped, booleans → `True`/`False`, integers truncated). The [roles, not names](../../../design-patterns/roles-not-names.md) rule still applies — pass column names as string values, not embedded inside Python.
- **Idempotency.** By default `addPersistentDataFunction` reuses existing output tables when **all** of them are already present and returns the same map. Set `replaceExisting: true` when input bindings have changed and the function must be rebuilt — the existing data function and all of its output tables are removed first.
- **`ExecuteSynchronously()`** is called internally — the utility returns only after every output table is materialized, so callers can reference them from new visuals immediately.
- **Do not use `executeMultiInputDataFunction` here.** It bypasses the document, so the outputs never become real tables and visuals cannot reference them. Use it only in the Insight phase.
