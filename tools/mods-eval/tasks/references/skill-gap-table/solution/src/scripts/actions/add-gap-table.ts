import { AddColumnsSettings, DataColumnSignature, DataTable, JoinType } from "spotfire/dxp/data";
import { DataTableDataSource, ImportContext } from "spotfire/dxp/data/import";
import { buildYearSalesFlow, checkTables, gapTableName, YEAR_SALES } from "../../utils/regionGap";

interface AddGapTableResult {
    tableName: string;
    reused: boolean;
}

/**
 * An action script: adds the table of each region's sales, target and gap in a year, from the same flow the
 * Region gap script reads, so the table agrees with what the skill reported. Reuses the table when it exists.
 */
function addGapTable({ document, salesTable, targetsTable, year }: AddGapTableParameters) {
    const opts = { salesTable, targetsTable, year };
    const problem = checkTables(opts);
    if (problem) {
        return { error: problem };
    }
    const importContext = document.Context.GetService(ImportContext);
    if (!importContext) {
        throw new Error("ImportContext is not available.");
    }

    const name = gapTableName(year);
    const existing = OutParam.create(DataTable);
    if (document.Data.Tables.TryGetValue(name, existing.out)) {
        return { tableName: name, reused: true };
    }
    const table = document.Data.Tables.Add(name, buildYearSalesFlow(opts, importContext).Build());

    // Join the targets on Region. The right-hand key stays out of the ignored columns: Spotfire merges it with
    // the table's own Region, and ignoring it would empty the table.
    const map = new System.Collections.Generic.Dictionary(DataColumnSignature, DataColumnSignature);
    map.Add(
        new DataColumnSignature(table.Columns.Item.get("Region")!),
        new DataColumnSignature(targetsTable.Columns.Item.get("Region")!)
    );
    const ignored = new System.Collections.Generic.List(DataColumnSignature);
    for (const column of targetsTable.Columns) {
        if (column.Name !== "Region" && column.Name !== "Target") {
            ignored.Add(new DataColumnSignature(column));
        }
    }
    table.AddColumns(new DataTableDataSource(targetsTable), new AddColumnsSettings(map, JoinType.LeftOuterJoin, ignored));
    // The same arithmetic as computeRegionGaps: sales minus target. Empty for a region without a target.
    table.Columns.AddCalculatedColumn("Gap", `[${YEAR_SALES}] - [Target]`);

    // Marking regions in the gap table highlights their orders in visualizations of the sales table.
    if (document.Data.Relations.FindRelation(salesTable, table) == null) {
        const q = (t: DataTable) => `[${t.Name.replace(/]/g, "]]")}]`;
        document.Data.Relations.Add(salesTable, table, `${q(salesTable)}.[Region] = ${q(table)}.[Region]`);
    }
    return { tableName: name, reused: false };
}

RegisterEntryPoint<AddGapTableParameters, AddGapTableResult>(addGapTable);
