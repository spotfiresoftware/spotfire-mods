import { findUnderperformers } from "../../utils/underperformers";

/**
 * The underperforming assets, by the team's definition (passed in by the skill): average monthly production over the
 * latest months below a share of the average over the months before them, shut-in assets left out. Read-only.
 */
function underperformingAssets(input: UnderperformingAssetsParameters) {
    return findUnderperformers(input);
}

RegisterEntryPoint(underperformingAssets);
