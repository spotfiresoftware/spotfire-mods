---
name: "action/basic-action-script-structure"
title: "Basic Action Script Structure"
version: "1.0.0"
---

## Basic Action Script Structure

Action scripts execute in the recommendation phase with access to the live document. Parameters defined in `mod-manifest.json` are passed directly as function arguments along with built-in `document`, `application`, and `resources`.

```typescript
function my_action({ document, application, resources }: My_actionParameters) {
    // Your action logic here - can modify the document
    console.log("Action executed");
}

// REQUIRED: Register the entry point
RegisterEntryPoint(my_action);
```
