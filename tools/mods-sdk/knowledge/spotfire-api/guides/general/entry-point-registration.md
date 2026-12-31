---
name: "general/entry-point-registration"
title: "Entry Point Registration"
version: "2.0.0"
---

## Entry Point Registration

Every script must register its entry point function. Its one argument holds `document` and the parameters the
manifest declares for it; an action script also gets `application`. The `...Parameters` type is generated from the
manifest.

A read-only script, which reads a snapshot of the analysis and returns its result:

```typescript
function sales_summary({ document, dataTable }: Sales_summaryParameters) {
    // Read, compute, and return a compact result (or { error }).
    return { rowCount: dataTable.RowCount };
}

// REQUIRED: Register the entry point
RegisterEntryPoint(sales_summary);
```

An action script, which changes the analysis:

```typescript
function my_action({ document, application }: My_actionParameters) {
    // Your action logic here
}

RegisterEntryPoint(my_action);
```
