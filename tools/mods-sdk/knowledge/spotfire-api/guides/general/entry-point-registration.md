---
name: "general/entry-point-registration"
title: "Entry Point Registration"
version: "1.0.0"
---

## Entry Point Registration

Every action mod script must register its entry point function.

```typescript
function my_insight({ context, resources, utils }: VisualContext) {
    // Your insight generation logic here
}

// REQUIRED: Register the entry point
RegisterEntryPoint(my_insight);
```

For action scripts:

```typescript
function my_action({ document, application, resources }: My_actionParameters) {
    // Your action logic here
}

RegisterEntryPoint(my_action);
```
