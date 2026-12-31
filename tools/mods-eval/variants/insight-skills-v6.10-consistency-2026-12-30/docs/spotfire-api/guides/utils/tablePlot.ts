/**
 * Table plot columns.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
import { availableNames, tryGetColumnByName } from "./tables";

/**
 * Seed a TablePlot's columns from an explicit, ordered column-name list.
 *
 * `Visuals.AddNew(TablePlot)` returns a plot whose `TableColumns` collection
 * is EMPTY and — unlike most visuals — it does not self-configure from the
 * bound table, so binding `Data.DataTableReference` alone renders a blank
 * grid that reads as "no data matched" rather than "never configured".
 * This helper makes the correct form the shortest form: it clears any
 * defaults and adds each named column in list order (list order is the
 * displayed order). A name that isn't in the table returns `{ error }` with
 * the table's columns, before the plot is changed, so a wrong column
 * parameter is reported to the caller instead of silently dropped.
 *
 * Use `tablePlot.AutoConfigure()` instead only when the design says
 * "show all columns". `AutoAddNewColumns = true` is NOT a substitute — it
 * governs only columns appended to the table after the flag is set.
 * A table plot with no columns renders blank: seed them with this helper,
 * `TableColumns.Add` / `AddRange`, or `AutoConfigure()` (every column).
 */
export function configureTablePlotColumns(
    tablePlot: Spotfire.Dxp.Application.Visuals.TablePlot,
    table: Spotfire.Dxp.Data.DataTable,
    columnNames: readonly string[],
): { error: string } | undefined {
    const columns: Spotfire.Dxp.Data.DataColumn[] = [];
    for (const name of columnNames) {
        const column = tryGetColumnByName(table, name);
        if (column == null) {
            return { error: `Column '${name}' is not in '${table.Name}'. Its columns: ${availableNames(table.Columns)}.` };
        }
        columns.push(column);
    }
    tablePlot.TableColumns.Clear();
    for (const column of columns) {
        tablePlot.TableColumns.Add(column);
    }
    return undefined;
}
