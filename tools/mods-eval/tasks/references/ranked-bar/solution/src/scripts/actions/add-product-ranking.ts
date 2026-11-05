import { BarChart } from "spotfire/dxp/application/visuals";

interface AddProductRankingResult {
    title: string;
    page: string;
}

/** Adds a bar chart of total Sales per Product, best-selling product first. */
function addProductRanking({ document, dataTable }: AddProductRankingParameters) {
    const page = document.ActivePageReference;
    if (!page) {
        return { error: "The analysis has no active page. Add a page and run the script again." };
    }
    const product = dataTable.Columns.Item.get("Product");
    const sales = dataTable.Columns.Item.get("Sales");
    if (!product || !sales) {
        return { error: `The table ${dataTable.Name} needs a Product and a Sales column.` };
    }

    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = "Products ranked by sales";
    chart.Data.DataTableReference = dataTable;
    // AutoConfigure replaces the axes, so it comes before setting them.
    chart.AutoConfigure();
    chart.XAxis.Expression = `<${product.NameEscapedForExpression}>`;
    chart.YAxis.Expression = `Sum(${sales.NameEscapedForExpression})`;
    // Sorts the categories by the Y value, highest first, and keeps them sorted when the data changes.
    chart.SortedBars = true;

    return { title: chart.Title, page: page.Title };
}

RegisterEntryPoint<AddProductRankingParameters, AddProductRankingResult>(addProductRanking);
