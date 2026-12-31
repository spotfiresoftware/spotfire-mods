---
name: "datafunctions/checking-for-output-availability"
title: "Checking for Output Availability"
version: "1.0.0"
---

## Checking for Output Availability

```typescript
// Try to get output (returns false if not available)
const { value: outputReader, found } = invocation.TryGetOutput("optional_output");

if (found) {
    // Process the output
    while (outputReader.MoveNext()) {
        // Read data...
    }
}
```
