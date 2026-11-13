import { Document } from "spotfire/dxp/application";
import { BarChart, TablePlot } from "spotfire/dxp/application/visuals";
import { DataMarkingSelection, DataTable, LimitingMarkingsEmptyBehavior } from "spotfire/dxp/data";

const PAGE = "Targets and orders";

function marking(document: Document, name: string): DataMarkingSelection {
    const found = OutParam.create(DataMarkingSelection);
    return document.Data.Markings.TryGetValue(name, found.out) ? found.value : document.Data.Markings.Add(name);
}

/** The relation between the tables on Region, added only when they have none. */
function relateOnRegion(document: Document, sales: DataTable, targets: DataTable): string {
    const existing = document.Data.Relations.FindRelation(sales, targets);
    if (existing) {
        return existing.Expression;
    }
    return document.Data.Relations.Add(sales, targets, `[${sales.Name}].[Region] = [${targets.Name}].[Region]`).Expression;
}

/** A page with a bar chart of the targets and a table of the orders of the regions selected in it. */
export function addTargetOrdersPage({ document, salesTable, targetsTable }: AddTargetOrdersPageParameters) {
    const orderColumns = ["Region", "Product", "OrderDate", "Quantity", "Sales"];
    const missing = [
        ...orderColumns.filter((c) => !salesTable.Columns.Contains(c)).map((c) => `${salesTable.Name}.${c}`),
        ...["Region", "Target"].filter((c) => !targetsTable.Columns.Contains(c)).map((c) => `${targetsTable.Name}.${c}`)
    ];
    if (missing.length > 0) {
        return { error: `Missing columns: ${missing.join(", ")}.` };
    }
    const relation = relateOnRegion(document, salesTable, targetsTable);
    for (const p of Array.from(document.Pages)) {
        if (p.Title === PAGE) document.Pages.Remove(p);
    }
    const page = document.Pages.AddNew(PAGE);
    const selected = marking(document, "Targets and orders: regions");

    const bars = page.Visuals.AddNew(BarChart);
    bars.Title = "Target by region";
    bars.Data.DataTableReference = targetsTable;
    bars.XAxis.Expression = "<[Region]>";
    bars.YAxis.Expression = "Sum([Target])";
    bars.Data.MarkingReference = selected;

    const table = page.Visuals.AddNew(TablePlot);
    table.Title = "Orders in the selected regions";
    table.Data.DataTableReference = salesTable;
    table.TableColumns.Clear();
    for (const c of orderColumns) table.TableColumns.Add(salesTable.Columns.Item.get(c)!);
    table.Data.Filterings.Add(selected);
    table.Data.MarkingReference = marking(document, "Targets and orders: orders");
    table.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowMessage;
    table.Data.LimitingMarkingsEmptyMessage = `Select one or more regions in "${bars.Title}" to see their orders.`;

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [bars.Title, table.Title], relation };
}

RegisterEntryPoint(addTargetOrdersPage);