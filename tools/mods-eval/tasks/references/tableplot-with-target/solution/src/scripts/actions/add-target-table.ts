import { TablePlot } from "spotfire/dxp/application/visuals";
import { AddColumnsSettings, DataColumnSignature, JoinType } from "spotfire/dxp/data";
import { DataTableDataSource } from "spotfire/dxp/data/import";
import { Dictionary, List } from "system/collections/generic";

interface AddTargetTableResult {
    title: string;
    columns: string[];
}

/** Adds a table of the sales with the Target of each sale's region. */
function addTargetTable({ document, sales, targets }: AddTargetTableParameters) {
    const page = document.ActivePageReference;
    if (!page) {
        return { error: "The analysis has no active page. Add a page and run the script again." };
    }
    const salesRegion = sales.Columns.Item.get("Region");
    const targetsRegion = targets.Columns.Item.get("Region");
    if (!salesRegion || !targetsRegion || !targets.Columns.Item.get("Target")) {
        return { error: "The sales table needs a Region column, and the targets table a Region and a Target column." };
    }
    for (const name of ["Product", "Sales"]) {
        if (!sales.Columns.Item.get(name)) {
            return { error: `The table ${sales.Name} has no column ${name}.` };
        }
    }

    // A table visualization shows the columns of one data table only; a column of another table, or a
    // calculated column that refers to another table, fails. So Target is added to the sales table once,
    // matched on Region; a later run finds it there.
    if (!sales.Columns.Item.get("Target")) {
        const match = new Dictionary(DataColumnSignature, DataColumnSignature);
        match.Add(new DataColumnSignature(salesRegion), new DataColumnSignature(targetsRegion));
        // One row per sale, also for a region without a target.
        const settings = new AddColumnsSettings(match, JoinType.LeftSingleMatchJoin, new List(DataColumnSignature));
        sales.AddColumns(new DataTableDataSource(targets), settings);
    }
    const target = sales.Columns.Item.get("Target");
    if (!target) {
        return { error: `Could not add the Target column to ${sales.Name}.` };
    }

    const table = page.Visuals.AddNew(TablePlot);
    table.Title = "Sales and regional targets";
    table.Data.DataTableReference = sales;
    table.AutoConfigure();
    table.TableColumns.Clear();
    for (const name of ["Region", "Product", "Sales", "Target"]) {
        table.TableColumns.Add(sales.Columns.Item.get(name)!);
    }

    return { title: table.Title, columns: Array.from(table.TableColumns, (c) => c.Name) };
}

RegisterEntryPoint<AddTargetTableParameters, AddTargetTableResult>(addTargetTable);
