// mods-eval grader for the ADS action-mix bug (task skills-v6/ads-two-actions): after the agent's valuation script has
// run, every asset of the asset-months table has exactly one Suggested_Action on all of its rows, and every asset with a
// defective month (volume missing, or working interest at or below zero) is "Verify data" on all of them. Then it runs
// the script again in the other screen mode and checks the same. Reads the column the mod writes, Suggested_Action, so
// it accepts any fix that classifies each asset once (a windowed guard, a guard column, another expression).
// Returns the action mix per mode.
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const ACTION = "Suggested_Action";
const VERIFY = "Verify data";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

interface Reading {
    mode: string;
    assets: number;
    mix: Record<string, number>;
    problems: string[];
}

function read(table: DataTable, mode: string, key: string, volume: string, wi: string): Reading {
    const actionColumn = column(table, ACTION);
    if (!actionColumn) {
        throw new Error(`after the valuation in ${mode} mode, ${table.Name} has no ${ACTION} column`);
    }
    const keyColumn = column(table, key);
    const volumeColumn = column(table, volume);
    const wiColumn = column(table, wi);
    if (!keyColumn || !volumeColumn || !wiColumn) {
        throw new Error(`${table.Name} has no ${[key, volume, wi].filter((c) => !column(table, c)).join(", ")} column`);
    }
    const k = DataValueCursor.CreateFormatted(keyColumn);
    const a = DataValueCursor.CreateFormatted(actionColumn);
    const v = DataValueCursor.CreateNumeric(volumeColumn);
    const w = DataValueCursor.CreateNumeric(wiColumn);
    const actions = new Map<string, Set<string>>();
    const defective = new Set<string>();
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), k, a, v, w)) {
        const id = String(k.CurrentValue);
        if (!actions.has(id)) {
            actions.set(id, new Set());
        }
        const action = a.CurrentDataValue.HasValidValue ? String(a.CurrentValue) : "(empty)";
        actions.get(id)!.add(action);
        const badVolume = !v.CurrentDataValue.HasValidValue;
        const badWi = !w.CurrentDataValue.HasValidValue || Number(w.CurrentValue) <= 0;
        if (badVolume || badWi) {
            defective.add(id);
        }
    }
    const mix: Record<string, number> = {};
    const split: string[] = [];
    const unflagged: string[] = [];
    for (const [id, set] of actions) {
        for (const action of set) {
            mix[action] = (mix[action] ?? 0) + 1;
        }
        if (set.size > 1) {
            split.push(`${id} (${[...set].sort().join(" / ")})`);
        }
        if (defective.has(id) && (set.size > 1 || !set.has(VERIFY))) {
            unflagged.push(id);
        }
    }
    const problems: string[] = [];
    if (split.length > 0) {
        problems.push(`${split.length} assets have more than one action: ${split.slice(0, 6).join(", ")}`);
    }
    if (unflagged.length > 0) {
        problems.push(`assets with a defective month that are not "${VERIFY}" on every row: ${unflagged.join(", ")}`);
    }
    const counted = Object.values(mix).reduce((s, n) => s + n, 0);
    if (counted !== actions.size) {
        problems.push(`the action counts add up to ${counted} for ${actions.size} assets`);
    }
    return { mode, assets: actions.size, mix, problems };
}

export function grade({ args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Record<string, unknown>; rerun: (overrides?: Record<string, unknown>) => unknown }) {
    const table = args.sourceTable as DataTable | undefined;
    if (!table) {
        throw new Error("the replayed call has no sourceTable argument");
    }
    const key = String(args.assetIdColumn || "asset_id");
    const volume = String(args.volumeColumn || "volume_boe");
    const wi = String(args.workingInterestColumn || "wi");
    const first = String(args.screenMode) === "Divestiture" ? "Divestiture" : "Acquisition";
    const other = first === "Divestiture" ? "Acquisition" : "Divestiture";
    const readings = [read(table, first, key, volume, wi)];
    rerun({ screenMode: other, priceDeck: other === "Divestiture" ? "Strip" : "Corporate Low" });
    readings.push(read(table, other, key, volume, wi));
    const failed = readings.filter((r) => r.problems.length > 0);
    if (failed.length > 0) {
        throw new Error(failed.map((r) => `${r.mode}: ${r.problems.join("; ")}; mix ${JSON.stringify(r.mix)}`).join(" | "));
    }
    return readings.map(({ mode, assets, mix }) => ({ mode, assets, mix }));
}
