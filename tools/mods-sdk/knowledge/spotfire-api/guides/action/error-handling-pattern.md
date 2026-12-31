---
name: "action/error-handling-pattern"
title: "Error Handling Pattern"
version: "2.0.0"
---

## Error Handling Pattern

An action script returns what went wrong as `{ error }`, the same as a read-only script: see
[error handling](../general-patterns/error-handling-pattern.md). Spotfire's assistant reads the result and can
correct the call, and `run_verification` shows it to you.

- **Check before the first change.** Look up every table, column and page the script needs, and return
  `{ error }` before changing anything. The analysis then stays as it was.
- **Don't catch an error to report it.** An unhandled error rolls back the script's changes and reaches the caller
  with its stack. A `try`/`catch` that shows a notification instead leaves the changes made before the error in the
  analysis, and the caller sees a success.
- **A notification is for the user, not for errors.** `notifyInfo` from `utils/notifications.ts` can confirm a
  change the user can't see, such as rows marked on another page. A script that builds a page or a chart needs none:
  the result is on screen.

```typescript
import { notifyInfo } from "../../utils/notifications";
import { availableNames, tryGetTableByName } from "../../utils/tables";

function mark_late_orders({ document, tableName }: Mark_late_ordersParameters) {
    // Check first: nothing has changed yet.
    const table = tryGetTableByName(document, tableName);
    if (table == null) {
        return { error: `There is no table '${tableName}'. The tables: ${availableNames(document.Data.Tables)}.` };
    }

    const marked = markLateOrders(document, table); // throws only on a bug, which rolls everything back
    notifyInfo(document, "Late orders", `Marked ${marked} late orders.`);
    return { marked };
}

RegisterEntryPoint(mark_late_orders);
```
