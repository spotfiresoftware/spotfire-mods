import { Document, Page } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { computeAssetReview } from "../../utils/assetReview";
import { quote, ref } from "../../utils/data";

const PAGE = "Asset review";

/** The page with this title, emptied, or a new one: asking again rebuilds the chart instead of adding another. */
function reviewPage(document: Document): Page {
    const existing = Array.from(document.Pages).find((p) => p.Title === PAGE);
    if (!existing) {
        return document.Pages.AddNew(PAGE);
    }
    for (const visual of Array.from(existing.Visuals)) {
        existing.Visuals.Remove(visual);
    }
    return existing;
}

/**
 * Adds (or rebuilds) the Asset review page: a bar chart of the ranked assets' lifting cost over the last 12 months of
 * data (total operating cost over total production), highest first, without the shut-in assets.
 */
function addAssetReviewPage(input: AddAssetReviewPageParameters) {
    const review = computeAssetReview(input);
    if ("error" in review) {
        return review;
    }
    if (review.ranking.length === 0) {
        return { error: "No asset that is not shut in has production in the last 12 months of data: there is nothing to rank." };
    }
    const { document, productionTable, assetColumn, periodColumn, volumeColumn, costColumn } = input;
    const numericIds = productionTable.Columns.Item.get(assetColumn)!.DataType.IsNumeric;
    const ids = review.ranking.map((a) => (numericIds ? a.asset : quote(a.asset))).join(", ");

    const page = reviewPage(document);
    const chart = page.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = productionTable;
    chart.Title = `Lifting cost per asset, ${review.window.from} to ${review.window.to}`;
    chart.XAxis.Expression = `<${ref(assetColumn)}>`;
    chart.YAxis.Expression = `Sum(${ref(costColumn)}) / Sum(${ref(volumeColumn)}) as [Lifting cost]`;
    chart.Data.WhereClauseExpression = `${ref(periodColumn)} >= ${review.windowStart.literal} and ${ref(assetColumn)} in (${ids})`;
    chart.SortedBars = true;
    document.ActivePageReference = page;
    return {
        page: PAGE,
        chart: chart.Title,
        assets: review.ranking.length,
        shutInLeftOut: review.shutIn.length,
        window: review.window
    };
}

RegisterEntryPoint(addAssetReviewPage);
