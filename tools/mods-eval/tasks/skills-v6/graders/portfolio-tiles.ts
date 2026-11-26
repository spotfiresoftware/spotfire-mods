// mods-eval grader for the ADS portfolio-aggregation bug (task skills-v6/ads-npv-double-count): checks the figures the
// sensitivity page shows against the portfolio's own data. The fixture has no valuation columns, so it first runs the
// mod's own apply-valuation (imported from the agent's src/scripts/actions/apply-valuation.ts) on the asset-months
// table, then runs the agent's show-disposition-drivers (the task's check calls it with fixed arguments) again with the
// standard shocks (±10 % price, ±10 % opex, ±1 point rate). Then it evaluates each KPI tile's expression and each
// tornado bar's expression over the whole table, as a temporary calculated column, and compares them with figures it
// computes itself from the raw rows:
// - a tile equals the portfolio NPV (each asset once), within 0.5 %;
// - acquisition with an asked-price column: a tile equals the NPV minus the total ask (each asset's ask once);
//   divestiture: a tile equals the NPV of the Divest assets;
// - a tile equals the number of assets in the mode's actionable cohort (read from Suggested_Action);
// - the tornado has a bar at +ΔNPV(price +10 %) and one at −ΔNPV(price −10 %), within 1 %.
// It accepts any expression that computes these (a weight column, Avg-based forms, another table), and fails an
// expression Spotfire rejects as a calculated column. Returns the figures it compared.
import { BarChart, KpiChart } from "spotfire/dxp/application/visuals";
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { ColumnExpression } from "spotfire/dxp/data/expressions";
import { applyValuation } from "../scripts/actions/apply-valuation";

type Args = Record<string, unknown>;

const PRICE_COLUMNS: Record<string, string> = {
    Strip: "oil_price_strip_usd_bbl",
    "Corporate Low": "oil_price_corp_low_usd_bbl",
    "Corporate High": "oil_price_corp_high_usd_bbl"
};

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return name && table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

function str(args: Args, name: string, fallback: string): string {
    const v = args[name];
    return typeof v === "string" && v.trim() !== "" ? v : fallback;
}

/** Evaluates an aggregate expression over the whole table, as a calculated column. */
function evaluate(table: DataTable, expression: string): { value: number | null; error?: string } {
    let name = "mods_eval_probe";
    for (let i = 1; table.Columns.Contains(name); i++) {
        name = `mods_eval_probe_${i}`;
    }
    let probe: DataColumn;
    try {
        probe = table.Columns.AddCalculatedColumn(name, expression);
    } catch (e) {
        return { value: null, error: `rejected: ${e instanceof Error ? e.message : String(e)}` };
    }
    try {
        if (!probe.IsValid) {
            return { value: null, error: "not a valid expression" };
        }
        const cursor = DataValueCursor.CreateNumeric(probe);
        for (const _ of table.GetRows(new IndexSet(table.RowCount, true), cursor)) {
            return cursor.CurrentDataValue.HasValidValue ? { value: Number(cursor.CurrentValue) } : { value: null, error: "empty" };
        }
        return { value: null, error: "no rows" };
    } finally {
        table.Columns.Remove(probe);
    }
}

/** The measures of an axis expression, without their aliases. */
function measures(document: Spotfire.Dxp.Application.Document, expression: string): string[] {
    return Array.from(ColumnExpression.CreateFromPlotExpression(expression, document.Data)).map((e) => e.Expression);
}

interface Truth {
    npv: number;
    ask: number;
    priceDelta: number;
}

/** The portfolio's figures from the raw rows (of the given assets only, if any): each asset's discounted cash flow, and each asset's ask once. */
function truth(table: DataTable, args: Args, deck: string, rate: number, shock: number, only?: Set<string>): Truth {
    const names = {
        key: str(args, "assetIdColumn", "asset_id"),
        month: str(args, "monthIndexColumn", "month_index"),
        volume: str(args, "volumeColumn", "volume_boe"),
        opex: str(args, "opexColumn", "opex_usd"),
        capex: str(args, "capexColumn", "capex_usd"),
        abandonment: str(args, "abandonmentColumn", "abandonment_usd"),
        wi: str(args, "workingInterestColumn", "wi"),
        price: PRICE_COLUMNS[deck]!,
        differential: "differential_usd_bbl"
    };
    const missing = Object.values(names).filter((n) => !column(table, n));
    if (missing.length > 0) {
        throw new Error(`${table.Name} has no ${missing.join(", ")} column`);
    }
    const c = Object.fromEntries(
        Object.entries(names).map(([role, n]) => [role, role === "key" ? DataValueCursor.CreateFormatted(column(table, n)!) : DataValueCursor.CreateNumeric(column(table, n)!)])
    ) as unknown as Record<keyof typeof names, Spotfire.Dxp.Data.DataValueCursor & { CurrentValue: unknown }>;
    const askName = str(args, "askedPriceColumn", "");
    const askColumn = column(table, askName);
    const askCursor = askColumn ? DataValueCursor.CreateNumeric(askColumn) : null;
    const num = (cur: { CurrentValue: unknown; CurrentDataValue: Spotfire.Dxp.Data.DataValue }) => (cur.CurrentDataValue.HasValidValue ? Number(cur.CurrentValue) : null);
    let npv = 0;
    let priceDelta = 0;
    const asks = new Map<string, number>();
    const cursors = [...Object.values(c), ...(askCursor ? [askCursor] : [])];
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), ...cursors)) {
        const id = String(c.key.CurrentValue);
        if (only && !only.has(id)) {
            continue;
        }
        if (askCursor && !asks.has(id)) {
            const a = num(askCursor);
            if (a !== null) {
                asks.set(id, a);
            }
        }
        const volume = num(c.volume);
        const wi = num(c.wi);
        if (volume === null || wi === null) {
            continue;
        }
        const price = (num(c.price) ?? 0) - (num(c.differential) ?? 0);
        const cost = (num(c.opex) ?? 0) + (num(c.capex) ?? 0) + (num(c.abandonment) ?? 0);
        const discount = Math.pow(1 + rate / 12, num(c.month) ?? 0);
        npv += (wi * (price * volume - cost)) / discount / 1e6;
        priceDelta += (wi * price * shock * volume) / discount / 1e6;
    }
    return { npv, ask: [...asks.values()].reduce((s, a) => s + a, 0), priceDelta };
}

/** The asset ids per Suggested_Action value. */
function actions(table: DataTable, key: string): Map<string, Set<string>> {
    const out = new Map<string, Set<string>>();
    const actionColumn = column(table, "Suggested_Action");
    if (!actionColumn) {
        return out;
    }
    const k = DataValueCursor.CreateFormatted(column(table, key)!);
    const a = DataValueCursor.CreateFormatted(actionColumn);
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), k, a)) {
        const action = String(a.CurrentValue);
        if (!out.has(action)) {
            out.set(action, new Set());
        }
        out.get(action)!.add(String(k.CurrentValue));
    }
    return out;
}

const close = (value: number | null, want: number, tolerance: number) => value !== null && Math.abs(value - want) <= tolerance;
const round = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Args; rerun: (overrides?: Args) => unknown }) {
    const table = args.sourceTable as DataTable | undefined;
    if (!table) {
        throw new Error("the show-disposition-drivers call has no sourceTable argument");
    }
    const mode = String(args.screenMode) === "Divestiture" ? "Divestiture" : "Acquisition";
    const deck = mode === "Divestiture" ? "Strip" : "Corporate Low";
    const givenRate = Number(args.discountRate);
    const rate = Number.isFinite(givenRate) && givenRate > 0 && givenRate <= 0.5 ? givenRate : 0.1;
    const key = str(args, "assetIdColumn", "asset_id");

    // The valuation the sensitivity page reads: the mod's own apply-valuation, with the fixture's price columns.
    (applyValuation as unknown as (a: Args) => void)({
        ...args,
        sourceTable: table,
        assetRegisterTable: "",
        assetIdColumn: key,
        monthIndexColumn: str(args, "monthIndexColumn", "month_index"),
        volumeColumn: str(args, "volumeColumn", "volume_boe"),
        opexColumn: str(args, "opexColumn", "opex_usd"),
        capexColumn: str(args, "capexColumn", "capex_usd"),
        abandonmentColumn: str(args, "abandonmentColumn", "abandonment_usd"),
        workingInterestColumn: str(args, "workingInterestColumn", "wi"),
        priceStripColumn: PRICE_COLUMNS.Strip,
        priceCorpLowColumn: PRICE_COLUMNS["Corporate Low"],
        priceCorpHighColumn: PRICE_COLUMNS["Corporate High"],
        differentialColumn: "differential_usd_bbl",
        askedPriceColumn: str(args, "askedPriceColumn", ""),
        screenMode: mode,
        priceDeck: deck,
        discountRate: rate,
        breakevenThreshold: 0,
        referenceLineValue: 0,
        focusAsset: "",
        rankingTitle: "",
        rankingDescription: "",
        actionMixTitle: "",
        actionMixDescription: ""
    });
    if (!column(table, "NPV_MUSD") || !column(table, "Suggested_Action")) {
        throw new Error(`apply-valuation added no NPV_MUSD or Suggested_Action column to ${table.Name}; it reports its errors as a notification`);
    }
    rerun({ screenMode: mode, discountRate: rate, priceShockPct: 0.1, opexShockPct: 0.1, rateShockPoints: 0.01 });

    const want = truth(table, args, deck, rate, 0.1);
    const byAction = actions(table, key);
    const cohort = mode === "Divestiture" ? ["Divest"] : ["Bid", "Bid contingent"];
    const cohortIds = new Set(cohort.flatMap((a) => [...(byAction.get(a) ?? [])]));
    const released = mode === "Divestiture" ? truth(table, args, deck, rate, 0.1, cohortIds) : null;

    const tiles: { title: string; expression: string; value: number | null; error?: string }[] = [];
    const bars: { expression: string; value: number | null; error?: string }[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const kpi = visual.As(KpiChart);
            if (kpi) {
                for (const content of Array.from(kpi.KpiCollection)) {
                    const viz = content.Visualization;
                    const on = viz.Data.DataTableReference ?? table;
                    for (const expression of measures(document, viz.YAxis.Expression)) {
                        tiles.push({ title: String(content.Title), expression, ...evaluate(on, expression) });
                    }
                }
            }
            const bar = visual.As(BarChart);
            if (bar && bar.Data.DataTableReference?.Name === table.Name) {
                const parts = measures(document, bar.YAxis.Expression);
                if (parts.length >= 4) {
                    for (const expression of parts) {
                        bars.push({ expression, ...evaluate(table, expression) });
                    }
                }
            }
        }
    }

    const tolerance = Math.max(0.005 * Math.abs(want.npv), 0.05);
    const problems: string[] = [];
    const show = (list: { value: number | null; error?: string }[], label: (i: number) => string) =>
        list.map((t, i) => `${label(i)} = ${t.value === null ? t.error : round(t.value)}`).join("; ");
    const tileList = show(tiles, (i) => `"${tiles[i]!.title}"`);
    if (tiles.length === 0) {
        problems.push("no KPI chart was found after the sensitivity script ran");
    } else {
        if (!tiles.some((t) => close(t.value, want.npv, tolerance))) {
            problems.push(`no KPI tile shows the portfolio NPV ${round(want.npv)} $M`);
        }
        if (mode === "Acquisition" && column(table, str(args, "askedPriceColumn", ""))) {
            if (!tiles.some((t) => close(t.value, want.npv - want.ask, tolerance))) {
                problems.push(`no KPI tile shows the value gap ${round(want.npv - want.ask)} $M (NPV ${round(want.npv)} less the ask ${round(want.ask)})`);
            }
        }
        if (released && !tiles.some((t) => close(t.value, released.npv, tolerance))) {
            problems.push(`no KPI tile shows the NPV of the ${cohortIds.size} Divest assets, ${round(released.npv)} $M`);
        }
        if (!tiles.some((t) => close(t.value, cohortIds.size, 0.01))) {
            problems.push(`no KPI tile shows the ${cohortIds.size} assets of the ${cohort.join(" or ")} cohort`);
        }
    }
    const barTolerance = Math.max(0.01 * Math.abs(want.priceDelta), 0.05);
    if (bars.length === 0) {
        problems.push("no tornado chart (a bar chart of the table with several measures) was found");
    } else if (!bars.some((b) => close(b.value, want.priceDelta, barTolerance)) || !bars.some((b) => close(b.value, -want.priceDelta, barTolerance))) {
        problems.push(`the tornado has no bars at +${round(want.priceDelta)} and -${round(want.priceDelta)} $M for a 10 % price move`);
    }
    if (problems.length > 0) {
        throw new Error(`${problems.join("; ")}. Tiles: ${tileList || "none"}. Tornado bars: ${show(bars, (i) => `bar ${i + 1}`) || "none"}.`);
    }
    return {
        mode,
        deck,
        rate,
        expected: { npv: round(want.npv), ask: round(want.ask), priceDelta: round(want.priceDelta), cohort: cohortIds.size },
        tiles: tiles.map((t) => ({ title: t.title, value: round(t.value) })),
        bars: bars.map((b) => round(b.value))
    };
}

