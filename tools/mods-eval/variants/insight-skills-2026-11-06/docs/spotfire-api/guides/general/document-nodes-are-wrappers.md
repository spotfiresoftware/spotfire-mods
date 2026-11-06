---
name: "general/document-nodes-are-wrappers"
title: "Document nodes are wrappers — compare by name, narrow by TypeId, never instanceof"
version: "1.0.0"
---

## Document nodes are wrappers — compare by name, narrow by TypeId, never `instanceof`

`Spotfire.Dxp.*` values handed to script are wrappers around .NET document nodes, created per access. They are not plain JS objects with stable identity or usable prototypes, and the classes in `api.d.ts` are **type tokens** — TypeScript accepts `x instanceof BarChart` because the declaration file says `class BarChart`, but there is no prototype at runtime to test against. Two idioms that look correct in TypeScript therefore do not work:

| Intent | Do not | Do |
|---|---|---|
| Narrow to a concrete type | `visual instanceof BarChart` — **throws** `TypeError: Function has non-object prototype 'undefined' in instanceof check` (lint `E016`, error) | `visual.TypeId === VisualTypeIdentifiers.BarChart`, then `visual.As(BarChart)` — see [Choosing AddNew vs As casts](../action/choosing-addnew-vs-as-casts-for-visuals.md) |
| Test whether two references are the same node | `viz.Data.DataTableReference !== sourceTable` (lint `W034`, warning) | compare a stable key: `isBoundToTable(viz, table)` from `utils/visualization.ts`, or `a.Name === b.Name` |
| Find a sub-object of a node | scan a collection and match by class or identity | use the owning object's accessor — e.g. `chart.FittingModels.LegendItem`, `axis.LegendItem` |

The identity case is the dangerous one: it does not throw, so a wrong guard silently applies an edit to the wrong entities. The failure that motivated this section was a narrowing script whose `!== sourceTable` guard admitted visualizations bound to other tables; each received a `WhereClauseExpression` naming a column it did not have, and every one of them showed an error banner while the guard "read as obviously correct".

```typescript
import { isBoundToTable } from "../../utils/visualization";
const { Visualization } = Spotfire.Dxp.Application.Visuals;

for (const visual of page.Visuals) {
    const viz = visual.As(Visualization);                 // may be null — As(), not instanceof
    if (viz == null) continue;
    if (!isBoundToTable(viz, sourceTable)) continue;      // name compare, not !==
    viz.Data.WhereClauseExpression = cohortFilterExpression;
}
```

This is also *why* `extractVisualConfig` in `utils/visualization.ts` is a `TypeId` switch rather than an `instanceof` chain ([Extracting Visualization Configuration](../dynamic-resolution/extracting-visualization-configuration.md)) — the shape is a constraint, not a style choice.

**Known boundary.** `E016` deliberately does not fire on `instanceof <…Exception>` (e.g. `error instanceof AiModelException`, shown in Error Handling for AI Operations). Exception classes are declared as `class X extends System.Exception` and reach script as `Error`-satisfying objects; whether the token has a testable prototype has not been verified either way. If you see the `TypeError` above on an exception class, prefer a duck-typed check (`"IsRetryable" in error`) and report it.

Deliberate reference comparisons (rare — e.g. comparing against a value you just assigned in the same scope) can opt out of `W034` with a trailing `// lint:keep-reference-compare` comment.
