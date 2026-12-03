import { DataTable, DataValueCursor } from "spotfire/dxp/data";
import { allRows, Period, latestPeriods, periodReader, resolveColumn, round } from "./data";

/** The months of the review: the last 12 months of data. */
export const REVIEW_MONTHS = 12;

/** The script parameters both asset review scripts take: the user's table and the column of each role. */
export interface AssetReviewInput {
    productionTable: DataTable;
    assetColumn: string;
    periodColumn: string;
    volumeColumn: string;
    costColumn: string;
}

export interface AssetFigures {
    asset: string;
    production: number;
    operatingCost: number;
    liftingCost: number | null;
}

export interface AssetReview {
    window: { from: string; to: string; months: number };
    /** Every asset that produced in the window, highest lifting cost first. */
    ranking: AssetFigures[];
    /** Total operating cost over total production of every asset. */
    portfolio: { assets: number; production: number; operatingCost: number; liftingCost: number | null };
    windowStart: Period;
}

/** The review over the last 12 months of data, or an error that names the role to fix. */
export function computeAssetReview(input: AssetReviewInput): AssetReview | { error: string } {
    const p = input.productionTable;
    const asset = resolveColumn(p, input.assetColumn, "asset", "text");
    if ("error" in asset) return asset;
    const period = resolveColumn(p, input.periodColumn, "period (month)", "period");
    if ("error" in period) return period;
    const volume = resolveColumn(p, input.volumeColumn, "production volume", "number");
    if ("error" in volume) return volume;
    const cost = resolveColumn(p, input.costColumn, "operating cost", "number");
    if ("error" in cost) return cost;

    const window = latestPeriods(p, period.column, REVIEW_MONTHS);
    if (window.length === 0) {
        return { error: `${p.Name} has no ${input.periodColumn} values, so there is no last 12 months of data.` };
    }
    const from = window[0]!;
    const id = DataValueCursor.CreateFormatted(asset.column);
    const v = DataValueCursor.CreateNumeric(volume.column);
    const c = DataValueCursor.CreateNumeric(cost.column);
    const when = periodReader(period.column);
    const sums = new Map<string, { production: number; operatingCost: number }>();
    for (const _ of p.GetRows(allRows(p), id, v, c, when.cursor)) {
        const at = when.read();
        if (!id.IsCurrentValueValid || !at || at.key < from.key) {
            continue;
        }
        const s = sums.get(id.CurrentValue) ?? { production: 0, operatingCost: 0 };
        s.production += v.IsCurrentValueValid ? v.CurrentValue : 0;
        s.operatingCost += c.IsCurrentValueValid ? c.CurrentValue : 0;
        sums.set(id.CurrentValue, s);
    }

    const ranking: AssetFigures[] = [];
    let production = 0;
    let operatingCost = 0;
    for (const [assetId, s] of sums) {
        production += s.production;
        operatingCost += s.operatingCost;
        if (s.production > 0) {
            ranking.push({
                asset: assetId,
                production: round(s.production, 1),
                operatingCost: round(s.operatingCost, 2),
                liftingCost: round(s.operatingCost / s.production, 2)
            });
        }
    }
    ranking.sort((a, b) => b.liftingCost! - a.liftingCost! || a.asset.localeCompare(b.asset));
    return {
        window: { from: from.label, to: window[window.length - 1]!.label, months: window.length },
        ranking,
        portfolio: {
            assets: ranking.length,
            production: round(production, 1),
            operatingCost: round(operatingCost, 2),
            liftingCost: production > 0 ? round(operatingCost / production, 2) : null
        },
        windowStart: from
    };
}
