---
name: "action/error-handling-pattern"
title: "Error Handling Pattern"
version: "1.0.0"
---

## Error Handling Pattern

Use the `notifyInfo` / `notifyError` helpers from `utils/notifications.ts`. They encode the easy-to-get-wrong `Spotfire.Dxp.Framework.ApplicationModel` namespace and degrade gracefully (log to console) when `NotificationService` is unavailable.

> **Action scripts have no console channel.** `console.log` from an action script is not captured anywhere — see `snippets/general/diagnostic-logging.md` § "Where `console.log` goes" for the agent-vs-action-script split. The `notifyError` toast is the ONLY diagnostic channel an action script has: pass `describeError(error)` as `message` (the toast body) and **`describeErrorDetail(error)` as `details`** (the expandable stack panel). Omitting the `details` argument, or passing an empty string, discards the only copy of the stack — the toast alone typically reads `Cannot read properties of undefined (reading 'Name')` and identifies neither the script nor the file. Lint rule `W028` enforces the 4-argument shape on `notifyError` calls inside catch blocks.

> **When to emit a happy-path `notifyInfo`.** See ../../_shared/constraints.md § Insight cards (Notifications rule). If the action script creates one or more visualizations on the happy path, *do not* emit `notifyInfo` on success — the visualization (with its `Title` / `Description`) is the confirmation, and the rule applies regardless of whether the card uses `LivePreview()` or `ActionIcon()`. The example below shows a non-visualization-creating script (data import / row marking on an existing visualization), where `notifyInfo` *is* the only user-facing confirmation. `notifyError` in `catch` blocks is always appropriate.

```typescript
import { notifyInfo, notifyError, describeError, describeErrorDetail } from "../../utils/notifications";

// Example: action script that does NOT create a visualization
// (e.g., imports a supporting table, marks rows on an existing chart).
// Viz-creating scripts must omit the happy-path notifyInfo — see the
// callout above and _shared/constraints.md § Insight cards.
function safe_action({ document, application, resources, requiredParam }: Safe_actionParameters) {
    try {
        performAction(requiredParam);
        notifyInfo(document, "Safe Action", "Action completed successfully.");
    } catch (error) {
        notifyError(
            document,
            "Safe Action",
            describeError(error),            // message: JS `.message` or CLR `.Message`
            describeErrorDetail(error),      // details: JS `.stack` or CLR `.StackTrace` — LOAD-BEARING
        );
    }
}

function performAction(param: string) {
    // Your action logic
}

RegisterEntryPoint(safe_action);
```
