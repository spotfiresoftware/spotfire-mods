import { TablePlot } from "spotfire/dxp/application/visuals";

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
    const columns = [
        sales.Columns.Item.get("Region"),
        sales.Columns.Item.get("Product"),
        sales.Columns.Item.get("Sales"),
        targets.Columns.Item.get("Target")
    ];
    if (columns.some((c) => !c) || !targets.Columns.Item.get("Region")) {
        return { error: "The sales table needs Region, Product and Sales columns, and the targets table Region and Target." };
    }

    const relation = document.Data.Relations.FindRelation(sales, targets);
    if (!relation) {
        document.Data.Relations.Add(sales, targets, `[${sales.Name}].[Region] = [${targets.Name}].[Region]`);
    }

    const table = page.Visuals.AddNew(TablePlot);
    table.Title = "Sales and regional targets";
    table.Data.DataTableReference = sales;
    table.AutoConfigure();
    table.TableColumns.Clear();
    for (const column of columns) {
        table.TableColumns.Add(column!);
    }

    return { title: table.Title, columns: Array.from(table.TableColumns, (c) => c.Name) };
}

RegisterEntryPoint<AddTargetTableParameters, AddTargetTableResult>(addTargetTable);
