---
name: "general-patterns/stream-reading"
title: "Stream Reading"
version: "1.0.0"
---

## Stream Reading

Read resource files or other streams.

```typescript
function readResourceAsString(resources: any, path: string): string {
    const stream = resources.LoadResource(path);
    // The API's StreamReader and Stream have no Dispose or Close; read to the end and let go.
    return new System.IO.StreamReader(stream).ReadToEnd();
}

// Usage
const svgContent = readResourceAsString(resources, "images/icon.svg");
const templateContent = readResourceAsString(resources, "templates/report.html");
```
