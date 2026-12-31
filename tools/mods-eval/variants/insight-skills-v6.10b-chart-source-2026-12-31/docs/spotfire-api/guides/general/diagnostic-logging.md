---
name: "general/diagnostic-logging"
title: "Diagnostic Logging"
version: "2.0.0"
---

## Diagnostic Logging

Log with `console.log` so a script can be followed while you verify it. Only `console.log` exists in the script
runtime (no `console.warn`, `console.error` or `console.debug`). Logging is for you, not for the user or the AI:
what the caller can fix is returned as `{ error }`, never only logged (see
[error handling](../general-patterns/error-handling-pattern.md)).

### Where `console.log` goes

- **`run_verification`** returns each script's console output with its result. This is where you read it while
  developing.
- **Spotfire's log** gets each line at Info level from logger `Spotfire.Dxp.Application.Mods.ActionMod`, as
  `<script name> console.log: <message>`. On a local Windows client the log is under
  `%LOCALAPPDATA%\Spotfire\<version>\logs\`; on a server or in a container it goes wherever the deployment sends
  its logs. Whether Info lines are kept depends on the log configuration.
- While the script runs, each line is also shown as its progress message.

**Build-mode caveat.** A production `mods-sdk build` minifies to a single line with mangled identifiers, so a stack
in a shipped mod reads `at le (build/<script>.js:1:2345)`: the file name still identifies the script, but line
numbers and function names are unreadable. Build with `mods-sdk build --debug` while developing; `run_verification`
then maps the stack to your source files.

### Logging Rules

1. **Prefix all log messages** with the script function name in brackets: `[script_name]`
2. **Log script entry** with key parameter values
3. **Log every early return** with the reason, next to the `{ error }` it returns
4. **Log decision points** — any if/else or threshold check that determines the script's path
5. **Log data context** — table name, column count, row count when first accessed
6. **Log the outcome** — what the script changed or found

### Logging Pattern

```typescript
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { availableNames, tryGetColumnByName } from "../../utils/tables";

function my_action({ document, dataTable, columnName }: My_actionParameters) {
    console.log(`[my_action] Script started. columnName="${columnName}".`);
    console.log(`[my_action] Using table: "${dataTable.Name}" (${dataTable.Columns.Count} columns, ${dataTable.RowCount} rows).`);

    // Log lookups that can fail, and return what the caller can fix.
    const column = tryGetColumnByName(dataTable, columnName);
    if (column == null) {
        console.log(`[my_action] Column "${columnName}" not found.`);
        return { error: `The column '${columnName}' is not in '${dataTable.Name}'. Its columns: ${availableNames(dataTable.Columns)}.` };
    }

    const page = addOrFindPage(document, "Column review");
    clearPageVisuals(page);
    // ... build the page

    // Log key actions taken
    console.log(`[my_action] Rebuilt page "${page.Title}" for column "${column.Name}".`);
    return { pageTitle: page.Title };
}

RegisterEntryPoint(my_action);
```

### Timing (for performance-sensitive operations)

```typescript
const startTime = Date.now();
// ... expensive operation
console.log(`[my_action] Data analysis completed in ${Date.now() - startTime}ms.`);
```
