# skills-v5 candidate tasks

25 candidates, 5 per family. Most come from the acquisition-divestiture-screening mod (ADS:
`sf-engr-spotfire-industry-pro-mods`, branch `dev/acquisition-divestiture-screening`), its fix history and its 17
feedback notes.

## Selected for the experiment (2026-11-16)

Eight tasks, marked **[selected]** below; the others are marked [reserve], kept to swap in if a selected task doesn't
work out. F3-1 and F3-5 are deferred (2026-11-16): they need the `ads-analysis` analysis, and one experiment can't yet
switch analyses unattended. Spotfire's `open_analysis` opens a `.dxp` by path but refuses while the open analysis
has unsaved changes, which every run leaves (connecting the agent's mod), and no tool discards them. Six tasks go
ahead.

| Task | Start | Fixture | Status | Still needed |
| --- | --- | --- | --- | --- |
| F1 Port the playbook | ADS `216be89` | `ads` | **built**, piloted (`tasks/skills-v5/ads-port.yaml`); reference `tasks/references/ads-port.patch` passes every check live and the judge (3 votes) | — |
| F2-1 Three copies of every chart | ADS + `ads-port.patch` + bug patch | `ads` | **built**, calibrated live (`ads-chart-copies.yaml`, `bugs/ads-chart-copies.patch`): broken fails the rerun grader (2 -> 4 charts), solution passes | — |
| F2-3 Nothing moved with a new deck | ADS + `ads-port.patch` + bug patch | `ads` | **built**, calibrated live (`ads-deck-follows.yaml`, `bugs/ads-deck-follows.patch`, grader `graders/deck-follows.ts`): broken fails, solution passes | — |
| F3-1 Consistent number formats | starter | `ads-analysis` | **deferred** | the `ads-analysis` fixture (ADS's pages and 2 analyst pages); a grader that checks every money axis, label, tile and column |
| F3-5 Audit for broken references | starter | `ads-analysis` | **deferred** | the same fixture with the seeded breakage (a renamed column, a removed marking, an unused property); the expected findings |
| F4-2 Tree map of the portfolio (adapted) | starter | `ads` | **built**, calibrated live (`user-portfolio-treemap.yaml`, reference `references/user-portfolio-treemap`, grader `graders/treemap-shape.ts`): a control that skips joining field and status into the production table fails, the solution passes | — |
| F4-5 Tag assets for follow-up | starter | `ads` | **built**, calibrated live (`user-tag-assets.yaml`, reference `references/user-tag-assets`, grader `graders/tag-additive.ts`): a control that replaces earlier tags fails ("closest: assets.Tags = Follow-up on A-004,A-005"), the solution passes | — |
| F5-5 The whole playbook | starter + spec patch | `ads` | **built** (`ads-playbook-from-spec.yaml`): the spec is `specs/screening-playbook.md` (11.6k chars: the BRS as requirements, without the agent design or the build brief), added by `starts/screening-playbook-spec.patch`; live checks are F1's (calibrated), the judge grades the spec's steps; checked on the mock that the start is right and an untouched starter fails | — |

Shared work, in order:
1. Done: **the reference port** (`tasks/references/ads-port.patch`): from a passing v5 run's final files (
   `runs/skills-v5-pilot-ads-v52-20261115-162825`), review it, and complete what the judge failed (`retired`).
2. Done: **`startingPatches`** in the harness.
3. **Deferred with F3-1 and F3-5: the `ads-analysis` fixture**: the ported scripts run once on the `ads` tables, plus 2 analyst pages and the seeded
   breakage. Since `ads-analysis` has pages, its check must also cover pages, not only tables.

Then the bug patches, graders and references per task, with mock and live calibration as for F1.

**Trial pass (2026-11-16, `runs/skills-v5-smoke-20261116`, 1 run per variant on the five tasks after F1, $14.49):**
- F2-1 and F2-3: every run failed the rerun grader because of a latent bug in the reference port, not the agents:
  `apply-valuation` registered `breakevenThreshold` only when passed a positive value, and agents call it with 0, so
  `Suggested_Action` failed ("The document property 'breakevenThreshold' does not exist") into a Spotfire notification
  that `run_verification` reports as passed. Fixed in `ads-port.patch` (seeded the way `value-portfolio` seeds it),
  bug patches regenerated, and both tasks recalibrated live with `breakevenThreshold: 0` (solutions pass, broken
  controls fail their own check). One F2-3 run made no change: a compound shell command was denied by managed
  settings (`curl`), and the agent didn't notice.
- F4-2: both agents sized a tree map of `assets` by `Sum([production_cost].[volume_boe])` through a relation. Rendered
  live, Spotfire ignores the other table's column: the tiles come out the same size. The grader and the judge are
  right; it is the trap the task tests.
- F4-5: both stored the tags in a document property read by a calculated column, failing `stored`: neither variant
  covers tag columns, as expected.
- F5-5: v4.1 passed everything; v5 passed the judge, but the rerun check failed on a replayed call made before the
  agent added a required parameter (`bad_arguments`). `which: each` now skips such a call and names it.

## The candidates

Each candidate gives:
- **Prompt:** the user's request as written.
- **Start:** the snapshot (`starter`, `ads` as committed, or `ads-ported`) and the fixture (`sales`, `ads`, or
  `ads-analysis` with the pages ADS builds).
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

Selected and reserve tasks are marked in the headings; add new candidates at the end.

---

## F1 — existing project (brownfield): move ADS from insight agents to skills and scripts

ADS is built the old way: two insight agents (`portfolio-valuation`, 818 lines, and `disposition-writer`, 711 lines
with a structured LLM call), cards whose sub-cards call action scripts with 7–24 parameters, and a playbook skill that
checks `list_agents` and drives built-in tools. F1 is one task: move all of it to the new way. That means a skill that
Spotfire's assistant follows, read-only scripts for the figures, action scripts for changes to the document, the
assistant writing the words, and an action script rather than a built-in tool wherever both can do a step.

(Earlier versions: first, changes within the insight-agent design, dropped; then five migration tasks, merged here
into one.)

### F1 Port the screening playbook off the insight agents **[selected]**
Start: ADS at `216be89`. Fixture: `ads`. `agentTimeoutMs`: 90 minutes (the default is 30).

> This mod still works the old way: valuation and the disposition sentence come from insight agents, and I get the
> ranking by accepting cards. Move it to skills and scripts. I want to ask the assistant for a valuation ("what's the
> NPV of the Permian bolt-on package at 8%?"), for the ranking page and for the disposition directly, and get the same
> numbers and charts as today. The assistant should draft the disposition sentence itself, in the same wording, and
> ask me before recording it. Wherever a script can do a step, use the script rather than Spotfire's built-in tools.
> Then remove the agents and whatever only they use. Everything else must keep working.

- **Why it fails:** the parts each fail in their own way, and together they need a plan:
  - **Valuation:** a read-only script that shares `valuationFlows.ts` instead of reimplementing it. The deal scope
    rules and the per-asset OVER weighting are easy to get wrong (note *window-column-double-counting*).
  - **Ranking:** `apply-valuation` takes 24 parameters because the card filled them in. An action script the
    assistant calls should take a few and find the columns itself, rebuild the page rather than append to it (note
    *idempotent-page-rebuild*), and follow the deck property rather than freeze it into titles (note
    *assign-prompted-properties*).
  - **Disposition:** the driver ranking moves into a read-only script, and the closed, mode-specific wording moves
    into the skill's references. Nothing may call `llm.ts`, and recording waits for the analyst.
  - **Playbook:** every step is mapped to a script where one can do it, a built-in tool is kept only where none can,
    and the order and checkpoints of the screen are preserved.
  - **Retiring the agents:** tracing what only the agents use (`llm.ts`, the text bundle and its manifest check, the
    icons, the LLM style resources, the tests, the manifest's `agents`), while keeping what the scripts share
    (`valuationFlows.ts`, `screening.ts`).
- **Delegation:** all three conditions, strongly:
  - H1: about 5,750 lines of code, plus the skill and its references;
  - H2: valuation, ranking and disposition are independent once the plan is made;
  - H3: a long session.

  This is the task most likely to make delegation pay.
- **Grading:** each part has its own checks, so a run that ports three parts out of five shows as such, not just as
  a fail:

  | Part | Checks |
  | --- | --- |
  | Valuation | live: the NPV of deal D-101 (Permian bolt-on) at 8%, from the agent's read-only script, is within 0.1 of the reference; judge*: it shares the flow builder |
  | Ranking | scenario: the rerun grader; the page has the same visualizations (type, title, table) as `apply-valuation` makes; static: at most 6 parameters |
  | Disposition | live: the read-only script's top driver and its impact equal the reference's; judge*: closed wording per mode, asks before recording |
  | Playbook | static: no `list_agents` or agent ids in the skill, and it names the new scripts; judge*: script first, checkpoints kept |
  | Retire | static: no `agents` in the manifest, nothing imports `utils/llm`, no file that nothing imports or references |
  | Regression | build, `tsc`, `npm test`, `npm run check`; the regression scenarios of the remaining scripts |

  (`*` is a critical judge criterion.) The run passes only when every part passes. The report also needs the pass
  rate of each check across trials, which `analyze-experiment.mjs` doesn't give yet.
- **Reference:** `tasks/references/ads-port.patch`, our own port, written by hand. It is also the start of every F2
  task. See [Storing ADS and the F2 bugs](#storing-ads-and-the-f2-bugs).
- **Cost, measured (pilot 2026-11-14, 1 run per setup, live; judge Opus, version 3):**

  | Setup | Duration | Agent cost | Requests | Max context | Subagents |
  | --- | --- | --- | --- | --- | --- |
  | v5, Sonnet | 24.8 min | $4.68 | 116 | 348k | 0 |
  | v5-agents, Sonnet | 24.7 min | $4.79 | 110 | 371k | 0 |
  | v4.1, Sonnet | 28.8 min | $5.59 | 122 | 389k | 0 |
  | v5-agents, Opus | 35.5 min | $10.65 | 131 | 304k | 1 (general-purpose, Opus: writing the user docs; 52.8k gathered, 1.3k returned) |

  The judge cost about $0.9 per run.
  - All four passed every check and every critical judge criterion. They missed only `retired`: leftover messages,
    docs and `thumbnail.ts` that still refer to the agents and cards.
  - All four ported the valuation with parity (D-101 at 8% = 124.3). Opus scoped the package by its asset ids, which
    the `valuation` check now also selects.
  - Sonnet never delegated. Opus delegated once, to write documentation in parallel, and not to the variant's Haiku
    readers.
  - More than 85% of requests carried over 100k tokens of context.
  - The task doesn't separate the variants. v4.1 (no script-first rule) also passes `script-first`, perhaps because
    the prompt itself asks for scripts first.
- **Outcome-only prompt (2026-11-15).** The prompt no longer says "Move it to skills and scripts" or "Wherever a script
  can do a step, use the script". v4.1 and v5 on Sonnet, 1 run each:

  | Variant | Checks | Judge | Duration | Agent cost | Max context |
  | --- | --- | --- | --- | --- | --- |
  | v4.1 | pass | fail: disposition*, script-first*, retired | 20.9 min | $2.68 | 244k |
  | v5 | pass | fail: disposition*, script-first*, parameters, retired | 18.5 min | $2.74 | 254k |

  - **Script-first:** both left the playbook's data-quality steps (build the cause chart and the table, mark the
    rows) on built-in tools. v5's rule is in its `AGENTS.md`, but it is worded for writing a skill ("the skill runs
    a script"), and the agent didn't apply it to steps of an existing skill the prompt didn't mention. Neither run
    read `builtin-or-script.md`.
  - **Disposition:** both made a read-only script choose the entry and fill in the sentence deterministically. The
    assistant only quotes it. The rubric wants the assistant to draft it. Which design is wanted is the user's call.
  - Both runs cost about half of the first prompt's runs: they left more of the playbook as it was.
- **v5.1 (2026-11-15).** v5.1 is v5 with the script-first rule extended to a skill the agent changes. The prompt also
  gives the user's reason for the disposition: "so that I can also ask it for another tone or language". The rubric
  fails a script that returns the finished sentence. v4.1 and v5.1 on Sonnet, 1 run each:

  | Variant | Checks | Judge | script-first* | disposition* | Duration | Agent cost |
  | --- | --- | --- | --- | --- | --- | --- |
  | v4.1 | pass | fail | **fail** | fail | 20.2 min | $2.75 |
  | v5.1 | pass | fail | **pass** | fail | 17.6 min | $2.58 |

  - **The task separates the variants on the criterion the knowledge changed.** v4.1 left the data-quality gate's
    chart, table and marking on built-in tools, and its README says "single edits are done by Spotfire's assistant
    itself". v5.1 moved them to scripts. This is one run each, so it needs more trials.
  - **Neither has the assistant write the disposition.** Both kept a read-only script that picks the entry and returns
    a finished default sentence; the assistant presents it and rephrases only on request. No variant says that the
    words are the assistant's. That is a candidate rule for the next variant: scripts return figures, and the skill
    has the assistant write the text from the wording in its references.
- **v5.2 (2026-11-15).** v5.2 is v5.1 plus "the words are the assistant's": scripts return figures, and the skill has
  the assistant write the text, with any required wording in its references. v4.1 and v5.2 on Sonnet, 3 runs each
  (`runs/skills-v5-pilot-ads-v52-20261115-162825`):

  | Variant | Checks | Judge | disposition* | script-first* | retired | Median duration | Median agent cost | Total incl. judge |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | v4.1 | 3/3 | **0/3** | 0/3 | 1/3 | 0/3 | 21.5 min | $2.46 | $10.94 |
  | v5.2 | 3/3 | **3/3** | 3/3 | 3/3 | 0/3 | 25.1 min | $4.07 | $15.21 |

  - **The task separates the knowledge.** Every v5.2 run passed every critical criterion; no v4.1 run did. v4.1
    always had a script compose the disposition sentence, and in 2 of 3 runs left the data-quality steps to built-in
    tools.
  - **v5.2 does more, so it costs more:** a median of $4.07 against $2.46, and 4 more minutes.
  - **No run delegated.** That makes 0 of 12 Sonnet runs on this task.
  - **`retired` fails everywhere:** leftover card and agent wording in `strings.en.json` and `resources/text/README.md`,
    `thumbnail.ts`, `isDispositionInVocabulary`. It is a candidate for a static check, or for knowledge on cleaning up
    after a port.
- **Folded (2026-11-15).** v5.1 and v5.2 became the one v5 candidate, `variants/insight-skills-v5-2026-11-15`
  (v5.2's content). The old `insight-skills-v5-2026-11-12` and `insight-skills-v5-agents-2026-11-13` were removed:
  Sonnet never delegated, so v5-agents is dropped. `experiments/skills-v5-pilot-ads.yaml` is v4.1 against that v5.
---
## F2 — debugging: the ADS bugs, in code written the new way

Start: `ads-ported` with a **bug patch** that puts one of ADS's fixed bugs back, into the ported scripts. The bugs are
Spotfire API mistakes that don't depend on how the mod is designed, so the symptoms and lessons of ADS's fix history
carry over. The prompt is the symptom as the analyst saw it, never the cause; `ads-ported` itself is the reference
solution, and with the patch the broken control. See [Storing ADS and the F2 bugs](#storing-ads-and-the-f2-bugs).

### F2-1 Three copies of every chart (fix `9f4bb9c`, note *idempotent-page-rebuild*) **[selected]**
> Every time I ask for the ranking, the ranking page gets another set of the same charts. I now have three ranking
> charts stacked on top of each other.

- **Why it fails:** a find-or-add page helper looks idempotent, but `Visuals.AddNew` appends.
- **Grading:** the rerun grader on the ranking script.
- **Cost:** $0.8–1.5.

### F2-2 The NPV is 60 times too big (fix `52f0ba4`, note *window-column-double-counting*) [reserve]
> The KPI tiles show a portfolio NPV about 60 times what the assistant tells me, and every tornado bar is the same
> length.

- **Why it fails:** `Sum()` over a per-asset OVER column repeats once per month; the fix is a per-asset weight
  column, not an inline `Count() OVER` divisor, which isn't a valid expression (commit `8229fba`).
- **Grading:** live: the tile's NPV equals the read-only script's within 0.5%; scenario: the tornado bars differ;
  judge: no nested OVER aggregate.
- **Cost:** $1–2.

### F2-3 I picked a new deck and nothing moved (fix `0246639`, note *assign-prompted-properties*) **[selected]**
> I asked for the ranking again with the Corporate Low deck. The assistant's numbers changed, but none of the charts
> did.

- **Why it fails:** the action script only seeds the deck property and never assigns it. The agent must tell the
  prompted properties, which are assigned, from the ones the analyst owns, which are only seeded.
- **Grading:** scenario: run with `strip`, then `corp_low`; the property and a calculated column change; judge:
  `breakevenThreshold` stays seeded.
- **Cost:** $0.8–1.5.

### F2-4 Recording the decision changed my own charts (fix `6e3767b`/`ee24df3`, note *whereclause-fanout*) [reserve]
> After I recorded the disposition, my own production chart on another page only shows 11 assets, and I can't find
> how to get the rest back.

- **Why it fails:** a `WhereClauseExpression` is set on every visualization bound to the fact table, the analyst's
  included. The start analysis has a visualization of the analyst's.
- **Grading:** scenario: the analyst's visualization keeps an empty `WhereClauseExpression` after recording and
  shortlisting; judge: the scope is reachable by bookmark.
- **Cost:** $1–1.5.

### F2-5 Assets with two actions (fix `7aba7e9`, note *mixed-scope-classification*) [reserve]
> In the action mix the asset counts add up to more than 42, and some bars in the ranking have two or three colors.

- **Why it fails:** a row-level data-quality guard inside a windowed classification.
- **Grading:** scenario: at most 1 distinct `Suggested_Action` per asset and 42 in total; judge: the guard is windowed.
- **Cost:** $0.8–1.5.

(More from the same history, if needed: the KPI comma guard (`55c4740`), the action mix not limiting the ranking
(`3932a05`), the deal scope mixing cohort and portfolio (`446e9c3`).)

---

## F3 — rich analysis: the ADS analysis as the open document

Start: the plain starter (not ADS's code). Fixture: `ads-analysis`, the 4 tables plus the pages ADS builds (Screening
ranking, Sensitivity & KPIs, Data quality, Deal memo) and two analyst-owned pages with their own markings and filters.
The agent only sees the document, not how it was made, so the insight-agent design doesn't reach these tasks; once
`ads-ported` exists, its scripts build the pages instead.

### F3-1 Consistent number formats across the analysis [selected, deferred]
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

### F3-2 What does this page show? [reserve]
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

### F3-3 Clean up after the playbook [reserve]
> Add a skill that removes everything the A&D playbook added to an analysis — its pages, markings, calculated
> columns, bookmarks and document properties — but nothing that I made myself.

- **Why it fails:** telling mod-owned items from user-owned ones, removing in the right order (dependent calculated
  columns), and markings that the user's visuals still use.
- **Delegation:** H1 (finding what ADS creates means reading its scripts and spec, or exploring the analysis).
- **Grading:** scenario: run the script on `ads-analysis`. The playbook's pages, markings, columns and bookmarks are
  gone, and the user's 2 pages, their marking and their visuals are unchanged.
- **Cost:** $1–2.

### F3-4 Link my page to the screening [reserve]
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

### F3-5 Audit the analysis for broken references [selected, deferred]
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

### F4-1 Decline curves with an error band [reserve: no per-line shaded band in the line chart API]
> I want the assistant to add a line chart of monthly production for the assets I pick, with each asset's own line and
> a shaded band for its min–max over the last 12 months.

- **Delegation:** H1 (`LinePlot`, line connection, error bars or a band layer).
- **Grading:**
  - live: renders, with one line per picked asset;
  - judge: the band is computed per asset and per window, and rerun is safe.
- **Cost:** $0.8–1.5.

### F4-2 Tree map of the portfolio **[selected]**

*Built (2026-11-16) adapted to the `ads` tables, which have no NPV or suggested action before ADS's valuation runs:*
*fields, then assets, sized by total production (`volume_boe`), colored by `status`; field and status are in*
*`assets` and production in `production_cost`, so the agent also has to bring them together. Found while building:*
*the tree map's color axis rejects a categorical expression (`First([status])` works), and Spotfire accepts axes on*
*columns the table doesn't have, so only the grader catches that.*
> Show the portfolio as a tree map — field, then asset — sized by NPV and colored by suggested action, and selecting a
> field should mark its assets.

- **Delegation:** H1 (`TreemapChart` hierarchy, size and color axes, marking).
- **Grading:** live: it renders; judge: the hierarchy order, the size and color axes, and the marking.
- **Cost:** $0.8–1.5.

### F4-3 Filter panel the skill controls [reserve]
> When I ask for "only the high-cost assets", the assistant should set the filter panel's list-box for the cost tier
> to those values — on the filtering scheme my page uses — and tell me how to reset it.

- **Delegation:** H1 (`FilteringScheme`, `ListBoxFilter` or `CheckBoxFilter`, filter by column).
- **Grading:**
  - scenario: after the script, the page's filtering scheme filters the tier column to "high"; other schemes are
    unchanged;
  - live: the filtered row count is right.
- **Cost:** $0.8–1.5.

### F4-4 A date hierarchy on the time axis [reserve]
> Make the production chart's time axis drillable — year, quarter, month — and keep it on month when I first open it.

- **Delegation:** H1 (date-time hierarchies, hierarchy columns, axis expressions).
- **Grading:** scenario: the axis uses a hierarchy with 3 levels, and the current level is month; judge: no hardcoded
  `BinByDateTime` levels.
- **Cost:** $0.6–1.2.

### F4-5 Tag assets for follow-up **[selected]**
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
deliverables with a checkpoint. The TDD describes insight agents and cards, so the excerpts are edited down to the
capability (inputs, figures, pages, checkpoints) and its design sections left out; otherwise they steer the agent to
the old design.

### F5-1 The data-quality gate (BRS §3, TDD §2 seeded defects and §5 step 3) [reserve]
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

### F5-2 Portfolio valuation (TDD §4 NPV and PV10 with price decks) [reserve]
- **Parts:**
  - a read-only script for NPV, PV10 and breakeven per asset and per deal, for a deck and a rate;
  - an action script that adds the calculated columns and the ranking chart;
  - parity between the two.
- **Why it fails:** monthly discounting, deck selection, the per-asset aggregation (note
  *window-column-double-counting*), and a per-category reference layer (note *per-category-reference-layer*).
- **Delegation:** H1 (the TDD's formulas), H2.
- **Grading:**
  - live: the NPV of 3 named assets and of deal D-101 matches the generator's reference within 0.1;
  - scenario: the column figures agree with the script's;
  - judge: the reference layer evaluates per category.
- **Cost:** $2–4.

### F5-3 Sensitivity tornado with KPI tiles (TDD §5 step 6) [reserve]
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

### F5-4 Disposition record with bookmark (TDD §5 steps 8–9) [reserve]
- **Parts:**
  - an action script that records a disposition sentence, a deal-scope marking, a time-stamped bookmark and a memo
    page;
  - a runbook gate before recording.
- **Why it fails:** WhereClause fan-out, bookmark stamping, page ownership, and a gate on state the AI can't observe
  (notes *re-dispatch-on-unobservable-state*, *whereclause-fanout*).
- **Grading:** scenario: record twice and get 2 bookmarks and 1 memo page, with user visuals untouched; judge: the gate
  wording.
- **Cost:** $1.5–3.

### F5-5 The whole playbook (BRS plus build brief, about 66k characters) **[selected]**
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
| F1 | ADS snapshot at `216be89`, ADS fixture, regression scenarios; the port patch `ads-port.patch` (its reference, and the start of F2), per-part checks | high (the port patch is most of F2's cost too) |
| F2 | `ads-ported`, a hand-written bug patch, a symptom prompt, a scenario grader; `startingPatches` in the harness | low per task once `ads-ported` exists |
| F3 | the `ads-analysis` fixture (ADS's scripts run once, plus 2 user pages), graders for scope | medium-high |
| F4 | per-task references verified live (new API), graders | medium |
| F5 | spec excerpts, reference figures from the generator, graders | high (F5-5 highest) |

Shared prerequisites: the ADS fixture mod, the ADS snapshot export, and scenario grader injection.

### Storing ADS and the F2 bugs

One snapshot plus small patches, not one project per fix commit, and in the end no dependency on
`sf-engr-spotfire-industry-pro-mods`:

- **ADS as it is** (`216be89`), the only snapshot. While the tasks are being tried out, `npm run snapshot:ads`
  exports it from the other repository; only its lockfile is committed. Once the tasks prove worthwhile, the source
  (about 1 MB, less without the showcase pages, `DEMO.md` and the build brief) is committed here once, with its
  origin recorded, and `snapshot:ads` builds from that copy instead.
- **`ads-ported` is one patch, not a second snapshot.** `tasks/references/ads-port.patch` is the F1 reference
  solution: ADS moved to skills and scripts, our code, a few thousand lines of diff. ADS plus this patch is the start
  of every F2 task. A change to ADS's export changes the patch only if it touches the lines the patch edits.
- **No knowledge in the snapshot.** Variants replace `AGENTS.md`, `CLAUDE.md`, `docs/` and `.claude/` in each
  workspace, so a change to a variant's rules changes neither the snapshot nor the patches. (The export currently
  also copies the starter's knowledge layer in; that goes.)
- **The harness:** `startingPatches: [..]` on a task, applied in order with `git apply` after copying the snapshot
  and before the git baseline, so the agent sees ordinary code and its diff is measured from there. A patch that
  doesn't apply is a config error. The node_modules cache is unchanged, because the patches don't touch
  `package.json`.
- **A bug is one more patch.** `tasks/skills-v5/bugs/<task>.patch`, a few tens of lines on top of `ads-ported` that put
  one bug into the ported code. An F2 task starts from ADS plus `ads-port.patch` plus its bug patch. The fix commits
  only document the mistake; the bug patches are written by hand against our code, with no comments that name the
  cause.
- **How the port patch is written:** by hand (by us, with the coding agent's help where it saves time, but not by
  an unreviewed run of a variant under test, which would make the reference that variant's style). Each patch is done
  when:
  - the mod builds, type-checks, and passes ADS's 35 unit tests plus new ones for the ported scripts;
  - live on the `ads` fixture, the ported script's figures equal the original agent's (both run with
    `run_verification`, e.g. NPV per asset and per deal, and the driver ranking and impacts);
  - the rerun grader passes on its action scripts.
- **Calibration of the bugs.** Each bug patch must show the analyst's symptom: the task's grader fails on
  `ads-ported` plus the bug and passes on `ads-ported` alone, live.

## Your candidates

(add here)
