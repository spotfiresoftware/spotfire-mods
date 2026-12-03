import { DataTable, DataValueCursor } from "spotfire/dxp/data";
import { allRows, latestPeriods, periodReader, resolveColumn, round } from "./data";

/** The script parameters both underperformer scripts take: the user's table, the role columns and the thresholds. */
export interface UnderperformersInput {
    productionTable: DataTable;
    assetColumn: string;
    periodColumn: string;
    volumeColumn: string;
    recentMonths: number;
    baselineMonths: number;
    thresholdPercent: number;
}

export interface Underperformer {
    asset: string;
    recentAverage: number;
    baselineAverage: number;
    shortfallPercent: number;
}

export interface Underperformers {
    recent: { from: string; to: string; months: number };
    baseline: { from: string; to: string; months: number };
    thresholdPercent: number;
    assetsChecked: number;
    underperforming: Underperformer[];
    noBaseline: string[];
}

/**
 * The underperforming assets: average monthly production over the latest `recentMonths` months of data below
 * `thresholdPercent` % of the average over the `baselineMonths` months before them.
 */
export function findUnderperformers(input: UnderperformersInput): Underperformers | { error: string } {
    const p = input.productionTable;
    const asset = resolveColumn(p, input.assetColumn, "asset", "text");
    if ("error" in asset) return asset;
    const period = resolveColumn(p, input.periodColumn, "period (month)", "period");
    if ("error" in period) return period;
    const volume = resolveColumn(p, input.volumeColumn, "production volume", "number");
    if ("error" in volume) return volume;
    const recentMonths = Math.round(input.recentMonths);
    const baselineMonths = Math.round(input.baselineMonths);
    if (!(recentMonths >= 1 && baselineMonths >= 1 && input.thresholdPercent > 0)) {
        return { error: "recentMonths and baselineMonths must be at least 1 and thresholdPercent above 0." };
    }

    const periods = latestPeriods(p, period.column, recentMonths + baselineMonths);
    if (periods.length < recentMonths + baselineMonths) {
        return { error: `${p.Name} has only ${periods.length} months of data; the comparison needs ${recentMonths + baselineMonths}.` };
    }
    const baselineFrom = periods[0]!;
    const recentFrom = periods[baselineMonths]!;
    const id = DataValueCursor.CreateFormatted(asset.column);
    const v = DataValueCursor.CreateNumeric(volume.column);
    const when = periodReader(period.column);
    const sums = new Map<string, { recent: number; recentN: number; baseline: number; baselineN: number }>();
    for (const _ of p.GetRows(allRows(p), id, v, when.cursor)) {
        const at = when.read();
        if (!id.IsCurrentValueValid || !at || at.key < baselineFrom.key) {
            continue;
        }
        const s = sums.get(id.CurrentValue) ?? { recent: 0, recentN: 0, baseline: 0, baselineN: 0 };
        if (v.IsCurrentValueValid) {
            if (at.key >= recentFrom.key) {
                s.recent += v.CurrentValue;
                s.recentN++;
            } else {
                s.baseline += v.CurrentValue;
                s.baselineN++;
            }
        }
        sums.set(id.CurrentValue, s);
    }

    const underperforming: Underperformer[] = [];
    const noBaseline: string[] = [];
    for (const [assetId, s] of sums) {
        const baselineAverage = s.baselineN > 0 ? s.baseline / s.baselineN : 0;
        if (baselineAverage <= 0) {
            noBaseline.push(assetId);
            continue;
        }
        const recentAverage = s.recentN > 0 ? s.recent / s.recentN : 0;
        if (recentAverage / baselineAverage < input.thresholdPercent / 100) {
            underperforming.push({
                asset: assetId,
                recentAverage: round(recentAverage, 1),
                baselineAverage: round(baselineAverage, 1),
                shortfallPercent: round((1 - recentAverage / baselineAverage) * 100, 1)
            });
        }
    }
    underperforming.sort((a, b) => b.shortfallPercent - a.shortfallPercent || a.asset.localeCompare(b.asset));
    const span = (from: number, months: number) => ({ from: periods[from]!.label, to: periods[from + months - 1]!.label, months });
    return {
        recent: span(baselineMonths, recentMonths),
        baseline: span(0, baselineMonths),
        thresholdPercent: input.thresholdPercent,
        assetsChecked: sums.size,
        underperforming,
        noBaseline: noBaseline.sort()
    };
}
