---
name: "action/error-handling-pattern"
title: "Error Handling Pattern"
version: "2.0.0"
---

## Error Handling Pattern

## Rules

- **A failure must reach the caller.** A script a skill runs reports a problem by returning `{ error: string }`: what
  is wrong and what to do differently ("The table has no column volume_boe. Its columns are: …"). Spotfire's AI reads
  it and tells the user; the verify tool shows it in the script's result. For a bug, let the error be thrown:
  the verify tool reports it as the script's error, with the stack.
- **Never only a notification.** A script that catches an error and only shows a Spotfire notification
  (`NotificationService.AddErrorNotification`, `notifyError`) returns normally: the verify tool says it passed
  with no result, and Spotfire's AI tells the user the change was made. Checked live: an action script whose
  calculated column failed, caught and notified, passed the verify tool while it had built nothing.
- A notification may be added for a user watching the analysis, but always together with the returned error or the
  rethrow.
- Check inputs first and return early with `{ error }`: empty arguments, missing tables and columns, a value out of
  range. That is the common case, and the message tells the AI what to ask the user.
- `console.log` in a script is returned by the verify tool as the script's console output: log what the script did while you
  verify it.

## Code

```typescript
import { DataTable } from "spotfire/dxp/data";
import { describeError, notifyError } from "../../utils/notifications";

export function applyValuation({ document, sourceTable, priceDeck }: ApplyValuationParameters) {
    if (!sourceTable || priceDeck === "") {
        return { error: "Pass the production table and the price deck (Strip, Corporate Low or Corporate High)." };
    }
    try {
        const columns = addValuationColumns(sourceTable, priceDeck);
        console.log(`apply-valuation: ${columns} columns on ${sourceTable.Name}`);
        return { columnsAdded: columns };
    } catch (error) {
        // Shown to a user watching the analysis, and still reported to the caller.
        notifyError(document, "Apply valuation", describeError(error));
        return { error: `The valuation could not be applied: ${describeError(error)}` };
    }
}

/** The script's own work: adds the valuation columns; throws when one cannot be added. */
function addValuationColumns(table: DataTable, deck: string): number {
    table.Columns.AddCalculatedColumn(`Deck_Price_${deck.replace(/\W/g, "_")}`, `DocumentProperty("priceDeck")`);
    return 1;
}

RegisterEntryPoint(applyValuation);
```

Without the `return { error }` in the `catch`, this script would look successful whatever failed.