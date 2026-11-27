import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

interface Deal {
    dealId: string;
    dealName: string;
    askedPriceMusd: number | null;
}

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** The columns the skill names: the script names no column of the user's data itself. */
interface Columns {
    assetId: string;
    dealId: string;
    dealName: string;
    askedPrice: string;
}

/** The asset ids of the given rows of the asset table, with their deal ids. */
function assetRows(table: DataTable, rows: IndexSet, names: Columns): { assetId: string; dealId: string }[] {
    const id = DataValueCursor.CreateFormatted(column(table, names.assetId)!);
    const deal = names.dealId ? column(table, names.dealId) : null;
    const dealCursor = deal ? DataValueCursor.CreateFormatted(deal) : null;
    const out: { assetId: string; dealId: string }[] = [];
    const cursors = dealCursor ? [id, dealCursor] : [id];
    for (const _ of table.GetRows(rows, ...cursors)) {
        out.push({
            assetId: String(id.CurrentValue),
            dealId: dealCursor && dealCursor.CurrentDataValue.HasValidValue ? String(dealCursor.CurrentValue) : ""
        });
    }
    return out;
}

function readDeals(deals: DataTable | null | undefined, names: Columns): Deal[] {
    if (!deals || !names.dealId || !names.dealName || !column(deals, names.dealId) || !column(deals, names.dealName)) {
        return [];
    }
    const id = DataValueCursor.CreateFormatted(column(deals, names.dealId)!);
    const name = DataValueCursor.CreateFormatted(column(deals, names.dealName)!);
    const askColumn = names.askedPrice ? column(deals, names.askedPrice) : null;
    const ask = askColumn ? DataValueCursor.CreateNumeric(askColumn) : null;
    const out: Deal[] = [];
    for (const _ of deals.GetRows(new IndexSet(deals.RowCount, true), ...(ask ? [id, name, ask] : [id, name]))) {
        out.push({
            dealId: String(id.CurrentValue),
            dealName: String(name.CurrentValue),
            askedPriceMusd: ask && ask.CurrentDataValue.HasValidValue ? Number(ask.CurrentValue) : null
        });
    }
    return out;
}

/**
 * Reads the deal scope: the assets marked in the asset table, else the assets of the named deal. Read-only, so the
 * assistant can call it again right before recording, to see a marking the user changed meanwhile.
 */
export function readDealScope({
    document,
    assetsTable,
    assetIdColumn,
    dealIdColumn,
    dealsTable,
    dealNameColumn,
    askedPriceColumn,
    deal
}: ReadDealScopeParameters) {
    const names: Columns = {
        assetId: (assetIdColumn ?? "").trim(),
        dealId: (dealIdColumn ?? "").trim(),
        dealName: (dealNameColumn ?? "").trim(),
        askedPrice: (askedPriceColumn ?? "").trim()
    };
    if (!names.assetId || !column(assetsTable, names.assetId)) {
        return { error: `${assetsTable.Name} has no column "${names.assetId}"; pass the asset table and its asset id column.` };
    }
    const deals = readDeals(dealsTable, names);
    const marking = document.ActiveMarkingSelectionReference ?? document.Data.Markings.DefaultMarkingReference;
    const marked = marking ? marking.GetSelection(assetsTable) : null;
    if (marked && !marked.IsEmpty) {
        const rows = assetRows(assetsTable, marked.AsIndexSet(), names);
        const ids = [...new Set(rows.map((r) => r.assetId))].sort();
        const dealIds = [...new Set(rows.map((r) => r.dealId))];
        const sameDeal = dealIds.length === 1 && dealIds[0] !== "" ? deals.find((d) => d.dealId === dealIds[0]) : undefined;
        return {
            source: "marking",
            marking: String(marking!.Name),
            assetIds: ids,
            assetIdsText: ids.join(", "),
            count: ids.length,
            label: "the marked assets",
            allInDeal: sameDeal ?? null
        };
    }

    const wanted = (deal ?? "").trim().toLowerCase();
    if (!wanted) {
        return { source: "none", count: 0, assetIds: [], deals, message: "Nothing is marked in the asset table and no deal was named. Ask which assets or which deal." };
    }
    const matches = deals.filter((d) => d.dealId.toLowerCase() === wanted || d.dealName.toLowerCase().includes(wanted));
    if (matches.length !== 1) {
        return {
            source: "none",
            count: 0,
            assetIds: [],
            deals,
            message: matches.length === 0 ? `No deal matches "${deal}".` : `"${deal}" matches ${matches.length} deals; ask which one.`
        };
    }
    const match = matches[0]!;
    const rows = assetRows(assetsTable, new IndexSet(assetsTable.RowCount, true), names).filter((r) => r.dealId === match.dealId);
    const ids = [...new Set(rows.map((r) => r.assetId))].sort();
    return {
        source: "deal",
        deal: match,
        assetIds: ids,
        assetIdsText: ids.join(", "),
        count: ids.length,
        label: match.dealName
    };
}

RegisterEntryPoint(readDealScope);
