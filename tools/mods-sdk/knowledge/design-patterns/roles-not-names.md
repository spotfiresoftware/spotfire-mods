# Roles, not names: a mod that works on anyone's data

A mod is reused on analyses whose tables and columns are named differently. So the delivered code names **no table or
column of the user's data**: not in TypeScript, not inside an expression string (`"Sum([units_sold])"`), not as a
parameter's default. The user's data reaches a script only through its parameters.

## The parts

| Part | What it does |
| --- | --- |
| **Parameters for roles** | An action or read-only script takes the data table (a `DataTable` parameter) and one string parameter per column it reads, named for the column's **role**: `dateColumn`, `valueColumn`, `customerIdColumn`, `statusColumn`. The description says what the column holds ("the column with each row's date"), so Spotfire's AI can choose it. |
| **A read-only "find columns" script** | Returns the table's columns with their data types (and, for a text column, a few distinct values), so the skill can match the user's words to columns. One such script serves every skill of the mod. |
| **The skill** | Tells the assistant to run the find-columns script, pick the column for each role from the user's words and the types, **ask the user when more than one column fits or none does**, and then run the action script with them. It names roles, never columns. Its **"Data it needs"** section (below) describes each role. |
| **Validation in the script** | Each column parameter is looked up in the table; a missing one returns `{ error }` naming the role and listing the candidates of the right type, so the assistant can ask the user ([error messages name the role](../spotfire-api/guides/general-patterns/error-messages-name-the-role.md)). |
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

In an expression, use the resolved name with `]` escaped: `` `[${column.Name.replace(/]/g, "]]")}]` ``, or
`column.NameEscapedForExpression` when you have the `DataColumn`
([escaping identifiers](../spotfire-api/guides/general-patterns/building-expressions-always-escape-identifiers.md)).

## "Data it needs": the roles in the skill

Spotfire's assistant fills in the parameters on an analysis nobody has seen, so the skill tells it what to look for.
Each `SKILL.md` that runs scripts on the user's data has a section **Data it needs**, written from the data
requirements in TDD.md: one line per role, in plain words, with what it holds, its type and grain, and how to recognise
it. It names no column of any analysis.

```markdown
## Data it needs

- **Sales table:** one row per store and week.
- **Store:** the column that identifies the store (a shop, outlet or branch), text.
- **Week:** the period of the row: a date, or a week number counted from the first week.
- **Units:** the number of items sold in that week, a number.
- **Revenue:** what those sales brought in that week, a number in the store's currency.

When more than one column could fill a role, or none clearly does, ask the user which to use.
```

The script's parameter descriptions say the same in short, and the script checks each column it gets
(`resolveColumn` above). Where a role can come in other shapes on other analyses, the script accepts each shape (next
section), or the section says which one it needs.

## One role, several shapes

The same thing can arrive in different forms on different analyses: a period as a date in one and as a period number
counted from the first period in another; an amount in units in one and in thousands in another; an
attribute on the same table in one and on a second table, joined by a key, in another. When the request or the user
says so, it is a requirement (record it in BRD.md and in the TDD's data requirements), and:

- **One parameter per role, whatever its shape.** Spotfire's AI fills in "the column with each row's period"; it
  shouldn't have to pick between `dateColumn` and `periodNumberColumn`. Describe each accepted shape in the
  parameter's description and in "Data it needs".
- **The script tells the shapes apart** by the column's data type, or its values when the type is the same, and turns
  each into **one form** in a helper in `src/utils/`, before any computation. Everything after the helper sees one
  shape, so a figure can't differ between shapes.
- **An unrecognised shape returns `{ error }`** naming the role and the shapes it accepts.
- **Action scripts too.** A chart, table or calculated column the script builds is built from the converted form (or
  rebuilt when run with a column of another shape); never refuse because an earlier run used another column.
- **Verify with each shape:** the same figures from a column of each shape (instructions, Verification).

```ts
import { DataType, DataValueCursor } from "spotfire/dxp/data";

/** Each row's period as one number, from a date column or a period-number column; null for an empty cell. */
export function periodReader(column: Spotfire.Dxp.Data.DataColumn):
    | { cursor: Spotfire.Dxp.Data.DataValueCursor; read: () => number | null }
    | { error: string } {
    const type = column.Properties.DataType;
    if (type === DataType.Date || type === DataType.DateTime) {
        const cursor = DataValueCursor.CreateTime(column);
        // Calendar months since year 0: consecutive months differ by 1, as period numbers do.
        return { cursor, read: () => (cursor.IsCurrentValueValid ? cursor.CurrentValue.Year * 12 + cursor.CurrentValue.Month - 1 : null) };
    }
    if (type.IsNumeric) {
        const cursor = DataValueCursor.CreateNumeric(column);
        return { cursor, read: () => (cursor.IsCurrentValueValid ? cursor.CurrentValue : null) };
    }
    return { error: `The period column "${column.Name}" is ${type.Name}: give a date column or a period-number column.` };
}
```

Work out "the last 12 periods" and similar from the converted numbers (the largest number in the data, back), not
from calendar dates, so both shapes give the same rows. A result that names a period (its first or last) can say it in
the shape it was given.

## What not to do

- A column name in a script ("customer_id"), in an expression constant, or as a parameter default. Even one makes the mod
  fail on the next analysis.
- Guessing a column from its name inside the script (`Columns.find(c => /date/i.test(c.Name))`): the skill and the
  assistant choose, with the user when it is ambiguous; the script only validates.
- Resolving columns with an LLM call inside a script, or keeping a separate mapping file: the assistant already does
  the mapping when it fills in the parameters.

The prompt's table and column names describe the user's current analysis. Use them to test (`run_verification` with
those names as arguments), never in the delivered code.
