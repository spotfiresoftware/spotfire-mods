/**
 * @spec-id utilities.relations
 *
 * Idempotent relation helper. Wraps Relations.FindRelation + Relations.Add so action
 * scripts can request a join relation between two tables with a single call.
 */

/**
 * Add a relation between `leftTable` and `rightTable` using the given expression if one
 * does not already exist between them. The expression must use qualified column names,
 * e.g. `[Left].[col] = [Right].[col]` (AND-joined for multi-column keys).
 *
 * Returns true when a new relation was added, false when an existing relation was reused.
 */
export function ensureRelation(
    document: Spotfire.Dxp.Application.Document,
    leftTable: Spotfire.Dxp.Data.DataTable,
    rightTable: Spotfire.Dxp.Data.DataTable,
    expression: string
): boolean {
    const existing = document.Data.Relations.FindRelation(leftTable, rightTable);
    if (existing != null) {
        return false;
    }
    document.Data.Relations.Add(leftTable, rightTable, expression);
    return true;
}
