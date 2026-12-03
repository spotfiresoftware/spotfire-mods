import { Document, Page } from "spotfire/dxp/application";
import { BarChart } from "spotfire/dxp/application/visuals";
import { computeAssetReview } from "../../utils/assetReview";
import { ref } from "../../utils/data";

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

/** Adds (or rebuilds) the Asset review page: each asset's lifting cost over the last 12 months of data, highest first. */
function addAssetReviewPage(input: AddAssetReviewPageParameters) {
    const review = computeAssetReview(input);
    if ("error" in review) {
        return review;
    }
    const { document, productionTable, assetColumn, periodColumn, volumeColumn, costColumn } = input;
    const page = reviewPage(document);
    const chart = page.Visuals.AddNew(BarChart);
    chart.Data.DataTableReference = productionTable;
    chart.Title = `Lifting cost per asset, ${review.window.from} to ${review.window.to}`;
    chart.XAxis.Expression = `<${ref(assetColumn)}>`;
    chart.YAxis.Expression = `Sum(${ref(costColumn)}) / Sum(${ref(volumeColumn)}) as [Lifting cost]`;
    chart.Data.WhereClauseExpression = `${ref(periodColumn)} >= ${review.windowStart.literal}`;
    chart.SortedBars = true;
    document.ActivePageReference = page;
    return { page: PAGE, chart: chart.Title, assets: review.ranking.length, window: review.window };
}

RegisterEntryPoint(addAssetReviewPage);
