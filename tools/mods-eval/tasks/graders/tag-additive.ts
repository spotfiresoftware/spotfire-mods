// mods-eval grader for tagging marked assets (task skills-v5/user-tag-assets): marks 3 assets and runs the agent's
// script again, then marks 2 other assets and runs it once more, and passes when some column of a table with an
// asset_id column holds one tag on exactly those 5 assets: the second run added to the first instead of replacing it.
// It sets every marking on every such table, so it doesn't depend on which marking or table the agent's script reads.
import { DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const KEY = "asset_id";
const FIRST = ["A-001", "A-002", "A-003"];
const SECOND = ["A-004", "A-005"];

function assetTables(document: Spotfire.Dxp.Application.Document): DataTable[] {
    return Array.from(document.Data.Tables).filter((t) => t.Columns.Contains(KEY));
}

function mark(document: Spotfire.Dxp.Application.Document, ids: string[]) {
    const where = ids.map((id) => `[${KEY}] = "${id}"`).join(" OR ");
    for (const marking of Array.from(document.Data.Markings)) {
        for (const table of assetTables(document)) {
            marking.SetSelection(where, table);
        }
    }
}

/** For each column of the table: value -> the asset ids of the rows with that value. */
function valuesByColumn(table: DataTable): Map<string, Map<string, Set<string>>> {
    const out = new Map<string, Map<string, Set<string>>>();
    const key = DataValueCursor.CreateFormatted(table.Columns.Item.get(KEY)!);
    for (const column of Array.from(table.Columns)) {
        if (column.Name === KEY) {
            continue;
        }
        const cursor = DataValueCursor.CreateFormatted(column);
        const byValue = new Map<string, Set<string>>();
        for (const _ of table.GetRows(new IndexSet(table.RowCount, true), key, cursor)) {
            const value = String(cursor.CurrentValue ?? "");
            if (!value || value === "(Empty)") {
                continue;
            }
            if (!byValue.has(value)) {
                byValue.set(value, new Set());
            }
            byValue.get(value)!.add(String(key.CurrentValue));
        }
        out.set(column.Name, byValue);
    }
    return out;
}

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; rerun: () => unknown }) {
    if (assetTables(document).length === 0) {
        throw new Error(`no table has an ${KEY} column`);
    }
    mark(document, FIRST);
    const first = rerun();
    mark(document, SECOND);
    const second = rerun();
    const want = [...FIRST, ...SECOND].sort().join(",");
    const close: string[] = [];
    for (const table of assetTables(document)) {
        for (const [column, byValue] of valuesByColumn(table)) {
            for (const [value, ids] of byValue) {
                const got = [...ids].sort().join(",");
                if (got === want) {
                    return { table: table.Name, column, tag: value, assets: want, first, second };
                }
                // A value only on assets the grader marked: a tagging that went partly right.
                if (ids.size >= 2 && [...ids].every((id) => want.includes(id))) {
                    close.push(`${table.Name}.${column} = ${JSON.stringify(value)} on ${got}`);
                }
            }
        }
    }
    throw new Error(
        `after tagging ${FIRST.join(", ")} and then ${SECOND.join(", ")}, no column has one tag on exactly those 5 assets` +
            (close.length ? `; closest: ${close.slice(0, 4).join("; ")}` : "; no column tags any of them")
    );
}
