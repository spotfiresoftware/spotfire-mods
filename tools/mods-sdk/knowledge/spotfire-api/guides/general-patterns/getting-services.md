---
name: "general-patterns/getting-services"
title: "Getting Services"
version: "1.0.0"
---

## Getting Services

Access Spotfire services through the context.

```typescript
const { LibraryManager } = Spotfire.Dxp.Framework.Library;
const { DataFunctionExecutorService } = Spotfire.Dxp.Data.DataFunctions;
const { AnalysisApplication } = Spotfire.Dxp.Application;

function my_insight({ context, resources, utils }: VisualContext) {
    // Get services from ImportContext
    const libraryManager = context.ImportContext.GetService(LibraryManager);
    const executorService = context.ImportContext.GetService(DataFunctionExecutorService);
    
    // Get AnalysisApplication (available in recommendation phase)
    const app = context.GetService(AnalysisApplication);
}

RegisterEntryPoint(my_insight);
```
