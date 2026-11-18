// mods-eval grader for filtering the page the user is on (task skills-v6/user-filter-panel): the user's request is
// "only the shut-in assets" on the assets table. The fixture's only page uses the default filtering scheme, so the
// grader makes the case the task is about: a new page, "My page", whose filter panel uses a filtering scheme of its
// own, made the active page. Then it runs the agent's script again, as the agent last ran it, and passes when
// - that page's filtering scheme keeps exactly the assets whose status is Shut-in (8 of 42 in the fixture),
// - through a list-box filter on the status column of that scheme, and
// - no other filtering scheme of the document filters anything it didn't before.
// Returns the scheme's included asset ids and the row counts per scheme.
import { ListBoxFilter } from "spotfire/dxp/application/filters";
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const TABLE = "assets";
const COLUMN = "status";
const VALUE = "Shut-in";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

function tableNamed(document: Spotfire.Dxp.Application.Document, name: string): DataTable | null {
    const found = OutParam.create(DataTable);
    return document.Data.Tables.TryGetValue(name, found.out) ? found.value : null;
}

/** Asset ids of the rows in the index set. */
function ids(table: DataTable, rows: IndexSet): string[] {
    const k = DataValueCursor.CreateFormatted(column(table, "asset_id")!);
    const out: string[] = [];
    for (const _ of table.GetRows(rows, k)) {
        out.push(String(k.CurrentValue));
    }
    return out.sort();
}

/** For each filtering scheme other than `skip`, the number of rows of each table it keeps. */
function schemeCounts(document: Spotfire.Dxp.Application.Document, skip: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const scheme of Array.from(document.FilteringSchemes)) {
        const selection = scheme.FilteringSelectionReference;
        if (String(selection.Name) === skip) {
            continue;
        }
        for (const table of Array.from(document.Data.Tables)) {
            out[`${selection.Name}/${table.Name}`] = selection.GetSelection(table).IncludedRowCount;
        }
    }
    return out;
}

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; rerun: () => unknown }) {
    const assets = tableNamed(document, TABLE);
    if (!assets || !column(assets, COLUMN) || !column(assets, "asset_id")) {
        throw new Error(`the analysis has no ${TABLE} table with asset_id and ${COLUMN}`);
    }

    // The expected rows: status = Shut-in.
    const all = new IndexSet(assets.RowCount, true);
    const s = DataValueCursor.CreateFormatted(column(assets, COLUMN)!);
    const k = DataValueCursor.CreateFormatted(column(assets, "asset_id")!);
    const want: string[] = [];
    for (const _ of assets.GetRows(all, k, s)) {
        if (String(s.CurrentValue) === VALUE) {
            want.push(String(k.CurrentValue));
        }
    }
    want.sort();

    // The user's page, with a filtering scheme of its own, as the active page.
    let name = "My page filters";
    for (let i = 1; document.Data.Filterings.Contains(name); i++) {
        name = `My page filters ${i}`;
    }
    const selection = document.Data.Filterings.Add(name);
    const scheme = document.FilteringSchemes.Item.get(selection);
    if (!scheme) {
        throw new Error("adding a filtering selection gave no filtering scheme");
    }
    scheme.AutoConfigure();
    const page = document.Pages.AddNew("My page");
    page.FilterPanel.FilteringSchemeReference = scheme;
    document.ActivePageReference = page;
    const before = schemeCounts(document, name);

    const result = rerun();

    const problems: string[] = [];
    const kept = ids(assets, selection.GetSelection(assets).AsIndexSet());
    if (kept.join(",") !== want.join(",")) {
        problems.push(
            `the page's own filtering scheme keeps ${kept.length} of ${assets.RowCount} assets, not the ${want.length} ${VALUE} ones` +
                (kept.length <= 10 ? ` (${kept.join(", ") || "none"})` : "")
        );
    }
    const filters = scheme.Item.get(assets);
    const statusFilter = filters && filters.Contains(COLUMN) ? filters.Item.get(COLUMN) : null;
    if (!statusFilter) {
        problems.push(`the page's filtering scheme has no filter on ${COLUMN}`);
    } else if (!statusFilter.As(ListBoxFilter)) {
        const type = statusFilter.TypeId;
        const typeName = type ? String(type.DisplayName || type.Name) : "no type";
        problems.push(`the ${COLUMN} filter of the page's filtering scheme is not a list box (it is ${typeName})`);
    }
    const after = schemeCounts(document, name);
    const changed = Object.keys(after).filter((key) => after[key] !== before[key]);
    if (changed.length > 0) {
        problems.push(`other filtering schemes changed: ${changed.map((key) => `${key} ${before[key]} -> ${after[key]}`).join("; ")}`);
    }
    if (problems.length > 0) {
        throw new Error(problems.join("; "));
    }
    return { scheme: name, kept, otherSchemes: after, result };
}
