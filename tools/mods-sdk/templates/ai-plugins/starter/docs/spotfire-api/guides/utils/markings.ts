/**
 * @spec-id utilities.markings
 *
 * Marking helpers, in two directions:
 *
 *  - **Write** (`ensureMarking`, `ensureFilteringMarking`) — for action
 *    scripts that coordinate multiple visualizations on a page (related
 *    views, master/detail drill-downs, page-context selections).
 *  - **Read** (`findMarking`, `readMarkedColumnValues`) — for insight
 *    agents asking *"what did the analyst select?"*. An agent MUST NOT
 *    call `ensureMarking` to look for a selection: `ensureMarking` creates
 *    the marking when absent, so an agent that only looks mutates the
 *    document every scan against a file that never had that marking (lint
 *    W042). Use `findMarking` — it returns `null` for "nothing marked" —
 *    and `readMarkedColumnValues` to join marked rows by a column value,
 *    NOT by row index (a marking's `IndexSet` addresses the *stored*
 *    table while a DataFlow read returns rows in its own order, so a
 *    positional join is silently wrong the moment a transformation
 *    reorders or filters).
 *
 * See snippets/action.md § "Coordinating Markings Across Visualizations"
 * and patterns/marking-dashboard.md for when to use each helper.
 */
import { getColumnByName } from "./tables";

/**
 * Look up a document-wide marking selection by name, creating it if absent.
 *
 * `document.Data.Markings.Add(name)` throws if the name already exists, so the
 * second click on a re-runnable insight card would otherwise fail. Wrapping
 * the call in TryGetValue makes the operation idempotent.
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
 * {@link ensureMarking}, for insight agents: an agent that calls
 * `ensureMarking` to *read* a selection mutates the document during its scan,
 * adding an empty marking as a side effect of looking (lint W042).
 *
 * Returns `null` when the marking is not registered — treat that as "nothing
 * to read", not as an error. The runbook may not have created a mod-owned
 * marking yet, or the analyst may be scanning a file the mod has never run
 * against.
 *
 * **Which marking does the runbook target?** The built-in `mark_rows` tool is
 * addressed at a specific marking by ref: whichever marking the runbook (or
 * the analyst-on-a-visual) points it at. Typically that is the source
 * visualization's `MarkingReference`, which in a stock analysis is the
 * document's default marking (`document.Data.Markings.DefaultMarkingReference`)
 * but can be any named marking. An agent that only reads a mod-owned named
 * marking will miss every selection the runbook wrote elsewhere; when the
 * design does not guarantee a specific target, fall back to the default:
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
 * `IndexSet` over the *stored* table (`DataMarkingSelection` internally
 * `CreateFromIndexSet(indexSet, baseTable)` — see `sf-engr-dxp`
 * `Data/Selections/DataMarkingSelection.cs`) while a DataFlow read returns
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
): string[] {
    const selection = marking.GetSelection(table);
    if (selection.IsEmpty) return [];

    const cursor = Spotfire.Dxp.Data.DataValueCursor.CreateFormatted(
        getColumnByName(table, columnName),
    );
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
 * source visualization's marking (Pattern 2 in the snippet).
 *
 * `VisualizationFilteringCollection.Add` does not deduplicate, so re-clicking
 * the insight card would otherwise stack duplicate filterings on the visual.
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
