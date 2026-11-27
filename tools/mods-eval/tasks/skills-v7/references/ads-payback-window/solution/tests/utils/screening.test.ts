/**
 * @spec-id tests.utils.screening
 *
 * Unit tests for the A&D screening expression builders and vocabularies.
 *
 * These are the Tier A guard rails: the expression set is the only place the
 * valuation lives, so a silent change to an operator or a branch order is a
 * silent change to the numbers on the deal memo.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

// Must precede every src/utils import: the canonical utilities destructure the
// Spotfire namespace at module scope.
import "../spotfire-stub.ts";

import {
    ACTION_VERIFY_DATA,
    COL_ASSET_ROW_SHARE,
    COL_BREAKEVEN,
    COL_DECK_PRICE,
    COL_NET_CF,
    COL_NPV,
    COL_PAYBACK,
    COL_PV10,
    COL_SUGGESTED_ACTION,
    DEFAULT_DECK_BY_MODE,
    DECK_CORPORATE_LOW,
    DECK_STRIP,
    DISPOSITION_INSUFFICIENT_DATA,
    PAYBACK_NEVER,
    SCREEN_MODE_ACQUISITION,
    SCREEN_MODE_DIVESTITURE,
    VALUATION_COLUMNS,
    buildCohortFilterExpression,
    buildKpiExpressions,
    buildSuggestedActionExpression,
    buildTornadoExpressions,
    buildValuationExpressions,
    selectDispositionFallback,
} from "../../src/utils/screening.ts";
import type {
    DispositionEvidence,
    ResolvedValuationColumns,
    ValuationParameters,
} from "../../src/utils/screening.ts";

const COLS: ResolvedValuationColumns = {
    assetIdColumn: "asset_id",
    monthIndexColumn: "month_index",
    volumeColumn: "volume_boe",
    opexColumn: "opex_usd",
    capexColumn: "capex_usd",
    abandonmentColumn: "abandonment_usd",
    workingInterestColumn: "wi",
    priceStripColumn: "oil_price_strip_usd_bbl",
    priceCorpLowColumn: "oil_price_corp_low_usd_bbl",
    priceCorpHighColumn: "oil_price_corp_high_usd_bbl",
    differentialColumn: "differential_usd_bbl",
    askedPriceColumn: "asked_price_musd",
};

const PARAMS: ValuationParameters = {
    screenMode: SCREEN_MODE_ACQUISITION,
    priceDeck: DECK_CORPORATE_LOW,
    discountRate: 0.1,
    breakevenThreshold: 58.25,
};

describe("buildValuationExpressions", () => {
    it("emits the eight allow-listed columns in dependency order", () => {
        const names = buildValuationExpressions(COLS, PARAMS, "literal").map((e) => e.name);
        assert.deepEqual(names, [
            COL_DECK_PRICE,
            COL_NET_CF,
            COL_ASSET_ROW_SHARE,
            COL_NPV,
            COL_PV10,
            COL_BREAKEVEN,
            COL_PAYBACK,
            COL_SUGGESTED_ACTION,
        ]);
        assert.deepEqual(names, [...VALUATION_COLUMNS]);
    });

    it("renders the steering values as document properties, not as literals", () => {
        const byName = Object.fromEntries(
            buildValuationExpressions(COLS, PARAMS, "documentProperty").map((e) => [
                e.name,
                e.expression,
            ])
        );
        assert.match(byName[COL_NPV], /DocumentProperty\("discountRate"\)/);
        assert.match(byName[COL_DECK_PRICE], /DocumentProperty\("priceDeck"\)/);
        assert.match(byName[COL_SUGGESTED_ACTION], /DocumentProperty\("breakevenThreshold"\)/);
    });

    it("inlines the steering values in the literal rendering", () => {
        const byName = Object.fromEntries(
            buildValuationExpressions(COLS, PARAMS, "literal").map((e) => [e.name, e.expression])
        );
        assert.doesNotMatch(byName[COL_NPV], /DocumentProperty/);
        assert.match(byName[COL_NPV], /1 \+ 0\.1 \/ 12/);
        assert.match(byName[COL_DECK_PRICE], /"Corporate Low"/);
    });

    it("discounts PV10 and breakeven at a fixed 10 percent, not at the corporate rate", () => {
        const byName = Object.fromEntries(
            buildValuationExpressions(
                COLS,
                { ...PARAMS, discountRate: 0.25 },
                "documentProperty"
            ).map((e) => [e.name, e.expression])
        );
        assert.doesNotMatch(byName[COL_PV10], /DocumentProperty\("discountRate"\)/);
        assert.doesNotMatch(byName[COL_BREAKEVEN], /DocumentProperty\("discountRate"\)/);
        assert.match(byName[COL_PV10], /1 \+ 0\.10 \/ 12/);
    });

    it("partitions every windowed column by the resolved asset key", () => {
        for (const name of [COL_NPV, COL_PV10, COL_BREAKEVEN, COL_PAYBACK]) {
            const expr = buildValuationExpressions(COLS, PARAMS, "literal").find(
                (e) => e.name === name
            )!.expression;
            assert.match(expr, /OVER \(\[asset_id\]\)/, `${name} is not partitioned by asset`);
        }
    });

    it("clips payback at the never-repays sentinel", () => {
        const payback = buildValuationExpressions(COLS, PARAMS, "literal").find(
            (e) => e.name === COL_PAYBACK
        )!.expression;
        assert.match(payback, new RegExp(String(PAYBACK_NEVER)));
        assert.match(payback, /AllPrevious\(\[month_index\]\)/);
        // The running total is each asset's own: without the asset in the window it sums the whole portfolio
        // up to that month, and every asset gets the same payback month.
        assert.match(payback, /OVER \(Intersect\(\[asset_id\], AllPrevious\(\[month_index\]\)\)\)/);
    });
});

describe("buildSuggestedActionExpression", () => {
    it("evaluates the data-quality guards before any action branch", () => {
        const expr = buildSuggestedActionExpression(COLS, PARAMS, "literal");
        const lines = expr.split("\n");
        const firstAction = lines.findIndex((l) => /"Bid"/.test(l));
        const lastGuard = lines.map((l) => /"Verify data"/.test(l)).lastIndexOf(true);
        assert.ok(lastGuard < firstAction, "a Verify data guard follows an action branch");
    });

    it("tests cost plausibility rather than payback in the second guard", () => {
        const expr = buildSuggestedActionExpression(COLS, PARAMS, "literal");
        assert.match(expr, /\[Breakeven_USDbbl\] > 3 \* 58\.25/);
        assert.doesNotMatch(expr, /\[Payback_Months\] >= 999/);
    });

    it("uses the acquisition vocabulary in acquisition mode", () => {
        const expr = buildSuggestedActionExpression(COLS, PARAMS, "literal");
        for (const value of [ACTION_VERIFY_DATA, "Bid", "Bid contingent", "Pass"]) {
            assert.match(expr, new RegExp(`"${value}"`));
        }
        assert.doesNotMatch(expr, /"Divest"/);
    });

    it("uses the divestiture vocabulary in divestiture mode", () => {
        const expr = buildSuggestedActionExpression(
            COLS,
            { ...PARAMS, screenMode: SCREEN_MODE_DIVESTITURE },
            "literal"
        );
        for (const value of [ACTION_VERIFY_DATA, "Divest", "Retain", "Optimise capex"]) {
            assert.match(expr, new RegExp(`"${value}"`));
        }
        assert.doesNotMatch(expr, /"Bid"/);
    });

    it("degrades the bid test to positive NPV when no asked price resolved", () => {
        const expr = buildSuggestedActionExpression(
            { ...COLS, askedPriceColumn: "" },
            PARAMS,
            "literal"
        );
        assert.match(expr, /\[NPV_MUSD\] > 0 Then "Bid"/);
        assert.doesNotMatch(expr, /asked_price_musd/);
    });
});

describe("buildTornadoExpressions", () => {
    const shocks = { priceShockPct: 0.1, opexShockPct: 0.1, rateShockPoints: 0.01 };

    it("emits six bars covering price, operating cost and the discount rate", () => {
        const bars = buildTornadoExpressions(COLS, PARAMS, shocks, "literal");
        assert.deepEqual(
            bars.map((b) => b.driverKey),
            ["priceUp", "priceDown", "opexUp", "opexDown", "rateUp", "rateDown"]
        );
    });

    it("measures every bar against one row's worth of the persisted NPV column", () => {
        for (const bar of buildTornadoExpressions(COLS, PARAMS, shocks, "literal")) {
            assert.match(bar.expression, /- Sum\(\[NPV_MUSD\] \* \[Asset_Row_Share\]\)$/);
        }
    });

    it("never nests a windowed count inside an aggregation", () => {
        for (const bar of buildTornadoExpressions(COLS, PARAMS, shocks, "literal")) {
            assert.doesNotMatch(bar.expression, /Count\(\) OVER/);
        }
    });

    it("applies the shock to the intended term only", () => {
        const bars = buildTornadoExpressions(COLS, PARAMS, shocks, "literal");
        const priceUp = bars.find((b) => b.driverKey === "priceUp")!.expression;
        const opexUp = bars.find((b) => b.driverKey === "opexUp")!.expression;
        assert.match(priceUp, /\[Deck_Price_USD\] \* 1\.1/);
        assert.doesNotMatch(priceUp, /\[opex_usd\] \* 1\.1/);
        assert.match(opexUp, /\[opex_usd\] \* 1\.1/);
        assert.doesNotMatch(opexUp, /\[Deck_Price_USD\] \* 1\.1/);
    });
});

describe("buildKpiExpressions", () => {
    it("frames the acquisition tiles around the value gap", () => {
        const keys = buildKpiExpressions(COLS, SCREEN_MODE_ACQUISITION).map((t) => t.tileKey);
        assert.deepEqual(keys, ["portfolioNpv", "valueGap", "bidCount"]);
    });

    it("drops the value gap when no asked price resolved", () => {
        const keys = buildKpiExpressions(
            { ...COLS, askedPriceColumn: "" },
            SCREEN_MODE_ACQUISITION
        ).map((t) => t.tileKey);
        assert.deepEqual(keys, ["portfolioNpv", "bidCount"]);
    });

    it("frames the divestiture tiles around released value", () => {
        const keys = buildKpiExpressions(COLS, SCREEN_MODE_DIVESTITURE).map((t) => t.tileKey);
        assert.deepEqual(keys, ["portfolioNpv", "npvReleased", "divestCount"]);
    });
});

describe("buildCohortFilterExpression", () => {
    it("predicates on the live flag column, never on asset ids", () => {
        const acquisition = buildCohortFilterExpression(SCREEN_MODE_ACQUISITION);
        assert.equal(
            acquisition,
            '[Suggested_Action] = "Bid" OR [Suggested_Action] = "Bid contingent"'
        );
        assert.equal(
            buildCohortFilterExpression(SCREEN_MODE_DIVESTITURE),
            '[Suggested_Action] = "Divest"'
        );
    });
});

describe("selectDispositionFallback", () => {
    const base: DispositionEvidence = {
        screenMode: SCREEN_MODE_ACQUISITION,
        cohortCount: 11,
        assetCount: 42,
        verifyDataCount: 4,
        dealNpvMusd: 412,
        dealAskedPriceMusd: 400,
        priceDownImpactMusd: -31,
        hasAbandonmentLiability: false,
    };

    it("returns the escape hatch below the cohort floor", () => {
        assert.equal(
            selectDispositionFallback({ ...base, cohortCount: 2 }),
            DISPOSITION_INSUFFICIENT_DATA
        );
    });

    it("returns the escape hatch when too much data needs verifying", () => {
        assert.equal(
            selectDispositionFallback({ ...base, verifyDataCount: 20 }),
            DISPOSITION_INSUFFICIENT_DATA
        );
    });

    it("bids clean when the bid survives a price drop", () => {
        assert.equal(selectDispositionFallback(base), "bidAtPrice");
    });

    it("bids contingent when a price drop flips the deal negative", () => {
        assert.equal(
            selectDispositionFallback({ ...base, priceDownImpactMusd: -500 }),
            "bidContingentCapex"
        );
    });

    it("passes when the ask exceeds the deal's value", () => {
        assert.equal(
            selectDispositionFallback({ ...base, dealAskedPriceMusd: 900 }),
            "passBreakeven"
        );
    });

    it("makes the divestiture contingent on the abandonment liability", () => {
        assert.equal(
            selectDispositionFallback({
                ...base,
                screenMode: SCREEN_MODE_DIVESTITURE,
                hasAbandonmentLiability: true,
            }),
            "divestContingentAbandonment"
        );
    });
});

describe("mode defaults", () => {
    it("bids against the conservative deck and sells against the market deck", () => {
        assert.equal(DEFAULT_DECK_BY_MODE[SCREEN_MODE_ACQUISITION], DECK_CORPORATE_LOW);
        assert.equal(DEFAULT_DECK_BY_MODE[SCREEN_MODE_DIVESTITURE], DECK_STRIP);
    });
});
