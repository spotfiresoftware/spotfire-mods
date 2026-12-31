---
name: "general-patterns/progress-reporting"
title: "Progress Reporting"
version: "1.0.0"
---

## Progress Reporting

> **Insight agents only.** Build one only when the user explicitly asks for an insight agent. Read-only and action scripts get `document` and their parameters instead: see [entry point registration](../general/entry-point-registration.md).

Keep users informed during long-running operations.

```typescript
function my_insight({ context, resources, utils }: VisualContext) {
    const userInteraction = context.UserInteraction;
    
    userInteraction.ReportProgress("Loading data...");
    // ... load data
    
    userInteraction.ReportProgress("Analyzing patterns...");
    // ... analyze data
    
    userInteraction.ReportProgress("Generating insights...");
    // ... generate insights
    
    userInteraction.ReportProgress("Complete");
}

RegisterEntryPoint(my_insight);
```
