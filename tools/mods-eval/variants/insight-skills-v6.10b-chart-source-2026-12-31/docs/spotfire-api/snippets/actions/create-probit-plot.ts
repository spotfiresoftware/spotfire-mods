import { ProbitPlot } from "spotfire/dxp/application/visuals/distributions";

// Creates a probit plot on the active page and configures it. New in 2.5, a probit plot assesses
// normality by plotting each value against the quantile of a theoretical normal distribution.
export function createProbitPlot({ document, table }: CreateProbitPlotParameters) {
    let page = document.ActivePageReference;
    if (page == null) {
        page = document.Pages.AddNew();
    }

    // AddNew accepts the visualization type directly and returns a typed ProbitPlot.
    const probitPlot = page.Visuals.AddNew(ProbitPlot);
    probitPlot.Data.DataTableReference = table;
    probitPlot.Title = "Probit plot";
    probitPlot.YAxis.Expression = "[Value]";
    probitPlot.ShowProbitScale = true;
}

RegisterEntryPoint(createProbitPlot);
