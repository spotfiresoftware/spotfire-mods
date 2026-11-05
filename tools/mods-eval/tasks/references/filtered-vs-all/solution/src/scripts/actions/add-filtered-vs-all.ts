import { BarChart } from "spotfire/dxp/application/visuals";

interface AddFilteredVsAllResult {
    page: string;
    visualizations: string[];
}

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

    // Visualizations follow the page's filter panel by default (UseActiveFiltering is true).
    const filtered = addChart("Filtered sales");

    // Stop following the filter panel, and drop any other filtering, so every row is shown.
    // This changes only this visualization: the user's filters stay as they are.
    const all = addChart("All sales");
    all.Data.UseActiveFiltering = false;
    while (all.Data.Filterings.Count > 0) {
        all.Data.Filterings.RemoveAt(0);
    }

    document.ActivePageReference = page;
    return { page: page.Title, visualizations: [filtered.Title, all.Title] };
}

RegisterEntryPoint<AddFilteredVsAllParameters, AddFilteredVsAllResult>(addFilteredVsAll);
