import { computeAssetReview } from "../../utils/assetReview";

/**
 * The asset review over the last 12 months of data: each asset's production and lifting cost, highest lifting cost
 * first, the portfolio's lifting cost without the shut-in assets, and the shut-in assets on their own. Read-only.
 */
function assetReview(input: AssetReviewParameters) {
    const review = computeAssetReview(input);
    if ("error" in review) {
        return review;
    }
    const { windowStart: _, ...result } = review;
    return result;
}

RegisterEntryPoint(assetReview);
