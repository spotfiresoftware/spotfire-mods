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

function tableNamed(document: Spotfire.Dxp.Application.Document, name: string): DataTable | null {
    const found = OutParam.create(DataTable);
    return document.Data.Tables.TryGetValue(name, found.out) ? found.value : null;
}

/** The asset ids of the given rows of the asset table, with their deal ids. */
function assetRows(table: DataTable, rows: IndexSet): { assetId: string; dealId: string }[] {
    const id = DataValueCursor.CreateFormatted(column(table, "asset_id")!);
    const deal = column(table, "deal_id");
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

function readDeals(document: Spotfire.Dxp.Application.Document): Deal[] {
    const deals = tableNamed(document, "deals");
    if (!deals || !column(deals, "deal_id") || !column(deals, "deal_name")) {
        return [];
    }
    const id = DataValueCursor.CreateFormatted(column(deals, "deal_id")!);
    const name = DataValueCursor.CreateFormatted(column(deals, "deal_name")!);
    const askColumn = column(deals, "asked_price_musd");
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
export function readDealScope({ document, assetsTable, deal }: ReadDealScopeParameters) {
    if (!column(assetsTable, "asset_id")) {
        return { error: `${assetsTable.Name} has no asset_id column; pass the table with one row per asset.` };
    }
    const deals = readDeals(document);
    const marking = document.ActiveMarkingSelectionReference ?? document.Data.Markings.DefaultMarkingReference;
    const marked = marking ? marking.GetSelection(assetsTable) : null;
    if (marked && !marked.IsEmpty) {
        const rows = assetRows(assetsTable, marked.AsIndexSet());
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
    const rows = assetRows(assetsTable, new IndexSet(assetsTable.RowCount, true)).filter((r) => r.dealId === match.dealId);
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
