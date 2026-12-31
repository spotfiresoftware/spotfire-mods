/**
 * @spec-id utilities.relations
 *
 * Relation helper that is safe to run again. Wraps Relations.FindRelation + Relations.Add so
 * an action script can relate two tables with a single call.
 */

/**
 * Relate `leftTable` and `rightTable` by `expression`: add the relation when there is
 * none between them, and set its expression when it differs, so a run with another key
 * column moves the relation instead of keeping the old one. The expression uses qualified,
 * escaped names, e.g. `[Left].[col] = [Right].[col]` (AND-joined for multi-column keys).
 *
 * Returns true when the relation was added or changed, false when it was already so.
 */
export function ensureRelation(
    document: Spotfire.Dxp.Application.Document,
    leftTable: Spotfire.Dxp.Data.DataTable,
    rightTable: Spotfire.Dxp.Data.DataTable,
    expression: string
): boolean {
    const existing = document.Data.Relations.FindRelation(leftTable, rightTable) as
        Spotfire.Dxp.Data.DataRelation | null;
    if (existing != null) {
        if (existing.Expression === expression) return false;
        existing.Expression = expression;
        return true;
    }
    document.Data.Relations.Add(leftTable, rightTable, expression);
    return true;
}
