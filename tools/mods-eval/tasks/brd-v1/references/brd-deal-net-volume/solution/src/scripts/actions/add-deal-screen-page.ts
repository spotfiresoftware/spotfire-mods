import { HtmlTextArea } from "spotfire/dxp/application/visuals";
import { screenDeal } from "../../utils/dealScreen";
import { addTablePlot, emptiedPage, writeTable } from "../../utils/tablePage";

const PAGE = "Deal screen";
const TABLE = "Deal screen (assets)";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A number with thousands separators, without Intl (not every script engine has it). */
function number(n: number, digits: number): string {
    const [whole, fraction] = Math.abs(n).toFixed(digits).split(".");
    return `${n < 0 ? "-" : ""}${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${fraction ? `.${fraction}` : ""}`;
}

/**
 * Adds (or refreshes) the Deal screen page for one deal: a table of its assets with their working interest, gross and
 * net production over the last 12 months of data, and the deal's figures. Asking again (for this deal or another)
 * replaces the table's rows and the figures; it never adds a second page, table or visualization.
 */
function addDealScreenPage(input: AddDealScreenPageParameters) {
    const screen = screenDeal(input);
    if ("error" in screen) {
        return screen;
    }
    const { document } = input;
    const table = writeTable(
        document,
        TABLE,
        [
            { name: "Asset", type: "text" },
            { name: "Working interest", type: "number" },
            { name: "Gross production, 12 months", type: "number" },
            { name: "Net production, 12 months", type: "number" }
        ],
        screen.assets.map((a) => [a.asset, a.workingInterest, a.grossProduction, a.netProduction])
    );
    const page = emptiedPage(document, PAGE);
    const title = `${screen.deal.name}: assets, ${screen.window.from} to ${screen.window.to}`;
    const plot = addTablePlot(page, table, title);
    const figures = page.Visuals.AddNew(HtmlTextArea);
    figures.Title = `${screen.deal.name}: deal figures`;
    figures.HtmlContent =
        `<h3>${escapeHtml(screen.deal.name)}</h3>` +
        `<p>Last 12 months of data: ${screen.window.from} to ${screen.window.to}</p>` +
        `<ul><li>Net production: ${number(screen.netProduction, 0)} boe (${number(screen.netPerDay, 1)} boe/d)</li>` +
        `<li>Asked price: $${number(screen.deal.askedPriceDollars, 0)}</li>` +
        `<li>Dollars per flowing barrel: ${screen.dollarsPerFlowingBarrel === null ? "n/a" : `$${number(screen.dollarsPerFlowingBarrel, 0)} per boe/d`}</li></ul>`;
    document.ActivePageReference = page;
    return { page: PAGE, table: table.Name, visualizations: [plot.Title, figures.Title], assets: screen.assets.length };
}

RegisterEntryPoint(addDealScreenPage);
