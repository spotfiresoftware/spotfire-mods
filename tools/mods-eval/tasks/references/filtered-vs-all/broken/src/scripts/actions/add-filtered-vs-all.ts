import { DataFilteringSelection } from "spotfire/dxp/data";
import { BarChart } from "spotfire/dxp/application/visuals";
import { List } from "system/collections/generic";
import { DataSelection } from "spotfire/dxp/data";

interface AddFilteredVsAllResult {
    page: string;
    visualizations: string[];
}

const UNFILTERED = "All data";

/** Adds a page with the same chart twice: one filtered like any visualization, one always showing all rows. */
function addFilteredVsAll({ document, dataTable }: AddFilteredVsAllParameters) {
    const region = dataTable.Columns.Item.get("Region");
    const sales = dataTable.Columns.Item.get("Sales");
    if (!region || !sales) {
        return { error: `The table ${dataTable.Name} needs a Region and a Sales column.` };
    }

    const page = document.Pages.AddNew("Filtered vs. all");
    const addChart = (title: string) => {
        const chart = page.Visuals.AddNew(BarChart);
        chart.Title = title;
        chart.Data.DataTableReference = dataTable;
        chart.AutoConfigure();
        chart.XAxis.Expression = `<${region.NameEscapedForExpression}>`;
        chart.YAxis.Expression = `Sum(${sales.NameEscapedForExpression})`;
        return chart;
    };

    const filtered = addChart("Filtered sales");

    const existing = OutParam.create(DataFilteringSelection);
    const unfiltered = document.Data.Filterings.TryGetValue(UNFILTERED, existing.out)
        ? existing.value
        : document.Data.Filterings.Add(UNFILTERED);
    const all = addChart("All sales");
    const selections = new List(DataSelection);
    selections.Add(unfiltered);
    all.Data.Filterings.ReplaceAll(selections);

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [filtered.Title, all.Title] };
}

RegisterEntryPoint<AddFilteredVsAllParameters, AddFilteredVsAllResult>(addFilteredVsAll);
