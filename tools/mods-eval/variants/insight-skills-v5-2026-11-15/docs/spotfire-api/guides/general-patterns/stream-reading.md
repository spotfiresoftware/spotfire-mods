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
    const streamReader = new System.IO.StreamReader(stream);
    try {
        return streamReader.ReadToEnd();
    } finally {
        streamReader.Dispose();
        stream.Dispose();
    }
}

// Usage
const svgContent = readResourceAsString(resources, "images/icon.svg");
const templateContent = readResourceAsString(resources, "templates/report.html");
```
