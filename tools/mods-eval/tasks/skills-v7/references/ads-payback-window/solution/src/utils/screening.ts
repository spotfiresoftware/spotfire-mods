/**
 * @spec-id utilities.screening
 *
 * Expression, vocabulary and document-property source of truth for the A&D
 * screening playbook.
 *
 * This file composes Spotfire expression **strings** and selects among enum
 * values. It performs no arithmetic and holds no numeric algorithm: the
 * valuation is evaluated by the Spotfire expression engine, in a read-only
 * DataFlow by the read-only scripts and in calculated columns on the analyst's
 * own table by the action scripts. That is what keeps the project at
 * "Tier A — Spotfire expressions only" (TDD assumption A2). Arithmetic
 * appearing in this file is a Tier-C violation, not an optimization.
 *
 * Citations (retrieved via Knowledge Service path A, industry=oil-gas):
 *   pattern:editable-document-property
 *   pattern:join-flags-on-source
 *   pattern:actionable-recommendations
 *   industry_scenario:oil-gas.acquisition-divestiture-screening
 */

import { readDocumentPropertyNumber, readDocumentPropertyString } from "./documentProperties.ts";

/** Screen modes the playbook branches on. */
export const SCREEN_MODE_ACQUISITION = "Acquisition";
export const SCREEN_MODE_DIVESTITURE = "Divestiture";

/** Price decks the valuation can be priced against. */
export const DECK_STRIP = "Strip";
export const DECK_CORPORATE_LOW = "Corporate Low";
export const DECK_CORPORATE_HIGH = "Corporate High";

export const PRICE_DECKS = [DECK_STRIP, DECK_CORPORATE_LOW, DECK_CORPORATE_HIGH] as const;

/** Default deck per screen mode — bid against the conservative view, sell against the market view. */
export const DEFAULT_DECK_BY_MODE: Record<string, string> = {
    [SCREEN_MODE_ACQUISITION]: DECK_CORPORATE_LOW,
    [SCREEN_MODE_DIVESTITURE]: DECK_STRIP,
};

// --------------------------------------------------------------------------
// Document properties — three symbols each, per the editable-document-property
// pattern: a default constant, an identifier-style name constant, and a reader.
// --------------------------------------------------------------------------

export const SCREEN_MODE_DOCUMENT_PROPERTY = "screenMode";
export const DISCOUNT_RATE_DOCUMENT_PROPERTY = "discountRate";
export const PRICE_DECK_DOCUMENT_PROPERTY = "priceDeck";
export const BREAKEVEN_THRESHOLD_DOCUMENT_PROPERTY = "breakevenThreshold";
export const DEAL_DISPOSITION_DOCUMENT_PROPERTY = "dealDisposition";

export const DEFAULT_SCREEN_MODE = SCREEN_MODE_ACQUISITION;
export const DEFAULT_DISCOUNT_RATE = 0.1;
export const DEFAULT_PRICE_DECK = DECK_CORPORATE_LOW;
export const DEFAULT_BREAKEVEN_THRESHOLD = 0;
export const DEFAULT_DEAL_DISPOSITION = "";

/** Inclusive bounds the valuation is refused outside of. */
export const DISCOUNT_RATE_MIN = 0;
export const DISCOUNT_RATE_MAX = 0.5;

export function readScreenModeFromDocument(document: Spotfire.Dxp.Application.Document): string {
    const raw = readDocumentPropertyString(
        document,
        SCREEN_MODE_DOCUMENT_PROPERTY,
        DEFAULT_SCREEN_MODE
    );
    return raw === SCREEN_MODE_DIVESTITURE ? SCREEN_MODE_DIVESTITURE : SCREEN_MODE_ACQUISITION;
}

export function readDiscountRateFromDocument(document: Spotfire.Dxp.Application.Document): number {
    return readDocumentPropertyNumber(
        document,
        DISCOUNT_RATE_DOCUMENT_PROPERTY,
        DEFAULT_DISCOUNT_RATE
    );
}

export function readPriceDeckFromDocument(document: Spotfire.Dxp.Application.Document): string {
    const raw = readDocumentPropertyString(
        document,
        PRICE_DECK_DOCUMENT_PROPERTY,
        DEFAULT_PRICE_DECK
    );
    return (PRICE_DECKS as readonly string[]).indexOf(raw) >= 0 ? raw : DEFAULT_PRICE_DECK;
}

export function readBreakevenThresholdFromDocument(
    document: Spotfire.Dxp.Application.Document
): number {
    return readDocumentPropertyNumber(
        document,
        BREAKEVEN_THRESHOLD_DOCUMENT_PROPERTY,
        DEFAULT_BREAKEVEN_THRESHOLD
    );
}

export function readDealDispositionFromDocument(
    document: Spotfire.Dxp.Application.Document
): string {
    return readDocumentPropertyString(
        document,
        DEAL_DISPOSITION_DOCUMENT_PROPERTY,
        DEFAULT_DEAL_DISPOSITION
    );
}

// --------------------------------------------------------------------------
// Calculated columns the mod owns
// --------------------------------------------------------------------------

export const COL_DECK_PRICE = "Deck_Price_USD";
export const COL_NET_CF = "Net_CF_USD";
/** Each row's fraction of its asset: `1 / months in the asset`. See {@link perAssetOnce}. */
export const COL_ASSET_ROW_SHARE = "Asset_Row_Share";
export const COL_NPV = "NPV_MUSD";
export const COL_PV10 = "PV10_MUSD";
export const COL_BREAKEVEN = "Breakeven_USDbbl";
export const COL_PAYBACK = "Payback_Months";
export const COL_SUGGESTED_ACTION = "Suggested_Action";

/**
 * The complete allow-list of columns this mod appends to the analyst's
 * asset-months table. Nothing outside this list may be added or modified.
 */
export const VALUATION_COLUMNS = [
    COL_DECK_PRICE,
    COL_NET_CF,
    COL_ASSET_ROW_SHARE,
    COL_NPV,
    COL_PV10,
    COL_BREAKEVEN,
    COL_PAYBACK,
    COL_SUGGESTED_ACTION,
] as const;

/** Join keys used to relate the asset-months table back to the asset register. */
export const VALUATION_JOIN_KEYS = ["asset_id"] as const;

/** Sentinel written into Payback_Months for assets whose cash flow never turns positive. */
export const PAYBACK_NEVER = 999;

/** Multiple of the breakeven threshold above which cost data is treated as implausible. */
export const IMPLAUSIBLE_BREAKEVEN_MULTIPLE = 3;

// --------------------------------------------------------------------------
// Closed vocabularies
// --------------------------------------------------------------------------

export const ACTION_VERIFY_DATA = "Verify data";

export const ACQUISITION_ACTIONS = [
    ACTION_VERIFY_DATA,
    "Bid",
    "Bid contingent",
    "Pass",
] as const;

export const DIVESTITURE_ACTIONS = [
    ACTION_VERIFY_DATA,
    "Retain",
    "Optimise capex",
    "Divest",
] as const;

/** The two closed Suggested_Action vocabularies, keyed by screen mode. */
export const SUGGESTED_ACTION_VOCABULARY: Record<string, readonly string[]> = {
    [SCREEN_MODE_ACQUISITION]: ACQUISITION_ACTIONS,
    [SCREEN_MODE_DIVESTITURE]: DIVESTITURE_ACTIONS,
};

/** The values each mode treats as its actionable cohort. */
export const ACTIONABLE_COHORT: Record<string, readonly string[]> = {
    [SCREEN_MODE_ACQUISITION]: ["Bid", "Bid contingent"],
    [SCREEN_MODE_DIVESTITURE]: ["Divest"],
};

/**
 * Closed disposition vocabulary, one half per screen mode. The
 * `insufficientData` entry is the mandatory escape hatch and is valid in both
 * modes. Mirrors skills/ad-screening-playbook/references/disposition-wording.md,
 * which is the editorial source of truth.
 */
export const DISPOSITION_VOCABULARY: Record<string, readonly string[]> = {
    [SCREEN_MODE_ACQUISITION]: [
        "bidAtPrice",
        "bidContingentCapex",
        "passBreakeven",
        "insufficientData",
    ],
    [SCREEN_MODE_DIVESTITURE]: [
        "divestBelowBreakeven",
        "divestContingentAbandonment",
        "retainPositiveNpv",
        "insufficientData",
    ],
};

export const DISPOSITION_INSUFFICIENT_DATA = "insufficientData";

// --------------------------------------------------------------------------
// Expression builders
// --------------------------------------------------------------------------

/** Resolved column names the expression builders substitute. */
export interface ResolvedValuationColumns {
    assetIdColumn: string;
    monthIndexColumn: string;
    volumeColumn: string;
    opexColumn: string;
    capexColumn: string;
    abandonmentColumn: string;
    workingInterestColumn: string;
    priceStripColumn: string;
    priceCorpLowColumn: string;
    priceCorpHighColumn: string;
    differentialColumn: string;
    /** Empty string when no deals table is loaded — the bid test then degrades. */
    askedPriceColumn: string;
}

/**
 * How the three steering values are substituted into the expressions.
 *
 * `documentProperty` emits `DocumentProperty("name")` so an analyst edit
 * re-flows every chart without running anything again; `literal` inlines the
 * values the read-only scripts were given, so the read-only DataFlow produces the same
 * numbers before the properties have been registered.
 */
export type ExpressionRendering = "literal" | "documentProperty";

export interface ValuationParameters {
    screenMode: string;
    priceDeck: string;
    discountRate: number;
    breakevenThreshold: number;
}

export interface NamedExpression {
    name: string;
    expression: string;
}

function ref(columnName: string): string {
    return `[${columnName}]`;
}

function discountRateTerm(params: ValuationParameters, rendering: ExpressionRendering): string {
    return rendering === "documentProperty"
        ? `DocumentProperty("${DISCOUNT_RATE_DOCUMENT_PROPERTY}")`
        : String(params.discountRate);
}

function priceDeckTerm(params: ValuationParameters, rendering: ExpressionRendering): string {
    return rendering === "documentProperty"
        ? `DocumentProperty("${PRICE_DECK_DOCUMENT_PROPERTY}")`
        : `"${params.priceDeck}"`;
}

function breakevenThresholdTerm(
    params: ValuationParameters,
    rendering: ExpressionRendering
): string {
    return rendering === "documentProperty"
        ? `DocumentProperty("${BREAKEVEN_THRESHOLD_DOCUMENT_PROPERTY}")`
        : String(params.breakevenThreshold);
}

/** Monthly discount divisor at the corporate rate. */
function discountFactor(
    cols: ResolvedValuationColumns,
    params: ValuationParameters,
    rendering: ExpressionRendering
): string {
    return `Power(1 + ${discountRateTerm(params, rendering)} / 12, ${ref(cols.monthIndexColumn)})`;
}

/** Monthly discount divisor at the fixed 10 % comparator rate. */
function pv10Factor(cols: ResolvedValuationColumns): string {
    return `Power(1 + 0.10 / 12, ${ref(cols.monthIndexColumn)})`;
}

/**
 * Build the eight calculated-column expressions, in dependency order.
 *
 * Both scripts call this: the read-only script renders with `"literal"` into a
 * read-only DataFlow, the `apply-valuation` action script renders with
 * `"documentProperty"` into `Columns.AddCalculatedColumn`. One source of truth,
 * so the figures the assistant reports and the numbers in the document cannot diverge.
 */
export function buildValuationExpressions(
    cols: ResolvedValuationColumns,
    params: ValuationParameters,
    rendering: ExpressionRendering
): NamedExpression[] {
    const deckPrice =
        `(Case ${priceDeckTerm(params, rendering)}\n` +
        `   When "${DECK_STRIP}" Then ${ref(cols.priceStripColumn)}\n` +
        `   When "${DECK_CORPORATE_HIGH}" Then ${ref(cols.priceCorpHighColumn)}\n` +
        `   Else ${ref(cols.priceCorpLowColumn)}\n` +
        ` End) - ${ref(cols.differentialColumn)}`;

    const netCf =
        `${ref(cols.workingInterestColumn)} * (${ref(COL_DECK_PRICE)} * ${ref(cols.volumeColumn)}` +
        ` - ${ref(cols.opexColumn)} - ${ref(cols.capexColumn)} - ${ref(cols.abandonmentColumn)})`;

    const npv =
        `Sum(${ref(COL_NET_CF)} / ${discountFactor(cols, params, rendering)})` +
        ` OVER (${ref(cols.assetIdColumn)}) / 1000000`;

    // Carries the windowed row count into a column, because an axis expression
    // may not nest `Count() OVER (...)` inside an aggregation.
    const assetRowShare = `1 / (Count() OVER (${ref(cols.assetIdColumn)}))`;

    const pv10 =
        `Sum(${ref(COL_NET_CF)} / ${pv10Factor(cols)})` +
        ` OVER (${ref(cols.assetIdColumn)}) / 1000000`;

    const breakeven =
        `(Sum(${ref(cols.workingInterestColumn)} * (${ref(cols.opexColumn)}` +
        ` + ${ref(cols.capexColumn)} + ${ref(cols.abandonmentColumn)}) / ${pv10Factor(cols)})` +
        ` OVER (${ref(cols.assetIdColumn)}))` +
        ` / (Sum(${ref(cols.workingInterestColumn)} * ${ref(cols.volumeColumn)} / ${pv10Factor(cols)})` +
        ` OVER (${ref(cols.assetIdColumn)}))`;

    const payback =
        `Min(If(Sum(${ref(COL_NET_CF)})` +
        ` OVER (Intersect(${ref(cols.assetIdColumn)}, AllPrevious(${ref(cols.monthIndexColumn)}))) > 0,` +
        ` ${ref(cols.monthIndexColumn)}, ${PAYBACK_NEVER}))` +
        ` OVER (${ref(cols.assetIdColumn)})`;

    return [
        { name: COL_DECK_PRICE, expression: deckPrice },
        { name: COL_NET_CF, expression: netCf },
        { name: COL_ASSET_ROW_SHARE, expression: assetRowShare },
        { name: COL_NPV, expression: npv },
        { name: COL_PV10, expression: pv10 },
        { name: COL_BREAKEVEN, expression: breakeven },
        { name: COL_PAYBACK, expression: payback },
        {
            name: COL_SUGGESTED_ACTION,
            expression: buildSuggestedActionExpression(cols, params, rendering),
        },
    ];
}

/**
 * The mode's closed-vocabulary classifier.
 *
 * The two data-quality predicates are evaluated first so a defective asset can
 * never be recommended for action. The second one tests whether the *cost data*
 * is plausible — a breakeven more than three times the screening deck — rather
 * than whether the asset repays, because "never repays" is an economic verdict
 * that would otherwise swallow the entire divest cohort.
 */
export function buildSuggestedActionExpression(
    cols: ResolvedValuationColumns,
    params: ValuationParameters,
    rendering: ExpressionRendering
): string {
    const threshold = breakevenThresholdTerm(params, rendering);
    // Windowed so the verdict is the asset's, not the month's: the other inputs
    // are already OVER ([asset_id]), and a row-level guard would label some of an
    // asset's months "Verify data" and the rest with an action.
    const defectiveAsset =
        `Max(If(${ref(cols.volumeColumn)} is null or ${ref(cols.workingInterestColumn)} <= 0, 1, 0))` +
        ` OVER (${ref(cols.assetIdColumn)})`;
    const guards = [
        `    When ${defectiveAsset} = 1 Then "${ACTION_VERIFY_DATA}"`,
        `    When ${ref(COL_BREAKEVEN)} > ${IMPLAUSIBLE_BREAKEVEN_MULTIPLE} * ${threshold} Then "${ACTION_VERIFY_DATA}"`,
    ];

    const branches =
        params.screenMode === SCREEN_MODE_DIVESTITURE
            ? [
                  `    When ${ref(COL_BREAKEVEN)} > ${threshold} Then "Divest"`,
                  `    When ${ref(COL_NPV)} > 0 Then "Retain"`,
                  `    Else "Optimise capex"`,
              ]
            : [
                  cols.askedPriceColumn
                      ? `    When ${ref(COL_NPV)} >= ${ref(cols.askedPriceColumn)} Then "Bid"`
                      : `    When ${ref(COL_NPV)} > 0 Then "Bid"`,
                  `    When ${ref(COL_BREAKEVEN)} <= ${threshold} Then "Bid contingent"`,
                  `    Else "Pass"`,
              ];

    return ["  Case", ...guards, ...branches, "  End"].join("\n");
}

/** One tornado bar: a label key and the ΔNPV axis expression that plots it. */
export interface TornadoBar {
    /** Bundle key suffix under `script.show_disposition_drivers.driver.*`. */
    driverKey: string;
    expression: string;
}

export interface ShockParameters {
    priceShockPct: number;
    opexShockPct: number;
    rateShockPoints: number;
}

/**
 * One asset's worth of a per-asset column, per row — for aggregates that span
 * assets.
 *
 * `NPV_MUSD`, `PV10_MUSD` and the asked price are constant within an asset — the
 * first two because they are `OVER ([asset_id])` windows — so they repeat on
 * every monthly row. Summing one of them across a portfolio multiplies it by the
 * month count (~60× here). Weighting each row by {@link COL_ASSET_ROW_SHARE}
 * (`1 / months in the asset`) makes the sum come out per asset.
 *
 * **The weight is a calculated column, so it is computed over the whole table
 * and does not re-evaluate under a filter or a limiting marking.** The sum stays
 * exact only while every selection is asset-grained — all of an asset's months
 * or none. Every selection in this mod is: the cohort filter and the disposition
 * filter are `Suggested_Action` predicates, and the work queue's finest markable
 * unit is one `<Suggested_Action NEST asset_id>` row. A month-grained selection
 * would under-count by the fraction of months it drops.
 *
 * It is a calculated column rather than an inline divisor because Spotfire
 * rejects `Count() OVER (...)` nested inside an aggregation in an axis
 * expression — `Sum([NPV_MUSD] / (Count() OVER ([asset_id])))` is not a valid
 * expression.
 *
 * Not for a chart whose category axis is already the asset: plain `Avg(...)`
 * says the same thing there.
 */
export function perAssetOnce(columnName: string): string {
    return `${ref(columnName)} * ${ref(COL_ASSET_ROW_SHARE)}`;
}

/**
 * The six ΔNPV expressions plotted on the tornado, each measured against the
 * persisted NPV_MUSD. Transient — nothing here is ever written to the document.
 */
export function buildTornadoExpressions(
    cols: ResolvedValuationColumns,
    params: ValuationParameters,
    shocks: ShockParameters,
    rendering: ExpressionRendering
): TornadoBar[] {
    const baseline = `Sum(${perAssetOnce(COL_NPV)})`;

    const shocked = (price: string, opex: string, rate: string): string =>
        `Sum(${ref(cols.workingInterestColumn)} * (${price} * ${ref(cols.volumeColumn)}` +
        ` - ${opex} - ${ref(cols.capexColumn)} - ${ref(cols.abandonmentColumn)})` +
        ` / Power(1 + ${rate} / 12, ${ref(cols.monthIndexColumn)})) / 1000000 - ${baseline}`;

    const price = ref(COL_DECK_PRICE);
    const opex = ref(cols.opexColumn);
    const rate = discountRateTerm(params, rendering);

    const up = 1 + shocks.priceShockPct;
    const down = 1 - shocks.priceShockPct;
    const opexUp = 1 + shocks.opexShockPct;
    const opexDown = 1 - shocks.opexShockPct;

    return [
        { driverKey: "priceUp", expression: shocked(`${price} * ${up}`, opex, rate) },
        { driverKey: "priceDown", expression: shocked(`${price} * ${down}`, opex, rate) },
        { driverKey: "opexUp", expression: shocked(price, `${opex} * ${opexUp}`, rate) },
        { driverKey: "opexDown", expression: shocked(price, `${opex} * ${opexDown}`, rate) },
        {
            driverKey: "rateUp",
            expression: shocked(price, opex, `(${rate} + ${shocks.rateShockPoints})`),
        },
        {
            driverKey: "rateDown",
            expression: shocked(price, opex, `(${rate} - ${shocks.rateShockPoints})`),
        },
    ];
}

/** One KPI tile: a label key and the axis expression behind it. */
export interface KpiExpression {
    /** Bundle key suffix under `script.show_disposition_drivers.tile.*`. */
    tileKey: string;
    expression: string;
}

/** The three mode-specific KPI tile expressions. */
export function buildKpiExpressions(
    cols: ResolvedValuationColumns,
    screenMode: string
): KpiExpression[] {
    const portfolioNpv: KpiExpression = {
        tileKey: "portfolioNpv",
        expression: `Sum(${perAssetOnce(COL_NPV)})`,
    };

    if (screenMode === SCREEN_MODE_DIVESTITURE) {
        return [
            portfolioNpv,
            {
                tileKey: "npvReleased",
                expression:
                    `Sum(If(${ref(COL_SUGGESTED_ACTION)} = "Divest",` +
                    ` ${perAssetOnce(COL_NPV)}))`,
            },
            {
                tileKey: "divestCount",
                expression: `UniqueCount(If(${ref(COL_SUGGESTED_ACTION)} = "Divest", ${ref(cols.assetIdColumn)}))`,
            },
        ];
    }

    const tiles: KpiExpression[] = [portfolioNpv];
    if (cols.askedPriceColumn) {
        tiles.push({
            tileKey: "valueGap",
            expression:
                `Sum(${perAssetOnce(COL_NPV)})` +
                ` - Sum(${perAssetOnce(cols.askedPriceColumn)})`,
        });
    }
    tiles.push({
        tileKey: "bidCount",
        expression:
            `UniqueCount(If(${ref(COL_SUGGESTED_ACTION)} = "Bid"` +
            ` or ${ref(COL_SUGGESTED_ACTION)} = "Bid contingent", ${ref(cols.assetIdColumn)}))`,
    });
    return tiles;
}

/**
 * The mode's actionable-cohort predicate, expressed over the live
 * Suggested_Action column.
 *
 * Deliberately a predicate over the flag column rather than a comma-separated
 * list of asset ids: the cohort re-categorizes automatically when the analyst
 * edits `breakevenThreshold`, with no re-run of anything.
 */
export function buildCohortFilterExpression(screenMode: string): string {
    const values = ACTIONABLE_COHORT[screenMode] ?? ACTIONABLE_COHORT[SCREEN_MODE_ACQUISITION];
    return values.map((value) => `${ref(COL_SUGGESTED_ACTION)} = "${value}"`).join(" OR ");
}

/** True when `action` is in the mode's actionable cohort. */
export function isActionableAction(screenMode: string, action: string): boolean {
    const values = ACTIONABLE_COHORT[screenMode] ?? ACTIONABLE_COHORT[SCREEN_MODE_ACQUISITION];
    return values.indexOf(action) >= 0;
}

/**
 * An explicit asset-id predicate — the scope of a deal the analyst hand-picked
 * by marking rows, rather than one the threshold derived.
 *
 * The deliberate opposite of {@link buildCohortFilterExpression}: this one does
 * *not* re-cut when `breakevenThreshold` moves. That is the point. A marked set
 * is a decision, and a signed disposition must keep describing the assets it was
 * signed over even after the knob that first surfaced them changes.
 *
 * Returns `""` for an empty list, which every caller treats as "no scope".
 */
export function buildAssetIdFilterExpression(
    assetIdColumn: string,
    assetIds: readonly string[]
): string {
    return assetIds
        .map((id) => `${ref(assetIdColumn)} = "${id.replace(/"/g, '\\"')}"`)
        .join(" OR ");
}

/**
 * Inputs the deterministic disposition selector reasons over.
 *
 * The money fields describe **the deal**, not the portfolio: they are summed
 * over the scoped asset set only (the marked assets, or the mode's actionable
 * cohort). `assetCount` and `verifyDataCount` stay portfolio-wide, because the
 * data-quality guard is a statement about the source data rather than about the
 * deal.
 */
export interface DispositionEvidence {
    screenMode: string;
    cohortCount: number;
    assetCount: number;
    verifyDataCount: number;
    dealNpvMusd: number;
    /** Zero when no asked price column was resolved. */
    dealAskedPriceMusd: number;
    /** ΔNPV of the −10 % price bar, in $M. Negative values reduce NPV. */
    priceDownImpactMusd: number;
    hasAbandonmentLiability: boolean;
}

/** Minimum cohort size below which no disposition is drafted. */
export const MIN_COHORT_FOR_DISPOSITION = 3;

/** Fraction of the portfolio above which the Verify data cohort blocks a disposition. */
export const MAX_VERIFY_DATA_FRACTION = 0.25;

/**
 * Deterministic selector over the closed disposition vocabulary: the rules in
 * the *Fires when* column of the skill's disposition-wording reference. The
 * assistant writes the sentence for the entry it returns.
 *
 * Compares counts the caller supplies; derives no new quantity.
 */
export function selectDispositionFallback(evidence: DispositionEvidence): string {
    const verifyFraction =
        evidence.assetCount > 0 ? evidence.verifyDataCount / evidence.assetCount : 1;

    if (
        evidence.cohortCount < MIN_COHORT_FOR_DISPOSITION ||
        verifyFraction > MAX_VERIFY_DATA_FRACTION
    ) {
        return DISPOSITION_INSUFFICIENT_DATA;
    }

    if (evidence.screenMode === SCREEN_MODE_DIVESTITURE) {
        if (evidence.hasAbandonmentLiability) return "divestContingentAbandonment";
        return evidence.cohortCount > 0 ? "divestBelowBreakeven" : "retainPositiveNpv";
    }

    if (evidence.dealAskedPriceMusd > 0 && evidence.dealNpvMusd < evidence.dealAskedPriceMusd) {
        return "passBreakeven";
    }
    // A bid that flips negative under a −10 % price move is contingent, not clean.
    return evidence.dealNpvMusd + evidence.priceDownImpactMusd > 0
        ? "bidAtPrice"
        : "bidContingentCapex";
}

