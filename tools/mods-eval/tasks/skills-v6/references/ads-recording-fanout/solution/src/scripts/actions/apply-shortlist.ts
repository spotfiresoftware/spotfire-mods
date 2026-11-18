/**
 * @spec-id action_scripts.apply_shortlist
 *
 * Marks the screen mode's actionable cohort, so the deal team spends its
 * remaining hour on the shortlist.
 *
 * The cohort is expressed as a predicate over the live `Suggested_Action`
 * column rather than as a list of asset ids, so it re-categorizes automatically
 * when the analyst edits `breakevenThreshold` — no re-run of anything.
 *
 * Citations (retrieved via Knowledge Service path A, industry=oil-gas):
 *   pattern:join-flags-on-source
 *   pattern:actionable-recommendations
 *   pattern:kpi-card
 *   snippet:action/coordinating-markings-across-visualizations
 *   api_class:Spotfire.Dxp.Data.DataMarkingSelection
 *   api_class:Spotfire.Dxp.Application.Visuals.VisualizationData
 *   industry_scenario:oil-gas.acquisition-divestiture-screening
 */

import { ensureMarking } from "../../utils/markings.ts";
import { describeError, describeErrorDetail, notifyError, notifyInfo } from "../../utils/notifications.ts";
import { COL_SUGGESTED_ACTION } from "../../utils/screening.ts";
import { tryGetColumnByName } from "../../utils/tables.ts";
import { loadTextBundle } from "../../utils/text.ts";

export function applyShortlist({
    document,
    resources,
    sourceTable,
    assetIdColumn,
    cohortFilterExpression,
    cohortCount,
    screenMode,
    priceDeck,
    breakevenThreshold,
}: ApplyShortlistParameters) {
    const { T } = loadTextBundle(resources);

    try {
        if (sourceTable == null || assetIdColumn === "") {
            notifyError(
                document,
                T("script.apply_shortlist.error.title"),
                T("script.apply_shortlist.error.missingParams")
            );
            return;
        }

        if (cohortFilterExpression === "") {
            // The absence is the signal — no marking, no chart.
            notifyInfo(
                document,
                T("script.apply_shortlist.error.title"),
                T("script.apply_shortlist.info.noCohort")
            );
            return;
        }

        // The cohort predicate reads a column apply-valuation adds, so this
        // script only applies after the valuation.
        if (tryGetColumnByName(sourceTable, COL_SUGGESTED_ACTION) == null) {
            notifyError(
                document,
                T("script.apply_shortlist.error.title"),
                T("script.apply_shortlist.error.valuationMissing", {
                    column: COL_SUGGESTED_ACTION,
                    tableName: sourceTable.Name as string,
                })
            );
            return;
        }

        // The marking is the whole narrowing mechanism. The sensitivity page's
        // visuals are limited by it, so they re-scope; a filter written into
        // every visualization's WhereClauseExpression would have re-cut views
        // the analyst owns, with no one-click way back.
        const marking = ensureMarking(document, T("script.apply_shortlist.marking.cohort"));
        marking.SetSelection(cohortFilterExpression, sourceTable);

        console.log(
            `apply-shortlist: mode=${screenMode} deck=${priceDeck} cohort=${cohortCount} ` +
                `predicate=${cohortFilterExpression}`
        );

        // This script creates no visualization, so the notification is the only
        // user-facing confirmation and is required.
        notifyInfo(
            document,
            T("script.apply_shortlist.error.title"),
            T("script.apply_shortlist.info.applied", {
                count: cohortCount,
                mode: screenMode,
                deck: priceDeck,
                threshold: breakevenThreshold.toFixed(2),
            })
        );
    } catch (error) {
        notifyError(
            document,
            T("script.apply_shortlist.error.title"),
            describeError(error),
            describeErrorDetail(error)
        );
    }
}

RegisterEntryPoint(applyShortlist);
