---
name: "general-patterns/getting-services"
title: "Getting Services"
version: "2.0.0"
---

## Getting Services

Get Spotfire services from the document's `ImportContext`: `getImportContext(document)` from
[`utils/services.ts`](../utils/services.ts). `GetService` returns `null` when the service is not there, so check it.

```typescript
import { getImportContext } from "../../utils/services";

const { LibraryManager } = Spotfire.Dxp.Framework.Library;
const { DataFunctionExecutorService } = Spotfire.Dxp.Data.DataFunctions;

function my_action({ document, application }: My_actionParameters) {
    const importContext = getImportContext(document);
    const libraryManager = importContext.GetService(LibraryManager);
    const executorService = importContext.GetService(DataFunctionExecutorService);
    if (libraryManager == null || executorService == null) {
        throw new Error("The import context has no LibraryManager or DataFunctionExecutorService.");
    }
    // An action script also receives the AnalysisApplication as `application`.
}

RegisterEntryPoint(my_action);
```
