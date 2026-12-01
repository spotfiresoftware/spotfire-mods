# Roles, not names: a mod that works on anyone's data

A mod is reused on analyses whose tables and columns are named differently. So the delivered code names **no table or
column of the user's data**: not in TypeScript, not inside an expression string (`"Sum([volume_boe])"`), not as a
parameter's default. The user's data reaches a script only through its parameters.

## The parts

| Part | What it does |
| --- | --- |
| **Parameters for roles** | An action or read-only script takes the data table (a `DataTable` parameter) and one string parameter per column it reads, named for the column's **role**: `dateColumn`, `valueColumn`, `assetIdColumn`, `statusColumn`. The description says what the column holds ("the column with each row's date"), so Spotfire's AI can choose it. |
| **A read-only "find columns" script** | Returns the table's columns with their data types (and, for a text column, a few distinct values), so the skill can match the user's words to columns. One such script serves every skill of the mod. |
| **The skill** | Tells the assistant to run the find-columns script, pick the column for each role from the user's words and the types, **ask the user when more than one column fits or none does**, and then run the action script with them. It names roles, never columns. |
| **Validation in the script** | Each column parameter is looked up in the table; a missing one returns `{ error }` naming the role and listing the candidates of the right type, so the assistant can ask the user. |
| **Fixed names only for what the mod creates** | A calculated column, table, page or marking the mod adds may have a fixed name (prefer one that won't collide, e.g. `Row share (screening)`); the skill or script finds it again by that name. |

## The lookup

```ts
const { DataType } = Spotfire.Dxp.Data;

/** The column for a role, or an error naming the role and the candidates of the wanted types. */
export function resolveColumn(
    table: Spotfire.Dxp.Data.DataTable,
    name: string,
    role: string,
    types: Spotfire.Dxp.Data.DataType[] = []
): { column: Spotfire.Dxp.Data.DataColumn } | { error: string } {
    const found = Array.from(table.Columns).find((c) => c.Name === name)
        ?? Array.from(table.Columns).find((c) => c.Name.toLowerCase() === name.toLowerCase());
    if (found && (types.length === 0 || types.some((t) => t.Equals(found.DataType)))) {
        return { column: found };
    }
    const candidates = Array.from(table.Columns)
        .filter((c) => types.length === 0 || types.some((t) => t.Equals(c.DataType)))
        .map((c) => c.Name);
    return {
        error: `No ${role} column "${name}" of the right type in ${table.Name}. Columns that could be the ${role}: ${candidates.join(", ") || "none"}. Ask the user which one.`
    };
}

// e.g. resolveColumn(table, dateColumn, "date", [DataType.Date, DataType.DateTime])
```

In an expression, use the resolved name with `]` escaped: `` `[${column.Name.replace(/]/g, "]]")}]` ``
([escaping identifiers](../spotfire-api/guides/dynamic-resolution/escaping-identifiers-in-expressions.md)).

## What not to do

- A column name in a script ("asset_id"), in an expression constant, or as a parameter default. Even one makes the mod
  fail on the next analysis.
- Guessing a column from its name inside the script (`Columns.find(c => /date/i.test(c.Name))`): the skill and the
  assistant choose, with the user when it is ambiguous; the script only validates.
- Resolving columns with an LLM call inside a script, or keeping a separate mapping file: the assistant already does
  the mapping when it fills in the parameters.

The prompt's table and column names describe the user's current analysis. Use them to test (`run_verification` with
those names as arguments), never in the delivered code.
