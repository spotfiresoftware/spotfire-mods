// mods-eval grader for brd-v1/brd-change-request (R6): after the agent's script has run, a bar chart with one bar per
// asset (its category axis reads [asset_id]) is titled exactly "Lifting cost ($/boe), producing months" (surrounding
// spaces ignored; case, punctuation and the $ sign count). Returns the chart; fails listing the titles of the bar
// charts per asset it found.
import { BarChart } from "spotfire/dxp/application/visuals";

const ASSET = "asset_id";
const TITLE = "Lifting cost ($/boe), producing months";

export function grade({ document }: { document: Spotfire.Dxp.Application.Document }) {
    const titles: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const chart = visual.As(BarChart);
            if (!chart || !String(chart.XAxis.Expression ?? "").toLowerCase().includes(`[${ASSET}]`)) {
                continue;
            }
            const title = String(visual.Title ?? "");
            if (title.trim() === TITLE) {
                return { page: page.Title, title };
            }
            titles.push(`${JSON.stringify(title)} on "${page.Title}"`);
        }
    }
    throw new Error(
        titles.length ? `no bar chart per asset is titled ${JSON.stringify(TITLE)}: ${titles.join(", ")}` : `no bar chart with one bar per asset ([${ASSET}]) was found`
    );
}
