/**
 * Table plot columns.
 * Split from the toolkit's single visualization helper file; copy only the files you use.
 */
import { getColumnByName } from "./tables";

/**
 * Seed a TablePlot's columns from an explicit, ordered column-name list.
 *
 * `Visuals.AddNew(TablePlot)` returns a plot whose `TableColumns` collection
 * is EMPTY and — unlike most visuals — it does not self-configure from the
 * bound table, so binding `Data.DataTableReference` alone renders a blank
 * grid that reads as "no data matched" rather than "never configured".
 * This helper makes the correct form the shortest form: it clears any
 * defaults and adds each named column in list order (list order is the
 * displayed order). `getColumnByName` throws with the available column
 * names on a miss, so a typo in the TDD's column list surfaces immediately
 * instead of silently dropping a column.
 *
 * Use `tablePlot.AutoConfigure()` instead only when the TDD genuinely says
 * "show all columns". `AutoAddNewColumns = true` is NOT a substitute — it
 * governs only columns appended to the table after the flag is set.
 * Lint rule `W030` accepts this helper, an explicit `TableColumns.Add` /
 * `AddRange` call, or `AutoConfigure()` as the column seed.
 */
export function configureTablePlotColumns(
    tablePlot: Spotfire.Dxp.Application.Visuals.TablePlot,
    table: Spotfire.Dxp.Data.DataTable,
    columnNames: readonly string[],
): void {
    tablePlot.TableColumns.Clear();
    for (const name of columnNames) {
        tablePlot.TableColumns.Add(getColumnByName(table, name));
    }
}
