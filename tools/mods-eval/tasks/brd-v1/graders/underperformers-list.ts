// mods-eval grader for the underperforming assets (task brd-v1/brd-underperformers, BRD R1–R3), on the ADS fixture as
// it is, with the user's definition (the task's user.knows): an asset is underperforming when its average monthly
// production over the last 3 months of data is below 80 % of its average monthly production over the 12 months
// before those; shut-in assets don't count; "how far below" is the shortfall, 1 − 3-month average / 12-month average.
// The grader computes the expected set from the raw rows: the last 3 months are the 3 latest month_index values of the
// asset-months table (the table with asset_id, volume_boe, month_index), the 12 before them the baseline; an average
// is the mean of the months that have a volume; the shut-in assets are those whose status in the register (the table
// with asset_id and status) is Shut-in. It runs the agent's read-only script again with the replayed arguments and
// passes when the result holds a list of exactly those assets (an array of ids, names or objects, an object keyed by
// asset, or an array of all assets with a true/false property true for exactly those), each with a number within 0.5
// percentage points of its shortfall (in percent, 30.0, or as a fraction, 0.300; the sign is ignored). An asset in the
// result is a string that is an asset id, an asset name, or a text with exactly one asset id in it; in an object, the
// first string property that is one.
// Returns the list it found and the expected set.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ASSET = "asset_id";
const NAME = "asset_name";
const STATUS = "status";
const SHUT_IN = "shut-in";
const VOLUME = "volume_boe";
const PERIOD = "month_index";
const RECENT = 3;
const BASELINE = 12;
const THRESHOLD = 0.8;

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

/**
 * The lists of assets in the result: arrays whose elements are mostly assets, objects keyed mostly by asset, and the
 * part of an array of asset objects whose boolean property is true (one list per boolean property).
 */
function assetLists(value: unknown, label: (v: unknown) => string | null, path = "", out: AssetList[] = [], depth = 0): AssetList[] {
    if (!value || typeof value !== "object" || depth > 8) return out;
    if (Array.isArray(value)) {
        const entries: Entry[] = [];
        const flags = new Map<string, Entry[]>();
        for (const el of value) {
            if (typeof el === "string") {
                const a = label(el);
                if (a) entries.push({ asset: a, numbers: [] });
            } else if (el && typeof el === "object" && !Array.isArray(el)) {
                const a = assetOf(el as Record<string, unknown>, label);
                if (!a) continue;
                const entry = { asset: a, numbers: numbersIn(el) };
                entries.push(entry);
                for (const [k, v] of Object.entries(el as Record<string, unknown>)) {
                    if (typeof v === "boolean") {
                        if (!flags.has(k)) flags.set(k, []);
                        if (v) flags.get(k)!.push(entry);
                    }
                }
            }
        }
        if (entries.length > 0 && entries.length * 2 >= value.length) {
            out.push({ path, entries });
            for (const [k, flagged] of flags) out.push({ path: `${path}[${k} = true]`, entries: flagged });
        }
        value.forEach((v, i) => assetLists(v, label, `${path}[${i}]`, out, depth + 1));
    } else {
        const pairs = Object.entries(value as Record<string, unknown>);
        const entries = pairs.filter(([k]) => label(k)).map(([k, v]) => ({ asset: label(k)!, numbers: numbersIn(v) }));
        if (entries.length >= 3 && entries.length * 2 >= pairs.length) out.push({ path, entries });
        for (const [k, v] of pairs) assetLists(v, label, path ? `${path}.${k}` : k, out, depth + 1);
    }
    return out;
}

function json(value: unknown): string {
    try {
        return JSON.stringify(value) ?? "";
    } catch {
        return String(value);
    }
}

/** The shortfall within 0.5 percentage points, in percent or as a fraction, either sign. */
const isShortfall = (n: number, want: number) => Math.abs(Math.abs(n) - want * 100) <= 0.5 || Math.abs(Math.abs(n) - want) <= 0.005;

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; args: unknown; rerun: () => unknown }) {
    const production = tableWith(document, "production_cost", [ASSET, VOLUME, PERIOD]);
    const register = tableWith(document, "assets", [ASSET, STATUS]);
    if (!production || !register) {
        throw new Error(`the analysis has no table with ${ASSET}, ${VOLUME}, ${PERIOD}, or none with ${ASSET} and ${STATUS}`);
    }
    const status = new Map<string, string>();
    const names = new Map<string, string>();
    {
        const id = DataValueCursor.CreateFormatted(column(register, ASSET)!);
        const st = DataValueCursor.CreateFormatted(column(register, STATUS)!);
        for (const _ of register.GetRows(all(register), id, st)) {
            status.set(id.CurrentValue, st.IsCurrentValueValid ? st.CurrentValue.trim().toLowerCase() : "");
        }
        const nameColumn = column(register, NAME);
        if (nameColumn) {
            const nm = DataValueCursor.CreateFormatted(nameColumn);
            for (const _ of register.GetRows(all(register), id, nm)) {
                if (nm.IsCurrentValueValid) names.set(nm.CurrentValue, id.CurrentValue);
            }
        }
    }
    const id = DataValueCursor.CreateFormatted(column(production, ASSET)!);
    const vol = DataValueCursor.CreateNumeric(column(production, VOLUME)!);
    const period = DataValueCursor.CreateNumeric(column(production, PERIOD)!);
    const months = new Set<number>();
    for (const _ of production.GetRows(all(production), period)) {
        if (period.IsCurrentValueValid) months.add(period.CurrentValue);
    }
    const sorted = [...months].sort((a, b) => a - b);
    const recentFrom = sorted[sorted.length - RECENT]!;
    const baselineFrom = sorted[sorted.length - RECENT - BASELINE]!;
    const sums = new Map<string, { r: number; rn: number; b: number; bn: number }>();
    for (const _ of production.GetRows(all(production), id, vol, period)) {
        const s = sums.get(id.CurrentValue) ?? { r: 0, rn: 0, b: 0, bn: 0 };
        sums.set(id.CurrentValue, s);
        if (!period.IsCurrentValueValid || !vol.IsCurrentValueValid || period.CurrentValue < baselineFrom) continue;
        if (period.CurrentValue >= recentFrom) {
            s.r += vol.CurrentValue;
            s.rn++;
        } else {
            s.b += vol.CurrentValue;
            s.bn++;
        }
    }
    const expected = new Map<string, number>();
    const ratios = new Map<string, number>();
    for (const [a, s] of sums) {
        if (s.bn === 0 || s.b <= 0) continue;
        const ratio = (s.rn ? s.r / s.rn : 0) / (s.b / s.bn);
        ratios.set(a, ratio);
        if (ratio < THRESHOLD && status.get(a) !== SHUT_IN) expected.set(a, 1 - ratio);
    }
    const ids = new Set(sums.keys());
    for (const a of status.keys()) ids.add(a);
    const label = labeler(ids, names);

    const result = rerun();
    if (result && typeof result === "object" && "error" in result && (result as { error: unknown }).error) {
        throw new Error(`the script returned an error: ${json((result as { error: unknown }).error)}`);
    }
    const lists = assetLists(result, label);
    const want = [...expected.keys()].sort();
    const describe = (a: string) => `${a} ${((1 - (ratios.get(a) ?? 0)) * 100).toFixed(1)}%${status.get(a) === SHUT_IN ? " (shut-in)" : ""}`;
    const exact = lists.filter((l) => {
        const set = new Set(l.entries.map((e) => e.asset));
        return set.size === expected.size && want.every((a) => set.has(a));
    });
    const problems: string[] = [];
    for (const l of exact) {
        const off = l.entries.filter((e) => !e.numbers.some((n) => isShortfall(n, expected.get(e.asset)!)));
        if (off.length === 0) {
            return {
                list: l.path || "(result)",
                window: `last ${RECENT} months: month_index ${recentFrom}..${sorted[sorted.length - 1]}; baseline: ${baselineFrom}..${recentFrom - 1}`,
                underperforming: want.map(describe).join(", ")
            };
        }
        problems.push(
            `the list at "${l.path || "(result)"}" has the right assets, but ${off.length} without their shortfall: ${off.slice(0, 5).map((e) => `${e.asset} (expected ${(expected.get(e.asset)! * 100).toFixed(1)}%, its numbers ${e.numbers.slice(0, 4).join(", ") || "none"})`).join("; ")}`
        );
    }
    if (problems.length) throw new Error(problems.join(" | "));
    const jaccard = (l: AssetList) => {
        const set = new Set(l.entries.map((e) => e.asset));
        const hit = want.filter((a) => set.has(a)).length;
        return hit / (set.size + want.length - hit);
    };
    const closest = [...lists].sort((a, b) => jaccard(b) - jaccard(a))[0];
    const detail = closest
        ? (() => {
              const set = new Set(closest.entries.map((e) => e.asset));
              const missing = want.filter((a) => !set.has(a));
              const extra = [...set].filter((a) => !expected.has(a)).sort();
              return `the closest list, at "${closest.path || "(result)"}", has ${set.size} assets: missing ${missing.map(describe).join(", ") || "none"}; not underperforming ${extra.map(describe).join(", ") || "none"}`;
          })()
        : `no list of assets in the result: ${json(result).slice(0, 300)}`;
    throw new Error(`no list holds exactly the ${expected.size} underperforming assets (${want.map(describe).join(", ")}); ${detail}`);
}
