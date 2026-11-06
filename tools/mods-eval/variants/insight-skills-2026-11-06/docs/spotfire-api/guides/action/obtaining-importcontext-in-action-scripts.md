---
name: "action/obtaining-importcontext-in-action-scripts"
title: "Obtaining ImportContext in action scripts"
version: "1.0.0"
---

## Obtaining ImportContext in action scripts

Action scripts (live preview + recommendation phases) do **not** receive a `context` parameter, so `context.ImportContext` is unavailable. Use the `getImportContext` helper from `utils/services.ts` to resolve it from the document's service container:

> See `general-patterns.md` § "Context Types: Insight vs Recommendation Phase" for the canonical decision table and the **closed set of two valid `ImportContext` acquisition shapes**. The shapes enumerated there are the only ones that exist; anything else (notably `document.Data.CreateImportContext()`, `document.ImportContext`, or `new ImportContext(...)`) is a hallucination and is flagged by lint rule `E011`. The rule's scope is every `.ts` file in the project, including shared utilities under `src/utils/`.

```typescript
import { getImportContext } from "../../utils/services";

function my_action({ document, application, resources }: My_actionParameters) {
    const importContext = getImportContext(document);

    // Now usable with DataFlowBuilder, DataSource.Connect(), DataFunctionInvocationBuilder, etc.
    // e.g. new DataFlowBuilder(new DataTableDataSource(table), importContext);
}

RegisterEntryPoint(my_action);
```

Use this same pattern wherever an action script needs to rebuild a shared DataFlow (see `dataflow.md` — "Reusing the Insight Phase DataFlow in the Action Script").
