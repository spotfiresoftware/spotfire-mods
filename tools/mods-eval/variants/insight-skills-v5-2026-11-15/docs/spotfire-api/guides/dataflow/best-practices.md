---
name: "dataflow/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Background execution**: Data flows not added to the document can run in background threads
- **Code reuse**: The same DataFlow builder can be shared by the insight and action phases **only when the flow is a pure DataFlow** (calculated columns, filters, joins via `DataTable.AddColumns`, etc.). When the flow's only computation is a data-function call, split the helper into a `readXxxRows` / `addOrReuseXxxTable` pair so the action phase uses `addPersistentDataFunction` — see datafunctions.md § Sharing inputs between Insight and Action phases.
- **Resource cleanup**: Always dispose readers and connections in a `finally` block
- **Column mapping**: Use a dictionary to map column names to readers for efficient access
- **Transformation chaining**: Build complex pipelines by adding multiple transformations sequentially
- **Inspect columns**: Use `getDataSourceColumns()` to debug and verify transformations
- **Data function inputs**: For scalar inputs use `DataValue.Create`; for table inputs use `DataRowReader` from data flows or data sources
