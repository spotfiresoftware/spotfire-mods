import { screenDeal } from "../../utils/dealScreen";

/**
 * A deal's screen over the last 12 months of data: its assets with their net production, the deal's net production
 * and the asked price per flowing barrel of oil equivalent per day. Read-only.
 */
function dealScreen(input: DealScreenParameters) {
    return screenDeal(input);
}

RegisterEntryPoint(dealScreen);
