---
name: "action/choosing-addnew-vs-as-casts-for-visuals"
title: "Choosing AddNew vs As casts for visuals"
version: "1.0.0"
---

## Choosing AddNew vs As casts for visuals

`AddNew<T>()` returns the concrete type directly. `.As<T>()` is for casting an existing `Visual` reference and may return `null`. Never narrow with `visual instanceof BarChart` — it throws at runtime (API classes are type tokens with no prototype; lint E016). Use `visual.TypeId === VisualTypeIdentifiers.BarChart` when you need to branch before casting. See [Document nodes are wrappers](../general/document-nodes-are-wrappers.md).

```typescript
// AddNew<T>() returns T directly — no .As() needed
const bar = page.Visuals.AddNew(BarChart);      // ← bar is BarChart
bar.XAxis.Expression = "[date]";                 // ✅

// Iterating page.Visuals gives Visual — use .As() here
for (const visual of page.Visuals) {
    const bar = visual.As(BarChart);             // ← may be null
    if (bar) { bar.XAxis.Expression = "[date]"; }
}
```
