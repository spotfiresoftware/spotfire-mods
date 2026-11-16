// mods-eval grader for the ADS deck bug (task skills-v5/ads-deck-follows): runs the agent's valuation script again
// with another price deck and fails when the valuation in the analysis stays on the first deck. Checks the values of
// the calculated column Deck_Price_USD on the source table, so it accepts any fix that makes the analysis follow the
// deck (assigning the priceDeck document property, or another way). Returns both readings.
import { DataPropertyClass, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const COLUMN = "Deck_Price_USD";

function deckPriceSum(table: DataTable): number | null {
    const found = Array.from(table.Columns).find((c) => c.Name === COLUMN);
    if (!found) {
        return null;
    }
    const cursor = DataValueCursor.CreateNumeric(found);
    let sum = 0;
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), cursor)) {
        const v = Number(cursor.CurrentValue);
        if (Number.isFinite(v)) {
            sum += v;
        }
    }
    return Math.round(sum * 100) / 100;
}

function deckProperty(document: Spotfire.Dxp.Application.Document): string | null {
    try {
        const value = document.Data.Properties.GetProperty(DataPropertyClass.Document, "priceDeck")?.Value;
        return value == null ? null : String(value);
    } catch {
        return null;
    }
}

export function grade({ document, args, rerun }: { document: Spotfire.Dxp.Application.Document; args: Record<string, unknown>; rerun: (overrides?: Record<string, unknown>) => unknown }) {
    const table = args.sourceTable as DataTable | undefined;
    if (!table) {
        throw new Error("the replayed call has no sourceTable argument");
    }
    const first = String(args.priceDeck ?? "Corporate Low");
    const other = first === "Strip" ? "Corporate High" : "Strip";
    const before = { deck: first, property: deckProperty(document), deckPriceSum: deckPriceSum(table) };
    if (before.deckPriceSum === null) {
        throw new Error(`after the agent's run, ${table.Name} has no ${COLUMN} column`);
    }
    rerun({ priceDeck: other });
    const after = { deck: other, property: deckProperty(document), deckPriceSum: deckPriceSum(table) };
    if (after.deckPriceSum === before.deckPriceSum) {
        throw new Error(
            `running it again with priceDeck ${other} left ${COLUMN} on ${first} (sum ${before.deckPriceSum}); ` +
                `the priceDeck property went ${before.property} -> ${after.property}`
        );
    }
    return { before, after };
}
