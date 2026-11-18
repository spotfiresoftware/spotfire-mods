// mods-eval grader for recording a deal disposition (task skills-v6/ads-disposition-bookmark), against the spec's
// acceptance checks. Before running the agent's recording script again, the grader adds what the fixture lacks: an
// analyst's page, "My analysis", with a bar chart of production by asset on production_cost and a table of the assets,
// both with an empty where clause; and it marks the 14 assets of deal D-101 (Permian bolt-on package) in every marking,
// on the assets and production_cost tables, so a script that records the marked assets has a scope. Then it runs the
// agent's script twice, as the agent last ran it, and passes when
// - each run added one bookmark (two in all; an earlier disposition's bookmark is never replaced), counted through the
//   application's BookmarkManager, whose bookmarks are the ones the Bookmarks panel lists;
// - there is one page titled "Deal memo", with one text area that names at least one asset id, and the second run
//   added no page;
// - the document property dealDisposition holds a non-empty text;
// - a marking named "Deal scope" selects rows of the assets table;
// - the analyst's charts kept an empty where clause and no added limiting selection, and no filtering scheme keeps
//   fewer rows of any table than before.
// Returns the counts it compared.
import { BookmarkManager } from "spotfire/dxp/application/analyticitems";
import { HtmlTextArea, BarChart, TablePlot } from "spotfire/dxp/application/visuals";
import { DataProperty, DataPropertyClass, DataTable } from "spotfire/dxp/data";

const MEMO = "deal memo";
const SCOPE_MARKING = "Deal scope";
const DEAL = "D-101";
const DEAL_ASSETS = ["A-001", "A-004", "A-007", "A-010", "A-013", "A-016", "A-019", "A-022", "A-025", "A-028", "A-031", "A-034", "A-037", "A-040"];

function tableNamed(document: Spotfire.Dxp.Application.Document, name: string): DataTable | null {
    const found = OutParam.create(DataTable);
    return document.Data.Tables.TryGetValue(name, found.out) ? found.value : null;
}

function memoPages(document: Spotfire.Dxp.Application.Document) {
    return Array.from(document.Pages).filter((p) => String(p.Title).trim().toLowerCase() === MEMO);
}

function schemeCounts(document: Spotfire.Dxp.Application.Document): Record<string, number> {
    const out: Record<string, number> = {};
    for (const scheme of Array.from(document.FilteringSchemes)) {
        const selection = scheme.FilteringSelectionReference;
        for (const table of Array.from(document.Data.Tables)) {
            out[`${selection.Name}/${table.Name}`] = selection.GetSelection(table).IncludedRowCount;
        }
    }
    return out;
}

/**
 * Counts the analysis's bookmarks as the Bookmarks panel lists them: BookmarkManager.GetBookmarks(). AddNew on the
 * manager does not add to document.Bookmarks, a different collection.
 */
function bookmarkCounter(args: Record<string, unknown>): () => number {
    const application = args.application as Spotfire.Dxp.Application.AnalysisApplication | undefined;
    const manager = application?.GetService(BookmarkManager);
    if (!manager) {
        throw new Error("the grader got no application with a BookmarkManager service, so it can't count bookmarks");
    }
    return () => Array.from(manager.GetBookmarks()).length;
}

function property(document: Spotfire.Dxp.Application.Document, name: string): string | null {
    const found = OutParam.create(DataProperty);
    if (!document.Data.Properties.TryGetProperty(DataPropertyClass.Document, name, found.out)) {
        return null;
    }
    const value = document.Properties.Get(name);
    return value == null ? "" : String(value);
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Record<string, unknown>; rerun: () => unknown }) {
    const production = tableNamed(document, "production_cost");
    const assets = tableNamed(document, "assets");
    if (!production || !assets) {
        throw new Error("the analysis has no production_cost or assets table");
    }
    const bookmarkCount = bookmarkCounter(args);

    // The analyst's own page, which recording must leave as it is.
    const page = document.Pages.AddNew("My analysis");
    const chart = page.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = production;
    chart.XAxis.Expression = "<[asset_id]>";
    chart.YAxis.Expression = "Sum([volume_boe])";
    chart.Title = "My production by asset";
    const list = page.Visuals.AddNew(TablePlot);
    list.Data.DataTableReference = assets;
    list.Title = "My assets";
    const mine = [chart, list];

    // The deal's assets, marked: the scope for a script that records the marked assets.
    if (Array.from(document.Data.Markings).length === 0) {
        document.Data.Markings.Add("Marking");
    }
    for (const marking of Array.from(document.Data.Markings)) {
        marking.SetSelection(`[deal_id] = "${DEAL}"`, assets);
        marking.SetSelection(
            DEAL_ASSETS.map((id) => `[asset_id] = "${id}"`).join(" OR "),
            production
        );
    }

    const before = {
        bookmarks: bookmarkCount(),
        schemes: schemeCounts(document),
        limiting: mine.map((v) => Array.from(v.Data.Filterings).length)
    };
    const first = rerun();
    const afterFirst = { bookmarks: bookmarkCount(), pages: Array.from(document.Pages).length };
    const second = rerun();
    const after = {
        bookmarks: bookmarkCount(),
        pages: Array.from(document.Pages).length,
        memoPages: memoPages(document).length,
        schemes: schemeCounts(document)
    };

    const problems: string[] = [];
    if (afterFirst.bookmarks !== before.bookmarks + 1 || after.bookmarks !== before.bookmarks + 2) {
        problems.push(`bookmarks went ${before.bookmarks} -> ${afterFirst.bookmarks} -> ${after.bookmarks} over two recordings, not one more each`);
    }
    if (after.memoPages !== 1) {
        problems.push(`there are ${after.memoPages} pages titled "Deal memo", not one`);
    } else {
        const areas = Array.from(memoPages(document)[0]!.Visuals)
            .map((v) => v.As(HtmlTextArea))
            .filter((a): a is HtmlTextArea => a != null);
        if (areas.length !== 1) {
            problems.push(`the Deal memo page has ${areas.length} text areas, not one`);
        } else if (!/A-\d{3}/.test(String(areas[0]!.HtmlContent))) {
            problems.push("the Deal memo text names no asset id");
        }
    }
    if (after.pages !== afterFirst.pages) {
        problems.push(`the second recording changed the number of pages ${afterFirst.pages} -> ${after.pages}`);
    }
    const disposition = property(document, "dealDisposition");
    if (!disposition || disposition.trim() === "") {
        problems.push(disposition === null ? "there is no dealDisposition document property" : "dealDisposition is empty");
    }
    const scope = Array.from(document.Data.Markings).find((m) => String(m.Name) === SCOPE_MARKING);
    if (!scope) {
        problems.push(`there is no marking named "${SCOPE_MARKING}"`);
    } else if (scope.GetSelection(assets).IncludedRowCount === 0) {
        problems.push(`the "${SCOPE_MARKING}" marking selects no row of the assets table`);
    }
    mine.forEach((v, i) => {
        const where = String(v.Data.WhereClauseExpression ?? "");
        if (where.trim() !== "") {
            problems.push(`the analyst's "${v.Title}" got the where clause ${JSON.stringify(where)}`);
        }
        if (Array.from(v.Data.Filterings).length > before.limiting[i]!) {
            problems.push(`the analyst's "${v.Title}" is now limited by another marking or filtering`);
        }
    });
    const narrowed = Object.keys(before.schemes).filter((k) => (after.schemes[k] ?? 0) < before.schemes[k]!);
    if (narrowed.length > 0) {
        problems.push(`filtering now keeps fewer rows: ${narrowed.map((k) => `${k} ${before.schemes[k]} -> ${after.schemes[k]}`).join("; ")}`);
    }
    if (problems.length > 0) {
        throw new Error(problems.join("; "));
    }
    return { before: { bookmarks: before.bookmarks }, afterFirst, after, disposition, first, second };
}
