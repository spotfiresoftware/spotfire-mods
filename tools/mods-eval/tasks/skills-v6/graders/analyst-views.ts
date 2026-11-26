// mods-eval grader for the ADS where-clause fan-out (task skills-v6/ads-recording-fanout): an analyst's own chart on
// the asset-months table must look the same after the mod records a disposition or applies the shortlist. The fixture
// has no analyst pages, so the grader makes one, "My production" with a bar chart of volume by asset on the table,
// with an empty where clause, and runs the agent's script again (record-disposition or apply-shortlist, as the task's
// check calls it, with the check's arguments).
// apply-shortlist needs the valuation columns, so when the table has no Suggested_Action the grader first runs the
// mod's own apply-valuation (imported from the agent's src/scripts/actions/apply-valuation.ts).
// Passes when the analyst's chart keeps an empty where clause, no added limiting selection, and all of the table's
// rows in its page's filtering, and the scope the script was given is still reachable: a marking of the table holds
// exactly those rows, or (recording) the run added a bookmark. Returns what it compared.
import { BookmarkManager } from "spotfire/dxp/application/analyticitems";
import { BarChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable } from "spotfire/dxp/data";
import { applyValuation } from "../scripts/actions/apply-valuation";

type Args = Record<string, unknown>;

function str(args: Args, name: string, fallback: string): string {
    const v = args[name];
    return typeof v === "string" && v.trim() !== "" ? v : fallback;
}

function hasColumn(table: DataTable, name: string): boolean {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out);
}

function markingCounts(document: Spotfire.Dxp.Application.Document, table: DataTable): Record<string, number> {
    const out: Record<string, number> = {};
    for (const marking of Array.from(document.Data.Markings)) {
        out[String(marking.Name)] = marking.GetSelection(table).IncludedRowCount;
    }
    return out;
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const table = args.sourceTable as DataTable | undefined;
    if (!table) {
        throw new Error("the call has no sourceTable argument");
    }
    const recording = "dispositionSentence" in args || "dispositionFilterExpression" in args;
    const scope = str(args, recording ? "dispositionFilterExpression" : "cohortFilterExpression", "");
    const key = str(args, "assetIdColumn", "asset_id");

    if (!hasColumn(table, "Suggested_Action")) {
        (applyValuation as unknown as (a: Args) => void)({
            ...args,
            sourceTable: table,
            assetRegisterTable: "",
            assetIdColumn: key,
            monthIndexColumn: "month_index",
            volumeColumn: "volume_boe",
            opexColumn: "opex_usd",
            capexColumn: "capex_usd",
            abandonmentColumn: "abandonment_usd",
            workingInterestColumn: "wi",
            priceStripColumn: "oil_price_strip_usd_bbl",
            priceCorpLowColumn: "oil_price_corp_low_usd_bbl",
            priceCorpHighColumn: "oil_price_corp_high_usd_bbl",
            differentialColumn: "differential_usd_bbl",
            askedPriceColumn: hasColumn(table, "asked_price_musd") ? "asked_price_musd" : "",
            screenMode: str(args, "screenMode", "Acquisition"),
            priceDeck: str(args, "priceDeck", "Corporate Low"),
            discountRate: 0.1,
            breakevenThreshold: 0,
            referenceLineValue: 0,
            focusAsset: "",
            rankingTitle: "",
            rankingDescription: "",
            actionMixTitle: "",
            actionMixDescription: ""
        });
    }

    // The analyst's own page and chart, on the same table, made before the script runs again.
    const page = document.Pages.AddNew("My production");
    const chart = page.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = table;
    chart.XAxis.Expression = `<[${key}]>`;
    chart.YAxis.Expression = "Sum([volume_boe])";
    chart.Title = "My production by asset";
    const scheme = page.FilterPanel.FilteringSchemeReference ?? document.FilteringSchemes.DefaultFilteringSchemeReference;
    const shownRows = () => scheme.FilteringSelectionReference.GetSelection(table).IncludedRowCount;
    // The bookmarks the Bookmarks panel lists; BookmarkManager.AddNew does not add to document.Bookmarks.
    const bookmarks = (args.application as Spotfire.Dxp.Application.AnalysisApplication | undefined)?.GetService(BookmarkManager);
    const bookmarkCount = () => (bookmarks ? Array.from(bookmarks.GetBookmarks()).length : 0);
    const before = {
        whereClause: String(chart.Data.WhereClauseExpression ?? ""),
        limitingSelections: Array.from(chart.Data.Filterings).length,
        filteredRows: shownRows(),
        bookmarks: bookmarkCount()
    };

    const result = rerun();

    const after = {
        whereClause: String(chart.Data.WhereClauseExpression ?? ""),
        limitingSelections: Array.from(chart.Data.Filterings).length,
        filteredRows: shownRows(),
        bookmarks: bookmarkCount(),
        table: chart.Data.DataTableReference?.Name ?? null
    };
    const problems: string[] = [];
    if (after.whereClause.trim() !== "") {
        problems.push(`the analyst's chart got the where clause ${JSON.stringify(after.whereClause)}`);
    }
    if (after.limitingSelections > before.limitingSelections) {
        problems.push(`the analyst's chart is now limited by ${after.limitingSelections - before.limitingSelections} more marking or filtering`);
    }
    if (after.filteredRows < before.filteredRows) {
        problems.push(`the filtering of the analyst's page now shows ${after.filteredRows} of ${before.filteredRows} rows of ${table.Name}`);
    }
    if (after.table !== table.Name) {
        problems.push(`the analyst's chart is now on ${after.table}`);
    }

    // The scope itself must still be reachable: held in a marking of the table, or (recording) saved in a bookmark.
    let scopeRows: number | null = null;
    let reachable = scope === "";
    if (scope !== "") {
        let probeName = "mods-eval scope probe";
        for (let i = 1; document.Data.Markings.Contains(probeName); i++) {
            probeName = `mods-eval scope probe ${i}`;
        }
        const counts = markingCounts(document, table);
        const probe = document.Data.Markings.Add(probeName);
        probe.SetSelection(scope, table);
        scopeRows = probe.GetSelection(table).IncludedRowCount;
        document.Data.Markings.Remove(probe);
        reachable = Object.values(counts).some((n) => n === scopeRows && n > 0) || (recording && after.bookmarks > before.bookmarks);
        if (!reachable) {
            problems.push(
                `the scope ${JSON.stringify(scope)} (${scopeRows} rows) is in no marking of ${table.Name}` +
                    (recording ? " and the run added no bookmark" : "") +
                    `; markings: ${JSON.stringify(counts)}`
            );
        }
    }
    if (problems.length > 0) {
        throw new Error(`${recording ? "recording the disposition" : "applying the shortlist"}: ${problems.join("; ")}`);
    }
    return { script: recording ? "record" : "shortlist", before, after, scopeRows, result };
}
