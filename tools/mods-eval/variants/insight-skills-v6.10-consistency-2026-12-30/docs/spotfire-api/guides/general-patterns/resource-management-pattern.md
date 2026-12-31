---
name: "general-patterns/resource-management-pattern"
title: "Resource Management Pattern"
version: "1.0.0"
---

## Resource Management Pattern

Always dispose of readers and connections.

```typescript
const { DataSourcePromptMode } = Spotfire.Dxp.Data;

function processDataFlow(dfb: Spotfire.Dxp.Data.DataFlowBuilder, importContext: any) {
    const dataFlow = dfb.Build();
    const conn = dataFlow.Connect(importContext, DataSourcePromptMode.None);
    const reader = conn.ExecuteQuery2();
    
    try {
        // Process data here
        const results = readDataFromReader(reader);
        return results;
    } finally {
        // Always dispose in reverse order
        reader.Dispose();
        conn.Dispose();
    }
}
```
