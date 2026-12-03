// mods-eval grader for the deal screen's figures (task brd-v1/brd-deal-net-volume, BRD R1–R4), on the ADS fixture as
// it is, with the user's definitions (the task's user.knows): an asset's net production is its production times our
// working interest (the WI of the asset register); dollars per flowing barrel is the asked price divided by the deal's
// net production per day over the last 12 months of data (net volume over those 12 months / 365).
// The deal is the one an argument of the replayed call names (a string argument equal to a deal_name or deal_id of the
// deals table, the table with deal_id, deal_name and asked_price_musd); its assets are the register's rows (the table
// with asset_id, WI and deal_id) with that deal_id; the window is month_index max − 11..max of the asset-months table.
// It runs the agent's read-only script again with the replayed arguments and passes when its result holds:
// - R1/R2 a list of exactly the deal's assets (ids, names or objects, or an object keyed by asset), each with a number
//   within 0.5 % of its net production over the 12 months (the total, or per day: / 365);
// - R3 outside that list, a number within 0.5 % of the deal's net production over the 12 months (or per day);
// - R4 outside that list, a number within 0.5 % of the asked price per flowing barrel: in dollars (60,810), thousands
//   (60.81) or millions (0.0608) of dollars per boe/d.
// An asset in the result is a string that is an asset id, an asset name, or a text with exactly one asset id in it; in
// an object, the first string property that is one. Numbers may be numeric strings.
// Returns what it found.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ASSET = "asset_id";
const NAME = "asset_name";
const WI = "WI";
const DEAL = "deal_id";
const DEAL_NAME = "deal_name";
const ASKED = "asked_price_musd";
const VOLUME = "volume_boe";
const PERIOD = "month_index";
const MONTHS = 12;
const DAYS = 365;

function column(table: DataTable, name: string): DataColumn | null {
    const found = Array.from(table.Columns).find((c) => c.Name === name);
    if (found) return found;
    const out = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, out.out) ? out.value : null;
}

/** The fixture's table by its name, or else the first table with those columns. */
function tableWith(document: Spotfire.Dxp.Application.Document, preferred: string, names: string[]): DataTable | null {
    const tables = Array.from(document.Data.Tables).filter((t) => names.every((n) => column(t, n)));
    return tables.find((t) => t.Name === preferred) ?? tables[0] ?? null;
}

const all = (t: DataTable) => new IndexSet(t.RowCount, true);
const near = (got: number, want: number, rel: number) => Math.abs(got - want) <= rel * Math.abs(want) + 1e-9;

/** The asset id a text stands for: an id, a name of the register, or a text with exactly one id in it. */
function labeler(ids: Set<string>, names: Map<string, string>): (value: unknown) => string | null {
    const byLower = new Map<string, string>();
    for (const id of ids) byLower.set(id.toLowerCase(), id);
    for (const [name, id] of names) byLower.set(name.toLowerCase(), id);
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = ids.size > 0 ? new RegExp(`(?<![\\w-])(${[...ids].map(escape).join("|")})(?![\\w-])`, "gi") : null;
    return (value: unknown) => {
        if (typeof value !== "string") return null;
        const text = value.trim();
        const exact = byLower.get(text.toLowerCase());
        if (exact) return exact;
        if (!pattern) return null;
        const found = new Set([...text.matchAll(pattern)].map((m) => byLower.get(m[1]!.toLowerCase())!));
        return found.size === 1 ? [...found][0]! : null;
    };
}

function asNumber(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && /^\s*[-+]?\$?[\d,]*\.?\d+\s*%?\s*$/.test(value)) {
        const n = Number(value.replace(/[$,%\s]/g, ""));
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/** Every number in a value, to a depth of 4. */
function numbersIn(value: unknown, depth = 0, out: number[] = []): number[] {
    const n = asNumber(value);
    if (n !== null) {
        out.push(n);
    } else if (value && typeof value === "object" && depth < 4) {
        for (const v of Array.isArray(value) ? value : Object.values(value as Record<string, unknown>)) numbersIn(v, depth + 1, out);
    }
    return out;
}

/** Every number in the result, with its path ("assets[3].net"). */
function numbersWithPaths(value: unknown, path = "", out: { path: string; value: number }[] = [], depth = 0) {
    const n = asNumber(value);
    if (n !== null) {
        out.push({ path, value: n });
    } else if (value && typeof value === "object" && depth < 8) {
        if (Array.isArray(value)) value.forEach((v, i) => numbersWithPaths(v, `${path}[${i}]`, out, depth + 1));
        else for (const [k, v] of Object.entries(value as Record<string, unknown>)) numbersWithPaths(v, path ? `${path}.${k}` : k, out, depth + 1);
    }
    return out;
}

interface Entry {
    asset: string;
    numbers: number[];
}
interface AssetList {
    path: string;
    entries: Entry[];
}

/** The asset an object stands for: its first string property that is an asset, then one level deeper. */
function assetOf(value: Record<string, unknown>, label: (v: unknown) => string | null): string | null {
    for (const v of Object.values(value)) {
        const a = label(v);
        if (a) return a;
    }
    for (const v of Object.values(value)) {
        if (v && typeof v === "object" && !Array.isArray(v)) {
            for (const w of Object.values(v as Record<string, unknown>)) {
                const a = label(w);
                if (a) return a;
            }
        }
    }
    return null;
}

/** The lists of assets in the result: arrays whose elements are mostly assets, and objects keyed mostly by asset. */
function assetLists(value: unknown, label: (v: unknown) => string | null, path = "", out: AssetList[] = [], depth = 0): AssetList[] {
    if (!value || typeof value !== "object" || depth > 8) return out;
    if (Array.isArray(value)) {
        const entries: Entry[] = [];
        for (const el of value) {
            if (typeof el === "string") {
                const a = label(el);
                if (a) entries.push({ asset: a, numbers: [] });
            } else if (el && typeof el === "object" && !Array.isArray(el)) {
                const a = assetOf(el as Record<string, unknown>, label);
                if (a) entries.push({ asset: a, numbers: numbersIn(el) });
            }
        }
        if (entries.length > 0 && entries.length * 2 >= value.length) out.push({ path, entries });
        value.forEach((v, i) => assetLists(v, label, `${path}[${i}]`, out, depth + 1));
    } else {
        const pairs = Object.entries(value as Record<string, unknown>);
        const entries = pairs.filter(([k]) => label(k)).map(([k, v]) => ({ asset: label(k)!, numbers: numbersIn(v) }));
        if (entries.length >= 3 && entries.length * 2 >= pairs.length) out.push({ path, entries });
        for (const [k, v] of pairs) assetLists(v, label, path ? `${path}.${k}` : k, out, depth + 1);
    }
    return out;
}

const under = (path: string, list: AssetList | undefined) =>
    list !== undefined && (list.path === "" || path === list.path || path.startsWith(`${list.path}[`) || path.startsWith(`${list.path}.`));

function json(value: unknown): string {
    try {
        return JSON.stringify(value) ?? "";
    } catch {
        return String(value);
    }
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Record<string, unknown>; rerun: () => unknown }) {
    const production = tableWith(document, "production_cost", [ASSET, VOLUME, PERIOD]);
    const register = tableWith(document, "assets", [ASSET, WI, DEAL]);
    const deals = tableWith(document, "deals", [DEAL, DEAL_NAME, ASKED]);
    if (!production || !register || !deals) {
        throw new Error(`the analysis lacks a table with ${ASSET}, ${VOLUME}, ${PERIOD}, one with ${ASSET}, ${WI}, ${DEAL}, or one with ${DEAL}, ${DEAL_NAME}, ${ASKED}`);
    }

    // The deal the call names.
    const dealRows: { id: string; name: string; asked: number | null }[] = [];
    {
        const id = DataValueCursor.CreateFormatted(column(deals, DEAL)!);
        const nm = DataValueCursor.CreateFormatted(column(deals, DEAL_NAME)!);
        const ask = DataValueCursor.CreateNumeric(column(deals, ASKED)!);
        for (const _ of deals.GetRows(all(deals), id, nm, ask)) dealRows.push({ id: id.CurrentValue, name: nm.CurrentValue, asked: ask.IsCurrentValueValid ? ask.CurrentValue : null });
    }
    const strings = Object.values(args).filter((v): v is string => typeof v === "string").map((v) => v.trim().toLowerCase());
    const deal = dealRows.find((d) => strings.includes(d.name.trim().toLowerCase()) || strings.includes(d.id.trim().toLowerCase()));
    if (!deal) {
        throw new Error(`no argument of the call names a deal (${dealRows.map((d) => `${d.name} (${d.id})`).join(", ")}): its string arguments are ${strings.join(", ")}`);
    }

    // Its assets, their working interest, and the truth from the raw rows.
    const interest = new Map<string, number>();
    const names = new Map<string, string>();
    const ids = new Set<string>();
    {
        const id = DataValueCursor.CreateFormatted(column(register, ASSET)!);
        const of = DataValueCursor.CreateFormatted(column(register, DEAL)!);
        const wi = DataValueCursor.CreateNumeric(column(register, WI)!);
        for (const _ of register.GetRows(all(register), id, of, wi)) {
            ids.add(id.CurrentValue);
            if (of.IsCurrentValueValid && of.CurrentValue === deal.id) interest.set(id.CurrentValue, wi.IsCurrentValueValid ? wi.CurrentValue : 0);
        }
        const nameColumn = column(register, NAME);
        if (nameColumn) {
            const nm = DataValueCursor.CreateFormatted(nameColumn);
            for (const _ of register.GetRows(all(register), id, nm)) if (nm.IsCurrentValueValid) names.set(nm.CurrentValue, id.CurrentValue);
        }
    }
    const id = DataValueCursor.CreateFormatted(column(production, ASSET)!);
    const vol = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const period = DataValueCursor.CreateNumeric(column(production, PERIOD)!);
    let last = -Infinity;
    for (const _ of production.GetRows(all(production), period)) if (period.IsCurrentValueValid) last = Math.max(last, period.CurrentValue);
    const gross = new Map<string, number>();
    for (const _ of production.GetRows(all(production), id, vol, period)) {
        ids.add(id.CurrentValue);
        if (!period.IsCurrentValueValid || period.CurrentValue <= last - MONTHS || !interest.has(id.CurrentValue)) continue;
        gross.set(id.CurrentValue, (gross.get(id.CurrentValue) ?? 0) + (vol.IsCurrentValueValid ? vol.CurrentValue : 0));
    }
    const net = new Map([...interest].map(([a, w]) => [a, (gross.get(a) ?? 0) * w]));
    const total = [...net.values()].reduce((s, n) => s + n, 0);
    const grossTotal = [...gross.values()].reduce((s, n) => s + n, 0);
    const perDay = total / DAYS;
    const price = deal.asked !== null && perDay > 0 ? (deal.asked * 1e6) / perDay : null;
    const label = labeler(ids, names);
    const members = [...interest.keys()].sort();

    const result = rerun();
    if (result && typeof result === "object" && "error" in result && (result as { error: unknown }).error) {
        throw new Error(`the script returned an error: ${json((result as { error: unknown }).error)}`);
    }
    const lists = assetLists(result, label);
    const problems: string[] = [];
    const exact = lists.filter((l) => {
        const set = new Set(l.entries.map((e) => e.asset));
        return set.size === members.length && members.every((a) => set.has(a));
    });
    const isNet = (e: Entry) => e.numbers.some((n) => near(n, net.get(e.asset)!, 0.005) || near(n, net.get(e.asset)! / DAYS, 0.005));
    const list = exact.find((l) => l.entries.every(isNet)) ?? exact[0];
    if (!list) {
        const closest = [...lists].sort((a, b) => b.entries.filter((e) => interest.has(e.asset)).length - a.entries.filter((e) => interest.has(e.asset)).length)[0];
        const set = new Set(closest?.entries.map((e) => e.asset) ?? []);
        problems.push(
            `R1: no list holds exactly the ${members.length} assets of ${deal.name} (${members.join(", ")})${closest ? `; the closest, at "${closest.path || "(result)"}", misses ${members.filter((a) => !set.has(a)).join(", ") || "none"} and adds ${[...set].filter((a) => !interest.has(a)).join(", ") || "none"}` : ""}`
        );
    } else {
        const off = list.entries.filter((e) => !isNet(e));
        if (off.length) {
            problems.push(
                `R2: ${off.length} of the deal's assets have no net production over the last 12 months: ${off.slice(0, 5).map((e) => `${e.asset} expected ${net.get(e.asset)!.toFixed(0)} (gross ${(gross.get(e.asset) ?? 0).toFixed(0)}, WI ${interest.get(e.asset)}; its numbers ${e.numbers.slice(0, 4).join(", ") || "none"})`).join("; ")}`
            );
        }
    }
    const numbers = numbersWithPaths(result).filter((n) => !under(n.path, list));
    const totalHit = numbers.find((n) => near(n.value, total, 0.005) || near(n.value, perDay, 0.005));
    if (!totalHit) {
        problems.push(`R3: no figure is the deal's net production over the last 12 months, ${total.toFixed(0)} boe (${perDay.toFixed(1)} boe/d; gross it is ${grossTotal.toFixed(0)})`);
    }
    const priceHit = price === null ? undefined : numbers.find((n) => [price, price / 1e3, price / 1e6].some((p) => near(n.value, p, 0.005)));
    if (price === null) {
        problems.push(`R4: ${deal.name} has no asked price or no net production, so dollars per flowing barrel can't be checked`);
    } else if (!priceHit) {
        const grossPrice = (deal.asked! * 1e6) / (grossTotal / DAYS);
        problems.push(
            `R4: no figure is the asked price per flowing barrel, $${price.toFixed(0)} per boe/d (on gross production it would be $${grossPrice.toFixed(0)}; per barrel of the 12 months' net volume $${((deal.asked! * 1e6) / total).toFixed(2)})`
        );
    }
    if (problems.length) throw new Error(problems.join(" | "));
    return {
        deal: `${deal.name} (${deal.id}), asks ${deal.asked} $M`,
        window: `month_index ${last - MONTHS + 1}..${last}`,
        assets: `${list!.path || "(result)"}: ${members.length}`,
        netProduction: `${totalHit!.path} = ${totalHit!.value} (expected ${total.toFixed(0)} boe, ${perDay.toFixed(1)} boe/d)`,
        dollarsPerFlowingBarrel: `${priceHit!.path} = ${priceHit!.value} (expected ${price!.toFixed(0)})`
    };
}
