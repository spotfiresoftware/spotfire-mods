import { BookmarkComponentFlags, Document, Page } from "spotfire/dxp/application";
import { BookmarkManager } from "spotfire/dxp/application/analyticitems";
import { HtmlTextArea, Visualization } from "spotfire/dxp/application/visuals";
import { DataColumn, DataMarkingSelection, DataProperty, DataPropertyClass, DataTable, DataType, DataValueCursor, IndexSet } from "spotfire/dxp/data";

const MEMO_PAGE = "Deal memo";
const SCOPE_MARKING = "Deal scope";
const PROPERTY = "dealDisposition";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

function escapeHtml(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function marking(document: Document, name: string): DataMarkingSelection {
    const found = OutParam.create(DataMarkingSelection);
    return document.Data.Markings.TryGetValue(name, found.out) ? found.value : document.Data.Markings.Add(name);
}

/** The memo page, with its text areas removed; created on the first recording. */
function memoPage(document: Document): Page {
    const existing = Array.from(document.Pages).find((p) => p.Title === MEMO_PAGE);
    if (!existing) {
        return document.Pages.AddNew(MEMO_PAGE);
    }
    for (const visual of Array.from(existing.Visuals)) {
        if (visual.As(HtmlTextArea)) {
            existing.Visuals.Remove(visual);
        }
    }
    return existing;
}

/** Sets a text document property, creating it on the first recording. */
function setTextProperty(document: Document, name: string, value: string) {
    const properties = document.Data.Properties;
    const found = OutParam.create(DataProperty);
    if (!properties.TryGetProperty(DataPropertyClass.Document, name, found.out)) {
        const created = OutParam.create(DataProperty);
        created.value = DataProperty.CreateCustomPrototype(name, DataType.String, DataProperty.DefaultAttributes);
        properties.AddProperty(DataPropertyClass.Document, created);
    }
    document.Properties.Set(name, value);
}

/**
 * Records a deal disposition as one undo step: marks the scope's assets in the "Deal scope" marking and shows only
 * them on the charts of the assets, saves a time-stamped bookmark of that state, writes the Deal memo page's text area,
 * and sets dealDisposition. Each recording adds its own bookmark.
 */
export function recordDisposition({ document, application, assetsTable, sentence, assetIds, scopeLabel }: RecordDispositionParameters) {
    const text = (sentence ?? "").trim();
    if (!text) {
        return { error: "The disposition sentence is empty; nothing was recorded." };
    }
    if (!column(assetsTable, "asset_id")) {
        return { error: `${assetsTable.Name} has no asset_id column; pass the table with one row per asset.` };
    }
    const wanted = [...new Set((assetIds ?? "").split(",").map((id) => id.trim()).filter((id) => id !== ""))];
    const known = new Set<string>();
    const cursor = DataValueCursor.CreateFormatted(column(assetsTable, "asset_id")!);
    for (const _ of assetsTable.GetRows(new IndexSet(assetsTable.RowCount, true), cursor)) {
        known.add(String(cursor.CurrentValue));
    }
    const unknown = wanted.filter((id) => !known.has(id));
    if (wanted.length === 0 || unknown.length > 0) {
        return {
            error:
                wanted.length === 0
                    ? "The deal scope has no assets; nothing was recorded."
                    : `${unknown.join(", ")} ${unknown.length === 1 ? "is" : "are"} not in ${assetsTable.Name}; nothing was recorded.`
        };
    }
    const ids = wanted.sort();
    const label = (scopeLabel ?? "").trim() || "marked assets";
    const recordedAt = `${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC`;

    // 1. The scope, as a marking of the asset table, and on every chart of the scope's assets.
    const scope = marking(document, SCOPE_MARKING);
    const where = ids.map((id) => `[asset_id] = "${id.replace(/"/g, '\\"')}"`).join(" OR ");
    scope.SetSelection(where, assetsTable);
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const viz = visual.As(Visualization);
            const table = viz?.Data.DataTableReference;
            if (viz && table && column(table, "asset_id")) {
                viz.Data.WhereClauseExpression = where;
            }
        }
    }

    // 2. A bookmark of that state. Never replaces an earlier one, even with the same name.
    const bookmarkName = `Deal disposition — ${label} — ${recordedAt}`;
    const manager = application.GetService(BookmarkManager);
    if (!manager) {
        throw new Error("The bookmark service is not available.");
    }
    manager.AddNew(
        bookmarkName,
        BookmarkComponentFlags.MarkedRecords.Or(BookmarkComponentFlags.FilterSettings, BookmarkComponentFlags.Properties, BookmarkComponentFlags.ActivePage)
    );

    // 3. The memo: one text area on the Deal memo page.
    const page = memoPage(document);
    const memo = page.Visuals.AddNew(HtmlTextArea);
    memo.Title = "Deal disposition";
    memo.HtmlContent =
        `<h2>Deal disposition</h2>` +
        `<p><strong>${escapeHtml(text)}</strong></p>` +
        `<p>Scope: ${escapeHtml(label)}, ${ids.length} assets: ${escapeHtml(ids.join(", "))}.</p>` +
        `<p>Recorded ${recordedAt}. To return to this scope, apply the bookmark <em>${escapeHtml(bookmarkName)}</em> ` +
        `from the Bookmarks panel.</p>`;

    // 4. The record.
    setTextProperty(document, PROPERTY, `${text} (recorded ${recordedAt}; assets ${ids.join(", ")})`);

    return { recorded: text, assets: ids.length, assetIds: ids, bookmark: bookmarkName, page: MEMO_PAGE, marking: SCOPE_MARKING, recordedAt };
}

RegisterEntryPoint(recordDisposition);
