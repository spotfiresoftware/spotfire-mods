---
name: "general-patterns/visual-context-structure"
title: "Visual Context Structure"
version: "1.0.0"
---

## Visual Context Structure

The insight phase receives a `VisualContext` with access to the document snapshot and services.

```typescript
interface VisualContext {
    context: {
        Visual: any;                    // The triggering visual
        ImportContext: any;             // Import context for data operations
        UserInteraction: any;           // For progress reporting and tools
        ReportResult: (title: string, summary: string, insights: any) => void;
        GetService: <T>(type: any) => T | null;
    };
    resources: {
        LoadResource: (path: string) => System.IO.Stream;
    };
    utils: any;
}
```
