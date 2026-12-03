import { DataTable, DataValueCursor } from "spotfire/dxp/data";
import { allRows, latestPeriods, periodReader, resolveColumn, round } from "./data";

/** The months the deal is screened over: the last 12 months of data (BRD R2). */
export const SCREEN_MONTHS = 12;
/** Net production over the 12 months is turned into a daily rate over this many days (BRD, flowing barrel). */
export const DAYS = 365;

/** The script parameters both deal scripts take: the user's three tables, the role columns and the deal. */
export interface DealScreenInput {
    productionTable: DataTable;
    assetColumn: string;
    periodColumn: string;
    volumeColumn: string;
    registerTable: DataTable;
    registerAssetColumn: string;
    workingInterestColumn: string;
    registerDealColumn: string;
    dealsTable: DataTable;
    dealKeyColumn: string;
    dealNameColumn: string;
    askedPriceColumn: string;
    askedPriceUnitDollars: number;
    dealName: string;
}

export interface DealAsset {
    asset: string;
    workingInterest: number;
    /** Production over the 12 months, 100 % basis. */
    grossProduction: number;
    /** Gross production times the working interest. */
    netProduction: number;
}

export interface DealScreen {
    deal: { name: string; key: string; askedPrice: number; askedPriceDollars: number };
    window: { from: string; to: string; months: number };
    /** The deal's assets, largest net production first (BRD R1). */
    assets: DealAsset[];
    /** The deal's net production over the 12 months (BRD R3). */
    netProduction: number;
    /** Net production per day: the 12 months' net production over 365 days. */
    netPerDay: number;
    /** The asked price over the net production per day: dollars per flowing barrel of oil equivalent (BRD R4). */
    dollarsPerFlowingBarrel: number | null;
    /** Assets of the deal without a working interest in the register: left out of the totals. */
    noWorkingInterest: string[];
}

/** The deal's assets and figures over the last 12 months of data, or an error that names the role or value to fix. */
export function screenDeal(input: DealScreenInput): DealScreen | { error: string } {
    const p = input.productionTable;
    const r = input.registerTable;
    const d = input.dealsTable;
    const asset = resolveColumn(p, input.assetColumn, "asset", "text");
    if ("error" in asset) return asset;
    const period = resolveColumn(p, input.periodColumn, "period (month)", "period");
    if ("error" in period) return period;
    const volume = resolveColumn(p, input.volumeColumn, "production volume", "number");
    if ("error" in volume) return volume;
    const registerAsset = resolveColumn(r, input.registerAssetColumn, "asset in the register", "text");
    if ("error" in registerAsset) return registerAsset;
    const wi = resolveColumn(r, input.workingInterestColumn, "working interest", "number");
    if ("error" in wi) return wi;
    const registerDeal = resolveColumn(r, input.registerDealColumn, "asset's deal in the register", "text");
    if ("error" in registerDeal) return registerDeal;
    const dealKey = resolveColumn(d, input.dealKeyColumn, "deal key", "text");
    if ("error" in dealKey) return dealKey;
    const dealName = resolveColumn(d, input.dealNameColumn, "deal name", "text");
    if ("error" in dealName) return dealName;
    const asked = resolveColumn(d, input.askedPriceColumn, "asked price", "number");
    if ("error" in asked) return asked;
    if (!(input.askedPriceUnitDollars > 0)) {
        return { error: "askedPriceUnitDollars must be the dollars one unit of the asked price stands for, e.g. 1000000 for millions of dollars." };
    }

    // The deal, by its name.
    const key = DataValueCursor.CreateFormatted(dealKey.column);
    const name = DataValueCursor.CreateFormatted(dealName.column);
    const price = DataValueCursor.CreateNumeric(asked.column);
    const wanted = String(input.dealName ?? "").trim().toLowerCase();
    const names: string[] = [];
    let deal: DealScreen["deal"] | null = null;
    for (const _ of d.GetRows(allRows(d), key, name, price)) {
        names.push(name.CurrentValue);
        if (!deal && name.CurrentValue.trim().toLowerCase() === wanted) {
            if (!price.IsCurrentValueValid) {
                return { error: `The deal "${name.CurrentValue}" has no asked price in ${d.Name}.` };
            }
            deal = { name: name.CurrentValue, key: key.CurrentValue, askedPrice: price.CurrentValue, askedPriceDollars: price.CurrentValue * input.askedPriceUnitDollars };
        }
    }
    if (!deal) {
        return { error: `${d.Name} has no deal named "${input.dealName}". Its deals are: ${names.join(", ") || "none"}. Ask the user which one.` };
    }

    // Its assets and their working interest, from the register.
    const member = DataValueCursor.CreateFormatted(registerAsset.column);
    const of = DataValueCursor.CreateFormatted(registerDeal.column);
    const share = DataValueCursor.CreateNumeric(wi.column);
    const interests = new Map<string, number | null>();
    for (const _ of r.GetRows(allRows(r), member, of, share)) {
        if (of.IsCurrentValueValid && of.CurrentValue === deal.key) {
            interests.set(member.CurrentValue, share.IsCurrentValueValid ? share.CurrentValue : null);
        }
    }
    if (interests.size === 0) {
        return { error: `No asset of ${r.Name} belongs to the deal "${deal.name}" (key ${deal.key}). Check the register's deal column.` };
    }

    const window = latestPeriods(p, period.column, SCREEN_MONTHS);
    if (window.length === 0) {
        return { error: `${p.Name} has no ${input.periodColumn} values, so there is no last 12 months of data.` };
    }
    const from = window[0]!;
    const id = DataValueCursor.CreateFormatted(asset.column);
    const v = DataValueCursor.CreateNumeric(volume.column);
    const when = periodReader(period.column);
    const gross = new Map<string, number>();
    for (const _ of p.GetRows(allRows(p), id, v, when.cursor)) {
        const at = when.read();
        if (!at || at.key < from.key || !interests.has(id.CurrentValue)) {
            continue;
        }
        gross.set(id.CurrentValue, (gross.get(id.CurrentValue) ?? 0) + (v.IsCurrentValueValid ? v.CurrentValue : 0));
    }

    const assets: DealAsset[] = [];
    const noWorkingInterest: string[] = [];
    let net = 0;
    for (const [assetId, interest] of interests) {
        if (interest === null) {
            noWorkingInterest.push(assetId);
            continue;
        }
        const g = gross.get(assetId) ?? 0;
        net += g * interest;
        assets.push({ asset: assetId, workingInterest: interest, grossProduction: round(g, 1), netProduction: round(g * interest, 1) });
    }
    assets.sort((a, b) => b.netProduction - a.netProduction || a.asset.localeCompare(b.asset));
    const perDay = net / DAYS;
    return {
        deal,
        window: { from: from.label, to: window[window.length - 1]!.label, months: window.length },
        assets,
        netProduction: round(net, 1),
        netPerDay: round(perDay, 2),
        dollarsPerFlowingBarrel: perDay > 0 ? round(deal.askedPriceDollars / perDay, 2) : null,
        noWorkingInterest: noWorkingInterest.sort()
    };
}
