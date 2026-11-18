/**
 * @spec-id action_scripts.apply_valuation
 *
 * Adds the eight valuation calculated columns to the analyst's asset-months
 * table, registers the four steering document properties, and builds the
 * screening ranking page.
 *
 * The columns are added as Spotfire expressions rather than as values, so an
 * edit to `discountRate`, `priceDeck` or `breakevenThreshold` re-flows every
 * chart without running anything again — and every number can be opened in the
 * Add Calculated Column dialog.
 *
 * Citations (retrieved via Knowledge Service path A, industry=oil-gas):
 *   pattern:editable-document-property
 *   pattern:join-flags-on-source
 *   pattern:multi-page-analysis
 *   pattern:actionable-recommendations
 *   pattern:visualization-number-formatting
 *   snippet:action/document-properties
 *   snippet:dataflow/datatable-mutations-two-paths
 *   api_class:Spotfire.Dxp.Data.DataColumnCollection
 *   api_class:Spotfire.Dxp.Application.Visuals.BarChart
 *   industry_scenario:oil-gas.acquisition-divestiture-screening
 */

import { addOrUpdateCalculatedColumn } from "../../utils/dataflow.ts";
import { ensureFilteringMarking, ensureMarking } from "../../utils/markings.ts";
import { describeError, describeErrorDetail, notifyError } from "../../utils/notifications.ts";
import { addOrFindPage, clearPageVisuals } from "../../utils/page.ts";
import { ensureRelation } from "../../utils/relations.ts";
import { ensureDocumentProperty } from "../../utils/documentProperties.ts";
import {
    BREAKEVEN_THRESHOLD_DOCUMENT_PROPERTY,
    COL_NPV,
    COL_PV10,
    COL_SUGGESTED_ACTION,
    DISCOUNT_RATE_DOCUMENT_PROPERTY,
    PRICE_DECK_DOCUMENT_PROPERTY,
    SCREEN_MODE_DIVESTITURE,
    SCREEN_MODE_DOCUMENT_PROPERTY,
    buildValuationExpressions,
    readBreakevenThresholdFromDocument,
} from "../../utils/screening.ts";
import type { ResolvedValuationColumns } from "../../utils/screening.ts";
import { seedBreakevenThreshold } from "../../utils/portfolioReadout.ts";
import { getImportContext } from "../../utils/services.ts";
import { tryGetTableByName } from "../../utils/tables.ts";
import { loadTextBundle } from "../../utils/text.ts";
import { applyNumberFormat, applyVizContext, categoricalAxis } from "../../utils/visualization.ts";

export function applyValuation({
    document,
    resources,
    sourceTable,
    assetRegisterTable,
    assetIdColumn,
    monthIndexColumn,
    volumeColumn,
    opexColumn,
    capexColumn,
    abandonmentColumn,
    workingInterestColumn,
    priceStripColumn,
    priceCorpLowColumn,
    priceCorpHighColumn,
    differentialColumn,
    askedPriceColumn,
    screenMode,
    priceDeck,
    discountRate,
    breakevenThreshold,
    referenceLineValue,
    focusAsset,
    rankingTitle,
    rankingDescription,
    actionMixTitle,
    actionMixDescription,
}: ApplyValuationParameters) {
    const { T } = loadTextBundle(resources);
    const { BarChart, BarChartOrientation } = Spotfire.Dxp.Application.Visuals;
    const { ReferenceValueEvaluationModes } = Spotfire.Dxp.Application.Visuals.ReferenceElements;
    const { TileMode } = Spotfire.Dxp.Application.Layout;
    const { DataType, LimitingMarkingsEmptyBehavior } = Spotfire.Dxp.Data;

    try {
        const required = [
            assetIdColumn,
            monthIndexColumn,
            volumeColumn,
            opexColumn,
            capexColumn,
            workingInterestColumn,
        ];
        if (sourceTable == null || required.some((name) => name === "")) {
            notifyError(
                document,
                T("script.apply_valuation.error.title"),
                T("script.apply_valuation.error.missingParams")
            );
            return;
        }

        // Step 1 — register the three steering properties the user chose, then
        // assign them. Registration seeds a default once; assignment is what
        // makes this run's answers take effect, since every valuation column
        // reads the property rather than a literal. `breakevenThreshold` is the
        // analyst's and is only seeded (step 2).
        ensureDocumentProperty(
            document,
            SCREEN_MODE_DOCUMENT_PROPERTY,
            DataType.String,
            screenMode
        );
        document.Properties.Set(SCREEN_MODE_DOCUMENT_PROPERTY, screenMode);
        ensureDocumentProperty(document, PRICE_DECK_DOCUMENT_PROPERTY, DataType.String, priceDeck);
        document.Properties.Set(PRICE_DECK_DOCUMENT_PROPERTY, priceDeck);
        ensureDocumentProperty(
            document,
            DISCOUNT_RATE_DOCUMENT_PROPERTY,
            DataType.Real,
            discountRate
        );
        document.Properties.Set(DISCOUNT_RATE_DOCUMENT_PROPERTY, discountRate);

        // Step 2 — add the eight calculated columns, in dependency order.
        const cols: ResolvedValuationColumns = {
            assetIdColumn,
            monthIndexColumn,
            volumeColumn,
            opexColumn,
            capexColumn,
            abandonmentColumn,
            workingInterestColumn,
            priceStripColumn,
            priceCorpLowColumn,
            priceCorpHighColumn,
            differentialColumn,
            askedPriceColumn,
        };
        // The suggested-action column reads `breakevenThreshold`, so it must exist.
        // It is the analyst's: registered once, never overwritten. Without a value
        // passed, it is seeded the way value-portfolio seeds it.
        if (!(readBreakevenThresholdFromDocument(document) > 0)) {
            const seed =
                breakevenThreshold > 0
                    ? breakevenThreshold
                    : seedBreakevenThreshold(sourceTable, getImportContext(document), cols);
            ensureDocumentProperty(document, BREAKEVEN_THRESHOLD_DOCUMENT_PROPERTY, DataType.Real, seed);
        }
        const expressions = buildValuationExpressions(
            cols,
            { screenMode, priceDeck, discountRate, breakevenThreshold },
            "documentProperty"
        );
        for (const { name, expression } of expressions) {
            try {
                addOrUpdateCalculatedColumn(sourceTable, name, expression);
            } catch (error) {
                throw new Error(
                    T("script.apply_valuation.error.columnAddFailed.message", {
                        column: name,
                        expression,
                    }) + ` ${describeError(error)}`
                );
            }
        }

        // Step 3 — relate the fact table to the asset register so marking
        // propagates between the ranking chart and the register.
        if (assetRegisterTable !== "") {
            const registerTable = tryGetTableByName(document, assetRegisterTable);
            if (registerTable == null) {
                throw new Error(
                    T("script.apply_valuation.error.tableNotFound.message", {
                        tableName: assetRegisterTable,
                    })
                );
            }
            ensureRelation(
                document,
                sourceTable,
                registerTable,
                `[${sourceTable.Name}].[${assetIdColumn}] = [${registerTable.Name}].[${assetIdColumn}]`
            );
        }

        // Step 4 — build the ranking page.
        const page = addOrFindPage(document, T("script.apply_valuation.page.title"));
        // A second run (another deck, another focus asset) rebuilds the page
        // rather than appending to it.
        clearPageVisuals(page);
        const isDivestiture = screenMode === SCREEN_MODE_DIVESTITURE;
        // The asset marking the ranking chart writes into, shared with the
        // asset register through the relation above.
        const marking = ensureMarking(document, T("script.apply_valuation.marking.focusAsset"));
        // A second marking, written only by the action mix: the ranking chart is
        // limited by it, so picking an action bar narrows the ranking to that
        // bucket. It has to be distinct from `marking` — a visualization limited
        // by the marking it writes into collapses to the first bar clicked.
        const actionMarking = ensureMarking(
            document,
            T("script.apply_valuation.marking.actionCohort")
        );

        const ranking = page.Visuals.AddNew(BarChart);
        ranking.Data.DataTableReference = sourceTable;
        ranking.Orientation = BarChartOrientation.Horizontal;
        ranking.XAxis.Expression = categoricalAxis(assetIdColumn);
        // Avg, not Sum: the category axis is already the asset, and every
        // valuation column is constant across that asset's monthly rows.
        ranking.YAxis.Expression = isDivestiture
            ? `Avg([${COL_PV10}]) / Sum([${volumeColumn}])`
            : `Avg([${COL_NPV}])`;
        // The cohort is the message, not a legend.
        ranking.ColorAxis.Expression = categoricalAxis(COL_SUGGESTED_ACTION); // lint:keep-default-palette
        ranking.SortedBars = true;
        ranking.Data.MarkingReference = marking;
        ensureFilteringMarking(ranking, actionMarking);
        // ShowAll keeps the whole portfolio on screen until an action bar is
        // picked — which is the state the page lands in.
        ranking.Data.LimitingMarkingsEmptyBehavior = LimitingMarkingsEmptyBehavior.ShowAll;
        applyNumberFormat(ranking.YAxis.Scale.Formatting, isDivestiture ? 2 : 1);
        applyVizContext(
            ranking,
            rankingTitle || T("script.apply_valuation.viz.rankingTitle"),
            rankingDescription || T("script.apply_valuation.viz.rankingDescription")
        );

        // A reference layer rather than a fitting model: with `Category`
        // evaluation it takes the parent's category axis, so the acquisition
        // reference is each asset's own ask rather than one number for the deal.
        const referenceExpression = isDivestiture
            ? referenceLineValue !== 0
                ? String(referenceLineValue)
                : ""
            : askedPriceColumn !== ""
              ? `Avg([${askedPriceColumn}])`
              : "";
        if (referenceExpression !== "") {
            const reference = ranking.Layers.AddNewReferenceLayer();
            reference.Expression = referenceExpression;
            reference.EvaluationModes = isDivestiture
                ? ReferenceValueEvaluationModes.None
                : ReferenceValueEvaluationModes.Category;
            reference.Name = isDivestiture
                ? T("script.apply_valuation.referenceLine.breakeven")
                : T("script.apply_valuation.referenceLine.askedPrice");
            reference.Line.Enabled = true;
            reference.LegendItem.Visible = true;
        }

        const actionMix = page.Visuals.AddNew(BarChart);
        actionMix.Data.DataTableReference = sourceTable;
        actionMix.XAxis.Expression = categoricalAxis(COL_SUGGESTED_ACTION);
        actionMix.YAxis.Expression = `UniqueCount([${assetIdColumn}])`;
        actionMix.ColorAxis.Expression = categoricalAxis(COL_SUGGESTED_ACTION); // lint:keep-default-palette
        actionMix.Data.MarkingReference = actionMarking;
        applyVizContext(
            actionMix,
            actionMixTitle || T("script.apply_valuation.viz.actionMixTitle"),
            actionMixDescription || T("script.apply_valuation.viz.actionMixDescription")
        );

        page.ApplyLayout(TileMode.Horizontally);

        // Step 5 — land the analyst on the focus asset when there is one.
        if (focusAsset) {
            marking.SetSelection(
                `[${assetIdColumn}] = "${focusAsset.replace(/"/g, '\\"')}"`,
                sourceTable
            );
        }

        console.log(
            `apply-valuation: table=${sourceTable.Name} mode=${screenMode} deck=${priceDeck} ` +
                `columns=${expressions.length} focus=${focusAsset || "(none)"}`
        );
        // No happy-path notification: two visualizations were created and their
        // titles and descriptions are the user-facing confirmation.
    } catch (error) {
        notifyError(
            document,
            T("script.apply_valuation.error.title"),
            describeError(error),
            describeErrorDetail(error)
        );
    }
}

RegisterEntryPoint(applyValuation);
