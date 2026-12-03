import { DataTable, DataValueCursor } from "spotfire/dxp/data";
import { allRows, latestPeriods, periodReader, resolveColumn, round } from "./data";

/** The months the deal is screened over: the last 12 months of data. */
export const SCREEN_MONTHS = 12;
/** Production over the 12 months is turned into a daily rate over this many days. */
export const DAYS = 365;

/** The script parameters both deal scripts take: the user's three tables, the role columns and the deal. */
export interface DealScreenInput {
    productionTable: DataTable;
    assetColumn: string;
    periodColumn: string;
    volumeColumn: string;
    registerTable: DataTable;
    registerAssetColumn: string;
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
    /** Production over the 12 months. */
    production: number;
}

export interface DealScreen {
    deal: { name: string; key: string; askedPrice: number; askedPriceDollars: number };
    window: { from: string; to: string; months: number };
    /** The deal's assets, largest production first. */
    assets: DealAsset[];
    /** The deal's production over the 12 months. */
    production: number;
    /** Production per day: the 12 months' production over 365 days. */
    perDay: number;
    /** The asked price over the production per day: dollars per flowing barrel. */
    dollarsPerFlowingBarrel: number | null;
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

    const member = DataValueCursor.CreateFormatted(registerAsset.column);
    const of = DataValueCursor.CreateFormatted(registerDeal.column);
    const members = new Set<string>();
    for (const _ of r.GetRows(allRows(r), member, of)) {
        if (of.IsCurrentValueValid && of.CurrentValue === deal.key) {
            members.add(member.CurrentValue);
        }
    }
    if (members.size === 0) {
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
    const production = new Map<string, number>();
    for (const _ of p.GetRows(allRows(p), id, v, when.cursor)) {
        const at = when.read();
        if (!at || at.key < from.key || !members.has(id.CurrentValue)) {
            continue;
        }
        production.set(id.CurrentValue, (production.get(id.CurrentValue) ?? 0) + (v.IsCurrentValueValid ? v.CurrentValue : 0));
    }

    const assets: DealAsset[] = [...members].map((a) => ({ asset: a, production: round(production.get(a) ?? 0, 1) }));
    assets.sort((a, b) => b.production - a.production || a.asset.localeCompare(b.asset));
    const total = [...members].reduce((s, a) => s + (production.get(a) ?? 0), 0);
    const perDay = total / DAYS;
    return {
        deal,
        window: { from: from.label, to: window[window.length - 1]!.label, months: window.length },
        assets,
        production: round(total, 1),
        perDay: round(perDay, 2),
        dollarsPerFlowingBarrel: perDay > 0 ? round(deal.askedPriceDollars / perDay, 2) : null
    };
}
