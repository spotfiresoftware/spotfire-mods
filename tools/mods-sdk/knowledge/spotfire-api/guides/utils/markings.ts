/**
 * @spec-id utilities.markings
 *
 * Marking helpers, in two directions:
 *
 *  - **Write** (`ensureMarking`, `ensureFilteringMarking`) — for action
 *    scripts that coordinate multiple visualizations on a page (related
 *    views, master/detail drill-downs, page-context selections).
 *  - **Read** (`findMarking`, `readMarkedColumnValues`) — for scripts
 *    asking *"what did the user select?"*. A script that only reads MUST NOT
 *    call `ensureMarking` to look for a selection: `ensureMarking` creates
 *    the marking when absent, so a read-only script would change the
 *    document. Use `findMarking` — it returns `null` for "nothing marked" —
 *    and `readMarkedColumnValues` to join marked rows by a column value,
 *    NOT by row index (a marking's `IndexSet` addresses the *stored*
 *    table while a DataFlow read returns rows in its own order, so a
 *    positional join is silently wrong the moment a transformation
 *    reorders or filters).
 *
 * See `action/coordinating-markings-across-visualizations.md`
 * and patterns/marking-dashboard.md for when to use each helper.
 */
import { availableNames, tryGetColumnByName } from "./tables";

/**
 * Look up a document-wide marking selection by name, creating it if absent.
 *
 * `document.Data.Markings.Add(name)` throws if the name already exists, so a
 * second run of the script would otherwise fail. Wrapping the call in
 * TryGetValue makes it safe to run again.
 *
 * `DataMarkingSelection` has no usable constructor (`api.d.ts` marks it
 * `@deprecated, exists for type safety only`). Always create markings via
 * `Markings.Add(name)`, never `new DataMarkingSelection(name)`.
 *
 * Names must be unique across both `DataMarkingSelectionCollection` and
 * `DataFilteringSelectionCollection` — a name that collides with a filtering
 * selection still throws on Add and should be renamed.
 */
export function ensureMarking(
    document: Spotfire.Dxp.Application.Document,
    name: string,
): Spotfire.Dxp.Data.DataMarkingSelection {
    const out = OutParam.create(Spotfire.Dxp.Data.DataMarkingSelection);
    if (document.Data.Markings.TryGetValue(name, out.out)) return out.value!;
    return document.Data.Markings.Add(name);
}

/**
 * Look up a marking by name without creating it. The read-only counterpart to
 * {@link ensureMarking}, for read-only scripts: a script that calls
 * `ensureMarking` to *read* a selection adds an empty marking as a side
 * effect of looking.
 *
 * Returns `null` when the marking does not exist — treat that as "nothing
 * selected", not as an error: the script that creates the marking may not
 * have run on this analysis yet.
 *
 * **Which marking holds the selection?** The user, and Spotfire's assistant,
 * mark rows in whichever marking the chart they work in uses. In most
 * analyses that is the document's default marking
 * (`document.Data.Markings.DefaultMarkingReference`), but it can be any named
 * marking. A script that reads only a mod-owned named marking misses every
 * selection made elsewhere; when the design does not guarantee which marking
 * is used, fall back to the default:
 *
 *     const marked = findMarking(document, MOD_MARKING_NAME)
 *         ?? document.Data.Markings.DefaultMarkingReference;
 */
export function findMarking(
    document: Spotfire.Dxp.Application.Document,
    name: string,
): Spotfire.Dxp.Data.DataMarkingSelection | null {
    const out = OutParam.create(Spotfire.Dxp.Data.DataMarkingSelection);
    return document.Data.Markings.TryGetValue(name, out.out) ? out.value! : null;
}

/**
 * The distinct values of `columnName` across the rows `marking` selects in
 * `table`, in first-seen order. Empty when nothing is marked.
 *
 * Joins on a column value rather than on a row index, because a marking is an
 * `IndexSet` over the *stored* table (Spotfire's `DataMarkingSelection`
 * builds it with `CreateFromIndexSet(indexSet, baseTable)`) while a DataFlow read returns
 * rows in its own order after any transformation has reordered or filtered
 * them, so pairing the two positionally is wrong the moment any
 * transformation reorders or filters. `DataTable.GetRows(rowIndexes,
 * ...cursors)` reads the stored table directly, so the two never have to be
 * aligned.
 *
 * Returns *formatted* strings (`DataValueCursor.CreateFormatted`), which is
 * the right default for the key-column case that motivates this helper —
 * matching an entity id against downstream text. For raw numerics, use
 * `DataValueCursor.CreateNumeric(column)` and its `CurrentValue` instead (the
 * generic `DataValueCursor.Create(column)` has no `CurrentValue`: it has
 * `CurrentDataValue.ValidValue`). See `../dataflow/reading-data-values.md`.
 */
export function readMarkedColumnValues(
    table: Spotfire.Dxp.Data.DataTable,
    marking: Spotfire.Dxp.Data.DataMarkingSelection,
    columnName: string,
): string[] | { error: string } {
    const column = tryGetColumnByName(table, columnName);
    if (column == null) {
        return { error: `Column '${columnName}' is not in '${table.Name}'. Its columns: ${availableNames(table.Columns)}.` };
    }
    const selection = marking.GetSelection(table);
    if (selection.IsEmpty) return [];

    const cursor = Spotfire.Dxp.Data.DataValueCursor.CreateFormatted(column);
    const seen: Record<string, boolean> = {};
    const values: string[] = [];
    for (const _row of table.GetRows(selection.AsIndexSet(), cursor)) {
        const value = cursor.CurrentValue;
        if (value == null || value === "" || seen[value]) continue;
        seen[value] = true;
        values.push(value);
    }
    return values;
}

/**
 * Add a marking selection to a visualization's `Filterings` collection if it
 * isn't already there. Used to wire a detail visualization to filter on the
 * source visualization's marking (a details chart).
 *
 * `Filterings.Add` of a marking that is already there leaves one entry
 * (checked in Spotfire), so the `Contains` check only tells the caller
 * whether anything changed.
 *
 * Returns true when the selection was added, false when it was already present.
 */
export function ensureFilteringMarking(
    visualization: Spotfire.Dxp.Application.Visuals.Visualization,
    marking: Spotfire.Dxp.Data.DataMarkingSelection,
): boolean {
    if (visualization.Data.Filterings.Contains(marking)) return false;
    visualization.Data.Filterings.Add(marking);
    return true;
}
