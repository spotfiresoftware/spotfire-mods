---
name: "general-patterns/error-messages-name-the-role"
title: "Error messages name the role"
version: "1.0.0"
---

## Error messages name the role

A script takes the data table and each column as parameters (see [roles, not names](../../../design-patterns/roles-not-names.md)). When a column is missing or has the wrong type, the error names the column's **role** in the user's terms: "the volume column", "the store identifier", "the date column". It may add the column the user passed.

- **Lead with the role.** `No volume column "Vol" in Production.` tells the user what the script needed. `Column 'Vol' not found.` only tells them what failed, and they cannot see whether the mod, their data or the choice of column is wrong.
- **Add what helps the next step:** the column the user passed, and the columns of the right type that could fill the role, so the assistant can ask the user which one to use.
- **Use one label per role,** the same words in the parameter's description, in the error and in the skill.
- **The same rule applies to every message the user sees:** the script's result text, the skill's questions and replies, and a data function's validation messages (`stderr`, `print(...)`).

```typescript
// volumeColumn is the parameter; "volume" is its role in the user's words.
const column = Array.from(table.Columns).find((c) => c.Name === volumeColumn);
if (column == null) {
    return { error: `No volume column "${volumeColumn}" in ${table.Name}. Ask the user which column holds the volume.` };
}
```

The column lookup in [roles, not names](../../../design-patterns/roles-not-names.md) returns this kind of error, with the candidate columns, for the role you pass it.
