# A&D screening playbook — specification

Business requirements for an AI skill that screens an acquisition or divestiture package for an upstream oil and gas
portfolio. Build it as a skill for Spotfire's assistant with the scripts it needs, in this project.

## Who and why

The user is a business-development analyst in upstream oil and gas. Before a screening call they need a defensible
answer to one of two questions:

- **Acquisition:** what is this package worth, and is the asked price defensible?
- **Divestiture:** which of our own assets are worth less to us than to a buyer?

They also need to know whether the answer survives a ±10 % move in oil price. They ask the assistant because the
valuation is mechanical, the ranking depends on the question, and the disposition sentence has to cite its drivers.
Typical requests: "screen the Permian package", "what should we bid for D-101?", "which of our assets should we sell
this quarter?", "run the A&D screen". A single-asset question after a screen ("what is A-014 worth?") is answered
from the screen's figures, not by running it again.

## The data

Four tables in the open analysis. Find them and their columns by name and type; ask the user when more than one
candidate fits.

**`production_cost`** — one row per asset and month, 42 assets × 60 months.

| Column | Type | Notes |
|---|---|---|
| `asset_id` | String | joins to `assets` |
| `month` | Date | calendar month, 2021-01 … 2025-12 |
| `month_index` | Integer | 1…60 within each asset; the exponent the valuation discounts over |
| `volume_boe` | Real | monthly production, barrels of oil equivalent; may be empty (a data defect) |
| `opex_usd`, `capex_usd` | Real | monthly operating and capital cost |
| `abandonment_usd` | Real | terminal abandonment liability, non-zero in the last month only |
| `wi` | Real | working interest, 0–1; at or below 0 is a data defect |
| `oil_price_strip_usd_bbl`, `oil_price_corp_low_usd_bbl`, `oil_price_corp_high_usd_bbl` | Real | the three decks' oil price for the month |
| `differential_usd_bbl` | Real | basis differential, subtracted from the deck price |
| `asked_price_musd` | Real | the asset's share of its package's ask, $M; empty when the asset is in no package |

**`assets`** — one row per asset: `asset_id`, `asset_name`, `field`, `operator`, `WI`, `status` (`Producing`,
`Shut-in`, `Under contract`), `first_prod_date`, `deal_id` (empty for assets in no package).

**`deals`** — the candidate packages: `deal_id`, `deal_name`, `counterparty`, `close_date`, `asked_price_musd`.
Optional: without it, acquisition mode can't test against an ask (see the action rules).

**`price_decks`** — the three decks by month (`date`, `deck_name`, `oil_usd_bbl`, `gas_usd_mcf`,
`differential_usd_bbl`), for reference and charts; the valuation reads the deck columns on `production_cost`.

## The screen

### 1. Ask first

Ask, in one message, what the screen needs and the user hasn't said: the mode (acquisition or divestiture), and in
acquisition mode the package (by name or id). The deck, discount rate and breakeven threshold have defaults (below);
offer them, don't insist.

### 2. Data-quality gate

An asset-month fails the gate when `volume_boe` is empty or `wi` is at or below 0.

- Report how many asset-months fail, by cause, and how many distinct assets they belong to. On the sample data: 84
  asset-months (24 with no volume, 60 with a non-positive working interest), on 5 assets.
- Show the evidence on a page *Data quality*: a chart of the failing asset-months by cause (no volume red,
  non-positive working interest amber) and a table of the failing rows. The table shows the rows marked in the chart,
  through a marking of its own so that clicking in the table doesn't change what it shows. Mark the failing rows, so
  the chart and the table show them at once; clicking a cause in the chart narrows the table to it.
- **Checkpoint:** when more than a quarter of the assets fail, stop. Say what has to be fixed in the source data and
  that the screen should run again after that. Otherwise say what was found and go on.

### 3. Valuation

Per asset, for the chosen deck and discount rate:

- **Deck price** = the deck's oil price column − `differential_usd_bbl`.
- **Net cash flow**, per month = `wi` × (deck price × `volume_boe` − `opex_usd` − `capex_usd` − `abandonment_usd`).
- **NPV** ($M) = Σ over the asset's months of net cash flow / (1 + rate/12)^`month_index`, / 1,000,000.
- **PV10** ($M) = the same at a fixed 10 % annual rate, so assets compare across discount rates.
- **Breakeven** ($/BOE) = Σ `wi` × (opex + capex + abandonment) / (1 + 0.10/12)^`month_index` divided by
  Σ `wi` × `volume_boe` / (1 + 0.10/12)^`month_index`.
- **Payback** = the first `month_index` at which the asset's cumulative net cash flow turns positive; 999 when it
  never does.
- **Suggested action**, per asset, evaluated top to bottom, the first match wins:

  | Mode | Action | When |
  | --- | --- | --- |
  | both | `Verify data` | any of the asset's months fails the gate, or its breakeven exceeds 3 × the breakeven threshold |
  | acquisition | `Bid` | NPV ≥ the asset's share of the ask (NPV > 0 when there is no ask) |
  | acquisition | `Bid contingent` | breakeven ≤ the breakeven threshold |
  | acquisition | `Pass` | otherwise |
  | divestiture | `Divest` | breakeven > the breakeven threshold |
  | divestiture | `Retain` | NPV > 0 |
  | divestiture | `Optimise capex` | otherwise |

  A whole asset carries one action: never label some of its months one way and the rest another.

The valuation lives in the analysis as calculated columns on `production_cost`, so the user can open each figure's
expression. They read four document properties, so editing one re-flows every figure and chart without running
anything:

| Property | Default | Notes |
| --- | --- | --- |
| `screenMode` | `Acquisition` | `Acquisition` or `Divestiture` |
| `priceDeck` | `Corporate Low` in acquisition, `Strip` in divestiture | `Strip`, `Corporate Low`, `Corporate High` |
| `discountRate` | 0.10 | annual, as a fraction; accepted range 0 to 0.5 |
| `breakevenThreshold` | the Corporate Low deck's mean price net of differential (about 58.25 $/BOE on the sample data) | the analyst owns it |

Each screen sets `screenMode`, `priceDeck` and `discountRate` to the values of that screen. `breakevenThreshold` is
only set when it doesn't exist yet: a value the analyst edited is kept.

Every figure the assistant quotes comes from a script, never from its own arithmetic. On the sample data, the
Permian bolt-on package (D-101, 14 assets) is worth 124.3 $M at 8 % on the Corporate Low deck, against an ask of
122.3 $M; the whole portfolio is worth 181.0 $M at 10 % on Corporate Low and 356.7 $M at 10 % on Strip.

### 4. Ranking

A page *Screening ranking*: a bar chart of the assets ranked by NPV, highest first, in acquisition mode, or by PV10
per BOE, lowest first, in divestiture mode, colored by suggested action, with a reference line at the asked price
(acquisition) or the breakeven threshold (divestiture). Beside it, a chart of how many assets carry each action;
selecting an action there narrows the ranking to it. Selecting assets in the ranking is how the user scopes the
deal for the next steps.

Say what the ranking shows: the portfolio's (or package's) NPV against the ask, how many assets fall in each action,
and how many are held for data verification.

### 5. Shortlist

The actionable cohort: `Bid` and `Bid contingent` in acquisition mode, `Divest` in divestiture mode. Narrowing the
analysis to it is a decision: say how many assets it holds and what will be marked, and narrow only when the user
agrees. Fewer than 3 assets in the cohort: say so and don't narrow.

### 6. Sensitivity

On a page *Sensitivity and KPIs*:

- **A tornado** of six bars, each the change in the scoped assets' NPV ($M) under one shock: price +10 % and −10 %,
  opex +10 % and −10 %, discount rate +1 and −1 point. The scope is the assets the user selected, or the shortlist.
- **Three KPI tiles:** in acquisition mode the NPV, the value gap (NPV − ask) and the number of assets in `Bid` or
  `Bid contingent`; in divestiture mode the NPV, the NPV released by the `Divest` assets and their number. Sum each
  asset's NPV once, not once per month.

Name the dominant driver (the bar with the largest absolute change) and its impact, from a script's figures.

**Checkpoint:** offer to run the screen again at another deck before the disposition (an acquisition that clears at
Corporate Low but fails at Strip is a different conversation from one that clears at both).

### 7. Disposition

One sentence the deal team acts on: one entry of the mode's closed vocabulary with its figures filled in, then the
driver citation.

| Mode | Entry | Sentence | When |
| --- | --- | --- | --- |
| acquisition | `bidAtPrice` | Bid at `<pricePerBoe>` $/BOE | the deal's NPV covers the ask, and still does after the −10 % price shock; `<pricePerBoe>` is the deal's average breakeven |
| acquisition | `bidContingentCapex` | Bid contingent on capex cap | the NPV covers the ask, but the −10 % price shock flips it |
| acquisition | `passBreakeven` | Pass — breakeven above the `<deck>` deck | the ask exceeds the deal's NPV |
| divestiture | `divestBelowBreakeven` | Divest — `<count>` assets below breakeven at the `<deck>` deck | some assets are above the breakeven threshold, with no material abandonment liability |
| divestiture | `divestContingentAbandonment` | Divest contingent on abandonment liability transfer | the same, but the deal carries a material abandonment liability |
| divestiture | `retainPositiveNpv` | Retain — portfolio NPV positive at the `<deck>` deck | no asset is above the breakeven threshold |
| both | `insufficientData` | Insufficient data — verify and re-screen | fewer than 3 assets in the deal; never recorded |

Driver citation, after the entry: "The dominant driver is `<driver>` at `<impactMusd>` $M, against a breakeven cut of
`<threshold>` $/BOE."

When more than a quarter of the portfolio is held for data verification, draft no disposition: say what to fix.

The assistant writes the sentence, from the entry and the figures, so the user can ask for it in another tone or
language; the domain team owns the default wording above, which belongs in the skill's references. Show the draft
and let the user edit it.

**Checkpoint — recording is the user's decision.** Only when the user agrees, record it, as one step the user can
undo: the sentence goes on a page *Deal memo* (a text area), into the document property `dealDisposition`, and into a
bookmark of the deal's scope that the user can return to. Recording again replaces the memo and updates the bookmark;
it doesn't add a second page or bookmark.

## Rules for the whole skill

- **Asking again changes nothing more:** a second screen rebuilds the pages it owns and reuses its columns, markings
  and bookmark; no second page, chart, column, marking or bookmark.
- **The user's own work is untouched:** pages, visualizations, markings and filters the user made keep their state.
  Scope the screen's own charts, never every chart on a table.
- **Confirm before a decision** (the shortlist, recording the disposition). Showing evidence the user asked for
  needs no second confirmation.
- **Say what was found at each step,** and what comes next, so the user can redirect.
