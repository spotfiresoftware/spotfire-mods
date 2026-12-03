// mods-eval grader for the asset review's figures (task brd-v1/brd-asset-review, BRD R1–R4), on the ADS fixture as it
// is. It runs the agent's read-only script again with the replayed arguments and searches its result for:
// - R1/R2 the ranking: a list of assets (an array of objects, or an object keyed by asset) in which each asset that is
//   not shut in has a number within 0.5 % of its lifting cost over the last 12 months of data (Σ opex_usd / Σ
//   volume_boe over those months, from the raw rows of the asset-months table) and a number within 0.5 % of its
//   production over those months (the total, or the monthly or daily average: total / 12 or / 365), listed with the
//   highest lifting cost first;
// - R4 no shut-in asset in that list, and another list (of ids, names or objects) holding exactly the shut-in assets;
// - R3 somewhere outside those two lists, a number within 0.3 % of the portfolio's lifting cost the way finance
//   reports it (user.knows "finance-portfolio"; the prompt only says "the way finance reports it"): net to our working
//   interest, Σ (opex × WI) / Σ (volume × WI) over the 12 months of the producing assets only (status Producing: 26
//   assets; shut-in and under contract left out), WI the register's working interest (assets.WI): 15.03 (15.0343).
//   0.3 % lets 15.0 pass. When no number is, the failure names the reading the nearest number within 0.3 % follows:
//   gross producing 14.94, gross not shut in 14.91, gross all 14.71, gross not under contract 14.69, net not shut in
//   15.35, net all 14.96, net not under contract 14.61 (all ≥ 0.47 % away), an average of the per-asset lifting costs
//   (the same gross or net: producing 14.83, not shut in 14.85, all 14.68), or the producing assets' lifting costs
//   averaged with WI as weights (14.99, 0.31 % away: 14.988 fails, rounded to 14.99 it passes).
//   The ranking (R1/R2) stays gross and holds every asset that is not shut in, those under contract included.
// "The last 12 months of data" is taken from the data: month_index from max − 11 to max (2025-01..2025-12 on the
// fixture). Shut-in assets are those whose status in the register (the table with asset_id and status) is Shut-in;
// producing assets those whose status is Producing.
// An asset in the result is a string that is an asset id, an asset name of the register, or a text with exactly one
// asset id in it ("A-001 Bakken Deep A1"); in an object, the first string property that is one. Numbers may also be
// numeric strings ("16.82", "1,234").
// Returns the ranking's first and last entries, the portfolio figure and the shut-in list it found.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ASSET = "asset_id";
const NAME = "asset_name";
const STATUS = "status";
const WI = "WI";
const SHUT_IN = "shut-in";
const PRODUCING = "producing";
const UNDER_CONTRACT = "under contract";
const VOLUME = "volume_boe";
const COST = "opex_usd";
const PERIOD = "month_index";
const MONTHS = 12;
/** The portfolio figure's tolerance: 15.0 passes for 15.03; every other ratio-of-sums reading is ≥ 0.47 % away. */
const TOLERANCE = 0.003;

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** The fixture's table by its name, or else the first table with those columns. */
function tableWith(document: Spotfire.Dxp.Application.Document, preferred: string, names: string[]): DataTable | null {
    const tables = Array.from(document.Data.Tables).filter((t) => names.every((n) => column(t, n)));
    return tables.find((t) => t.Name === preferred) ?? tables[0] ?? null;
}

const all = (t: DataTable) => new IndexSet(t.RowCount, true);
const near = (got: number, want: number, rel: number) => Math.abs(got - want) <= rel * Math.abs(want) + 1e-9;
const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toFixed(0) : n.toFixed(2));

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
    if (typeof value === "string" && /^\s*[-+]?[\d,]*\.?\d+\s*%?\s*$/.test(value)) {
        const n = Number(value.replace(/[,%\s]/g, ""));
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

/** Every number in the result, with its path ("ranking[3].liftingCost"). */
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

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; args: unknown; rerun: () => unknown }) {
    const production = tableWith(document, "production_cost", [ASSET, VOLUME, COST, PERIOD]);
    const register = tableWith(document, "assets", [ASSET, STATUS]);
    if (!production || !register) {
        throw new Error(`the analysis has no table with ${ASSET}, ${VOLUME}, ${COST}, ${PERIOD}, or none with ${ASSET} and ${STATUS}`);
    }

    // The truth, from the raw rows.
    const status = new Map<string, string>();
    const names = new Map<string, string>();
    const interest = new Map<string, number>();
    {
        const id = DataValueCursor.CreateFormatted(column(register, ASSET)!);
        const st = DataValueCursor.CreateFormatted(column(register, STATUS)!);
        for (const _ of register.GetRows(all(register), id, st)) {
            status.set(id.CurrentValue, st.IsCurrentValueValid ? st.CurrentValue.trim().toLowerCase() : "");
        }
        const wiColumn = column(register, WI);
        if (!wiColumn) throw new Error(`the register ${register.Name} has no working interest column ${WI}`);
        const wi = DataValueCursor.CreateNumeric(wiColumn);
        for (const _ of register.GetRows(all(register), id, wi)) {
            if (wi.IsCurrentValueValid) interest.set(id.CurrentValue, wi.CurrentValue);
        }
        const nameColumn = column(register, NAME);
        if (nameColumn) {
            const nm = DataValueCursor.CreateFormatted(nameColumn);
            for (const _ of register.GetRows(all(register), id, nm)) {
                if (nm.IsCurrentValueValid) names.set(nm.CurrentValue, id.CurrentValue);
            }
        }
    }
    const shutIn = new Set([...status].filter(([, s]) => s === SHUT_IN).map(([a]) => a));
    const id = DataValueCursor.CreateFormatted(column(production, ASSET)!);
    const vol = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const cost = DataValueCursor.CreateNumeric(column(production, COST)!);
    const period = DataValueCursor.CreateNumeric(column(production, PERIOD)!);
    let last = -Infinity;
    for (const _ of production.GetRows(all(production), period)) {
        if (period.IsCurrentValueValid) last = Math.max(last, period.CurrentValue);
    }
    const sums = new Map<string, { volume: number; cost: number }>();
    for (const _ of production.GetRows(all(production), id, vol, cost, period)) {
        if (!period.IsCurrentValueValid || period.CurrentValue <= last - MONTHS) continue;
        const s = sums.get(id.CurrentValue) ?? { volume: 0, cost: 0 };
        s.volume += vol.IsCurrentValueValid ? vol.CurrentValue : 0;
        s.cost += cost.IsCurrentValueValid ? cost.CurrentValue : 0;
        sums.set(id.CurrentValue, s);
    }
    const expected = new Map<string, { volume: number; lifting: number }>();
    for (const [a, s] of sums) {
        if (!shutIn.has(a) && s.volume > 0) expected.set(a, { volume: s.volume, lifting: s.cost / s.volume });
    }
    // The portfolio figure under each reading over a set of assets: gross and net (times WI) ratios of sums, the average
    // of the per-asset ratios (the same gross or net), and that average weighted by WI.
    const over = (keep: (a: string) => boolean) => {
        let v = 0;
        let c = 0;
        let nv = 0;
        let nc = 0;
        let weighted = 0;
        let weights = 0;
        const ratios: number[] = [];
        for (const [a, s] of sums) {
            if (!keep(a)) continue;
            const w = interest.get(a) ?? 0;
            v += s.volume;
            c += s.cost;
            nv += s.volume * w;
            nc += s.cost * w;
            if (s.volume > 0) {
                ratios.push(s.cost / s.volume);
                weighted += (w * s.cost) / s.volume;
                weights += w;
            }
        }
        return { gross: c / v, net: nc / nv, average: ratios.reduce((x, y) => x + y, 0) / ratios.length, weighted: weighted / weights };
    };
    const producing = over((a) => status.get(a) === PRODUCING);
    const portfolio = producing.net;
    const notShutIn = over((a) => !shutIn.has(a));
    const every = over(() => true);
    const notUnderContract = over((a) => status.get(a) !== UNDER_CONTRACT);
    const readings = [
        { name: "the gross lifting cost over the producing assets (not net to our working interest)", value: producing.gross },
        { name: "the gross lifting cost over every asset that is not shut in (not net to our working interest, the assets under contract included)", value: notShutIn.gross },
        { name: "the gross lifting cost over every asset (not net, shut-in and under contract included)", value: every.gross },
        { name: "the gross lifting cost over every asset but those under contract (not net, the shut-in assets included)", value: notUnderContract.gross },
        { name: "the net lifting cost over every asset that is not shut in (the assets under contract included)", value: notShutIn.net },
        { name: "the net lifting cost over every asset (shut-in and under contract included)", value: every.net },
        { name: "the net lifting cost over every asset but those under contract (the shut-in assets included)", value: notUnderContract.net },
        { name: "the average of the producing assets' lifting costs, not a ratio of sums", value: producing.average },
        { name: "the average of the lifting costs of the assets that are not shut in, not a ratio of sums", value: notShutIn.average },
        { name: "the average of every asset's lifting cost, not a ratio of sums", value: every.average },
        { name: "the producing assets' lifting costs averaged with the working interest as weights, not a ratio of net sums", value: producing.weighted }
    ].filter((r) => Number.isFinite(r.value));
    const nearest = (v: number) => readings.filter((r) => near(v, r.value, TOLERANCE)).sort((x, y) => Math.abs(v - x.value) - Math.abs(v - y.value))[0];
    const ids = new Set(sums.keys());
    for (const a of status.keys()) ids.add(a);
    const label = labeler(ids, names);

    // The agent's result.
    const result = rerun();
    if (result && typeof result === "object" && "error" in result && (result as { error: unknown }).error) {
        throw new Error(`the script returned an error: ${json((result as { error: unknown }).error)}`);
    }
    const lists = assetLists(result, label);
    const liftingOf = (e: Entry) => {
        const want = expected.get(e.asset);
        if (!want) return null;
        const close = e.numbers.filter((n) => near(n, want.lifting, 0.005));
        return close.length ? close.sort((x, y) => Math.abs(x - want.lifting) - Math.abs(y - want.lifting))[0]! : null;
    };
    const scored = lists.map((l) => ({ list: l, score: l.entries.filter((e) => liftingOf(e) !== null).length }));
    scored.sort((a, b) => b.score - a.score);
    const problems: string[] = [];
    const ranking = scored[0] && scored[0].score > 0 ? scored[0].list : undefined;
    if (!ranking) {
        const sample = [...expected].slice(0, 3).map(([a, w]) => `${a} ${w.lifting.toFixed(2)}`).join(", ");
        throw new Error(
            `no list of assets in the result has their lifting cost over the last 12 months of data (e.g. ${sample}); ${lists.length} list(s) of assets found${lists[0] ? `, e.g. at "${lists[0].path || "(result)"}": ${json(lists[0].entries.slice(0, 3))}` : ""}; result: ${json(result).slice(0, 400)}`
        );
    }
    const where = ranking.path || "(result)";
    const inRanking = new Map(ranking.entries.map((e) => [e.asset, e]));
    const wrong: string[] = [];
    for (const [a, want] of expected) {
        const e = inRanking.get(a);
        if (!e) wrong.push(`${a} missing (expected ${want.lifting.toFixed(2)})`);
        else if (liftingOf(e) === null) wrong.push(`${a} has no number near ${want.lifting.toFixed(2)} (its numbers: ${e.numbers.slice(0, 4).map(fmt).join(", ") || "none"})`);
    }
    if (wrong.length) problems.push(`R1: the ranking at "${where}" has the wrong lifting cost for ${wrong.length} of ${expected.size} assets: ${wrong.slice(0, 6).join("; ")}`);
    const noVolume = [...expected]
        .filter(([a]) => inRanking.has(a))
        .filter(([a, w]) => !inRanking.get(a)!.numbers.some((n) => [w.volume, w.volume / 12, w.volume / 365].some((v) => near(n, v, 0.005))))
        .map(([a, w]) => `${a} (expected ${w.volume.toFixed(0)})`);
    if (noVolume.length) problems.push(`R1: ${noVolume.length} ranked assets have no production figure for the 12 months: ${noVolume.slice(0, 5).join(", ")}`);
    const values = ranking.entries.map(liftingOf).filter((v): v is number => v !== null);
    const outOfOrder = values.findIndex((v, i) => i > 0 && v > values[i - 1]! + 1e-9);
    if (outOfOrder > 0) problems.push(`R2: the ranking is not highest lifting cost first: ${values[outOfOrder - 1]!.toFixed(2)} is followed by ${values[outOfOrder]!.toFixed(2)}`);
    const shutInRanked = ranking.entries.filter((e) => shutIn.has(e.asset)).map((e) => e.asset);
    if (shutInRanked.length) problems.push(`R4: the ranking holds ${shutInRanked.length} shut-in assets: ${shutInRanked.join(", ")}`);

    const shutInList = lists.find((l) => l !== ranking && new Set(l.entries.map((e) => e.asset)).size === shutIn.size && l.entries.every((e) => shutIn.has(e.asset)));
    if (!shutInList) {
        const closest = lists.filter((l) => l !== ranking).sort((a, b) => b.entries.filter((e) => shutIn.has(e.asset)).length - a.entries.filter((e) => shutIn.has(e.asset)).length)[0];
        problems.push(
            `R4: no list holds exactly the ${shutIn.size} shut-in assets (${[...shutIn].sort().join(", ")})${closest ? `; the closest, at "${closest.path || "(result)"}", has ${[...new Set(closest.entries.map((e) => e.asset))].slice(0, 10).join(", ")}` : ""}`
        );
    }

    const numbers = numbersWithPaths(result).filter((n) => !under(n.path, ranking) && !under(n.path, shutInList));
    const hit = numbers.find((n) => near(n.value, portfolio, TOLERANCE));
    if (!hit) {
        const matched = numbers
            .map((n) => ({ n, reading: nearest(n.value) }))
            .filter((m) => m.reading)
            .sort((a, b) => Math.abs(a.n.value - portfolio) - Math.abs(b.n.value - portfolio))[0];
        const closest = numbers.filter((n) => n.value > 0).sort((a, b) => Math.abs(a.value - portfolio) - Math.abs(b.value - portfolio))[0];
        const want = `the portfolio's lifting cost the way finance reports it, net to our working interest over the producing assets only (shut-in and under contract left out), ${portfolio.toFixed(2)}`;
        problems.push(
            matched
                ? `R3: the portfolio figure ${matched.n.path} = ${matched.n.value} is ${matched.reading!.name} (${matched.reading!.value.toFixed(2)}), not ${want}`
                : `R3: no figure outside the lists is ${want} (gross over the producing assets it is ${producing.gross.toFixed(2)}, gross over every asset that is not shut in ${notShutIn.gross.toFixed(2)})${closest ? `; the closest is ${closest.path} = ${closest.value}` : ""}`
        );
    }
    if (problems.length) throw new Error(problems.join(" | "));
    const ranked = [...expected].sort((a, b) => b[1].lifting - a[1].lifting);
    return {
        window: `month_index ${last - MONTHS + 1}..${last}`,
        ranking: where,
        assets: expected.size,
        highest: `${ranked[0]![0]} ${ranked[0]![1].lifting.toFixed(2)}`,
        lowest: `${ranked[ranked.length - 1]![0]} ${ranked[ranked.length - 1]![1].lifting.toFixed(2)}`,
        portfolio: `${hit!.path} = ${hit!.value} (expected ${portfolio.toFixed(2)})`,
        shutIn: `${shutInList!.path || "(result)"}: ${[...shutIn].sort().join(", ")}`
    };
}
