---
name: "dataflow/resource-cleanup-with-multiple-readers"
title: "Resource Cleanup with Multiple Readers"
version: "1.0.0"
---

## Resource Cleanup with Multiple Readers

When working with multiple data sources simultaneously, dispose in reverse order of creation:

```typescript
import { getImportContext } from "../../utils/services";

const conn1 = df1.Connect(getImportContext(document), DataSourcePromptMode.None);
const reader1 = conn1.ExecuteQuery2();
const conn2 = df2.Connect(getImportContext(document), DataSourcePromptMode.None);
const reader2 = conn2.ExecuteQuery2();

try {
    // Use reader1 and reader2 together
    while (reader1.MoveNext() && reader2.MoveNext()) {
        // Process paired rows
    }
} finally {
    // Dispose in reverse order of creation
    reader2.Dispose();
    conn2.Dispose();
    reader1.Dispose();
    conn1.Dispose();
}
```

**Rule:** If an outer resource depends on an inner one, dispose inner first. When independent, reverse order is safest.
