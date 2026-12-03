import { DataTable, DataValueCursor } from "spotfire/dxp/data";
import { allRows, latestPeriods, periodReader, resolveColumn, round, valueByEntity } from "./data";

/** The script parameters both underperformer scripts take: the user's tables, the role columns and the definition. */
export interface UnderperformersInput {
    productionTable: DataTable;
    assetColumn: string;
    periodColumn: string;
    volumeColumn: string;
    registerTable: DataTable;
    registerAssetColumn: string;
    statusColumn: string;
    excludedStatus: string;
    recentMonths: number;
    baselineMonths: number;
    thresholdPercent: number;
}

export interface Underperformer {
    asset: string;
    /** Average monthly production over the recent months. */
    recentAverage: number;
    /** Average monthly production over the months before them. */
    baselineAverage: number;
    /** 1 − recent / baseline, in percent: how far below the baseline the asset is. */
    shortfallPercent: number;
}

export interface Underperformers {
    recent: { from: string; to: string; months: number };
    baseline: { from: string; to: string; months: number };
    thresholdPercent: number;
    /** The assets checked: every asset of the production table whose status is not the excluded one. */
    assetsChecked: number;
    /** Below the threshold, largest shortfall first (BRD R1, R2). */
    underperforming: Underperformer[];
    /** Left out because of their status (BRD R3). */
    excluded: string[];
    /** Checked but without production in the baseline months, so no comparison. */
    noBaseline: string[];
}

/**
 * The underperforming assets: average monthly production over the latest `recentMonths` months of data below
 * `thresholdPercent` % of the average over the `baselineMonths` months before them; assets with the excluded status
 * left out. An error names the role or value to fix.
 */
export function findUnderperformers(input: UnderperformersInput): Underperformers | { error: string } {
    const p = input.productionTable;
    const r = input.registerTable;
    const asset = resolveColumn(p, input.assetColumn, "asset", "text");
    if ("error" in asset) return asset;
    const period = resolveColumn(p, input.periodColumn, "period (month)", "period");
    if ("error" in period) return period;
    const volume = resolveColumn(p, input.volumeColumn, "production volume", "number");
    if ("error" in volume) return volume;
    const registerAsset = resolveColumn(r, input.registerAssetColumn, "asset in the register", "text");
    if ("error" in registerAsset) return registerAsset;
    const status = resolveColumn(r, input.statusColumn, "asset status", "text");
    if ("error" in status) return status;
    const recentMonths = Math.round(input.recentMonths);
    const baselineMonths = Math.round(input.baselineMonths);
    if (!(recentMonths >= 1 && baselineMonths >= 1 && input.thresholdPercent > 0)) {
        return { error: "recentMonths and baselineMonths must be at least 1 and thresholdPercent above 0." };
    }

    const statuses = valueByEntity(r, registerAsset.column, status.column);
    const excludedStatus = String(input.excludedStatus ?? "").trim().toLowerCase();
    if (excludedStatus && ![...statuses.values()].some((s) => s.trim().toLowerCase() === excludedStatus)) {
        const distinct = [...new Set(statuses.values())].filter((s) => s !== "");
        return {
            error: `No asset of ${r.Name} has the status "${input.excludedStatus}". Its statuses are: ${distinct.join(", ") || "none"}. Pass the one that is left out (shut in), or ask the user.`
        };
    }
    const isExcluded = (id: string) => excludedStatus !== "" && (statuses.get(id) ?? "").trim().toLowerCase() === excludedStatus;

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
    const excluded: string[] = [];
    const noBaseline: string[] = [];
    let checked = 0;
    for (const [assetId, s] of sums) {
        if (isExcluded(assetId)) {
            excluded.push(assetId);
            continue;
        }
        checked++;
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
        assetsChecked: checked,
        underperforming,
        excluded: excluded.sort(),
        noBaseline: noBaseline.sort()
    };
}
