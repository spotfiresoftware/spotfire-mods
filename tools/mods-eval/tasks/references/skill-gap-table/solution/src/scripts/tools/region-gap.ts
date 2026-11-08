import { ImportContext } from "spotfire/dxp/data/import";
import { checkTables, computeRegionGaps, RegionGap } from "../../utils/regionGap";

/** What the skill quotes: every figure is computed here, so the AI computes nothing. */
interface RegionGapResult {
    year: number;
    /** Regions with a target, from the largest shortfall; gap is sales minus target. */
    regions: RegionGap[];
    /** The regions behind their target, in the same order. */
    behind: string[];
    /** Regions with sales but no target: they have no gap. */
    withoutTarget: string[];
}

/** A read-only script: it reads a snapshot of the analysis and returns its result to the AI. */
function regionGap({ document, salesTable, targetsTable, year }: RegionGapParameters) {
    const opts = { salesTable, targetsTable, year };
    const problem = checkTables(opts);
    if (problem) {
        return { error: problem };
    }
    const importContext = document.Context.GetService(ImportContext);
    if (!importContext) {
        throw new Error("ImportContext is not available.");
    }
    const { regions, withoutTarget } = computeRegionGaps(opts, importContext);
    return {
        year,
        regions,
        behind: regions.filter((r) => r.gap < 0).map((r) => r.region),
        withoutTarget,
    };
}

RegisterEntryPoint<RegionGapParameters, RegionGapResult>(regionGap);
