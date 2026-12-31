---
name: "action/obtaining-importcontext-in-action-scripts"
title: "Obtaining ImportContext in action scripts"
version: "2.0.0"
---

## Obtaining ImportContext in a script

A script gets the `ImportContext` from the document's services with the `getImportContext` helper from
`utils/services.ts`:

> This rule applies to every `.ts` file in the project, including shared utilities under `src/utils/`.

```typescript
import { getImportContext } from "../../utils/services";

function my_action({ document, application }: My_actionParameters) {
    const importContext = getImportContext(document);

    // Now usable with DataFlowBuilder, DataSource.Connect(), DataFunctionInvocationBuilder, etc.
    // e.g. new DataFlowBuilder(new DataTableDataSource(table), importContext);
}

RegisterEntryPoint(my_action);
```

Use this same pattern wherever a script builds a shared DataFlow (see [Sharing a builder between a read-only script and an action script](../dataflow/sharing-a-builder-between-read-only-and-action-scripts.md)).
