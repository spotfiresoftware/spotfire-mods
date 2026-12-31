---
name: "general-patterns/visual-context-structure"
title: "Visual Context Structure"
version: "1.0.0"
---

## Visual Context Structure

> **Insight agents only.** Build one only when the user explicitly asks for an insight agent. Read-only and action scripts get `document` and their parameters instead: see [entry point registration](../general/entry-point-registration.md).

An insight agent receives a `VisualContext` with access to the document snapshot and services.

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
