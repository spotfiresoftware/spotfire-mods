---
name: "general-patterns/error-handling-pattern"
title: "Error Handling Pattern"
version: "2.0.0"
---

## Error Handling Pattern

What the caller can fix, such as a missing column, a wrong type or nothing selected, is returned as `{ error }`,
naming the role, what was given and what exists. Spotfire's assistant reads the result and can correct the call.
Check everything before the first change, so an error leaves the analysis as it was. Throw only for a bug: an
unhandled error rolls the script's changes back.

```typescript
import { availableNames, tryGetColumnByName } from "../../utils/tables";

function my_action({ document, dataTable, valueColumn }: My_actionParameters) {
    // Check the inputs before changing anything.
    const column = tryGetColumnByName(dataTable, valueColumn);
    if (column == null) {
        return { error: `The value column '${valueColumn}' is not in '${dataTable.Name}'. Its columns: ${availableNames(dataTable.Columns)}.` };
    }
    if (dataTable.RowCount === 0) {
        return { error: `'${dataTable.Name}' has no rows.` };
    }

    // Main logic here. Don't wrap it in try/catch to show a message: a caught error
    // leaves the changes made before it in the analysis.
    return { done: true };
}

RegisterEntryPoint(my_action);
```

See [error messages name the role](error-messages-name-the-role.md).
