# A&D screening playbook — Spotfire Action Mod technical design

---

## Change History

| Version | Date | Author | Change Description | Source | Propagation |
|---|---|---|---|---|---|
| 1.0 | 2026-09-21 | AI | Initial generation from BRS v1.0; spec/traceability.yaml seeded | BRS → TDD | — |
| 1.1 | 2026-09-21 | AI | Reconciled with the implementation: `Verify data` second predicate corrected (§5.1), all cards use `ActionIcon()`, Pareto cut dropped, default categorical palette retained, `src/utils/valuationFlows.ts` split out of `screening.ts` | TDD → code | — |

### Citations (from Knowledge Service)

Citations (retrieved via Knowledge Service path A, industry=oil-gas):
  industry_scenario:oil-gas.acquisition-divestiture-screening
  pattern:skill-runbook-over-agents
  pattern:agent-vs-builtin-tools
  pattern:portfolio-scan-agent
  pattern:actionable-recommendations
  pattern:editable-document-property
  pattern:runtime-user-prompt
  pattern:join-flags-on-source
  pattern:multi-page-analysis
  pattern:visualization-number-formatting
  pattern:kpi-card

---

## Mod topology

| Skill (manifest id, or "—") | Agents orchestrated (manifest ids) | Cards produced (card ids) | Script invoked (manifest id) | Script purpose |
|---|---|---|---|---|
| `ad-screening-playbook` | `portfolio-valuation` | `npv_ranking` | `apply-valuation` | explanation |
| `ad-screening-playbook` | `portfolio-valuation` | `asset_detail_1` … `asset_detail_4` | `apply-valuation` | explanation |
| `ad-screening-playbook` | `portfolio-valuation` | `screening_shortlist` | `apply-shortlist` | recommendation |
| `ad-screening-playbook` | `disposition-writer` | `disposition_drivers` | `show-disposition-drivers` | explanation |
| `ad-screening-playbook` | `disposition-writer` | `deal_disposition` | `record-disposition` | recommendation |

`apply-valuation` is consumed by five cards: the portfolio-level `npv_ranking` card and up to four
ranked per-asset sub-cards. The sub-cards differ only in the `focusAsset` parameter — the script
lands the analyst on that asset's row after building the ranking page.

Card budget: `portfolio-valuation` emits at most **6** cards (1 ranking + 4 ranked sub-cards +
1 shortlist), which is the six-card page ceiling the `portfolio-scan-agent` pattern imposes.
`disposition-writer` emits 2.

---

## 1. Project Overview

### 1.1 Identity

| Field | Value |
|---|---|
| **Mod name** | A&D screening playbook |
| **Mod ID** | `acquisition_divestiture_screening` |
| **Spotfire Mods API version** | `2.6` |

### 1.2 Capabilities

| Capability | Why required |
|---|---|
| `AI` | Dynamic column resolution, insight-card narrative generation, and the closed-vocabulary disposition draft all call `context.AiService`. |

`LibraryRead` and `LibraryWrite` are **not** requested. The mod loads no library item and registers
no data function — see §7.

### 1.3 Goal

The mod turns a one-hour acquisition or divestiture screening question into a single chat turn that
produces a three-page deal memo. A shipped skill asks whether this is an acquisition or a
divestiture screen, gates on data quality with `run_sql`, dispatches a portfolio valuation agent
that persists five Spotfire calculated columns and four document properties, builds the ranking,
tornado and KPI evidence with reflective writes, reads the tornado back to name the dominant
driver, and closes with a drafted disposition sentence the analyst edits and signs off. Every
persisted number is a Spotfire expression the analyst can open in the *Add Calculated Column*
dialog; every transient number is an axis expression. There is no Python data function anywhere in
the solution.

### 1.4 Assumptions

| ID | Assumption | Origin | Pattern reference | Notes |
|---|---|---|---|---|
| `A1` | The analysis contains an asset register, a monthly asset-months fact table, a price-deck reference table, and — optionally — a deals table. All are in-memory. | `BRS §User flow / 1. Data loading and visual setup` | — | See §2 Data Model. `AllowExternalDataQueries` is therefore irrelevant and the skill's `run_sql` gate always answers. |
| `A2` | **No data function.** No Python and no `.sfd` ships in this solution. Every persisted number is a Spotfire calculated column; every transient number is an axis expression. The project is held at "Tier A — Spotfire expressions only". | `BRS §Agent kind / assumptions` | `agent-vs-builtin-tools` | `datafunction/` must not exist. `src/utils/` must contain **no numerical utility** — see §8. The `init-project` Python virtual environment and root `requirements.txt` were deliberately skipped for the same reason. |
| `A3` | **Built-in tools considered.** The valuation is delivered by a custom agent because three capabilities have no built-in orchestrator tool: adding a calculated column, setting a document property, and holding loaded data across a blocking mid-run prompt. The disposition is delivered by a custom agent because a filter + text-area + document-property write must land as **one** accepted action in a single undo step. Everything else in the workflow — entity discovery, flat aggregation, chart construction, axis expressions, colouring, layout, marking, chart read-back — is done by the skill runbook with built-in tools. | `TDD design decision` | `agent-vs-builtin-tools` | A third agent would have to land on a named residual row of the pattern's matrix or it must be a reflective write instead. |
| `A4` | **The asset-months fact table is denormalised.** It carries the working interest, the three deck oil prices, the basis differential, and the asked price alongside the monthly volume and cost columns. | `TDD design decision` | `agent-vs-builtin-tools` · `join-flags-on-source` | **Forced, not chosen.** The DataFlow API exposes no join or union, and the documented workaround — a multi-input Python data function — is prohibited by `A2`. A Spotfire calculated column cannot reach across tables. Every input the valuation expressions reference must therefore already be on the row. `assets`, `price_decks` and `deals` remain as analyst-facing register / reference tables. Recorded here so a reviewer does not read the denormalisation as sloppiness. |
| `A5` | **The agent additively mutates the asset-months table's schema**, appending eight calculated columns (`Deck_Price_USD`, `Net_CF_USD`, `Asset_Row_Share`, `NPV_MUSD`, `PV10_MUSD`, `Breakeven_USDbbl`, `Payback_Months`, `Suggested_Action`). Existing columns and their formatters are untouched. The analyst accepts this side effect by accepting the `npv_ranking` card. | `BRS §4 / NPV ranking` | `join-flags-on-source` | The allow-list is exactly those eight names, exported as `VALUATION_COLUMNS` from `src/utils/screening.ts`. Downstream visuals colour and filter on `[Suggested_Action]` directly — no CSV-of-IDs parameter is ever passed to an action script. `Asset_Row_Share` is plumbing rather than a metric — see §5.1. |
| `A6` | **Goal — visuals re-categorise automatically on a property edit.** Because the valuation columns reference `DocumentProperty("discountRate")`, `DocumentProperty("priceDeck")` and `DocumentProperty("breakevenThreshold")`, editing any of the three re-flows the ranking chart, the tornado and the KPI tiles **without re-running the agent**. | `BRS §4 / NPV ranking — "what the analyst can then observe"` | `join-flags-on-source` · `editable-document-property` | This is the primary user-facing benefit of persisting the valuation as expressions rather than as values, and it is why the design does not materialise a supporting DataTable of numbers. |
| `A7` | Volume is expressed in **barrels of oil equivalent** and valued at a single oil-equivalent price net of the basis differential. Gas price is carried on the `price_decks` reference table for charting but does not enter the valuation. | `TDD design decision` | — | Keeps the cash-flow expression single-term and auditable in the *Add Calculated Column* dialog. A two-stream (oil + gas) valuation would need a second volume column on the fact table and is a scope change. |
| `A8` | The **abandonment liability is a terminal scalar**, present on the final month's row of each asset and zero elsewhere, and is subtracted inside the monthly net cash flow. | `BRS §Open decisions` (build brief §15 default) | — | The build brief left this open with "terminal scalar" as the default; this TDD takes the default. |
| `A9` | **Breakeven has a closed form** because NPV is linear in price: discounted cost stream ÷ discounted volume stream. No solver and no iterative method is used. | `BRS §Agent kind / assumptions` | `agent-vs-builtin-tools` | This is what makes Tier A achievable. A requirement that needs an iterative method is a scope change, not a licence to add a numerical utility. |
| `A10` | **Entity inventory for the portfolio scan.** Both agents walk `context.Document` for *data tables*, not pages or visuals. The table-discovery rule is **shape-based**, never by fixed name: the fact table is the one carrying a repeated entity key, a monotonic integer month index, and at least one volume-typed and two cost-typed numeric columns. | `BRS §User flow / 2. Background analysis` | `portfolio-scan-agent` | **`context.Visual` is not read by either agent.** The trigger visualisation is incidental — "any visualisation the analyst has open". **Zero-entity behaviour:** when no table matches the shape, the agent fires an informational `TextInsight` naming what it looked for and returns; it never silently succeeds. **Staleness policy:** when the valuation columns already exist from a previous run, the agent recomputes them from the live property values rather than reading the stale column — the columns are expressions, so they are never stale, but the *deck and rate* they were seeded with may differ from the live properties. |
| `A11` | **Editable document property — `screenMode`.** | `BRS §6 / Analyst branch points` | `editable-document-property` | See sub-table A11. |
| `A12` | **Editable document property — `discountRate`.** | `BRS §6 / Analyst branch points` | `editable-document-property` | See sub-table A12. |
| `A13` | **Editable document property — `priceDeck`.** | `BRS §4 / NPV ranking — steering surfaces` | `editable-document-property` | See sub-table A13. |
| `A14` | **Editable document property — `breakevenThreshold`.** | `BRS §4 / Screening shortlist — steering surfaces` | `editable-document-property` | See sub-table A14. |
| `A15` | **Editable document property — `dealDisposition`.** | `BRS §4 / Deal disposition` | `editable-document-property` | See sub-table A15. |
| `A16` | **Prompted parameters — screen mode, discount rate, price deck.** The `portfolio-valuation` agent asks all three before the valuation runs: *"Is this an acquisition screen or a divestiture screen?"*, *"Discount rate for the NPV?"* (four offered rates plus a free-text option), *"Value against which price deck?"* | `BRS §4 / NPV ranking — mid-run question` | `runtime-user-prompt` | See sub-table A16. **Seed vs. assign is the pattern:** a steering property the agent *prompts for* is this run's answer and is **assigned** by the paired action script (`document.Properties.Set`); a property the analyst owns between runs is **seeded only** (`ensureDocumentProperty`, which leaves an existing value alone). Registering without assigning pins every re-run to whatever the first run registered — the prompt answer is accepted, the agent computes with it, and nothing on the document moves, because the calculated columns read `DocumentProperty(…)`. `screenMode`, `discountRate` and `priceDeck` are assigned; `breakevenThreshold` is seeded. `start_agents` has no argument channel and a skill cannot write a document property, so the prompt is the *only* way the runbook's branch answers reach the agent. |
| `A17` | **Outcome metric.** The agent ranks by `NPV_MUSD` in acquisition mode and by PV10 per BOE ascending in divestiture mode. The headline summary leads with the portfolio NPV figure in $M before any work-queue count. | `BRS §3 / Summary and findings` | `actionable-recommendations` | The mode-dependent sort key is the whole point of the upfront branch; it is not a presentation preference. |
| `A18` | **Data-quality short-circuit.** The `Suggested_Action` vocabulary evaluates `Verify data` **first** in both modes, on `[volume] is null OR [wi] <= 0 OR [Breakeven_USDbbl] > 3 × breakevenThreshold`. | `BRS §4 / NPV ranking — evidence surface` | `actionable-recommendations` | Without the short-circuit, low-data assets leak into action buckets and discredit the whole enum. **Corrected from the build brief**, which routed `Payback_Months >= 999` here — that predicate is an *economic* test masquerading as a data-quality test and swallows the entire divest cohort. Full reasoning in §5.1. `Payback_Months` still clips at 999; the sentinel is surfaced as evidence, not as a verdict. |
| `A19` | **Sample-size floors and degrade-to behaviour.** ≥ 12 monthly rows per asset for a valuation; ≥ 3 assets surviving the data-quality gate for the ranking card; ≥ 3 assets in the cohort for the shortlist card; ≥ 5 assets in scope for the tornado card; ≥ 3 assets and a `Verify data` cohort below 25 % of the portfolio for the disposition draft. Below any floor the owning agent emits an informational `TextInsight` naming the floor and the observed count instead of the card. | `BRS §4 / evidence surfaces` | `kpi-card` · `actionable-recommendations` | Zero-count behaviour: no card is emitted when the cohort is empty — the absence is the signal. |
| `A20` | **Pages the mod owns.** Three: *Screening ranking* (summary), *Sensitivity and KPIs* (detail), *Deal memo* (disposition). Each page is created by the script that first puts something on it — *Deal memo* therefore appears only once a disposition has been recorded, never as an empty tab. Navigation mode is left at the document default (Titled tabs). No scoped filtering scheme is introduced, and no script writes a `WhereClauseExpression`: the shortlist re-scopes the sensitivity page through a limiting marking, and the recorded disposition stores its scope in a bookmark, so the analyst's own filter state is never rewritten. | `BRS §4 / Deal disposition` | `multi-page-analysis` | Every script resolves a page it owns via the idempotent `addOrFindPage(document, name)` helper from `src/utils/page.ts`, and a page it does *not* own via the read-only `findPage(document, name)` — never `Pages[activeIndex]` or a bare `Pages.Add`. |
| `A21` | **Number formatting strategy is `axis-level` throughout.** The agent never mutates the analyst's source-table column formatters. | `TDD design decision` | `visualization-number-formatting` | Forced by the design: the valuation columns are added to the **analyst's** fact table (A5), and the mod owns no derived supporting table, so column-level formatting is unavailable by construction. Protected columns: every pre-existing column on the fact table, plus the seven columns in the A5 allow-list. Formats are applied on the visualization axes only — `$#,##0.0` for `$M` axes, `$#,##0.00` for `$/bbl` axes, `#,##0` for month counts. |
| `A22` | **Disposition vocabulary is closed, with a mandatory escape hatch.** Four entries per mode; the escape hatch is `Insufficient data — verify and re-screen`, which is also the value the drafting call must return when its own evidence checks fail. | `BRS §6 / disposition wording` | `actionable-recommendations` | Shipped as `skills/ad-screening-playbook/references/disposition-wording.md` so the domain team can edit the sentences without a mod rebuild. The enum is duplicated as a TypeScript constant in `src/utils/screening.ts` for the structured-output schema; the two must agree, and the reference file is the editorial source of truth. |
| `A23` | The deals table is optional. When absent, or when the resolved asked-price column is empty, the acquisition `Bid` branch degrades to `[NPV_MUSD] > 0` and the card says so in its description. | `BRS §Agent kind / assumptions` | — | The degraded state is surfaced on the card, never silently applied. |
| `A24` | `AllowAssistantEdits` and the `AiAssistedAuthoring` licence are enabled so the runbook's reflective writes succeed; the driving model is vision-capable so the runbook can read the tornado back with `render_visualization`. | `BRS §Agent kind / assumptions` | — | Both degrade gracefully: every document-changing outcome sits on a card that still works when assistant editing is off, and the runbook carries a prose fallback for the tornado read-back. |
| `A25` | **Built-in tool shortcomings observed at runtime.** Three limits of the reflective-write surface constrain the skill's data-quality gate (§4.5). (1) A details visualization created by `create_details_visualization` is **unlimited** — it renders the whole table until `limit_by_marking` is called on it; marking alone does not scope it. (2) It **marks into the same marking it is limited by**, so a click inside the evidence table replaces the gate marking and collapses the table to one row; and **no built-in tool creates a marking** (`create_document_entity` takes pages and visualizations only), so the runbook must re-point the visualization's own marking at a pre-existing second marking or clear the binding with `"null"`. (3) It **carries no colour axis the write tools can set**, so `set_category_color` has no categorical colouring to address and the suspect rows cannot be coloured in place. | `Runtime observation` | `agent-vs-builtin-tools` | All three were hit while exercising the shipped runbook, not inferred from documentation; (3) was confirmed twice, the second time against a freshly reloaded mod. The workaround for (3) is a companion bar chart built with `create_document_entity` — count of asset-months by failure cause, colour axis set in `Initial`, then `set_category_color` per category — which colours normally. None is a residual row that would justify a third agent: an agent cannot call built-in tools at all, so it has neither a colouring nor a marking-creation path the skill lacks. This qualifies the "colouring" claim in `A3`, which holds for agent-built charts and for charts the runbook creates with `create_document_entity`, but not for details visualizations. |

#### `A11` — `screenMode`

| Field | Value |
|---|---|
| Property name | `screenMode` |
| Data type | `String` |
| Seed default | `"Acquisition"` |
| User-facing contract | Which screen this is. Selects the `Suggested_Action` expression, the ranking sort, the reference line, the KPI framing and the disposition vocabulary. The analyst owns the value; the agent seeds it only on first registration. |
| Sentinel behaviour on re-run | **Registered once, assigned every run** (`A16`). The mode is the answer to the agent's first prompt, so it is that run's choice; a seed-only probe would pin every later run to the first run's mode and the analyst's answer would silently do nothing. An analyst edit between runs is picked up as the prompt's default. |
| Edit path | *Edit → Document Properties → Properties* |
| Owned by | `apply-valuation` |

#### `A12` — `discountRate`

| Field | Value |
|---|---|
| Property name | `discountRate` |
| Data type | `Real` |
| Seed default | `0.10` |
| User-facing contract | The corporate annual discount rate used by `NPV_MUSD`. Editing it re-flows the ranking page, the tornado and the KPI tiles without re-running the agent. |
| Sentinel behaviour on re-run | **Registered once, assigned every run** (`A16`) — the rate is prompted for, so it is that run's answer. An analyst edit between runs is picked up as the prompt's default. Bounds `[0.0, 0.5]` — outside this range the agent aborts with a diagnostic naming the observed value. |
| Edit path | *Edit → Document Properties → Properties* |
| Owned by | `apply-valuation` |

#### `A13` — `priceDeck`

| Field | Value |
|---|---|
| Property name | `priceDeck` |
| Data type | `String` |
| Seed default | `"Corporate Low"` in acquisition mode, `"Strip"` in divestiture mode |
| User-facing contract | Which deck the valuation is priced against. `Deck_Price_USD` switches on this value, so editing it re-prices the whole portfolio in place. |
| Sentinel behaviour on re-run | **Registered once, assigned every run** (`A16`) — the deck is the answer to the agent's prompt. Seeding alone left a re-run priced against the previous deck with nothing on screen moving, because every valuation column reads `DocumentProperty("priceDeck")`. Accepted values are exactly `Strip`, `Corporate Low`, `Corporate High`; any other value makes `Deck_Price_USD` fall through to the corporate-low branch, and the agent surfaces that on the card. |
| Edit path | *Edit → Document Properties → Properties* |
| Owned by | `apply-valuation` |

#### `A14` — `breakevenThreshold`

| Field | Value |
|---|---|
| Property name | `breakevenThreshold` |
| Data type | `Real` |
| Seed default | The corporate-low deck's mean oil price net of differential, computed by the agent from the resolved deck columns. |
| User-facing contract | The $/BOE breakeven cut separating `Bid contingent` from `Pass` (acquisition) and `Divest` from `Retain` (divestiture). This is the judgment call the screening committee owns. |
| Sentinel behaviour on re-run | Idempotent probe. Editing it re-cuts the cohort in place because `Suggested_Action` references the property. |
| Edit path | *Edit → Document Properties → Properties* |
| Owned by | `apply-valuation` |

#### `A15` — `dealDisposition`

| Field | Value |
|---|---|
| Property name | `dealDisposition` |
| Data type | `String` |
| Seed default | `""` |
| User-facing contract | The signed disposition sentence. Written by the accepted `record-disposition` action and editable by the analyst afterwards. The property is the record; the deal-memo text area is a **snapshot** of it taken when the action ran. `HtmlTextArea` exposes only `HtmlContent` and `Images` — there is no scriptable property control — so an edit to the property does *not* re-render the memo. Re-run `Record disposition` to refresh it, or insert a property control into the text area by hand. |
| Sentinel behaviour on re-run | **Overwrite is intentional here and is the exception to the seed-only rule** — recording a new disposition replaces the previous one. The overwrite happens only inside the accepted `record-disposition` action, which is gated behind the runbook's confirmation step, so it is never silent. |
| Edit path | *Edit → Document Properties → Properties*, or by editing the text area on the deal-memo page (the two do not stay in step — see the contract above) |
| Owned by | `record-disposition` |

#### `A16` — prompted parameters: screen mode, discount rate, price deck

Asked in that order, before the valuation runs. All three are **assigned** to their document
properties by `apply-valuation`, because each is this run's answer rather than a value the analyst
owns between runs.

| Field | Screen mode | Discount rate | Price deck |
|---|---|---|---|
| Question text | "Is this an acquisition screen or a divestiture screen?" | "Discount rate for the NPV?" | "Value against which price deck?" |
| Offered options | `Acquisition` · `Divestiture` | 8 % · 10 % · 12 % · 15 % | `Strip` · `Corporate Low` · `Corporate High`, defaulting per the mode (`A13`) |
| Free-text "custom" path | **Not allowed** — the vocabulary is closed. | **Allowed** — "Another rate…" re-prompts for free text. `12`, `12 %` and `0.12` all parse to `0.12`; anything unparseable falls back. | **Not allowed.** The deck must name a column that exists on the fact table; a free-text deck cannot resolve. |
| Cancel / `null` fallback | The registered `screenMode` value. | The registered `discountRate` value; the `[0, 0.5]` bound check then applies as normal. | The mode default. |
| Lifetime | Ephemeral per run for the *prompt*; the resolved value is persisted by `apply-valuation` into the matching document property (`A11`–`A13`), which is what makes it re-editable later without re-running the agent. |

---

## 2. Business Context

### Industry

oil-gas

### Domain

Upstream oil and gas acquisition and divestiture (A&D) screening. The core subject matter is
**producing assets** — an asset register, a monthly production-and-cost history per asset, three
corporate price decks, and a deal register of candidate packages. The analyst is a
business-development / corporate-planning analyst screening a candidate package against portfolio
criteria before a morning screening call.

Domain vocabulary, translated to Spotfire operations (from the KS industry scenario):

| Term | Spotfire analog |
|---|---|
| A&D screening | A chat-triggered runbook that runs the valuation agent, applies its cards, and writes a one-page summary. |
| Candidate package | The subset of the asset-months table filtered by `deal_id`, or by the `Suggested_Action` cohort. |
| Disposition | A single sentence written to a text-area visualisation on the deal-memo page and to the `dealDisposition` document property. |
| Fit report | The three-page deal memo — ranking bar chart, tornado + KPI panel, disposition text. |
| Breakeven | A calculated column: discounted cost stream ÷ discounted volume stream, in $/BOE. |
| Price deck | A document property (`priceDeck`) that a `Case` expression switches on to select which deck price column feeds the cash flow. |

### Data Model

> **Implementation note:** The table and column names below are for documentation. At runtime the
> implementation resolves them dynamically via the LLM from the document's tables and columns. Only
> columns **created** by the agent (the seven in `A5`) may be referenced by hardcoded name.

| Table | Key Columns | Description |
|---|---|---|
| `production_cost` (**the fact table**) | `asset_id` (String), `month` (Date), `month_index` (Integer), `volume_boe` (Real, nullable), `opex_usd` (Real), `capex_usd` (Real), `abandonment_usd` (Real), `wi` (Real), `oil_price_strip_usd_bbl` (Real), `oil_price_corp_low_usd_bbl` (Real), `oil_price_corp_high_usd_bbl` (Real), `differential_usd_bbl` (Real), `asked_price_musd` (Real, nullable) | One row per asset-month. 42 assets × 60 months = 2 520 rows. Denormalised per `A4` — every input the valuation expressions reference is on the row, because there is no join available. This is the table the eight calculated columns are added to. |
| `assets` | `asset_id` (String), `asset_name` (String), `field` (String), `operator` (String), `WI` (Real), `status` (String), `first_prod_date` (Date), `deal_id` (String) | The asset register. Related to `production_cost` on `asset_id` so marking propagates. Supplies display names and the `field` / `operator` grouping for the details visualisation. |
| `price_decks` | `date` (Date), `deck_name` (String), `oil_usd_bbl` (Real), `gas_usd_mcf` (Real), `differential_usd_bbl` (Real) | The three decks — `Strip`, `Corporate Low`, `Corporate High` — in tall form, for charting the deck comparison. Reference only; the valuation reads the denormalised deck columns on the fact table. |
| `deals` (optional) | `deal_id` (String), `deal_name` (String), `counterparty` (String), `close_date` (Date), `asked_price_musd` (Real) | The candidate packages. Optional — see `A23`. When present, `asked_price_musd` is also denormalised onto the fact table so the acquisition bid branch can reference it. |

**Seeded data-quality defects** (so the step-2 gate fires for real, not staged): ~4 assets with
`volume_boe` null in some months; 1 asset with `wi <= 0`; 1 asset whose cumulative cash flow never
turns positive, so `Payback_Months` clips at 999 and routes to `Verify data`.

### Problem Being Solved

Today the analyst exports the asset list to a spreadsheet, rebuilds a monthly discounted cash-flow
model by hand, reruns it against two or three price decks, eyeballs which assets move most under a
price shift, and writes the recommendation in an email. It takes a day, the spreadsheet is a one-off
nobody can audit, and the numbers do not survive contact with the next deal. The pain is not the
arithmetic — it is that the arithmetic lands somewhere the deal team cannot interrogate. This mod
puts every number in a calculated column and every judgment call in a document property.

---

## 3. Usage Scenarios

### Scenario 1: Acquisition screen

**Actor:** Business-development analyst.
**Trigger:** The analyst has the asset register and monthly history loaded and any visualisation
open. They ask the chat orchestrator to run the A&D screening playbook.
**Agent behavior:** The runbook asks *"acquisition or divestiture?"* and *"discount rate?"*, runs the
`run_sql` data-quality count, marks the suspects, and checkpoints. On continue it dispatches
`portfolio-valuation`, answering its price-deck prompt with `Corporate Low`. The agent resolves the
fact table by shape, builds a read-only DataFlow carrying the eight valuation expressions, reads the
per-asset results, ranks by `NPV_MUSD` descending, and emits the ranking card, up to four ranked
asset sub-cards, and the shortlist card. The runbook auto-applies the `npv_ranking` card only — the
sub-cards are navigation and are offered rather than applied, since each rebuilds the same page —
builds the tornado and KPI pages with reflective writes, and reads the tornado back with
`render_visualization`.
**User actions on results:** The analyst reads the ranking, confirms the shortlist card to narrow to
the bid cohort, reviews the drafted disposition on the deal-memo card, edits the sentence, and
confirms. Three pages and a signed disposition.

### Scenario 2: Divestiture screen

**Actor:** Corporate-planning analyst.
**Trigger:** Same tables, same trigger; the analyst answers *"divestiture"*.
**Agent behavior:** Identical spine, inverted parameters. `priceDeck` defaults to `Strip`, the
ranking sorts by PV10 per BOE ascending (worst margin first), `Suggested_Action` uses the
`Retain` / `Optimise capex` / `Divest` vocabulary, the reference line is `breakevenThreshold` rather
than the asked price, and the KPI tiles report the NPV released by the divest cohort.
**User actions on results:** The analyst confirms the divest cohort filter and records
*"Divest — 8 assets below breakeven at the Strip deck"*.

### Scenario 3: Re-screen at a different deck

**Actor:** Either persona, at the tornado checkpoint.
**Trigger:** The analyst answers the mid-chain checkpoint with "re-run at Strip".
**Agent behavior:** The runbook re-dispatches `portfolio-valuation` with the new deck. Because the
valuation columns reference `DocumentProperty("priceDeck")`, the re-run's `apply-valuation` updates
that one property and every chart re-flows; the column expressions themselves are unchanged.
**User actions on results:** The analyst compares the two readings — an acquisition that clears at
Corporate Low but fails at Strip is a different conversation from one that clears at both.

### Scenario 4: Stop and fix the source

**Actor:** Either persona, at the data-quality checkpoint.
**Trigger:** The `run_sql` gate reports a large `Verify data` cohort.
**Agent behavior:** The runbook offers "stop and fix the source" as an explicit third option and
halts without dispatching any agent. If the analyst continues anyway, the `Verify data` branch still
fires first in `Suggested_Action`, so no defective asset can be recommended for action.
**User actions on results:** The analyst fixes the source data, reloads, and re-runs the playbook.

---

## 4. Insight Agents

| Agent name | ID | Trigger type | Description |
|---|---|---|---|
| Portfolio valuation | `portfolio_valuation` | `visual` (portfolio-scan) | Values every asset in scope against a chosen price deck, persists the valuation as calculated columns and the judgment calls as document properties, and ranks the portfolio by the mode's outcome metric. |
| Disposition writer | `disposition_writer` | `visual` (portfolio-scan) | Ranks the sensitivity drivers, drafts a disposition sentence from a closed mode-specific vocabulary, and records it as one atomic accepted action. |

### Agent details

#### Portfolio valuation

- **Context type:** `VisualInsightAgentContext` (kind = `visual`), **portfolio-scan** sub-shape. The
  entry point does **not** read `context.Visual` — the trigger chart is incidental (`A10`).

- **Insight Phase logic:**
  1. **Dynamic column resolution.** Walk `context.Document.Data.Tables`, build a schema digest
     (table name, column names, types, row counts), and call the LLM (§9, "Dynamic column
     resolution") to resolve thirteen semantic roles against the fact-table shape from `A10`. Abort
     with a diagnostic naming the ambiguous role and the candidate columns when confidence < 0.7.
     When no table matches the shape at all, fire an informational `TextInsight` naming what was
     looked for and return (`A10` zero-entity behaviour).
  2. **Read the live steering values.** Read `screenMode`, `discountRate`, `priceDeck` and
     `breakevenThreshold` through the reader helpers in `src/utils/screening.ts`, each falling back
     to its seed default when the property is not yet registered. Never read the default constant
     directly — that produces a silent desync after the analyst edits the property
     (`editable-document-property`).
  3. **Prompt for the price deck** (`A16`). Call
     `context.UserInteraction.PromptUser` with the three deck options and the mode default
     pre-selected, **before** any valuation work, and resolve `null` (cancel / headless) to the mode
     default. The agent's loaded schema digest and resolved column map are held across the pause —
     this is the residual capability that a built-in tool cannot provide. The runbook answers the
     prompt via `respond_to_prompt`.
  4. **Seed `breakevenThreshold` when unregistered.** Compute the corporate-low deck's mean oil
     price net of differential by reading the resolved deck and differential columns through a
     read-only DataFlow. This is a mean over existing columns, not a numerical method.
  5. **Build the valuation view.** Call `buildValuationExpressions(resolved, params, "literal")`
     from `src/utils/screening.ts` and add each returned expression to a `DataFlowBuilder` over the
     fact table as an `AddCalculatedColumnTransformation`. **The arithmetic is performed by the
     Spotfire expression engine, not by TypeScript** — this is the whole Tier A mechanism. Execute
     the flow read-only and read back one row per asset (the `OVER ([asset_id])` window makes every
     row of an asset carry the same value, so take the first row per asset key).
  7. **Rank and cut.** Sort by the mode's outcome metric (`A17`). Apply the sample-size floors from
     `A19`; below any floor emit the corresponding `TextInsight` instead of the card. Compute the
     cohort count, the `Verify data` count, the portfolio NPV total, and — in acquisition mode — the
     asked-price total and the value gap.
  8. **LLM card narrative** (§9, "Valuation card narrative"). The numbers are passed **in**; the LLM
     writes only the headline sentence and the card prose around them. It never computes or adjusts
     a figure.
  9. **Assemble the cards.** Build one `ActionModScriptInvocation` per card via
     `utils.CreateScriptInvocation("apply-valuation", …)` / `("apply-shortlist", …)`, wrap in
     `ActionModInsight`, add to a `List(AgentInsight)`, and call `context.ReportResult`.

- **Semantic features required:**

  | Role | Expected type | Resolution hint |
  |---|---|---|
  | `assetIdColumn` | String | Repeated key; cardinality ≈ row count ÷ month count. |
  | `monthIndexColumn` | Integer | Monotonic 1…N within each asset key. |
  | `monthColumn` | Date | Calendar month; used for the sparkline X axis only. |
  | `volumeColumn` | Real | Production volume, BOE; nullable. |
  | `opexColumn` | Real | Operating cost, USD. |
  | `capexColumn` | Real | Capital cost, USD. |
  | `abandonmentColumn` | Real | Terminal liability, USD; zero on all but the last month. |
  | `workingInterestColumn` | Real | Fraction in `[0, 1]`. |
  | `priceStripColumn` | Real | Deck oil price, USD/bbl. |
  | `priceCorpLowColumn` | Real | Deck oil price, USD/bbl. |
  | `priceCorpHighColumn` | Real | Deck oil price, USD/bbl. |
  | `differentialColumn` | Real | Basis differential, USD/bbl. |
  | `askedPriceColumn` | Real | Asked price, $M; resolves to `""` when the deals table is absent (`A23`). |

- **Insight cards produced:**

  | Card id | Title (≤5 words) | Invokes | Purpose |
  |---|---|---|---|
  | `npv_ranking` | Portfolio NPV ranking | `apply-valuation` | explanation |
  | `asset_detail_1` … `asset_detail_4` | *(asset name, ≤5 words)* | `apply-valuation` | explanation |
  | `screening_shortlist` | Screening shortlist | `apply-shortlist` | recommendation |

- **Live preview:** **No card in this mod uses `LivePreview()`.** `apply-valuation` creates a page
  and adds two visualizations, and `apply-shortlist` creates no visualization at all — both fail the
  three-condition checklist. All five cards therefore use `InsightImage.ActionIcon()`.

  The original design called for `CustomIcon(svg)` sparklines on the ranked asset sub-cards.
  **Dropped during implementation:** composing a sparkline requires coordinate scaling in
  TypeScript, and while that is presentation geometry rather than domain arithmetic, it would be the
  only arithmetic in the whole mod. Keeping `src/utils/` provably free of computation is worth more
  than a thumbnail, so the sub-cards carry the asset's NPV, breakeven and payback in their
  description instead.

- **Evidence surface per card**

  | Card title | Source columns | Threshold(s) — value & origin | Sample-size floor & degrade-to | Supporting DataTable | Data function | Reject conditions the manual must name |
  |---|---|---|---|---|---|---|
  | Portfolio NPV ranking | `production_cost` × `asset_id` × `month_index` × `volume_boe` × `opex_usd` × `capex_usd` × `abandonment_usd` × `wi` × the resolved deck price column × `differential_usd_bbl` | `discountRate` = live `A12` value (seed 0.10, bounds [0, 0.5]); `priceDeck` = live `A13` value; `breakevenThreshold` = live `A14` value | ≥ 12 monthly rows per asset **and** ≥ 3 assets past the data-quality gate; below either, emits `TextInsight` naming the floor and the observed count | N/A — the valuation lands as calculated columns on the analyst's own fact table (`A5`), not on a derived table | N/A (`A2`) | Every asset reads `Payback_Months` = 999 (the capex stream is mis-scaled, not the assets); the resolved volume column is cumulative rather than monthly; the deck named on the card is not the deck the committee agreed to screen against; `Verify data` exceeds 25 % of the portfolio |
  | *(asset name)* | Same, restricted to one `asset_id` | Same | ≥ 12 monthly rows for that asset; below the floor the sub-card is not emitted | N/A | N/A | The sparkline is monotonic (no capex month visible) — the capex column resolved to the wrong column; the asset's `wi` is 1.0 when the register says otherwise |
  | Screening shortlist | Same, plus `asked_price_musd` in acquisition mode | `breakevenThreshold` (`A14`) for the contingent / divest branch; `asked_price_musd` for the bid branch, degrading to `NPV_MUSD > 0` per `A23` | ≥ 3 assets in the cohort; below the floor emits `TextInsight` — "3 assets is a conversation, not a filter" | N/A | N/A | The cohort is dominated by one `field` (a field-level cost-allocation error does this); the cohort overlaps the `Verify data` cohort, which should be impossible and means the gate mis-fired; the deck on the card is not the committee's deck |

  Every numeric value on every card sources from the DataFlow read in step 5. The LLM's role is to
  report the pre-computed number in a sentence, never to compute or adjust it.

- **Expert steering surfaces**

  | Surface | Item | User-facing contract |
  |---|---|---|
  | Editable document property | `screenMode: String` (`A11`), `discountRate: Real` (`A12`), `priceDeck: String` (`A13`), `breakevenThreshold: Real` (`A14`) | Analyst edits from *Edit → Document Properties*; the ranking chart, tornado and KPI tiles re-flow immediately because the valuation columns reference the properties (`A6`). Re-triggering the agent picks the edited values up through the reader helpers. `discountRate` outside `[0, 0.5]` aborts the agent with a diagnostic. |
  | Mid-run elicit (`PromptUser`) | "Value against which price deck?" — `Strip` / `Corporate Low` / `Corporate High`, mode default pre-selected (`A16`) | Fired once, before any valuation work. Cancel resolves to the mode default and the card says which deck was used. The runbook answers it via `respond_to_prompt` without the analyst seeing the prompt when the branch answer already implies a deck. |
  | Resolved-input surfacing | On the ranking chart's `Title` / `Description` and in every card description: "42 assets × 60 months, Corporate Low deck, 10 % discount, breakeven cut $62.40/BOE; 4 assets held for verification." | Rendered by `apply-valuation` as `Visualization.Title` / `Visualization.Description` with `ShowDescription = true`. The analyst spots a wrong column resolution, a wrong deck, or a wrong scope before accepting anything. |

  **Low-confidence policy.** Column resolution below 0.7 confidence aborts with a diagnostic naming
  the ambiguous role and the candidate columns. `Suggested_Action` is a deterministic Spotfire
  expression, not an LLM classification, so it cannot return an out-of-vocabulary label; its escape
  hatch is the `Verify data` branch, evaluated first (`A18`). No judgment-call threshold in this
  agent is hardcoded — all four are document properties.

- **Outputs handed to action scripts:** See §5 for the full parameter tables. Every card passes the
  thirteen resolved column names as `ActionModScriptArgumentLiteral<string>`, the fact table as
  `ActionModScriptArgumentNode<DataTable>`, the four live steering values as typed literals, and the
  pre-computed counts and totals as `Real` / `Integer` literals. The **shared pipeline identifier**
  is `buildValuationExpressions` from `src/utils/screening.ts` (§8) — the action script calls the
  same function with the same resolved names to produce byte-identical expression strings.

#### Disposition writer

- **Context type:** `VisualInsightAgentContext` (kind = `visual`), **portfolio-scan** sub-shape.
  `context.Visual` is not read.

- **Insight Phase logic:**
  1. **Dynamic column resolution**, as above, plus the eight valuation columns from `A5`. Those
     seven may be referenced by hardcoded name because the agent created them — but their *presence*
     is checked, and when they are absent the agent fires a `TextInsight` telling the analyst to run
     the valuation first.
  2. **Read the live steering values** — `screenMode`, `discountRate`, `priceDeck`,
     `breakevenThreshold` — through the reader helpers.
  3. **Resolve the deal scope.** Read the shortlist marking with `findMarking` (never
     `ensureMarking` — an agent that creates a marking in order to read one mutates the document
     while scanning), and take its selected asset ids with `readMarkedColumnValues`. A non-empty
     marking is the scope; otherwise the scope is the mode's actionable cohort. **Everything the
     agent then reports describes that one set** — deal NPV, the asked price, the average breakeven
     the sentence interpolates, the six ΔNPV bars, and the filter handed to `record_disposition`.
     Reporting portfolio totals beside a cohort count describes two different deals in one memo.
     `assetCount` and `verifyDataCount` stay portfolio-wide, because the `A19` data-quality floor
     judges the source data rather than the deal.

     A marking-scoped deal is filtered with `buildAssetIdFilterExpression` — an explicit id list,
     deliberately *not* the threshold-reactive `Suggested_Action` predicate. A hand-marked set is a
     decision, and a signed disposition must keep describing the assets it was signed over after the
     knob that surfaced them moves. The runbook states this trade-off at its narrow checkpoint.

     **Ordering:** both cards are emitted in one run, and the work queue does not exist until the
     explanation card is accepted, so the first pass always falls back to the cohort. Scoping by
     marking requires the analyst to mark and then re-run the agent — the loop the runbook teaches at
     step 7.
  4. **Compute the six sensitivity readings.** Build a read-only DataFlow carrying the six tornado
     expressions from `buildTornadoExpressions(resolved, params)` (§5.2 below), scoped by a leading
     `FilterRowsTransformation` so the shocked aggregations see only the deal's rows, execute it, and
     read the six ΔNPV values. Rank by absolute impact. Again, the arithmetic is done by the
     expression engine.
  5. **Apply the floors** from `A19`: ≥ 5 assets in scope for the tornado card; ≥ 3 assets in the
     cohort and a `Verify data` cohort below 25 % for the disposition draft. Below a floor, emit the
     corresponding `TextInsight` naming what has to be fixed first.
  6. **Draft the disposition** (§9, "Disposition drafting"). A structured-output call whose schema
     pins the sentence template to the closed, mode-specific vocabulary from `A22`, with
     `Insufficient data — verify and re-screen` as the mandatory escape hatch. The numeric fill-ins
     (the $/BOE figure, the asset count, the deck name) are passed in and interpolated, never
     generated. A deterministic fallback selects the vocabulary entry by rule when the LLM is
     unavailable or returns an out-of-vocabulary label.
  7. **Assemble two cards** and `ReportResult`. The summary names which scope the draft used.

- **Semantic features required:** the thirteen roles above, plus `npvColumn`, `pv10Column`,
  `breakevenColumn`, `paybackColumn`, `suggestedActionColumn`, `deckPriceColumn`, `netCfColumn` —
  all seven resolved by name from the `A5` allow-list and verified present.

- **Insight cards produced:**

  | Card id | Title (≤5 words) | Invokes | Purpose |
  |---|---|---|---|
  | `disposition_drivers` | Sensitivity drivers | `show-disposition-drivers` | explanation |
  | `deal_disposition` | Deal disposition | `record-disposition` | recommendation |

- **Live preview:** Neither card uses `LivePreview()`. `show-disposition-drivers` creates the deal
  memo page and adds two visualizations; `record-disposition` creates a page, a text area, and
  applies a filter. Both use `InsightImage.ActionIcon()`.

- **Evidence surface per card**

  | Card title | Source columns | Threshold(s) — value & origin | Sample-size floor & degrade-to | Supporting DataTable | Data function | Reject conditions the manual must name |
  |---|---|---|---|---|---|---|
  | Sensitivity drivers | `production_cost` × `NPV_MUSD` × `Net_CF_USD` × `Deck_Price_USD` × `volume_boe` × `opex_usd` × `capex_usd` × `abandonment_usd` × `wi` × `month_index` | ±10 % price, ±10 % opex, ±1 point discount rate — the sensitivity frame, fixed, named on the card. `discountRate` (`A12`) centres the third pair. | ≥ 5 assets in scope; below the floor emits `TextInsight` — "a tornado over four assets ranks noise" | N/A | N/A (`A2`) | One asset accounts for more than half of the top driver's magnitude (the tornado describes that asset, not the package); the largest bar is smaller than the `Verify data` cohort's excluded NPV, so missing data matters more than sensitivity does |
  | Deal disposition | The seven `A5` columns, plus the six sensitivity readings and the four steering properties | `breakevenThreshold` (`A14`) and, in acquisition mode, `asked_price_musd`. Both are named **in the sentence**, not implied by it. | ≥ 3 assets in the cohort **and** `Verify data` < 25 % of the portfolio; below either, emits `TextInsight` naming what to fix first and drafts nothing | N/A | N/A | The sentence cites a deck the committee did not agree to screen against; the outcome is `Bid` while the tornado shows the bid flipping negative under a −10 % price move; the cohort behind the sentence changed after the shortlist card was applied |

- **Expert steering surfaces**

  | Surface | Item | User-facing contract |
  |---|---|---|
  | Editable document property | `dealDisposition: String` (`A15`) | Holds the signed sentence and stays editable after sign-off. The memo text area is a snapshot written alongside it, not a live read of it — re-run the action to refresh the memo. `breakevenThreshold` and `priceDeck` are cited *by* the sentence, so editing either invalidates the draft and the runbook re-drafts. |
  | Mid-run elicit (`PromptUser`) | **None.** The analyst's editing pass happens on the card, before confirmation — that is a better surface than a modal, because the drafted sentence is visible alongside its evidence. | Recorded explicitly so an implementer does not add one. |
  | Resolved-input surfacing | On the card description and on the deal-memo text area: "Corporate Low deck · 10 % discount · breakeven cut $62.40/BOE · 11 of 42 assets · top driver oil price ±$31M · vocabulary entry *Bid contingent on capex cap*." | The analyst can challenge every input the sentence rests on before confirming. |

  **Low-confidence policy.** The disposition call is a closed-vocabulary structured output. An
  out-of-vocabulary label, a failed parse, or an unavailable AI service all degrade to the
  deterministic rule-based selector; when even that cannot choose — because the evidence checks in
  step 4 failed — the agent returns `Insufficient data — verify and re-screen` and surfaces the
  reason via `TextInsight` rather than drafting something confident and wrong.

- **Outputs handed to action scripts:** See §5. The shared pipeline identifier is
  `buildTornadoExpressions` / `buildValuationExpressions` from `src/utils/screening.ts`.

---

## 4.5 Shipped Skills

### 4.5.1 Manifest declaration

```jsonc
{
  "apiVersion": "2.6",
  "skills": [
    { "id": "ad-screening-playbook",
      "name": "A&D screening playbook",
      "description": "Screen an acquisition or divestiture package and produce a three-page deal memo.",
      "icon": "resources/icons/ad-screening-playbook.svg"
    }
  ]
}
```

### 4.5.2 Per-skill specification

**`ad-screening-playbook`**

- **Persona invoking:** Business-development / corporate-planning analyst (A&D analyst), at the
  morning screening call.

- **Runbook shape:** Asks the screen-mode question and the discount-rate question, runs a `run_sql`
  data-quality gate and marks the suspects, chains `portfolio_valuation` → `disposition_writer`,
  auto-applies each agent's explanation cards, builds the ranking, tornado and KPI evidence with
  reflective writes (`create_document_entity` with `Initial` axis expressions, `set_category_color`,
  `arrange_page`), reads the tornado back with `render_visualization` to name the dominant driver in
  prose, and applies the two recommendation cards only on explicit analyst confirmation. The
  disposition wording is drawn from `references/disposition-wording.md`, so the domain team edits
  the sentences without a mod rebuild.

  The boundary the runbook enforces, per `agent-vs-builtin-tools`: **flat aggregation → `run_sql`;
  time-windowed and distribution statistics → axis expression; calculated column, document property,
  held-state prompt and atomic multi-step edit → agent.** The runbook never asks an agent to do
  something a built-in tool covers, and the agents never attempt an orchestrator tool — they cannot.

- **Analyst branch points**

  | Upfront question the skill asks | Branch | Runbook dispatch |
  |---|---|---|
  | "Is this an acquisition screen or a divestiture screen?" | Acquisition | Scope to the candidate package (`deal_id`). Dispatch `portfolio_valuation` answering its deck prompt with `Corporate Low`. Rank `NPV_MUSD` descending. Draw `Avg([asked_price_musd])` as a per-asset reference layer, so every bar is read against its own ask. Colour by the `Verify data` / `Bid` / `Bid contingent` / `Pass` vocabulary. Frame the KPI tiles as portfolio NPV · value gap vs. the ask · count of `Bid*`. Frame the tornado reading as *"is the bid robust to a ±10 % price move?"* Dispatch `disposition_writer` with `screenMode = Acquisition`. |
  | "Is this an acquisition screen or a divestiture screen?" | Divestiture | Scope to the current portfolio minus assets already under contract (`status <> 'Under contract'`). Dispatch `portfolio_valuation` answering its deck prompt with `Strip`. Rank `PV10_MUSD / Sum([volume_boe]) OVER ([asset_id])` ascending. Draw `breakevenThreshold` as the ranking reference line. Colour by the `Verify data` / `Retain` / `Optimise capex` / `Divest` vocabulary. Frame the KPI tiles as portfolio NPV · NPV released by the `Divest` cohort · count of `Divest`. Frame the tornado reading as *"does the divest list survive a price recovery?"* Dispatch `disposition_writer` with `screenMode = Divestiture`. |
  | "Discount rate? (default 10 %)" | A number in `[0, 0.5]` | Carried into `portfolio_valuation`'s invocation; `apply-valuation` seeds it into `discountRate` on first registration. |
  | "Discount rate? (default 10 %)" | No answer / accept default | `0.10`. |

  This is not a quick-versus-full shortcut question — it is the one question the AI cannot infer.
  Same tables, same valuation, same two agents; the answer inverts the ranking, the vocabulary, the
  KPI framing, the reference line, the default deck and the disposition sentence.

- **Mid-chain checkpoints**

  | After | Renders | Analyst options |
  |---|---|---|
  | The `run_sql` data-quality gate, before any agent | The count from `SELECT Count(*) … WHERE volume_boe IS NULL OR wi <= 0`, the distinct-asset count, and the marked suspects in a details visualisation. "4 of 42 assets have null volumes." | "Exclude them" (narrows the scope expression passed to the agent) · "Include anyway" (the `Verify data` branch still fires first, so nothing defective can be recommended) · "Stop and fix the source" (halts without dispatching) |
  | `portfolio_valuation`, after the tornado is read back | The ranking card's evidence, the KPI tiles, and the plotted ΔNPV values read from the tornado. Acquisition: "Top driver is oil price (±$31M), and the ask is $12M above NPV at Corporate Low." Divestiture: "Top driver is oil price (±$31M); 8 assets are below breakeven at Strip." | "Continue to disposition" · "Re-run at Strip / Corporate High" (re-dispatches the valuation with a new deck) · "Narrow to the top 10 / bottom 10" (marks the subset before `disposition_writer` fires) |
  | `disposition_writer`, before anything is recorded | The drafted sentence, the vocabulary entry it came from, the cohort count, the deck, the discount rate, and the top driver. | "Record it" · "Edit the sentence first" · "Go back and re-run at another deck" |

- **Review-then-confirm step (required):** Before every `apply_insight` call on a **recommendation**
  card, the runbook renders the card and its evidence — source columns, threshold value, sample
  size, pulled from §4 "Evidence surface per card" — into the chat, names the disposition sentence
  it will write, and applies only on the analyst's explicit confirmation. Silence is not consent.
  `screening_shortlist` is gated at the post-valuation checkpoint, immediately after `npv_ranking` is
  applied — narrowing before `disposition_writer` runs is what makes the tornado and the KPI tiles
  describe the cohort rather than the whole package. `deal_disposition` is gated after the tornado is
  read back. Written in the runbook as: *"Render card `deal_disposition` with its evidence; ask the
  analyst 'record this disposition?'; on confirm, `apply_insight(deal_disposition)`."*
  The **explanation** cards that build evidence — `npv_ranking`, `disposition_drivers` — are
  auto-applied without a gate, because rendering evidence is not a decision. The `asset_detail_*`
  sub-cards are explanation cards too but are **offered, not applied**: they rebuild the same page and
  differ only in which asset they mark, so applying them unasked replays the same charts four times.
  The runbook names them and applies one only when the analyst asks for that asset.

- **Agents orchestrated:** `portfolio_valuation`, `disposition_writer`.
  `portfolio_valuation` raises a mid-run `PromptUser` for the price deck (`A16`). **The runbook
  answers it from its own state** — the screen-mode branch answer already implies a default deck —
  via `respond_to_prompt`, and forwards to the analyst only when the branch answer was ambiguous or
  the analyst asked to choose. `start_agents` has no other argument channel, so the prompt is also
  how mode and scope reach the agent.

- **`SKILL.md` structure:** `skills/ad-screening-playbook/SKILL.md`, **no frontmatter** — the
  manifest `skills[]` entry is the source of truth for name and description. Body: an H1 title; a
  "When to use" block; a "Before you start" block that runs `list_agents` to confirm both agents are
  present and `read_skill` to load the three reference files; numbered runbook steps naming built-in
  orchestrator tools by exact name (`search_document_entities`, `describe_document_entity`,
  `run_sql`, `mark_rows`, `create_details_visualization`, `limit_by_marking`, `start_agents`,
  `respond_to_prompt`,
  `get_agent_results`, `apply_insight`, `create_document_entity`, `configure_document_entity`,
  `set_category_color`, `arrange_page`, `render_visualization`); and a disposition-sentence template
  per mode.

- **References the skill ships:**
  - `references/disposition-wording.md` — the two closed disposition vocabularies (`A22`).
  - `references/screening-vocabulary.md` — the two `Suggested_Action` vocabularies and the
    domain-term glossary.
  - `references/thresholds.md` — the seed defaults for the five document properties and the rule
    that none may be hardcoded.

- **Assets the skill ships:** None.

- **Trust surface:** The mod is signed as one unit; trusting it enables both agents and the skill
  together.

---

## 5. Action Scripts

| Script name | ID | Purpose | Consumed by cards | What it does to the document |
|---|---|---|---|---|
| Apply valuation | `apply_valuation` | `explanation` | `portfolio_valuation.npv_ranking`, `portfolio_valuation.asset_detail_1` … `asset_detail_4` | Adds the eight valuation calculated columns to the fact table, registers four document properties, creates the *Screening ranking* page with a ranked bar chart and an action-mix bar chart, relates the fact table to the asset register. |
| Apply shortlist | `apply_shortlist` | `recommendation` | `portfolio_valuation.screening_shortlist` | Marks the actionable cohort; the sensitivity page's visuals are limited by that marking and re-scope with it. Writes no `WhereClauseExpression` and creates no visualization. **Order-dependent:** its predicate reads `Suggested_Action`, so `apply_valuation` must have run first; the script checks for the column and refuses with a diagnostic rather than writing an expression over a column that does not exist. |
| Show disposition drivers | `show_disposition_drivers` | `explanation` | `disposition_writer.disposition_drivers` | Creates the *Sensitivity and KPIs* and *Deal memo* pages; adds the six-bar tornado chart, the three KPI tiles, and the work-queue cross table that marks into both. |
| Record disposition | `record_disposition` | `recommendation` | `disposition_writer.deal_disposition` | **One atomic action:** applies the disposition filter, writes the sentence into a text area on the deal-memo page, and writes `dealDisposition`. Single undo step. |

### 5.1 Calculated column expressions (the Tier A core)

Produced by `buildValuationExpressions(resolved, params, rendering)` in `src/utils/screening.ts`,
which is called by **both** phases — the insight agent renders them with `"literal"` substitution
into a read-only `DataFlowBuilder`, and `apply_valuation` renders them with `"documentProperty"`
substitution into `DataTable.Columns.AddCalculatedColumn(...)`. One function, one source of truth.

Written below with the documentation column names; at runtime every `[name]` is substituted from the
resolved column map.

```
Deck_Price_USD
  (Case DocumentProperty("priceDeck")
     When "Strip"           Then [oil_price_strip_usd_bbl]
     When "Corporate High"  Then [oil_price_corp_high_usd_bbl]
     Else                        [oil_price_corp_low_usd_bbl]
   End)
  - [differential_usd_bbl]

Net_CF_USD
  [wi] * ([Deck_Price_USD] * [volume_boe] - [opex_usd] - [capex_usd] - [abandonment_usd])

Asset_Row_Share
  1 / (Count() OVER ([asset_id]))

NPV_MUSD
  Sum([Net_CF_USD] / Power(1 + DocumentProperty("discountRate") / 12, [month_index]))
    OVER ([asset_id]) / 1000000

PV10_MUSD
  Sum([Net_CF_USD] / Power(1 + 0.10 / 12, [month_index]))
    OVER ([asset_id]) / 1000000

Breakeven_USDbbl
  (Sum([wi] * ([opex_usd] + [capex_usd] + [abandonment_usd]) / Power(1 + 0.10 / 12, [month_index]))
     OVER ([asset_id]))
  / (Sum([wi] * [volume_boe] / Power(1 + 0.10 / 12, [month_index]))
     OVER ([asset_id]))

Payback_Months
  Min(If(Sum([Net_CF_USD]) OVER (Intersect([asset_id], AllPrevious([month_index]))) > 0,
         [month_index], 999))
    OVER ([asset_id])

Suggested_Action      -- Acquisition mode
  Case
    When Max(If([volume_boe] is null or [wi] <= 0, 1, 0)) OVER ([asset_id]) = 1
                                                          Then "Verify data"
    When [Breakeven_USDbbl] > 3 * DocumentProperty("breakevenThreshold")
                                                          Then "Verify data"
    When [NPV_MUSD] >= [asked_price_musd]                 Then "Bid"
    When [Breakeven_USDbbl] <= DocumentProperty("breakevenThreshold")
                                                          Then "Bid contingent"
    Else "Pass"
  End

Suggested_Action      -- Divestiture mode
  Case
    When Max(If([volume_boe] is null or [wi] <= 0, 1, 0)) OVER ([asset_id]) = 1
                                                          Then "Verify data"
    When [Breakeven_USDbbl] > 3 * DocumentProperty("breakevenThreshold")
                                                          Then "Verify data"
    When [Breakeven_USDbbl] > DocumentProperty("breakevenThreshold")
                                                          Then "Divest"
    When [NPV_MUSD] > 0                                   Then "Retain"
    Else "Optimise capex"
  End
```

Notes on the derivation, recorded so a reviewer can check the design rather than re-derive it:

- **The data-quality guard is windowed to the asset.** Every other input to `Suggested_Action` is
  already `OVER ([asset_id])` and therefore constant across the asset's rows; a row-level
  `[volume_boe] is null or [wi] <= 0` test is not, so it labelled the defective *months*
  `Verify data` and left the asset's remaining months carrying an action. One asset then showed two
  or three actions at once — visible as a bar split across colours, and as action counts that exceed
  the asset count. `Max(If(…, 1, 0)) OVER ([asset_id]) = 1` makes the verdict the asset's: one
  defective month condemns the asset, which is the intended reading of a screening gate.
- **`Deck_Price_USD` and `Net_CF_USD` are helper columns**, two beyond the five the BRS names. They
  exist so each of the five headline columns fits on a screen in the *Add Calculated Column* dialog.
  Both are in the `A5` allow-list.
- **`Asset_Row_Share` is plumbing, not a metric.** `NPV_MUSD` and `PV10_MUSD` are `OVER ([asset_id])`
  windows, so each asset's value repeats on every one of its monthly rows; summing one across the
  portfolio multiplies it by the month count. Weighting each row by `1 / (Count() OVER ([asset_id]))`
  fixes that — `Sum([NPV_MUSD] * [Asset_Row_Share])` is the portfolio NPV, and the weight
  re-evaluates against the visible rows, so it survives filtering. It exists **as a column** because
  Spotfire rejects the same divisor written inline: `Sum([NPV_MUSD] / (Count() OVER ([asset_id])))`
  is not a valid axis expression. `perAssetOnce()` in `src/utils/screening.ts` composes the
  multiplication; it applies to the analyst's asked-price column too, which is per-asset for the same
  reason. A chart whose category axis is already the asset needs none of this — plain `Avg(...)` says
  the same thing (§ *Per-script specification*, `apply_valuation` step 6).
- **`PV10_MUSD` and `Breakeven_USDbbl` discount at a fixed 10 %**, deliberately — they are the
  rate-independent comparators. Only `NPV_MUSD` follows `discountRate`.
- **The monthly discount factor is `Power(1 + r/12, month_index)`.** The build brief wrote
  `Power(1.10/12, …)` for the PV10 variants; that is an arithmetic slip (it discounts by a factor of
  0.0917 per month) and is corrected here.
- **`Payback_Months` clips at 999** via the `If(..., [month_index], 999)` else-branch. The sentinel
  is **evidence**, surfaced in the details table and on the card — it is deliberately *not* a
  `Verify data` trigger. See the correction note below.
- **The second `Verify data` predicate tests data quality, not economics.** The build brief routed
  `Payback_Months >= 999` to `Verify data`. That is wrong in the general case and was corrected
  here: an asset never repays its capex **exactly when** its breakeven exceeds the deck price, so
  the rule would swallow the entire divest cohort — the very cohort the divestiture screen exists
  to find. Against the sample data it classified 10–15 of 42 assets as `Verify data` and left
  `Divest` with two or three members. The predicate that actually captures the brief's *intent* —
  "the cost columns cannot be real" — is `Breakeven_USDbbl > 3 × breakevenThreshold`: a breakeven
  more than three times the screening deck is a data problem, not an uneconomic asset. It catches
  the seeded never-repays asset (breakeven $294/BOE against a $58/BOE deck) and leaves the genuine
  sub-breakeven cohort in `Divest`.
- **Acquisition degraded mode (`A23`):** when `askedPriceColumn` resolves to `""`, the builder emits
  `When [NPV_MUSD] > 0 Then "Bid"` in place of the asked-price comparison, and the card description
  says the bid test degraded.
- **`Optimise capex` is a rare branch by construction.** It requires a breakeven at or below the
  threshold together with a non-positive NPV, which the deck geometry makes uncommon — the threshold
  is seeded from the corporate-low deck while the divestiture screen prices at Strip, so an asset
  under the threshold is almost always NPV-positive at Strip. The branch is retained because it is
  the correct answer when the analyst lowers `breakevenThreshold` or screens at a weaker deck, and
  because a closed vocabulary with a silently unreachable member is worse than one the analyst can
  drive into. Against the shipped sample data it is empty; `data/README.md` says so.
- **Breakeven is closed-form** (`A9`). No solver appears anywhere in this design.

### 5.2 Tornado axis expressions (transient — nothing persisted)

Produced by `buildTornadoExpressions(resolved, params)`. Six bars on one chart, each a ΔNPV in $M
against the persisted `NPV_MUSD`. Pattern for the +10 % price bar; the other five substitute the
shocked term:

```
Sum([wi] * ([Deck_Price_USD] * 1.1 * [volume_boe] - [opex_usd] - [capex_usd] - [abandonment_usd])
      / Power(1 + DocumentProperty("discountRate") / 12, [month_index])) / 1000000
- Sum([NPV_MUSD] * [Asset_Row_Share])
```

**The baseline term is weighted by `Asset_Row_Share` on purpose.** `NPV_MUSD` is an
`OVER ([asset_id])` window, so it repeats on every monthly row; a bare `Sum([NPV_MUSD])` returns the
portfolio NPV multiplied by the month count (~60×), while the shocked term above is a genuine
row-level sum. Subtracting the two then yields ≈ −(portfolio NPV) for every bar, which reads as "all
six drivers are catastrophic and identical" — the signature of this bug. The weight is a calculated
column rather than an inline divisor because the inline form is not a valid expression (§5.1).

| Bar | Shocked term |
|---|---|
| Price +10 % | `[Deck_Price_USD] * 1.1` |
| Price −10 % | `[Deck_Price_USD] * 0.9` |
| Opex +10 % | `[opex_usd] * 1.1` |
| Opex −10 % | `[opex_usd] * 0.9` |
| Rate +1 pt | `DocumentProperty("discountRate") + 0.01` in the divisor |
| Rate −1 pt | `DocumentProperty("discountRate") - 0.01` in the divisor |

Sorted by absolute impact. The runbook calls `render_visualization` on this chart and reads the
plotted ΔNPV values back to name the dominant driver in prose (BRS §2, step 7).

### 5.3 KPI tile axis expressions (transient)

| Mode | Tile | Expression |
|---|---|---|
| Acquisition | Portfolio NPV ($M) | `Sum([NPV_MUSD] * [Asset_Row_Share])` |
| Acquisition | Value gap vs. ask ($M) | `Sum([NPV_MUSD] * [Asset_Row_Share]) - Sum([asked_price_musd] * [Asset_Row_Share])` |
| Acquisition | Assets clearing the bid test | `UniqueCount(If([Suggested_Action] = "Bid" or [Suggested_Action] = "Bid contingent", [asset_id]))` |
| Divestiture | Portfolio NPV ($M) | `Sum([NPV_MUSD] * [Asset_Row_Share])` |
| Divestiture | NPV released by divest cohort ($M) | `Sum(If([Suggested_Action] = "Divest", [NPV_MUSD] * [Asset_Row_Share]))` |
| Divestiture | Assets to divest | `UniqueCount(If([Suggested_Action] = "Divest", [asset_id]))` |

All three tiles are `axis-level` formatted per `A21`. The `Asset_Row_Share` weight and `UniqueCount`
are both there for the same reason: the fact table is asset-**months**, so a per-asset value summed
raw is inflated by the month count and a row count is not an asset count.

### Per-script specification

> **Implementation note:** Parameters for column names (type `String`) are resolved dynamically by
> the insight phase at runtime. The action script uses these values in expressions
> (e.g. `` `[${volumeColumn}]` ``) rather than hardcoding column names.
>
> All parameters are required — the runtime supports no optional parameters. The sentinel defaults
> below are what the insight phase passes when it has no real value.

#### Apply valuation

**(a) Data received from the insight agent**

| Parameter | Type | Origin in insight phase | Default when not available | How the action script uses it |
|---|---|---|---|---|
| `rankingTitle` | `String` | LLM-generated per-visualization title (≤5 words) for the ranking bar chart | `""` | `Visualization.Title` on the ranking chart |
| `rankingDescription` | `String` | LLM-generated per-visualization description (≤40 words) naming the resolved inputs, deck, rate, threshold, `n` | `""` | `Visualization.Description` + `ShowDescription = true` on the ranking chart |
| `actionMixTitle` | `String` | LLM-generated title for the action-mix chart | `""` | `Visualization.Title` on the action-mix chart |
| `actionMixDescription` | `String` | LLM-generated description for the action-mix chart | `""` | `Visualization.Description` + `ShowDescription = true` |
| `sourceTable` | `DataTable` | The resolved fact table node | (no default — must be a real node) | Target of `Columns.AddCalculatedColumn`; bound table for both charts; left side of the relation |
| `assetRegisterTable` | `String` | Name of the resolved asset register | `""` | Looked up with `TryGetValue`; related to `sourceTable` on the asset key when non-empty |
| `assetIdColumn` | `String` | Resolved | `""` | `OVER ([…])` partition in every expression; categorical axis on both charts |
| `monthIndexColumn` | `String` | Resolved | `""` | Discount exponent in every expression |
| `volumeColumn` | `String` | Resolved | `""` | Revenue term and the `Verify data` null test |
| `opexColumn` | `String` | Resolved | `""` | Cost term |
| `capexColumn` | `String` | Resolved | `""` | Cost term |
| `abandonmentColumn` | `String` | Resolved | `""` | Terminal liability term (`A8`) |
| `workingInterestColumn` | `String` | Resolved | `""` | Net-to-WI multiplier and the `wi <= 0` test |
| `priceStripColumn` | `String` | Resolved | `""` | `Strip` branch of `Deck_Price_USD` |
| `priceCorpLowColumn` | `String` | Resolved | `""` | `Else` branch of `Deck_Price_USD` |
| `priceCorpHighColumn` | `String` | Resolved | `""` | `Corporate High` branch of `Deck_Price_USD` |
| `differentialColumn` | `String` | Resolved | `""` | Subtracted from the deck price |
| `askedPriceColumn` | `String` | Resolved; `""` when no deals table (`A23`) | `""` | Acquisition `Bid` branch; empty triggers the degraded `NPV_MUSD > 0` branch |
| `screenMode` | `String` | Live `screenMode`, read through the reader helper | `"Acquisition"` | Selects the `Suggested_Action` expression and the ranking sort; seed value for `ensureDocumentProperty("screenMode")` |
| `priceDeck` | `String` | Resolved `PromptUser` answer (`A16`) | `"Corporate Low"` | Seed value for `ensureDocumentProperty("priceDeck")` |
| `discountRate` | `Real` | Live `discountRate`, read through the reader helper | `0.10` | Seed value for `ensureDocumentProperty("discountRate")` |
| `breakevenThreshold` | `Real` | Live `breakevenThreshold`, or the computed corporate-low mean when unregistered | `0` | Seed value for `ensureDocumentProperty("breakevenThreshold")`; `0` means "compute nothing, seed nothing" and the script skips the seed |
| `referenceLineValue` | `Real` | Divestiture: the breakeven threshold. Acquisition: `0` — each asset is compared against its own ask, plotted as a second bar. | `0` | Reference line on the ranking chart; `0` suppresses the line |
| `focusAsset` | `String` | `""` for `npv_ranking`; the asset key for each `asset_detail_*` sub-card | `""` | When non-empty, marks that asset's rows after the page is built so the analyst lands on it |

**(b) Recommendation-phase logic**

1. Validate the received parameters. If `sourceTable` is unresolvable or any of
   `assetIdColumn` / `monthIndexColumn` / `volumeColumn` / `opexColumn` / `capexColumn` /
   `workingInterestColumn` is `""`, `notifyError` with `T("script.apply_valuation.error.title")` and
   `T("script.apply_valuation.error.missingParams")` and abort.
2. **Register the four document properties, idempotently.** Call
   `ensureDocumentProperty(document, name, type, seed)` from `src/utils/documentProperties.ts` for
   `screenMode`, `discountRate`, `priceDeck` and `breakevenThreshold`. Each probes with
   `TryGetProperty` first and seeds only when absent, so a second run never overwrites the analyst's
   edit (`A11`–`A14`). Skip `breakevenThreshold` when the received value is `0`.
   **This script owns these four registrations** — no other script and no agent may register them.
3. **Add the eight calculated columns.** Call
   `buildValuationExpressions(resolvedNames, { screenMode, hasAskedPrice }, "documentProperty")` and
   for each returned `{ name, expression }`: probe `sourceTable.Columns.TryGetValue(name, …)`; when
   present, assign `.Expression` (so a re-run with a different `screenMode` rewrites
   `Suggested_Action` in place rather than colliding); when absent,
   `sourceTable.Columns.AddCalculatedColumn(name, expression)`. Order matters —
   `Deck_Price_USD` before `Net_CF_USD` before the five headline columns.
4. **Relate the fact table to the asset register.** When `assetRegisterTable` is non-empty and
   resolves, guard with `Relations.FindRelation(...)` and, when absent, call
   `document.Data.Relations.Add(sourceTable, registerTable, \`[${sourceTable.Name}].[${assetIdColumn}] = [${registerTable.Name}].[${assetIdColumn}]\`)`
   so marking propagates between the ranking chart and the register.
5. **Resolve the ranking page** with `addOrFindPage(document, T("script.apply_valuation.page.title"))`
   (`A20`). Set the page layout to side-by-side.
6. **Add the ranking bar chart.** `page.Visuals.AddNew(BarChart)`, bound to `sourceTable`.
   X axis `categoricalAxis(assetIdColumn)`; Y axis `Avg([NPV_MUSD])` in acquisition mode,
   `Avg([PV10_MUSD]) / Sum([${volumeColumn}])` in divestiture mode — `Avg` rather than `Sum` because
   the category axis already groups by asset and every valuation column is constant across that
   asset's monthly rows (§5.2). `SortedBars = true` sorts by value. Colour by
   `categoricalAxis("Suggested_Action")`.

   Two deviations from the original design, both recorded rather than silently applied:

   - **The default categorical palette is retained** (`// lint:keep-default-palette`). Mapping each
     vocabulary value to an explicit colour needs `CategoricalColorRule`'s `Item` indexer, which is
     not callable from TypeScript under the project's `TryGetValue`-only collection-access rule. The
     cohort is still the message — it drives the colour axis — but the specific hues are Spotfire's.
   - **Sort direction is not set per mode.** `BarChart` exposes `SortedBars` as a boolean with no
     ascending/descending control, so the mode difference lives entirely in the *expression* (NPV
     versus PV10 per BOE) and the reference line, which is where it belongs. Inverting the sign of
     the axis expression would flip the order but distort the numbers, and was rejected for that
     reason.

   Apply the `A21` axis-level format on `YAxis.Scale.Formatting`. Set `Title` / `Description` from
   `rankingTitle` / `rankingDescription`. Set `Data.MarkingReference` to
   `apply_valuation.marking.focusAsset` so selecting a bar propagates, through the relation, to the
   asset register. Then `ensureFilteringMarking(ranking, apply_valuation.marking.actionCohort)` and
   `LimitingMarkingsEmptyBehavior.ShowAll`: the ranking chart is **limited by** the action-mix
   chart's marking, so picking an action bar narrows the ranking to that bucket while nothing marked
   leaves the whole portfolio on screen — the state the card lands in.

   **Two markings, not one.** A visualization limited by the marking it also writes into collapses
   to whatever the analyst first clicks, so the action mix owns a second marking and the ranking
   chart keeps `focusAsset` for its own selections.
7. **Apply an explicit page layout.** `page.ApplyLayout(TileMode.Horizontally)` — the default layout
   fills slots in reverse `Visuals.AddNew` order, so a script that owns the page must own its
   reading order.
8. **Add the reference element** via `ranking.Layers.AddNewReferenceLayer()` — a **reference layer**,
   not a `FittingModels` line. A fitting-model line is a scalar: one value for the whole plot. A
   reference layer inherits the parent visualization's category axis, so
   `EvaluationModes = ReferenceValueEvaluationModes.Category` computes the expression **per bar**.
   - acquisition, when an asked-price column resolved: `Expression = "Avg([asked_price_musd])"`,
     `EvaluationModes = Category` — every asset is marked against **its own** ask, which is what the
     `Bid` branch of `Suggested_Action` tests. A portfolio-total line would compare a per-asset bar
     against a whole-package number and explain nothing. Omitted entirely when no deals table loaded
     (`A23`), because the bid test has degraded to "NPV above zero".
   - divestiture: `Expression = String(referenceLineValue)` (the breakeven threshold),
     `EvaluationModes = None` — one threshold applies to every asset, so a single line is correct.

   Set `Line.Enabled = true`, name the layer from the text bundle, and set `LegendItem.Visible = true`
   so the element is identified rather than being an unexplained mark on the plot.
9. **Add the action-mix bar chart.** `page.Visuals.AddNew(BarChart)`, X axis
   `categoricalAxis("Suggested_Action")`, Y axis `Count()`, coloured with the same palette. This is
   the "how much work, of what kind" read, and its `Data.MarkingReference` is
   `apply_valuation.marking.actionCohort` — the marking that limits the ranking chart. `Title` /
   `Description` from `actionMixTitle` / `actionMixDescription`.
10. **Land on the focus asset** when `focusAsset` is non-empty: `markRows(document, sourceTable,
    \`[${assetIdColumn}] = "${focusAsset}"\`)` using `ensureMarking` from `src/utils/markings.ts`.
11. **No happy-path notification.** The script creates two visualizations, so per the shared
    constraints it must not call `notifyInfo` on success — the charts and their descriptions are the
    confirmation. `notifyError` in the `catch` block remains.

**(c) Shared DataFlow reused from the insight phase**

| Builder utility | File | Deterministic supporting table name | Join keys back to source | Source-of-truth for | Output columns added |
|---|---|---|---|---|---|
| `buildValuationExpressions` | `src/utils/screening.ts` | **N/A — no supporting table.** The valuation lands as calculated columns on the analyst's own fact table (`A5`), which is what makes it visible in the *Add Calculated Column* dialog. | `VALUATION_JOIN_KEYS = ["asset_id"]` — used only for the fact-table ↔ asset-register relation in step 4. | Every expression in §5.1. The insight agent renders the same function's output with `"literal"` substitution into a read-only `DataFlowBuilder`; this script renders it with `"documentProperty"` substitution into `AddCalculatedColumn`. Byte-identical structure, one source of truth. | `Deck_Price_USD`, `Net_CF_USD`, `NPV_MUSD`, `PV10_MUSD`, `Breakeven_USDbbl`, `Payback_Months`, `Suggested_Action` |

#### Apply shortlist

**(a) Data received from the insight agent**

| Parameter | Type | Origin in insight phase | Default when not available | How the action script uses it |
|---|---|---|---|---|
| `sourceTable` | `DataTable` | The resolved fact table node | (no default) | Target of the marking |
| `assetIdColumn` | `String` | Resolved | `""` | Marking expression |
| `cohortFilterExpression` | `String` | Composed by the agent from the mode's vocabulary, e.g. `[Suggested_Action] = "Bid" OR [Suggested_Action] = "Bid contingent"` | `""` | The marking predicate. **References the live flag column directly** — no CSV of asset IDs is ever passed (`join-flags-on-source`) |
| `cohortCount` | `Integer` | Count of assets in the cohort | `0` | Interpolated into the confirmation notification |
| `screenMode` | `String` | Live property value | `"Acquisition"` | Selects which marking name to use |
| `priceDeck` | `String` | Resolved deck | `"Corporate Low"` | Interpolated into the confirmation notification |
| `breakevenThreshold` | `Real` | Live property value | `0` | Interpolated into the confirmation notification |

**(b) Recommendation-phase logic**

1. Validate. When `cohortFilterExpression` is `""`, `notifyInfo` with
   `T("script.apply_shortlist.info.noCohort")` and return — nothing is marked, and the absence is
   the signal (`A19` zero-count behaviour).
2. Mark the cohort rows using `ensureMarking(document, T("script.apply_shortlist.marking.cohort"))`
   (a `doNotTranslate` identifier per §6.5) and `SetSelection(cohortFilterExpression, sourceTable)`.

   **The marking is the whole narrowing mechanism.** The sensitivity page's tornado, KPI tiles and
   work queue are *limited by* this marking (`show_disposition_drivers`), so they re-scope to the
   cohort; the ranking page keeps the portfolio frame, where the cohort is already the colour axis.
   The card does **not** write `cohortFilterExpression` into each visualization's
   `WhereClauseExpression`: that re-cut views the analyst owns, silently and with no one-click way
   back. Clearing the marking restores the portfolio-wide story, which is what the confirmation
   notification tells the analyst.
3. **Emit a happy-path `notifyInfo`.** This script creates no visualization, so the notification is
   the only user-facing confirmation and is required:
   `T("script.apply_shortlist.info.applied", { count, mode, deck, threshold })`.

**(c) Shared DataFlow reused from the insight phase**

N/A — no DataFlow reuse required. The script neither materialises nor reads a table; it operates
entirely on the live flag column `Suggested_Action` that `apply_valuation` already added. This is the
`join-flags-on-source` payoff: the cohort re-categorises automatically when the analyst edits
`breakevenThreshold`, with no re-run of anything.

#### Show disposition drivers

**(a) Data received from the insight agent**

| Parameter | Type | Origin in insight phase | Default when not available | How the action script uses it |
|---|---|---|---|---|
| `tornadoTitle` | `String` | LLM-generated title for the tornado chart | `""` | `Visualization.Title` |
| `tornadoDescription` | `String` | LLM-generated description naming the three shocks and `n` | `""` | `Visualization.Description` + `ShowDescription = true` |
| `kpiTitle` | `String` | LLM-generated title for the KPI panel | `""` | `Visualization.Title` on the KPI chart |
| `kpiDescription` | `String` | LLM-generated description for the KPI panel | `""` | `Visualization.Description` + `ShowDescription = true` |
| `driverDetailTitle` | `String` | LLM-generated title for the driver details table | `""` | `Visualization.Title` |
| `driverDetailDescription` | `String` | LLM-generated description for the driver details table | `""` | `Visualization.Description` + `ShowDescription = true` |
| `sourceTable` | `DataTable` | The resolved fact table node | (no default) | Bound table for all three visuals |
| `assetIdColumn` | `String` | Resolved | `""` | Categorical axis on the details visualisation |
| `monthIndexColumn` | `String` | Resolved | `""` | Discount exponent in the tornado expressions |
| `volumeColumn` | `String` | Resolved | `""` | Revenue term |
| `opexColumn` | `String` | Resolved | `""` | Cost term and the opex shock |
| `capexColumn` | `String` | Resolved | `""` | Cost term |
| `abandonmentColumn` | `String` | Resolved | `""` | Terminal liability term |
| `workingInterestColumn` | `String` | Resolved | `""` | Net-to-WI multiplier |
| `askedPriceColumn` | `String` | Resolved; `""` when absent | `""` | Acquisition value-gap KPI tile; empty suppresses that tile |
| `screenMode` | `String` | Live property value | `"Acquisition"` | Selects the KPI tile set (§5.3) |
| `discountRate` | `Real` | Live property value | `0.10` | Centres the rate shock; used only to compose expressions, never registered here |
| `priceShockPct` | `Real` | Fixed sensitivity frame | `0.10` | ±10 % price bars |
| `opexShockPct` | `Real` | Fixed sensitivity frame | `0.10` | ±10 % opex bars |
| `rateShockPoints` | `Real` | Fixed sensitivity frame | `0.01` | ±1 point rate bars |
| `topDriverName` | `String` | Ranked first by absolute ΔNPV in the insight phase | `""` | Interpolated into the details visualisation's description and used to filter it |
| `topDriverImpactMusd` | `Real` | The ΔNPV of the top driver, $M | `0` | Interpolated into the description |

**(b) Recommendation-phase logic**

1. Validate; on missing parameters `notifyError` and abort.
2. Resolve the sensitivity page with
   `addOrFindPage(document, T("script.show_disposition_drivers.page.sensitivity"))`; set the layout
   to stacked so the tornado sits above the KPI row.
3. **Add the tornado chart.** `page.Visuals.AddNew(BarChart)` bound to `sourceTable`, horizontal
   orientation. Compose the six Y-axis expressions from
   `buildTornadoExpressions(resolvedNames, { discountRate, priceShockPct, opexShockPct, rateShockPoints })`
   (§5.2) and set them as the chart's value-axis expression list; the X axis is the categorical
   driver label. Sort by absolute impact descending. Apply the `A21` axis-level format `$#,##0.0`
   and a diverging red/green colour rule on the sign of the bar. Set `Title` / `Description`.
4. **Add the KPI tiles.** A second `BarChart` in KPI-tile configuration (three bars, one per tile)
   with the mode's expressions from §5.3. Suppress the value-gap tile when `askedPriceColumn` is
   `""`. Apply axis-level formats. Set `Title` / `Description`.
5. **Add the work-queue cross table** on the *same* page: a `CrossTablePlot` bound to `sourceTable`
   with the row axis `<[Suggested_Action] NEST [asset_id]>`, the column axis
   `<[Axis.Default.Names]>`, and the cell-value axis
   `Avg([NPV_MUSD]) · Avg([Breakeven_USDbbl]) · Avg([Payback_Months])` — the analyst reads it
   top-to-bottom as a work queue grouped by action class (`actionable-recommendations`). A
   `TablePlot` is wrong here: `sourceTable` is the asset-months fact table, so a row-per-record
   table repeats every asset 60 times, while the four outcome columns are `OVER ([asset_id])`
   constants. Aggregating to one row per asset collapses the duplication, and `Avg` of a per-asset
   constant is that constant. Grand totals are suppressed. Set `Title` / `Description` interpolating
   `topDriverName` and `topDriverImpactMusd`.
6. **Wire the marking.** The cross table takes the shortlist marking as its `Data.MarkingReference`
   — it is the marking *source*. The tornado and the KPI tiles take the same marking as a *limiting*
   selection via `ensureFilteringMarking`, with `Data.LimitingMarkingsEmptyBehavior = ShowAll` so an
   empty marking yields the portfolio-wide frame rather than an empty chart. For the KPI tiles this
   must be done **per tile** — `for (const t of kpi.KpiCollection) … t.Visualization.Data …` — because
   a `KpiChart`'s own `Data` node is a dead slot that each tile rebinds; setting the marking on the
   outer chart is silently ignored. Marking rows in the queue therefore re-runs the sensitivity frame
   on those assets. All three visuals must share one page: marking is a document-wide selection, and
   a marking source the analyst has to change pages to reach is not a workflow. Apply the layout last,
   once all three visuals exist.
7. Look the deal-memo page up with `findPage` — **never** `addOrFindPage`. Creating it here would
   leave the analyst an empty tab before any disposition exists; `record_disposition` creates it when
   there is something to put on it. If the page is already there, clear any `Table` / `CrossTable` on
   it, so a document built before the queue moved to the sensitivity page does not keep a stale copy.
8. No happy-path notification — three visualizations were created.

**(c) Shared DataFlow reused from the insight phase**

| Builder utility | File | Deterministic supporting table name | Join keys back to source | Source-of-truth for | Output columns added |
|---|---|---|---|---|---|
| `buildTornadoExpressions` | `src/utils/screening.ts` | N/A — the tornado is six axis expressions; nothing is persisted. | N/A | The six ΔNPV expressions in §5.2, used by `disposition_writer` to read the values and by this script to plot them. | None — transient. |

#### Record disposition

**(a) Data received from the insight agent**

| Parameter | Type | Origin in insight phase | Default when not available | How the action script uses it |
|---|---|---|---|---|
| `memoTitle` | `String` | LLM-generated title for the text area | `""` | `Visualization.Title` on the text area |
| `memoDescription` | `String` | LLM-generated description for the text area | `""` | `Visualization.Description` + `ShowDescription = true` |
| `sourceTable` | `DataTable` | The resolved fact table node | (no default) | Target of the deal-scope marking |
| `dispositionSentence` | `String` | The drafted sentence from §9 "Disposition drafting", after the analyst's optional edit | `""` | Written to the text area and to `dealDisposition`. `""` aborts — the script never records an empty disposition |
| `dispositionFilterExpression` | `String` | The resolved deal scope — marked asset ids, else the mode's cohort predicate | `""` | `DataMarkingSelection.SetSelection`, then captured into the disposition bookmark; `""` skips the scope step but still records the sentence |
| `cohortCount` | `Integer` | Assets the sentence describes | `0` | Interpolated into the memo body |
| `dealAssetIds` | `String` | Comma-joined ids of the scoped assets, from `readPortfolio` | `""` | The roster printed in the memo and stamped into `dealDisposition` |
| `dealScopeSource` | `String` | `"marking"` or `"cohort"` | `""` | Selects the sentence naming how the deal was scoped |
| `screenMode` | `String` | Live property value | `"Acquisition"` | Interpolated into the memo body |
| `priceDeck` | `String` | Live property value | `"Corporate Low"` | Interpolated into the memo body |
| `discountRate` | `Real` | Live property value | `0.10` | Interpolated into the memo body |
| `breakevenThreshold` | `Real` | Live property value | `0` | Interpolated into the memo body |
| `topDriverName` | `String` | The dominant sensitivity driver | `""` | Interpolated into the memo body |
| `topDriverImpactMusd` | `Real` | Its ΔNPV in $M | `0` | Interpolated into the memo body |

**(b) Recommendation-phase logic**

The three writes below happen inside **one** accepted action and therefore land as a **single undo
step** — this is the residual capability that justifies the `disposition_writer` agent (`A3`). The
script performs no lookup that could fail midway.

**This script owns the deal-memo page.** `show_disposition_drivers` deliberately does *not* create
it: an explanation card that opens a blank page shows the analyst an empty tab before any disposition
exists. The page comes into being on the first recorded disposition and not before.

1. Validate. When `dispositionSentence` is `""`, `notifyError` with
   `T("script.record_disposition.error.emptyDisposition")` and abort **before** any write, so a
   failed draft cannot half-apply.
2. **Write 1 — the deal scope, as a bookmark.** When `dispositionFilterExpression` is non-empty,
   `SetSelection` it on the `script.record_disposition.marking.dealScope` marking, then capture a
   bookmark named `T("script.record_disposition.bookmark.name", { mode, recordedAt })` over
   `MarkedRecords | FilterSettings | Properties | ActivePage` via
   `AnalysisApplication.GetService(BookmarkManager)`. The name carries the record time, so each
   recorded disposition leaves its own bookmark and the analyst can walk back to an earlier one
   rather than finding it overwritten.

   **Why a bookmark and not `WhereClauseExpression`.** Recording a disposition is an act of
   *writing down* what was decided, not of re-cutting the analysis. Pushing the predicate into the
   `WhereClauseExpression` of every visualization bound to the fact table silently rewrote views the
   analyst owns and left no way back short of undo. A bookmark stores the same scope beside those
   views and is re-applied on demand.
3. **Write 2 — the text area.** Resolve the deal-memo page with
   `addOrFindPage(document, T("script.record_disposition.page.dealMemo"))` (the same
   `doNotTranslate` key value as `show_disposition_drivers` uses when it looks for a stale work queue
   — they must match). Add or reuse a `HtmlTextArea` and set its content from
   `T("script.record_disposition.memo.body", { sentence, mode, deck, rate, threshold, count, driver, impact, scope, assets, recordedAt })`.
   The roster is HTML-escaped; `recordedAt` is `YYYY-MM-DD HH:MM UTC`, deliberately locale-independent
   so the record reads identically wherever it is opened. Set `Title` / `Description` from `memoTitle`
   / `memoDescription`.

   **Why the stamp and the roster.** The memo is a snapshot (`A15`) and the bookmark that accompanies
   it can be re-applied, re-cut or deleted later. Without the record time and the explicit asset list,
   nothing on the page says *which* deal was signed or *when* — the reader is left inferring it from a
   selection that may since have moved.

   When a bookmark was captured, dock and show `PanelTypeIdentifiers.BookmarkPanel2` on the deal-memo
   page, adding the panel when the page has none. The memo's copy directs the analyst to apply the
   bookmark, so the panel holding it has to be on screen where they read that. Set `PanelState` to
   `Docked` before `Visible` — `Visible` is disregarded while a panel is a popover.
4. **Write 3 — the document property.** `setDocumentProperty(document, "dealDisposition", …)` with
   the sentence, the timestamp and the roster composed by
   `T("script.record_disposition.property.value", …)`. The property carries all three because it
   outlives the text area and has to stand alone as the record. This is the one property whose
   overwrite is intentional (`A15`); it is gated behind the runbook's confirmation step, so it is
   never silent.
5. No happy-path notification — a visualization was created.

**(c) Shared DataFlow reused from the insight phase**

N/A — no DataFlow reuse required. The script reads no data; it marks on the live
`Suggested_Action` column and writes text.

### Shared Data Pipelines (insight → action reuse)

| Pipeline name | Builder utility (§8) | Supporting table name | Join keys back to source | Consumed by insight agent(s) | Re-executed by action script(s) | Output columns | Format strategy |
|---|---|---|---|---|---|---|---|
| `valuation-expressions` | `buildValuationExpressions` in `src/utils/screening.ts` | **N/A — by design.** The valuation persists as calculated columns on the analyst's own fact table (`A5`), not as a derived supporting table. That is what satisfies the acceptance criterion "every persisted number can be opened in *Add Calculated Column*". | `VALUATION_JOIN_KEYS = ["asset_id"]` (fact table ↔ asset register relation only) | `portfolio_valuation` — renders the expressions with `"literal"` substitution into a read-only `DataFlowBuilder` and reads the per-asset values; `disposition_writer` — reads the persisted columns | `apply_valuation` — renders the same expressions with `"documentProperty"` substitution into `DataTable.Columns.AddCalculatedColumn`. `apply_shortlist` and `record_disposition` consume the resulting `Suggested_Action` column directly. | `Deck_Price_USD`, `Net_CF_USD`, `NPV_MUSD`, `PV10_MUSD`, `Breakeven_USDbbl`, `Payback_Months`, `Suggested_Action` | `axis-level` (`A21`) — the bound table is the analyst's, so column-level formatting is prohibited |
| `tornado-expressions` | `buildTornadoExpressions` in `src/utils/screening.ts` | N/A — transient axis expressions | N/A | `disposition_writer` — reads the six ΔNPV values through a read-only `DataFlowBuilder` | `show_disposition_drivers` — plots the same six expressions as chart axes | None persisted | `axis-level` (`A21`) |

**Parity note.** The usual mechanism for insight ↔ action parity is a shared `DataFlow` builder plus
a deterministic supporting-table name. This design uses a deliberate variant: the shared artefact is
the **expression set**, and both phases call the same builder function. The insight phase feeds the
strings to `AddCalculatedColumnTransformation` inside a read-only flow; the action script feeds the
same strings to `AddCalculatedColumn` on the live table. The arithmetic is performed by the Spotfire
expression engine in both cases, so the numbers cannot diverge — and no TypeScript numerical utility
exists to diverge *from* (`A2`). The two renderings (`"literal"` vs `"documentProperty"`) differ only
in how the three steering values are substituted, and the literal rendering uses exactly the values
`apply_valuation` will seed, so first-run numbers agree by construction.

---

## 6. User-visible text inventory

### 6.1 Insight agents (`agent.*`)

Both agents share the `agent.*` namespace, disambiguated by a per-agent segment.

| Key | Sink | Purpose / Constraint |
|---|---|---|
| `agent.portfolioValuation.displayName` | interpolated into `agent.portfolioValuation.headline.template` | The agent's user-facing name. |
| `agent.portfolioValuation.progress.resolvingColumns` | `context.ReportProgress` | ≤ 50 chars. |
| `agent.portfolioValuation.progress.promptingDeck` | `context.ReportProgress` | ≤ 50 chars. |
| `agent.portfolioValuation.progress.valuing` | `context.ReportProgress` | ≤ 50 chars. |
| `agent.portfolioValuation.progress.composingNarrative` | `context.ReportProgress` | ≤ 50 chars. |
| `agent.portfolioValuation.headline.template` | `context.ReportResult` 1st arg | Interpolates `${assetCount}`, `${monthCount}`, `${deck}`, `${ratePct}`, `${portfolioNpvMusd}`, `${verifyCount}`. Leads with the outcome figure per `A17`. |
| `agent.portfolioValuation.summary.acquisition` | `context.ReportResult` 2nd arg | Interpolates `${valueGapMusd}`, `${bidCount}`, `${assetCount}`. |
| `agent.portfolioValuation.summary.divestiture` | `context.ReportResult` 2nd arg | Interpolates `${divestCount}`, `${assetCount}`, `${deck}`. |
| `agent.portfolioValuation.summary.degradedNoDeals` | appended to the summary | Names the degraded bid test (`A23`). |
| `agent.portfolioValuation.fallback.headlineSummary` | LLM-fallback path | Used when the narrative call fails or returns invalid JSON. |
| `agent.portfolioValuation.prompt.priceDeck.question` | `PromptUser` question | "Value against which price deck?" (`A16`). |
| `agent.portfolioValuation.prompt.priceDeck.optionStrip` | `PromptUser` option | `doNotTranslate: true` — must match the deck name the expressions switch on. |
| `agent.portfolioValuation.prompt.priceDeck.optionCorpLow` | `PromptUser` option | `doNotTranslate: true`. |
| `agent.portfolioValuation.prompt.priceDeck.optionCorpHigh` | `PromptUser` option | `doNotTranslate: true`. |
| `agent.portfolioValuation.error.noFactTable.{title,body}` | `ReportResult` error path | Zero-entity `TextInsight` (`A10`). Body names the shape that was looked for. |
| `agent.portfolioValuation.error.lowConfidence.{title,body}` | `ReportResult` error path | Interpolates `${confidence}`, `${role}`, `${candidates}`. |
| `agent.portfolioValuation.error.rateOutOfBounds.message` | `throw new Error(T(...))` | Interpolates `${rate}`; bounds from `A12`. |
| `agent.portfolioValuation.error.tooFewMonths.{title,body}` | `ReportResult` error path | Interpolates `${assetId}`, `${months}`, `${floor}` (`A19`). |
| `agent.portfolioValuation.error.tooFewAssets.{title,body}` | `ReportResult` error path | Interpolates `${count}`, `${floor}`. |
| `agent.portfolioValuation.error.generic.{title,body}` | outer `catch` | Body interpolates `${message}`. |
| `agent.card.npvRanking.{title,description,decisionQuestion,nextAction}` | LLM-fallback per-card | Title ≤ 5 words, description ≤ 20 words. The description is the one question the card answers (`actionable-recommendations`). |
| `agent.card.npvRanking.viz.{rankingTitle,rankingDescription,actionMixTitle,actionMixDescription}` | LLM-fallback per-card | Per-visualization annotations passed to `apply_valuation`. |
| `agent.card.assetDetail.{title,description}` | LLM-fallback per-card | Interpolates `${assetName}`, `${npvMusd}`, `${breakeven}`. |
| `agent.card.screeningShortlist.{title,description,decisionQuestion,nextAction}` | LLM-fallback per-card | Interpolates `${count}`, `${assetCount}`, `${deck}`, `${verifyCount}`. |
| `agent.dispositionWriter.displayName` | interpolated into its headline template | |
| `agent.dispositionWriter.progress.readingSensitivity` | `context.ReportProgress` | ≤ 50 chars. |
| `agent.dispositionWriter.progress.draftingDisposition` | `context.ReportProgress` | ≤ 50 chars. |
| `agent.dispositionWriter.headline.template` | `context.ReportResult` 1st arg | Interpolates `${topDriver}`, `${topDriverImpactMusd}`. |
| `agent.dispositionWriter.summary.acquisition` | `context.ReportResult` 2nd arg | Interpolates `${valueGapMusd}`, `${bidCount}`, `${assetCount}`, `${deck}`. |
| `agent.dispositionWriter.summary.divestiture` | `context.ReportResult` 2nd arg | Interpolates `${divestCount}`, `${assetCount}`, `${deck}`. |
| `agent.dispositionWriter.fallback.headlineSummary` | LLM-fallback path | |
| `agent.dispositionWriter.error.noValuationColumns.{title,body}` | `ReportResult` error path | "Run the valuation first" — lists the missing `A5` columns. |
| `agent.dispositionWriter.error.tooFewAssetsForTornado.{title,body}` | `ReportResult` error path | Interpolates `${count}`, `${floor}`. |
| `agent.dispositionWriter.error.verifyCohortTooLarge.{title,body}` | `ReportResult` error path | Interpolates `${verifyCount}`, `${assetCount}`; names what to fix first. |
| `agent.dispositionWriter.error.generic.{title,body}` | outer `catch` | Body interpolates `${message}`. |
| `agent.card.dispositionDrivers.{title,description,decisionQuestion,nextAction}` | LLM-fallback per-card | Interpolates the three shock magnitudes and `${topDriverImpactMusd}`. |
| `agent.card.dispositionDrivers.viz.{tornadoTitle,tornadoDescription,kpiTitle,kpiDescription,driverDetailTitle,driverDetailDescription}` | LLM-fallback per-card | |
| `agent.card.dealDisposition.{title,description,decisionQuestion,nextAction}` | LLM-fallback per-card | Interpolates `${sentence}`. |
| `agent.card.dealDisposition.viz.{memoTitle,memoDescription}` | LLM-fallback per-card | |
| `agent.disposition.acquisition.bidAtPrice` | disposition vocabulary (`A22`) | `Bid at $${pricePerBoe}/BOE`. |
| `agent.disposition.acquisition.bidContingentCapex` | disposition vocabulary | `Bid contingent on capex cap`. |
| `agent.disposition.acquisition.passBreakeven` | disposition vocabulary | `Pass — breakeven above corporate low`. |
| `agent.disposition.acquisition.insufficientData` | disposition vocabulary — **escape hatch** | `Insufficient data — verify and re-screen`. |
| `agent.disposition.divestiture.divestBelowBreakeven` | disposition vocabulary | `Divest — ${count} assets below breakeven at the ${deck} deck`. |
| `agent.disposition.divestiture.divestContingentAbandonment` | disposition vocabulary | `Divest contingent on abandonment liability transfer`. |
| `agent.disposition.divestiture.retainPositiveNpv` | disposition vocabulary | `Retain — portfolio NPV positive at the corporate-low deck`. |
| `agent.disposition.divestiture.insufficientData` | disposition vocabulary — **escape hatch** | `Insufficient data — verify and re-screen`. |

### 6.2 Action scripts (`script.<script-id>.*`)

| Script | Key (relative) | Sink | Notes |
|---|---|---|---|
| `apply_valuation` | `error.title` | `notifyError` 2nd arg | |
| `apply_valuation` | `error.missingParams` | `notifyError` 3rd arg | |
| `apply_valuation` | `error.tableNotFound.message` | `throw new Error(T(...))` | Interpolates `${tableName}`. |
| `apply_valuation` | `error.columnAddFailed.message` | `throw new Error(T(...))` | Interpolates `${column}`, `${expression}`. |
| `apply_valuation` | `page.title` | `addOrFindPage` 2nd arg | `doNotTranslate: true`. "Screening ranking". |
| `apply_valuation` | `marking.focusAsset` | `ensureMarking` 2nd arg | `doNotTranslate: true`. |
| `apply_valuation` | `marking.actionCohort` | `ensureMarking` 2nd arg | `doNotTranslate: true`. |
| `apply_valuation` | `referenceLayer.askedPrice` | `FittingModels.AddHorizontalLine(...).CustomDisplayName` | |
| `apply_valuation` | `referenceLayer.breakevenThreshold` | `FittingModels.AddHorizontalLine(...).CustomDisplayName` | |
| `apply_valuation` | `coloring.verifyData` | `setCategoryColors` key | `doNotTranslate: true` — must equal the `Suggested_Action` value. |
| `apply_valuation` | `coloring.bid` / `coloring.bidContingent` / `coloring.pass` | `setCategoryColors` keys | `doNotTranslate: true`. |
| `apply_valuation` | `coloring.retain` / `coloring.optimiseCapex` / `coloring.divest` | `setCategoryColors` keys | `doNotTranslate: true`. |
| `apply_shortlist` | `error.title` | `notifyError` 2nd arg | |
| `apply_shortlist` | `error.missingParams` | `notifyError` 3rd arg | |
| `apply_shortlist` | `info.noCohort` | `notifyInfo` 3rd arg | The empty-cohort branch (`A19`). |
| `apply_shortlist` | `info.applied` | `notifyInfo` 3rd arg | Required — no visualization is created. Interpolates `${count}`, `${mode}`, `${deck}`, `${threshold}`. |
| `apply_shortlist` | `marking.cohort` | `ensureMarking` 2nd arg | `doNotTranslate: true`. |
| `show_disposition_drivers` | `error.title` | `notifyError` 2nd arg | |
| `show_disposition_drivers` | `error.missingParams` | `notifyError` 3rd arg | |
| `show_disposition_drivers` | `page.sensitivity` | `addOrFindPage` 2nd arg | `doNotTranslate: true`. "Sensitivity and KPIs". |
| `show_disposition_drivers` | `page.dealMemo` | `addOrFindPage` 2nd arg | `doNotTranslate: true`. "Deal memo". **Must equal `script.record_disposition.page.dealMemo`.** |
| `show_disposition_drivers` | `driver.priceUp` / `priceDown` / `opexUp` / `opexDown` / `rateUp` / `rateDown` | tornado categorical axis labels | Interpolate the shock magnitudes. |
| `show_disposition_drivers` | `tile.portfolioNpv` / `tile.valueGap` / `tile.bidCount` | KPI categorical axis labels | Acquisition tiles (§5.3). |
| `show_disposition_drivers` | `tile.npvReleased` / `tile.divestCount` | KPI categorical axis labels | Divestiture tiles. |
| `show_disposition_drivers` | `column.npv` / `column.breakeven` / `column.payback` | work-queue cross table cell-value axis aliases | |
| `show_disposition_drivers` | `detail.title` | `applyVizContext` 2nd arg | |
| `show_disposition_drivers` | `detail.description` | `applyVizContext` 3rd arg | Interpolates `${topDriverName}`, `${topDriverImpactMusd}`. |
| `show_disposition_drivers` | `detail.emptyMessage` | removed | The queue is the marking source, not a limited visual, so the message could never render. |
| `record_disposition` | `error.title` | `notifyError` 2nd arg | |
| `record_disposition` | `error.missingParams` | `notifyError` 3rd arg | |
| `record_disposition` | `error.emptyDisposition` | `notifyError` 3rd arg | The pre-write abort in step 1. |
| `record_disposition` | `page.dealMemo` | `addOrFindPage` 2nd arg | `doNotTranslate: true`. Must equal `script.show_disposition_drivers.page.dealMemo`. |
| `record_disposition` | `memo.body` | `HtmlTextArea.HtmlContent` | Interpolates `${sentence}`, `${mode}`, `${deck}`, `${rate}`, `${threshold}`, `${count}`, `${driver}`, `${impact}`, `${scope}`, `${assets}`, `${recordedAt}`. |
| `record_disposition` | `memo.scope.marked` / `memo.scope.cohort` | `${scope}` in `memo.body` | Selected by `dealScopeSource`. Literal `T(…)` calls in a ternary — `check:text` cannot resolve a computed key. |
| `record_disposition` | `memo.assets.none` | `${assets}` in `memo.body` | Empty-roster fallback. |
| `record_disposition` | `property.value` | `dealDisposition` value | Interpolates `${sentence}`, `${recordedAt}`, `${count}`, `${assets}`. |
| `record_disposition` | `memo.heading` | `HtmlTextArea.HtmlContent` | |

### 6.3 LLM tone & style (insight agents only)

| Resource | Purpose |
|---|---|
| `resources/text/llm-tone.en.md` | Voice and tone for a deal-screening audience: plain, numeric, no hedging, never enthusiastic about a recommendation. States that the model reports figures it is given and never derives one. |
| `resources/text/llm-style.en.json` | `cardTitleMaxLength: 5` words · `cardDescriptionMaxLength: 20` words · `headlineSummary.constraint: "lead with the portfolio NPV figure in $M"` · `decisionQuestion.constraint: "ends with ?"` · `nextAction.constraint: "starts with an imperative verb"` · per-card hints for `npvRanking`, `assetDetail`, `screeningShortlist`, `dispositionDrivers`, `dealDisposition`. |

### 6.4 Key naming convention

`<scope>.<element>.<role>` in lower-camelCase. Scope is `mod`, `agent`, or `script.<script-id>`.
Because this mod ships two agents, the `agent` scope carries an agent segment
(`agent.portfolioValuation.*`, `agent.dispositionWriter.*`) except for the shared `agent.card.*` and
`agent.disposition.*` buckets, which are keyed by card id and vocabulary entry respectively.

### 6.5 `doNotTranslate` policy

`doNotTranslate: true` is set on every key that is a document-object identifier or a value the
Spotfire expression engine compares by string equality:

- Page titles passed to `addOrFindPage` — `apply_valuation.page.title`,
  `show_disposition_drivers.page.sensitivity`, `show_disposition_drivers.page.dealMemo`,
  `record_disposition.page.dealMemo`.
- Marking names — `apply_valuation.marking.focusAsset`, `apply_valuation.marking.actionCohort`,
  `apply_shortlist.marking.cohort`.
- **Every `coloring.*` key**, because those strings must equal the literal values the
  `Suggested_Action` expression emits. Translating them silently breaks the colour rules.
- **Every `prompt.priceDeck.option*` key**, because the answer is compared against the deck names the
  `Deck_Price_USD` `Case` expression switches on.

---

## 7. Algorithms & Data Functions

**N/A — this project ships no data functions.**

The solution is held at **Tier A — Spotfire expressions only** (`A2`). No Python, no `.sfd`, no
`datafunction/` directory. Every number the mod persists is a Spotfire calculated column whose
expression the analyst can open in the *Add Calculated Column* dialog; every number the mod plots
without persisting is an axis expression. The complete algorithmic content of the mod is therefore
the expression set in §5.1 (persisted), §5.2 (tornado) and §5.3 (KPI tiles), reproduced there
verbatim.

Three consequences a reviewer should check:

1. **No numerical utility in `src/utils/`.** A bundled TypeScript numerical utility is the Tier C
   marker and is explicitly out of scope. `src/utils/screening.ts` composes expression *strings*,
   holds vocabularies and document-property metadata, and computes nothing. §8 restates this.
2. **No solver.** Breakeven has a closed form because NPV is linear in price (`A9`). Payback is a
   windowed `Min`, not a search. If a future requirement needs an iterative method, it is a scope
   change — not a licence to add a numerical utility.
3. **The `run_sql` boundary.** Flat aggregation (`Count` / `Sum` / `Avg` / `Min` / `Max`) that the
   *skill runbook* needs is a `run_sql` step so the predicate lands on the tool log — this is the
   data-quality gate and nothing else. Time-windowed and distribution statistics (`OVER`,
   `Intersect`, `AllPrevious`) are axis or column expressions, because `run_sql` guarantees no
   window functions and no correlated subqueries. Neither agent nor action script can call `run_sql`
   at all — it is an orchestrator tool.

The `init-project` Python virtual environment and the root `requirements.txt` were deliberately
skipped for the same reason; recorded here as the TDD note that step called for.

---

## 8. Utilities

### Existing utilities to reuse or extend

| Utility class / function | File | Reuse as-is? | Changes needed |
|---|---|---|---|
| `VisualizationContext` | `src/utils/visualization.ts` | Extend | Add `categoricalAxis` usage for the bar-chart X axes and a `setCategoryColors` helper for the two `Suggested_Action` palettes. Neither agent calls `FromVisualization()` — both are portfolio-scan (`A10`). |
| `readDataFromReader`, `buildAndExecuteFlow` | `src/utils/dataflow.ts` | Yes | Used by both agents to execute the read-only expression flows. |
| `ensureDocumentProperty`, `setDocumentProperty`, `tryGetDocumentProperty` | `src/utils/documentProperties.ts` | Yes | The idempotent seed-on-first-registration contract all five properties depend on. |
| `resolveColumns`, `chatCompletion`, `parseStructuredResponse` | `src/utils/llm.ts` | Extend | Extend `resolveColumns`' system prompt for the thirteen A&D roles in §4. |
| `zodToJsonSchema`, `parseAnswer` | `src/utils/schema.ts` | Yes | |
| `ensureMarking`, `markRows` | `src/utils/markings.ts` | Yes | `ensureFilteringMarking` wires the tornado and the KPI tiles as limiting-marking consumers of the work queue. |
| `notifyInfo`, `notifyError` | `src/utils/notifications.ts` | Yes | |
| `addOrFindPage` | `src/utils/page.ts` | Extend | The idempotent page resolver `A20` requires, plus a read-only `findPage` so a script can touch a page it does not own without creating an empty one. |
| `ensureRelation`, `findRelation` | `src/utils/relations.ts` | Yes | Fact table ↔ asset register. |
| `getImportContext` | `src/utils/services.ts` | Yes | Needed to build every `DataFlowBuilder`. |
| `getTableByName`, `getColumnByName` | `src/utils/tables.ts` | Extend | Add `tryGetCalculatedColumn` / `addOrUpdateCalculatedColumn` so `apply_valuation` step 3 is idempotent. |
| `readSvgFromFile` | `src/utils/thumbnail.ts` | Extend | Add a sparkline composer for the `asset_detail_*` `CustomIcon` thumbnails. |
| `promptUserChoice` | `src/utils/userInteraction.ts` | Yes | The two-step prompt + null-on-cancel contract for `A16`. Free-text is disabled. |
| `loadTextBundle`, `loadLlmTone`, `loadLlmStyle` | `src/utils/text.ts` | Yes | |
| `createLibraryDataSearchTool` | — | **Not used** | No library access; `LibraryRead` is not requested. |
| `executeMultiInputDataFunction` | — | **Not used** | No data functions (`A2`). `src/utils/datafunction.ts` and `src/utils/library.ts` must not be seeded into this project. |

### New utilities needed

| Utility name | File | Purpose | Used by (scripts) |
|---|---|---|---|
| `buildValuationExpressions` (+ `VALUATION_COLUMNS`, `VALUATION_JOIN_KEYS`) | `src/utils/screening.ts` | Cross-phase **expression** builder — the single source of truth for the seven calculated-column expressions in §5.1. Takes the resolved column map, the screen mode, and a `"literal"` / `"documentProperty"` rendering flag; returns an ordered `{ name, expression }[]`. Composes strings only — performs no arithmetic. | `portfolio_valuation`, `disposition_writer`, `apply_valuation` |
| `evaluateValuationFlow`, `evaluateTornadoFlow`, `evaluateBreakevenSeedFlow`, `readValuationTable` | `src/utils/valuationFlows.ts` | Read-only evaluation of the expression sets through a `DataFlowBuilder`, returning the rows. **Separate from `screening.ts` for two reasons:** `AddTransformation` opens its own transaction and throws when called from `src/scripts/*.ts` (lint `E007`), and keeping `screening.ts` free of Spotfire data plumbing lets the expression builders be unit-tested under Node without a host. | `portfolio_valuation`, `disposition_writer` |
| `buildTornadoExpressions` | `src/utils/screening.ts` | The six ΔNPV axis expressions in §5.2, ordered and labelled. Composes strings only. | `disposition_writer`, `show_disposition_drivers` |
| `buildKpiExpressions` | `src/utils/screening.ts` | The three mode-specific KPI tile expressions in §5.3. Composes strings only. | `show_disposition_drivers` |
| `buildCohortFilterExpression` | `src/utils/screening.ts` | The mode's actionable-cohort predicate over `[Suggested_Action]` — the live flag column, never a CSV of ids (`join-flags-on-source`). | `portfolio_valuation`, `disposition_writer`, `apply_shortlist`, `record_disposition` |
| `buildAssetIdFilterExpression` | `src/utils/screening.ts` | The explicit asset-id predicate for a hand-marked deal. The deliberate exception to `join-flags-on-source`: a marked set is a decision, so it must **not** re-cut when `breakevenThreshold` moves. | `disposition_writer`, `record_disposition` |
| `SUGGESTED_ACTION_VOCABULARY`, `DISPOSITION_VOCABULARY` | `src/utils/screening.ts` | The two closed `Suggested_Action` vocabularies and the two closed disposition vocabularies (`A18`, `A22`), each including its escape-hatch entry. Mirrors `skills/ad-screening-playbook/references/*.md`, which is the editorial source of truth. | both agents, all four scripts |
| `SCREENING_PROPERTIES` + `DEFAULT_SCREEN_MODE` / `SCREEN_MODE_DOCUMENT_PROPERTY` / `readScreenModeFromDocument` (and the same triple for `discountRate`, `priceDeck`, `breakevenThreshold`, `dealDisposition`) | `src/utils/screening.ts` | The three-symbol contract the `editable-document-property` pattern requires per property: a default constant, an identifier-style name constant, and a registry-probing reader helper. Fifteen symbols for five properties. Insight phases read through the helpers, never through the default constants. | both agents, `apply_valuation`, `record_disposition` |
| `selectDispositionFallback` | `src/utils/screening.ts` | The deterministic rules-based selector over the closed disposition vocabulary, used when the LLM is unavailable or returns an out-of-vocabulary label. Compares counts and flags that the caller passes in; computes nothing numeric. | `disposition_writer` |

> **`src/utils/screening.ts` is explicitly not a numerical utility.** It composes expression strings,
> holds vocabularies and property metadata, and selects among enum values. It performs no arithmetic
> and has no seeded-randomness contract because it has no stochastic step. The `bundled-numerical-utility`
> pattern therefore does **not** apply to this project, and a reviewer finding arithmetic in this file
> should treat it as a Tier-C violation of `A2`.

### Utility file structure convention

<!-- AUTOGEN:UTILS-LAYOUT -->

```
src/utils/
├── dataQuality.ts         # @spec-id utilities
├── dataflow.ts            # @spec-id utilities
├── documentProperties.ts  # @spec-id utilities
├── markings.ts            # @spec-id utilities
├── notifications.ts       # @spec-id utilities
├── page.ts                # @spec-id utilities
├── portfolioReadout.ts    # @spec-id utilities
├── relations.ts           # @spec-id utilities
├── screening.ts           # @spec-id utilities
├── services.ts            # @spec-id utilities
├── tableDiscovery.ts      # @spec-id utilities
├── tables.ts              # @spec-id utilities
├── text.ts                # @spec-id utilities
├── valuationFlows.ts      # @spec-id utilities
└── visualization.ts       # @spec-id utilities
```

<!-- AUTOGEN:END UTILS-LAYOUT -->

---

## 9. LLM Prompting Strategy

Three calls. **Model selection:** all three use `context.AiService.GetDefaultModel()`. The two card
calls are short-output, low-reasoning summarisation over pre-computed numbers — the default model is
correct and a thinking-tier model would add latency to a workflow whose whole promise is "in an
hour, not a day". The column-resolution call is a schema-matching task over a bounded candidate set,
also well within the default tier. No call is cost-sensitive enough to justify a `Fast`-tagged
downgrade, and none needs `Vision` — the one image-reasoning step in the workflow (reading the
tornado back) belongs to the **skill runbook**, not to an agent, because agents cannot call
`render_visualization`.

### Dynamic column resolution (required for all agents)

**Phase:** Insight Phase (first step, both agents).
**Purpose:** Resolve the thirteen semantic roles in §4 to actual table and column names from the
document's schema digest. Portfolio-scan agents resolve against table *shape* (`A10`), not against a
visualization's axes — there is no chart to read.
**System message:** "You are a data schema analyst working on an upstream oil-and-gas asset
portfolio. Given the tables and columns available in a Spotfire document, resolve the requested
semantic feature requirements to actual table and column names. The target table is a monthly
asset-months fact table: it carries a repeated asset key, a monotonic integer month index within
each asset, a production volume, and at least two cost columns. Prefer a table whose row count is
approximately the asset count times the month count. Do not invent column names."
**User message content:** The schema digest for every table (name, columns with types, row count,
distinct-count for string columns), plus the list of required semantic roles with their expected
data types and the resolution hints from §4.
**Tools provided:** None.
**Response schema (Zod):**

```typescript
z.object({
    tableName: z.string(),
    columns: z.record(z.string(), z.string()),  // semantic role → column name
    assetRegisterTableName: z.string(),          // "" when absent
    confidence: z.number(),
    reasoning: z.string(),
})
```

**How the result is used:** Confidence ≥ 0.7 proceeds; below that the agent aborts with a diagnostic
naming the ambiguous role and the candidate columns. Roles that resolve to `""` are tolerated only
for `askedPriceColumn` (`A23`) and `assetRegisterTableName`; any other empty role aborts. The
resolved names flow into every expression and into every action-script parameter.

### Valuation card narrative

**Phase:** Insight Phase (`portfolio_valuation`, step 8).
**Purpose:** Write the headline sentence, the summary, and the per-card title / description /
decision question / next action — **around numbers that are already computed**. The LLM never
computes or adjusts a figure.
**System message:** The contents of `resources/text/llm-tone.en.md`, plus: "You are writing for a
business-development analyst who will challenge every figure. Report the numbers you are given
exactly as given. Never compute, round differently, or infer a figure that is not in the input. Each
card description must be the single question that card answers, in 20 words or fewer. Lead the
headline with the portfolio NPV figure in $M."
**User message content:** The screen mode; the deck and discount rate used; the asset and month
counts; the portfolio NPV total; the asked-price total and value gap (acquisition) or the divest
cohort's released NPV (divestiture); the counts per `Suggested_Action` value; the top four assets by
the outcome metric with their NPV, breakeven and payback; the breakeven threshold; the `Verify data`
count; and whether the bid test degraded (`A23`). The structural constraints from
`resources/text/llm-style.en.json`.
**Tools provided:** None. The agent has already resolved everything it needs; giving the model tools
here would invite it to go back to the data and re-derive a number.
**Response schema (Zod):**

```typescript
z.object({
    headline: z.string(),
    summary: z.string(),
    cards: z.array(z.object({
        cardId: z.enum(["npv_ranking", "asset_detail", "screening_shortlist"]),
        title: z.string(),
        description: z.string(),
        decisionQuestion: z.string(),
        nextAction: z.string(),
        vizTitle: z.string(),
        vizDescription: z.string(),
    })),
})
```

**How the result is used:** Fields populate `ActionModInsight` titles / descriptions and the
`vizTitle` / `vizDescription` action-script parameters. A failed call, a failed parse, or a title
over five words falls back to the corresponding `agent.card.*` bundle entry — the cards still ship,
with the static copy.

### Disposition drafting

**Phase:** Insight Phase (`disposition_writer`, step 5).
**Purpose:** Select one entry from the closed, mode-specific disposition vocabulary (`A22`) and fill
its numeric slots from values passed in.
**System message:** `llm-tone.en.md`, plus: "Choose exactly one disposition from the enumerated
vocabulary for the given screen mode. You may not invent a disposition outside the list. Fill the
numeric placeholders only from the values supplied. If the evidence does not support any positive
disposition, choose the insufficient-data entry. Then cite, in one further sentence, the dominant
sensitivity driver and the threshold the disposition rests on."
**User message content:** The screen mode; the cohort count and its composition by
`Suggested_Action`; the portfolio NPV; the asked price and value gap (acquisition); the breakeven
threshold and the deck; the six ranked sensitivity readings with the top driver named; the
`Verify data` count and the portfolio size; and whether the `−10 %` price bar flips the portfolio
NPV negative.
**Tools provided:** None.
**Response schema (Zod):**

```typescript
z.object({
    vocabularyEntry: z.enum([
        "bidAtPrice",
        "bidContingentCapex",
        "passBreakeven",
        "divestBelowBreakeven",
        "divestContingentAbandonment",
        "retainPositiveNpv",
        "insufficientData",           // mandatory escape hatch
    ]),
    sentence: z.string(),
    driverCitation: z.string(),
    confidence: z.number(),
    reasoning: z.string(),
})
```

**How the result is used:** The entry is validated against the mode's half of the vocabulary — an
acquisition run returning `divestBelowBreakeven` is out of vocabulary and degrades. On any of
(AI service unavailable · parse failure · out-of-vocabulary entry · `confidence < 0.7`) the agent
falls back to `selectDispositionFallback(...)`, the deterministic rules-based selector in
`src/utils/screening.ts`, and surfaces the degradation on the card. When the `A19` evidence checks
already failed, the result is forced to `insufficientData` regardless of what the model returned.
The chosen `sentence` becomes the `dispositionSentence` parameter to `record_disposition` — after
the analyst's optional edit at the runbook's confirmation step.

---

## 10. API Mapping

### Insight agents

| BRS step | Agent ID | Context type | Key API calls in Insight Phase |
|---|---|---|---|
| "Background analysis / `portfolio-valuation` agent" | `portfolio_valuation` | `VisualInsightAgentContext` (portfolio-scan; `context.Visual` not read) | `context.Document.Data.Tables` walk · `context.AiService.GetDefaultModel()` · `AiChatHistory` + `CompletionSettings(zodToJsonSchema(...))` · `context.UserInteraction.PromptUser(...)` · `context.UserInteraction.ReportProgress(...)` · `new DataFlowBuilder(new DataTableDataSource(table), context.ImportContext)` · `AddCalculatedColumnTransformation` × 7 · `dataFlow.Connect(...).ExecuteQuery2()` · `utils.CreateScriptInvocation("apply-valuation" \| "apply-shortlist", …)` · `new ActionModInsight(title, description, invocation, InsightImage.CustomIcon(svg) \| InsightImage.ActionIcon())` · `new List(AgentInsight)` · `context.ReportResult(...)` |
| "Background analysis / `disposition-writer` agent" | `disposition_writer` | `VisualInsightAgentContext` (portfolio-scan; `context.Visual` not read) | `context.Document.Data.Tables` walk · `context.AiService.GetDefaultModel()` · `AiChatHistory` + `CompletionSettings(zodToJsonSchema(...))` · `new DataFlowBuilder(...)` + `AddCalculatedColumnTransformation` × 6 (tornado) · `ExecuteQuery2()` · `utils.CreateScriptInvocation("show-disposition-drivers" \| "record-disposition", …)` · `new ActionModInsight(..., InsightImage.ActionIcon())` · `context.ReportResult(...)` |

### Action scripts

| BRS recommendation | Script ID | Document operation | Key API calls |
|---|---|---|---|
| "NPV ranking" | `apply_valuation` | Add seven calculated columns; register four document properties; create the ranking page with two bar charts; relate the fact table to the asset register | `DataTable.Columns.TryGetValue(name, OutParam.create(DataColumn).out)` · `DataTable.Columns.AddCalculatedColumn(name, expression)` · `CalculatedColumn.Expression = …` · `document.Properties.TryGetProperty(...)` / `AddProperty(...)` · `document.Data.Relations.FindRelation(...)` / `Relations.Add(left, right, "[L].[k] = [R].[k]")` · `addOrFindPage(document, title)` · `page.Visuals.AddNew(BarChart)` · `barChart.Data.DataTableReference = …` · `barChart.XAxis.Expression = categoricalAxis(col)` · `barChart.YAxis.Expression = …` · `barChart.ColorAxis.Expression = categoricalAxis("Suggested_Action")` · `barChart.Data.WhereClauseExpression = …` (Pareto cut) · `barChart.FittingModels.AddHorizontalLine(value)` · `Visualization.Title` / `.Description` / `.ShowDescription` |
| "Screening shortlist" | `apply_shortlist` | Apply the cohort filter; mark the cohort rows | `dataTable.WhereClauseExpression` on the active filtering scheme · `ensureMarking(document, name)` · `DataMarkingSelection.SetSelection(...)` via `markRows(...)` · `NotificationService.AddInformationNotification(...)` |
| "Disposition drivers" | `show_disposition_drivers` | Create the sensitivity and deal-memo pages; add the tornado, the KPI tiles and the work-queue cross table | `addOrFindPage(document, title)` × 2 · `page.Visuals.AddNew(BarChart)` × 2 · `page.Visuals.AddNew(CrossTablePlot)` · axis `Expression` assignments from `buildTornadoExpressions` / `buildKpiExpressions` · `Data.MarkingReference` · `Data.Filterings.Add(marking)` · `Visualization.Title` / `.Description` |
| "Deal disposition" | `record_disposition` | One atomic action: filter + text area + document property | `dataTable.WhereClauseExpression` · `addOrFindPage(document, title)` · `page.Visuals.AddNew(HtmlTextArea)` · `HtmlTextArea.HtmlContent = …` · `setDocumentProperty(document, "dealDisposition", sentence)` |

### Parameter passing (agent → script)

**`apply-valuation`** (abbreviated — the full table is §5)

| Parameter | Value origin | Passed as |
|---|---|---|
| `rankingTitle` / `rankingDescription` / `actionMixTitle` / `actionMixDescription` | LLM response `.cards[…].vizTitle` / `.vizDescription` | `ActionModScriptArgumentLiteral<string>` |
| `sourceTable` | The resolved fact table node from the document walk | `ActionModScriptArgumentNode<DataTable>` |
| `assetRegisterTable` | LLM response `.assetRegisterTableName` (`""` when absent) | `ActionModScriptArgumentLiteral<string>` |
| the thirteen `*Column` parameters | LLM response `.columns[role]` | `ActionModScriptArgumentLiteral<string>` |
| `screenMode` / `priceDeck` | `readScreenModeFromDocument(...)` / the resolved `PromptUser` answer | `ActionModScriptArgumentLiteral<string>` |
| `discountRate` / `breakevenThreshold` / `referenceLineValue` | `readDiscountRateFromDocument(...)` / `readBreakevenThresholdFromDocument(...)` / the computed asked-price total | `ActionModScriptArgumentLiteral<number>` |
| `focusAsset` | `""` for `npv_ranking`; the asset key for each `asset_detail_*` sub-card | `ActionModScriptArgumentLiteral<string>` |

**`apply-shortlist`**

| Parameter | Value origin | Passed as |
|---|---|---|
| `sourceTable` | The resolved fact table node | `ActionModScriptArgumentNode<DataTable>` |
| `assetIdColumn` | LLM response `.columns.assetIdColumn` | `ActionModScriptArgumentLiteral<string>` |
| `cohortFilterExpression` | `buildCohortFilterExpression(screenMode)` | `ActionModScriptArgumentLiteral<string>` |
| `cohortCount` | Counted from the valuation DataFlow read | `ActionModScriptArgumentLiteral<number>` |
| `screenMode` / `priceDeck` | Reader helpers | `ActionModScriptArgumentLiteral<string>` |
| `breakevenThreshold` | Reader helper | `ActionModScriptArgumentLiteral<number>` |

**`show-disposition-drivers`**

| Parameter | Value origin | Passed as |
|---|---|---|
| the six viz title / description parameters | LLM response `.cards[…]` | `ActionModScriptArgumentLiteral<string>` |
| `sourceTable` | The resolved fact table node | `ActionModScriptArgumentNode<DataTable>` |
| the eight `*Column` parameters | LLM response `.columns[role]` | `ActionModScriptArgumentLiteral<string>` |
| `screenMode` | Reader helper | `ActionModScriptArgumentLiteral<string>` |
| `discountRate` / `priceShockPct` / `opexShockPct` / `rateShockPoints` / `topDriverImpactMusd` | Reader helper / fixed frame constants / the ranked tornado read | `ActionModScriptArgumentLiteral<number>` |
| `topDriverName` | The ranked tornado read | `ActionModScriptArgumentLiteral<string>` |

**`record-disposition`**

| Parameter | Value origin | Passed as |
|---|---|---|
| `memoTitle` / `memoDescription` | LLM response `.cards[…]` | `ActionModScriptArgumentLiteral<string>` |
| `sourceTable` | The resolved fact table node | `ActionModScriptArgumentNode<DataTable>` |
| `dispositionSentence` | LLM response `.sentence`, or `selectDispositionFallback(...)` | `ActionModScriptArgumentLiteral<string>` |
| `dispositionFilterExpression` | `buildAssetIdFilterExpression(assetIdColumn, markedAssetIds)` when the shortlist marking is non-empty, else `buildCohortFilterExpression(screenMode)` | `ActionModScriptArgumentLiteral<string>` |
| `cohortCount` | Counted from the valuation columns | `ActionModScriptArgumentLiteral<number>` |
| `screenMode` / `priceDeck` / `topDriverName` | Reader helpers / the ranked tornado read | `ActionModScriptArgumentLiteral<string>` |
| `discountRate` / `breakevenThreshold` / `topDriverImpactMusd` | Reader helpers / the ranked tornado read | `ActionModScriptArgumentLiteral<number>` |
