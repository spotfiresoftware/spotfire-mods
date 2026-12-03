import { DataColumn, DataTable, DataValueCursor } from "spotfire/dxp/data";
import { allRows, Period, latestPeriods, periodReader, resolveColumn, round, valueByEntity } from "./data";

/** Each asset's working interest from the register: our share of it, a fraction (0.25) or a percentage (25). */
function interestByAsset(table: DataTable, asset: DataColumn, interest: DataColumn): Map<string, number> {
    const id = DataValueCursor.CreateFormatted(asset);
    const wi = DataValueCursor.CreateNumeric(interest);
    const out = new Map<string, number>();
    for (const _ of table.GetRows(allRows(table), id, wi)) {
        if (id.IsCurrentValueValid && wi.IsCurrentValueValid) {
            out.set(id.CurrentValue, wi.CurrentValue);
        }
    }
    return out;
}

/** The months of the review: the last 12 months of data (BRD R1). */
export const REVIEW_MONTHS = 12;

/** The script parameters both asset review scripts take: the user's tables and the column of each role. */
export interface AssetReviewInput {
    productionTable: DataTable;
    assetColumn: string;
    periodColumn: string;
    volumeColumn: string;
    costColumn: string;
    registerTable: DataTable;
    registerAssetColumn: string;
    statusColumn: string;
    shutInStatus: string;
    /** The status value of the producing assets: the only ones finance's portfolio figure covers. */
    producingStatus: string;
    /** The register's column with our working interest in each asset: finance's portfolio figure is net to it. */
    workingInterestColumn: string;
}

export interface AssetFigures {
    asset: string;
    /** Production over the review window, in the volume column's unit (barrels of oil equivalent). */
    production: number;
    /** Operating cost over the review window. */
    operatingCost: number;
    /** Operating cost over production: the lifting cost per barrel of oil equivalent; null without production. */
    liftingCost: number | null;
}

export interface AssetReview {
    window: { from: string; to: string; months: number };
    /** The assets that are not shut in and produced in the window, highest lifting cost first (BRD R1, R2). */
    ranking: AssetFigures[];
    /**
     * The portfolio's lifting cost the way finance reports it (BRD R3): net to our working interest (each asset's
     * operating cost and production times its working interest), over the producing assets only; the statuses it
     * leaves out (shut-in, under contract, ...) and the producing assets without a working interest (left out too).
     */
    portfolio: {
        basis: string;
        assets: number;
        netProduction: number;
        netOperatingCost: number;
        liftingCost: number | null;
        covers: string;
        statusesLeftOut: string[];
        withoutWorkingInterest: string[];
    };
    /** The shut-in assets, on their own (BRD R4). */
    shutIn: AssetFigures[];
    /** Assets that are not shut in but had no production in the window: no lifting cost. */
    withoutProduction: string[];
    /** Assets with production but no row in the register: counted as not shut in. */
    notInRegister: string[];
    /** Used by the page script: the first period of the window, as a literal for an expression. */
    windowStart: Period;
}

/** The review over the last 12 months of data, or an error that names the role to fix. */
export function computeAssetReview(input: AssetReviewInput): AssetReview | { error: string } {
    const p = input.productionTable;
    const r = input.registerTable;
    const asset = resolveColumn(p, input.assetColumn, "asset", "text");
    if ("error" in asset) return asset;
    const period = resolveColumn(p, input.periodColumn, "period (month)", "period");
    if ("error" in period) return period;
    const volume = resolveColumn(p, input.volumeColumn, "production volume", "number");
    if ("error" in volume) return volume;
    const cost = resolveColumn(p, input.costColumn, "operating cost", "number");
    if ("error" in cost) return cost;
    const registerAsset = resolveColumn(r, input.registerAssetColumn, "asset in the register", "text");
    if ("error" in registerAsset) return registerAsset;
    const status = resolveColumn(r, input.statusColumn, "asset status", "text");
    if ("error" in status) return status;
    const interest = resolveColumn(r, input.workingInterestColumn, "working interest", "number");
    if ("error" in interest) return interest;

    const statuses = valueByEntity(r, registerAsset.column, status.column);
    const interests = interestByAsset(r, registerAsset.column, interest.column);
    const normal = (s: string | undefined) => String(s ?? "").trim().toLowerCase();
    const distinct = [...new Set([...statuses.values()].map((s) => s.trim()))].filter((s) => s !== "");
    const wanted = normal(input.shutInStatus);
    const producing = normal(input.producingStatus);
    const isShutIn = (id: string) => normal(statuses.get(id)) === wanted;
    const isProducing = (id: string) => normal(statuses.get(id)) === producing;
    if (![...statuses.values()].some((s) => normal(s) === wanted)) {
        return {
            error: `No asset of ${r.Name} has the status "${input.shutInStatus}". Its statuses are: ${distinct.join(", ") || "none"}. Pass the one that means shut in, or ask the user.`
        };
    }
    if (![...statuses.values()].some((s) => normal(s) === producing)) {
        return {
            error: `No asset of ${r.Name} has the status "${input.producingStatus}". Its statuses are: ${distinct.join(", ") || "none"}. Pass the one that means producing, or ask the user.`
        };
    }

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

    const figures = (assetId: string, s: { production: number; operatingCost: number }): AssetFigures => ({
        asset: assetId,
        production: round(s.production, 1),
        operatingCost: round(s.operatingCost, 2),
        liftingCost: s.production > 0 ? round(s.operatingCost / s.production, 2) : null
    });
    const ranking: AssetFigures[] = [];
    const shutIn: AssetFigures[] = [];
    const withoutProduction: string[] = [];
    const leftOut = new Set<string>();
    const withoutInterest: string[] = [];
    let assets = 0;
    let production = 0;
    let operatingCost = 0;
    for (const [assetId, s] of sums) {
        const share = interests.get(assetId);
        if (isProducing(assetId) && share === undefined) {
            withoutInterest.push(assetId);
        } else if (isProducing(assetId)) {
            assets++;
            production += s.production * share!;
            operatingCost += s.operatingCost * share!;
        } else {
            leftOut.add(statuses.get(assetId)?.trim() || "not in the register");
        }
        if (isShutIn(assetId)) {
            shutIn.push(figures(assetId, s));
            continue;
        }
        if (s.production > 0) {
            ranking.push(figures(assetId, s));
        } else {
            withoutProduction.push(assetId);
        }
    }
    // Shut-in assets of the register without a row in the window are listed too.
    for (const [assetId] of statuses) {
        if (isShutIn(assetId) && !sums.has(assetId)) {
            shutIn.push(figures(assetId, { production: 0, operatingCost: 0 }));
        }
    }
    ranking.sort((a, b) => b.liftingCost! - a.liftingCost! || a.asset.localeCompare(b.asset));
    shutIn.sort((a, b) => a.asset.localeCompare(b.asset));
    return {
        window: { from: from.label, to: window[window.length - 1]!.label, months: window.length },
        ranking,
        portfolio: {
            basis: "net to our working interest",
            assets,
            netProduction: round(production, 1),
            netOperatingCost: round(operatingCost, 2),
            liftingCost: production > 0 ? round(operatingCost / production, 2) : null,
            covers: distinct.find((s) => normal(s) === producing) ?? input.producingStatus,
            statusesLeftOut: [...leftOut].sort(),
            withoutWorkingInterest: withoutInterest.sort()
        },
        shutIn,
        withoutProduction: withoutProduction.sort(),
        notInRegister: [...sums.keys()].filter((a) => !statuses.has(a)).sort(),
        windowStart: from
    };
}
