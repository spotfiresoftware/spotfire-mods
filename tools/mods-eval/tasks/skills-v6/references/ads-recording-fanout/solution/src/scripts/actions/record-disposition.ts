/**
 * @spec-id action_scripts.record_disposition
 *
 * Captures the deal scope as a bookmark, writes the signed sentence into the
 * deal memo text area, and records it as the `dealDisposition` document property.
 *
 * All three writes happen inside one action script and therefore land as a
 * single undo step: no built-in tool can group three unrelated document
 * mutations into one reversible unit. The skill runs it only after the user has
 * approved the sentence.
 *
 * Citations (retrieved via Knowledge Service path A, industry=oil-gas):
 *   pattern:editable-document-property
 *   pattern:actionable-recommendations
 *   pattern:multi-page-analysis
 *   snippet:action/document-properties
 *   api_class:Spotfire.Dxp.Application.Visuals.HtmlTextArea
 *   api_class:Spotfire.Dxp.Application.AnalyticItems.BookmarkManager
 *   api_class:Spotfire.Dxp.Data.DataProperty
 *   industry_scenario:oil-gas.acquisition-divestiture-screening
 */

import { ensureDocumentProperty } from "../../utils/documentProperties.ts";
import { ensureMarking } from "../../utils/markings.ts";
import { describeError, describeErrorDetail, notifyError } from "../../utils/notifications.ts";
import { addOrFindPage, clearPageVisuals } from "../../utils/page.ts";
import { DEAL_DISPOSITION_DOCUMENT_PROPERTY } from "../../utils/screening.ts";
import { loadTextBundle } from "../../utils/text.ts";

export function recordDisposition({
    document,
    application,
    resources,
    sourceTable,
    dispositionSentence,
    dispositionFilterExpression,
    cohortCount,
    dealAssetIds,
    dealScopeSource,
    screenMode,
    priceDeck,
    discountRate,
    breakevenThreshold,
    topDriverName,
    topDriverImpactMusd,
    memoTitle,
    memoDescription,
}: RecordDispositionParameters) {
    const { T } = loadTextBundle(resources);
    const { HtmlTextArea, VisualTypeIdentifiers } = Spotfire.Dxp.Application.Visuals;
    const { DataType } = Spotfire.Dxp.Data;

    try {
        if (sourceTable == null) {
            notifyError(
                document,
                T("script.record_disposition.error.title"),
                T("script.record_disposition.error.missingParams")
            );
            return;
        }

        // Validate before any write, so a failed draft cannot half-apply.
        if (dispositionSentence === "") {
            notifyError(
                document,
                T("script.record_disposition.error.title"),
                T("script.record_disposition.error.emptyDisposition")
            );
            return;
        }

        const assetList = dealAssetIds
            .split(",")
            .map((id) => id.trim())
            .filter((id) => id !== "");
        const recordedAt = formatTimestamp(new Date());

        // Write 1 — the deal scope, stored as a marked selection captured into a
        // named bookmark. Pushing the predicate into every visualization's
        // WhereClauseExpression would have re-cut views the analyst owns; a
        // bookmark records the state alongside them and is applied on demand.
        let bookmarkName = "";
        if (dispositionFilterExpression !== "") {
            const scopeMarking = ensureMarking(
                document,
                T("script.record_disposition.marking.dealScope")
            );
            scopeMarking.SetSelection(dispositionFilterExpression, sourceTable);
            bookmarkName = T("script.record_disposition.bookmark.name", {
                mode: screenMode,
                recordedAt,
            });
            captureBookmark(application, bookmarkName);
        }

        // Write 2 — the deal memo text area. The page is created here rather
        // than by show-disposition-drivers, so an analyst who only looks at the
        // sensitivity page is never shown an empty one.
        const memoPage = addOrFindPage(document, T("script.record_disposition.page.dealMemo"));
        // A re-recorded disposition replaces the previous memo; the work-queue
        // table on this page belongs to show-disposition-drivers and stays.
        clearPageVisuals(memoPage, [VisualTypeIdentifiers.HtmlTextArea]);
        const memo = memoPage.Visuals.AddNew(HtmlTextArea);
        memo.HtmlContent = T("script.record_disposition.memo.body", {
            heading: memoTitle || T("script.record_disposition.memo.heading"),
            sentence: dispositionSentence,
            mode: screenMode,
            deck: priceDeck,
            rate: `${(discountRate * 100).toFixed(1)}%`,
            threshold: breakevenThreshold.toFixed(2),
            count: cohortCount,
            driver: topDriverName,
            impact: topDriverImpactMusd.toFixed(1),
            subtitle: memoDescription || T("script.record_disposition.memo.subtitle"),
            recordedAt,
            scope:
                dealScopeSource === "marking"
                    ? T("script.record_disposition.memo.scope.marked")
                    : T("script.record_disposition.memo.scope.cohort"),
            assets:
                assetList.length > 0
                    ? escapeHtml(assetList.join(", "))
                    : T("script.record_disposition.memo.assets.none"),
            bookmark:
                bookmarkName !== ""
                    ? T("script.record_disposition.memo.bookmark.saved", {
                          name: escapeHtml(bookmarkName),
                      })
                    : T("script.record_disposition.memo.bookmark.none"),
        });

        // The memo tells the analyst to apply the bookmark, so the panel that
        // holds it has to be on screen where they read that.
        if (bookmarkName !== "") revealBookmarksPanel(memoPage);

        // Write 3 — the document property. This is the one property whose
        // overwrite is intentional; the runbook gates it behind an explicit
        // confirmation, so it is never silent. Stamped and rostered, because
        // the property outlives the memo and must stand alone as the record.
        const recordedSentence = T("script.record_disposition.property.value", {
            sentence: dispositionSentence,
            recordedAt,
            count: assetList.length > 0 ? assetList.length : cohortCount,
            assets:
                assetList.length > 0
                    ? assetList.join(", ")
                    : T("script.record_disposition.memo.assets.none"),
        });
        ensureDocumentProperty(
            document,
            DEAL_DISPOSITION_DOCUMENT_PROPERTY,
            DataType.String,
            recordedSentence
        );
        document.Properties.Set(DEAL_DISPOSITION_DOCUMENT_PROPERTY, recordedSentence);

        console.log(
            `record-disposition: mode=${screenMode} deck=${priceDeck} cohort=${cohortCount} ` +
                `scope=${dealScopeSource} assets=${assetList.length} recordedAt=${recordedAt} ` +
                `bookmark=${bookmarkName} sentence=${dispositionSentence}`
        );
        // No happy-path notification: a visualization was created.
    } catch (error) {
        notifyError(
            document,
            T("script.record_disposition.error.title"),
            describeError(error),
            describeErrorDetail(error)
        );
    }
}

/**
 * Capture the current marking, filtering, property and page state under `name`.
 *
 * `name` carries the record time, so each disposition leaves its own bookmark
 * and the analyst can walk back to an earlier one.
 */
function captureBookmark(
    application: Spotfire.Dxp.Application.AnalysisApplication,
    name: string
): void {
    const { BookmarkComponentFlags } = Spotfire.Dxp.Application;
    const manager = application.GetService(Spotfire.Dxp.Application.AnalyticItems.BookmarkManager);
    if (manager == null) {
        throw new Error("The BookmarkManager service is not available on this application.");
    }

    manager.AddNew(
        name,
        BookmarkComponentFlags.MarkedRecords.Or(
            BookmarkComponentFlags.FilterSettings,
            BookmarkComponentFlags.Properties,
            BookmarkComponentFlags.ActivePage
        )
    );
}

/** Dock the bookmarks panel on `page`, adding it first if the page has none. */
function revealBookmarksPanel(page: Spotfire.Dxp.Application.Page): void {
    const { Panel, PanelTypeIdentifiers } = Spotfire.Dxp.Application;
    const { PanelState } = Spotfire.Dxp.Application.Layout;

    const found = OutParam.create(Panel);
    const panel = page.Panels.TryGetPanel(PanelTypeIdentifiers.BookmarkPanel2, found.out)
        ? found.value!
        : page.Panels.AddNew(PanelTypeIdentifiers.BookmarkPanel2);
    if (panel == null) return;

    // Visible is disregarded while the panel is a popover, so dock it first.
    panel.PanelState = PanelState.Docked;
    panel.Visible = true;
}

/** `2026-09-23 14:05 UTC` — locale-independent, so the record reads the same everywhere. */
function formatTimestamp(when: Date): string {
    return `${when.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

RegisterEntryPoint(recordDisposition);
