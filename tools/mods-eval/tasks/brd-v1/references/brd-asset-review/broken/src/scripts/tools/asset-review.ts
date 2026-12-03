import { computeAssetReview } from "../../utils/assetReview";

/** The asset review over the last 12 months of data: each asset's production and lifting cost, and the portfolio's. */
function assetReview(input: AssetReviewParameters) {
    const review = computeAssetReview(input);
    if ("error" in review) {
        return review;
    }
    const { windowStart: _, ...result } = review;
    return result;
}

RegisterEntryPoint(assetReview);
