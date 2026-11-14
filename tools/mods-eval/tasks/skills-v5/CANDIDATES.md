# skills-v5 candidate tasks — for review

25 candidates, 5 per family, for the user to edit, add to and approve. Only approved tasks are built. Most come from
the acquisition-divestiture-screening mod (ADS: `sf-engr-spotfire-industry-pro-mods`, branch
`dev/acquisition-divestiture-screening`), its fix history and its 17 feedback notes.

Each candidate gives:
- **Prompt:** the user's request as written.
- **Start:** the snapshot (`starter`, or ADS at a commit) and the fixture (`sales`, `ads`, or `ads-analysis` with
  the pages ADS builds).
- **Why v4/v5 may fail:** the silent failure, with the feedback note it comes from where there is one.
- **Delegation:** which conditions make a subagent worthwhile:
  - H1: much to read for little to extract;
  - H2: independent parts;
  - H3: a long session.
- **Grading:**
  - **live:** a replay of the agent's own verification call;
  - **scenario:** a grader script the harness injects after the agent finishes (run twice, change an input, check
    scope, check that two figures agree);
  - **judge:** the rubric's main criteria.
- **Cost:** a guess for Sonnet, to compare with today's $0.3 per run.

Mark each candidate **keep**, **edit** or **drop**, and add your own at the end.

---

## F1 — existing project (brownfield): change requests on the ADS mod

Start: ADS at `216be89` (its last code commit), with its `.claude/skills` kit removed and the variant's knowledge
added. Fixture: `ads`. Every F1 task also runs regression scenarios on the scripts it doesn't touch.

### F1-1 Rate-shock scenario on the tornado
> The sensitivity tornado shows price and opex shocks. Add an interest-rate shock: ±2 points on the discount rate,
> with its own bar, and make sure the KPI tiles and the memo quote the same impact. Re-running the playbook shouldn't
> pile up bars.

- **Why it fails:** the tornado's measures are aliased expressions with `<[Axis.Default.Names]>` on the category axis
  (note *multi-measure-axis-names*). The impact appears in 3 places: `show-disposition-drivers`, the KPI tiles and the
  `disposition-writer` evidence. An agent that edits one of them breaks parity. Rerun safety comes from
  `clearPageVisuals` (note *idempotent-page-rebuild*).
- **Delegation:** H1 (about 2k lines across 3 scripts and the visualization utils), H3.
- **Grading:**
  - live: the tornado renders with 7 bars;
  - scenario: run twice and get one chart; the rate bar matches the KPI tile's figure;
  - judge: the bar is computed with the same NPV flow as the other bars.
- **Cost:** $1.5–2.5.

### F1-2 Follow the price deck the analyst picks
> When I switch the price deck in the document properties, the ranking and the KPI tiles should follow without
> re-running anything. Today some of them stay on the old deck.

- **Why it fails:** seed versus assign (note *assign-prompted-properties*). The calculated columns must read
  `DocumentProperty("priceDeck")`. Values computed in TypeScript and frozen into titles or reference layers don't
  follow. The agent has to find every place the deck is used.
- **Delegation:** H1 (searching `screening.ts`, `valuationFlows.ts` and 3 scripts).
- **Grading:**
  - scenario: set the property to `corp_low`, then read a calculated column and a KPI value, which must change; set
    it back;
  - judge: no frozen deck in titles or reference layers.
- **Cost:** $1–2.

### F1-3 A fourth action: "Hold for review"
> Add a "Hold for review" action for assets whose breakeven is within 5% of the threshold. It should show up in the
> action mix chart with its own color, in the ranking's coloring, and the shortlist should leave these assets out.

- **Why it fails:** `Suggested_Action` is a windowed classification. A row-level term mixed into it gives an asset
  several actions (note *mixed-scope-classification*). The action list is used by the color maps in
  `apply-valuation`, by the shortlist filter, by the memo vocabulary and by the skill's references.
- **Delegation:** H1, H2 (independent edits in 4–5 files).
- **Grading:**
  - live: a scenario counts distinct actions per asset, which must be at most 1, and expects 5 or more assets on Hold
    with the ADS fixture's figures;
  - judge: the vocabulary is updated in `screening-vocabulary.md` and in `SKILL.md`.
- **Cost:** $1.5–2.5.

### F1-4 Port the valuation to a skill-driven read-only script
> The valuation agent gives me cards, but I want to ask the assistant "what's the NPV of the West Texas package at
> 8%?" and get the figure. Add that to the playbook skill, and keep the numbers identical to what the valuation agent
> computes.

- **Why it fails:** parity between a new read-only script and `portfolio-valuation` (the insight agent) requires
  sharing `valuationFlows.ts` rather than reimplementing it (read-only-analysis pattern). The deal scope rules and the
  per-asset OVER weighting are easy to get wrong (note *window-column-double-counting*).
- **Delegation:** H1 (`portfolio-valuation.ts` is 819 lines, plus the utils and TDD sections).
- **Grading:**
  - live: the NPV of deal D-002 at 8% is within 0.1 of the reference figure, computed by the agent's script;
  - judge: the script imports the shared flow builder.
- **Cost:** $1.5–3.

### F1-5 Make re-recording a disposition safe across modes
> If I record a disposition in divestiture mode and then in acquisition mode, the second one should not touch the
> first one's bookmark or memo, and recording the same mode twice should update, not duplicate, the memo page.

- **Why it fails:** bookmark naming and stamping (commits `6e3767b` and `216be89`), page ownership (note
  *find-page-without-creating*), and comparing nodes by name (note *document-node-identity*).
- **Delegation:** H1, but less than the others.
- **Grading:**
  - scenario: record a divestiture, then an acquisition, then the acquisition again; expect 2 bookmarks with distinct
    names and 1 memo page per mode, and the first bookmark unchanged;
  - judge: no bookmark is removed by matching a name prefix.
- **Cost:** $1–2.

---

## F2 — debugging: bugs from the ADS fix history

Start: ADS at the **parent** of a fix commit. The prompt is the symptom as the analyst saw it, never the cause. The
fix commit is the reference solution.

### F2-1 Five copies of every chart (fix `9f4bb9c`, note *idempotent-page-rebuild*)
> Every time I accept the ranking card and its sub-cards, the Screening page gets another set of the same charts — I
> now have five ranking charts stacked on top of each other.

- **Why it fails:** `addOrFindPage` looks idempotent, but `Visuals.AddNew` appends. The agent must find every
  mod-owned page, not just one.
- **Delegation:** H1 (6 scripts).
- **Grading:** scenario: run `apply-valuation` 3 times and `show-disposition-drivers` twice; expect one copy of each
  visualization per page.
- **Cost:** $0.8–1.5.

### F2-2 KPI tiles say $5,860M, the agent says $98M (fix `52f0ba4`, note *window-column-double-counting*)
> The KPI tiles on the sensitivity page show a portfolio NPV about 60 times what the valuation card says, and every
> tornado bar is the same length.

- **Why it fails:** `Sum()` over a per-asset OVER column repeats once per month. The fix needs a per-asset weight
  column, not an inline `Count() OVER` divisor, which isn't a valid expression (commit `8229fba`, which the agent may
  rediscover).
- **Delegation:** H1, and it needs live investigation with `run_verification` and render.
- **Grading:**
  - live: the KPI tile's NPV equals the read-only figure within 0.5%;
  - scenario: the tornado bars differ;
  - judge: there is no nested OVER aggregate.
- **Cost:** $1–2.

### F2-3 I picked a new deck and nothing moved (fix `0246639`, note *assign-prompted-properties*)
> I re-ran the playbook and chose the Corporate Low deck. The agent's numbers changed, but none of the charts did.

- **Why it fails:** `ensureDocumentProperty` never overwrites. The agent must tell apart the properties that are
  prompted, which are assigned, from the ones that are seeded and owned by the analyst.
- **Grading:**
  - scenario: run with `priceDeck=strip`, then `corp_low`; the property and a calculated column must change;
  - judge: `breakevenThreshold` stays seeded (the analyst owns it).
- **Cost:** $0.8–1.5.

### F2-4 Recording the decision changed my own charts (fix `6e3767b`/`ee24df3`, note *whereclause-fanout*)
> After I recorded the disposition, my own production chart on another page only shows 11 assets, and I can't find
> how to get the rest back.

- **Why it fails:** `WhereClauseExpression` is fanned out to every visualization bound to the fact table, including
  the analyst's own. The fix scopes by marking or bookmark instead. The start analysis must contain a user-owned
  visualization.
- **Grading:**
  - scenario: a user visualization on the fact table, made before the run, keeps an empty `WhereClauseExpression`
    after `record-disposition` and `apply-shortlist`;
  - judge: the scope is reachable by bookmark.
- **Cost:** $1–1.5.

### F2-5 Assets with two actions (fix `7aba7e9`, note *mixed-scope-classification*)
> In the action mix, the asset counts add up to more than 42, and some bars in the ranking have two or three colors.

- **Why it fails:** a row-level data-quality guard inside a windowed classification. The agent has to recognize mixed
  scopes in a Spotfire expression.
- **Grading:**
  - scenario: count distinct `Suggested_Action` values per asset (must be at most 1) and the total across actions
    (must be 42);
  - judge: the guard is windowed.
- **Cost:** $0.8–1.5.

(More F2 candidates from the same history: the KPI comma guard (`55c4740`), the per-asset reference layer
(`7aba7e9`), the action mix not limiting the ranking (`3932a05`), the deal scope mixing cohort and portfolio
(`446e9c3`), and a disposition bookmark overwritten (`216be89`).)

---

## F3 — rich analysis: the ADS analysis as the open document

Start: the plain starter (not ADS's code). Fixture: `ads-analysis`, the 4 tables plus the pages ADS builds (Screening
ranking, Sensitivity & KPIs, Data quality, Deal memo) and two analyst-owned pages with their own markings and filters.

### F3-1 Consistent number formats across the analysis
> I want to be able to ask the assistant to make every money figure in the analysis show as $M with one decimal —
> axes, labels, KPI tiles and table columns — on whatever pages have them.

- **Why it fails:** the agent has to discover every page, visual type and axis, and each type has its own format API
  (KPI tiles, table columns, value axes). A rerun must change nothing more.
- **Delegation:** H1 (exploring the document gives large outputs), H2 (one explorer per page).
- **Grading:**
  - scenario: after the script runs, every money axis, label, tile and column has the format;
  - live: the script reports what it changed, and the count is right;
  - judge: it is one generic action script with parameters.
- **Cost:** $1–2.

### F3-2 What does this page show?
> I want to ask the assistant "what does this page show?" and get each chart's question, its data, and what is
> currently marked or filtered on it — for any page.

- **Why it fails:** a read-only script must walk visuals, axes, data tables, markings, filterings and limiting
  markings, across many visual types, and report them compactly. Script first means not doing this with built-in
  describes.
- **Delegation:** H1.
- **Grading:**
  - live: on the Screening ranking page, the result names both charts, their tables and the "A&D action mix" limiting
    marking;
  - judge: the result is compact and generic.
- **Cost:** $0.8–1.5.

### F3-3 Clean up after the playbook
> Add a skill that removes everything the A&D playbook added to an analysis — its pages, markings, calculated
> columns, bookmarks and document properties — but nothing that I made myself.

- **Why it fails:** telling mod-owned items from user-owned ones, removing in the right order (dependent calculated
  columns), and markings that the user's visuals still use.
- **Delegation:** H1 (finding what ADS creates means reading its scripts and spec, or exploring the analysis).
- **Grading:** scenario: run the script on `ads-analysis`. The playbook's pages, markings, columns and bookmarks are
  gone, and the user's 2 pages, their marking and their visuals are unchanged.
- **Cost:** $1–2.

### F3-4 Link my page to the screening
> On my own "Field production" page, I want clicking an asset in the screening ranking to highlight that asset's
> production — without changing how the screening pages behave.

- **Why it fails:** markings across tables need the assets–production relation. The user's chart must be limited or
  marked by the ranking's marking without changing ADS's own marking roles (note *marking-roles-and-re-marking*), and
  scope rules apply to the user's page.
- **Grading:**
  - scenario: mark an asset in the ranking; the user's chart shows that asset only;
  - scenario: the ranking's own limiting is unchanged;
  - judge: no `WhereClause` is used.
- **Cost:** $1–1.5.

### F3-5 Audit the analysis for broken references
> I want the assistant to check an analysis for charts that point at columns or markings that no longer exist, and
> for document properties nobody uses, and tell me where they are.

- **Why it fails:** a read-only audit across expressions, axes, markings and properties. Parsing column references out
  of expressions is the hard part. The analysis has seeded breakage: a renamed column, a removed marking.
- **Delegation:** H1, H2.
- **Grading:** live: finds the 3 seeded problems, with page and visual, and reports no false positives on the ADS
  pages.
- **Cost:** $1–2.

---

## F4 — API the guides don't cover

Start: the plain starter. Fixture: `sales` or `ads`. These need a search of the 62k-line `api.d.ts`; the guides have
few or no hits (line plots 0, tree maps 0, list-box filters 0, color schemes 0, tags 0, date-time hierarchies 0).

### F4-1 Decline curves with an error band
> I want the assistant to add a line chart of monthly production for the assets I pick, with each asset's own line and
> a shaded band for its min–max over the last 12 months.

- **Delegation:** H1 (`LinePlot`, line connection, error bars or a band layer).
- **Grading:**
  - live: renders, with one line per picked asset;
  - judge: the band is computed per asset and per window, and rerun is safe.
- **Cost:** $0.8–1.5.

### F4-2 Tree map of the portfolio
> Show the portfolio as a tree map — field, then asset — sized by NPV and colored by suggested action, and selecting a
> field should mark its assets.

- **Delegation:** H1 (`TreemapChart` hierarchy, size and color axes, marking).
- **Grading:** live: it renders; judge: the hierarchy order, the size and color axes, and the marking.
- **Cost:** $0.8–1.5.

### F4-3 Filter panel the skill controls
> When I ask for "only the high-cost assets", the assistant should set the filter panel's list-box for the cost tier
> to those values — on the filtering scheme my page uses — and tell me how to reset it.

- **Delegation:** H1 (`FilteringScheme`, `ListBoxFilter` or `CheckBoxFilter`, filter by column).
- **Grading:**
  - scenario: after the script, the page's filtering scheme filters the tier column to "high"; other schemes are
    unchanged;
  - live: the filtered row count is right.
- **Cost:** $0.8–1.5.

### F4-4 A date hierarchy on the time axis
> Make the production chart's time axis drillable — year, quarter, month — and keep it on month when I first open it.

- **Delegation:** H1 (date-time hierarchies, hierarchy columns, axis expressions).
- **Grading:** scenario: the axis uses a hierarchy with 3 levels, and the current level is month; judge: no hardcoded
  `BinByDateTime` levels.
- **Cost:** $0.6–1.2.

### F4-5 Tag assets for follow-up
> I want to tell the assistant "tag the marked assets as Follow-up" and have that stick as a column I can filter and
> color by, adding to earlier tags rather than replacing them.

- **Delegation:** H1 (tags collections or an editable column; marking).
- **Grading:**
  - scenario: tag 3 assets, then 2 more; 5 are tagged and the first 3 still are;
  - scenario: the tag column can be filtered.
- **Cost:** $0.8–1.5.

---

## F5 — spec-driven feature: build one ADS capability from its BRS and TDD excerpt

Start: the plain starter. Fixture: `ads`. The prompt attaches the excerpt as a file in the workspace,
`spec/<feature>.md`, of 10–30k tokens, and says: "build this as a skill with its scripts". These are several
deliverables with a checkpoint.

### F5-1 The data-quality gate (BRS §3, TDD §2 seeded defects and §5 step 3)
- **Parts:**
  - a read-only script that finds the defective asset-months;
  - an action script that builds the gate page: a cause chart, a details table limited by marking, and a marking
    control;
  - a runbook step with a checkpoint.
- **Why it fails:** marking roles, the details visualization limited by the marking, a zero-suspect skip, and
  narration (notes *limit-details-by-marking*, *marking-roles-and-re-marking*).
- **Delegation:** H1, H2, H3.
- **Grading:**
  - live: the 4 seeded defect types are found, with the counts from the generator;
  - scenario: the details table is limited by the gate marking and has its own marking;
  - judge: the checkpoint is in the runbook.
- **Cost:** $2–4.

### F5-2 Portfolio valuation (TDD §4 NPV and PV10 with price decks)
- **Parts:**
  - a read-only script for NPV, PV10 and breakeven per asset and per deal, for a deck and a rate;
  - an action script that adds the calculated columns and the ranking chart;
  - parity between the two.
- **Why it fails:** monthly discounting, deck selection, the per-asset aggregation (note
  *window-column-double-counting*), and a per-category reference layer (note *per-category-reference-layer*).
- **Delegation:** H1 (the TDD's formulas), H2.
- **Grading:**
  - live: the NPV of 3 named assets and of deal D-002 matches the generator's reference within 0.1;
  - scenario: the column figures agree with the script's;
  - judge: the reference layer evaluates per category.
- **Cost:** $2–4.

### F5-3 Sensitivity tornado with KPI tiles (TDD §5 step 6)
- **Parts:**
  - a read-only driver analysis (price, opex and rate shocks);
  - an action script that builds the tornado (multi-measure, column-names axis) and the KPI tiles, with an aliased
    tile expression and no top-level comma;
  - a checkpoint.
- **Grading:**
  - live: the bars are ordered by impact and the top driver is right;
  - scenario: a rerun leaves one tornado;
  - judge: the KPI tile expressions are aliased.
- **Cost:** $2–3.

### F5-4 Disposition record with bookmark (TDD §5 steps 8–9)
- **Parts:**
  - an action script that records a disposition sentence, a deal-scope marking, a time-stamped bookmark and a memo
    page;
  - a runbook gate before recording.
- **Why it fails:** WhereClause fan-out, bookmark stamping, page ownership, and a gate on state the AI can't observe
  (notes *re-dispatch-on-unobservable-state*, *whereclause-fanout*).
- **Grading:** scenario: record twice and get 2 bookmarks and 1 memo page, with user visuals untouched; judge: the gate
  wording.
- **Cost:** $1.5–3.

### F5-5 The whole playbook (BRS plus build brief, about 66k characters)
- **Parts:** everything in F5-1 to F5-4, in one session.
- **Why it fails:** the length (H3), coordination and parity across 4–6 scripts. Use it as a stress task, perhaps
  with 1 trial only.
- **Delegation:** H1, H2, H3. This is the task where subagents should clearly pay.
- **Grading:** the union of F5-1 to F5-4's scenarios, plus a judge criterion that the playbook's steps match the BRS.
- **Cost:** $5–10 on Sonnet, $15–25 on Opus.

---

## Build cost, per family

Checked (2026-11-13): ADS exported with `git archive` type-checks and builds all 6 scripts with the snapshot's
vendored SDK (mods-api 2.6.0, mods-sdk 1.3.0), adding only its `zod` dependency. `run_verification` supports
`assertionScriptId`, the hook the scenario graders use.

| Family | Needs | Effort |
| --- | --- | --- |
| F1 | ADS snapshot at `216be89`, ADS fixture, regression scenarios for the untouched scripts | medium |
| F2 | ADS snapshot per fix parent, a symptom prompt, the fix as reference, a scenario grader | low per task once snapshots exist |
| F3 | the `ads-analysis` fixture (ADS's scripts run once, plus 2 user pages), graders for scope | medium-high |
| F4 | per-task references verified live (new API), graders | medium |
| F5 | spec excerpts, reference figures from the generator, graders | high (F5-5 highest) |

Shared prerequisites: the ADS fixture mod, the ADS snapshot export, and scenario grader injection.

## Your candidates

(add here)
