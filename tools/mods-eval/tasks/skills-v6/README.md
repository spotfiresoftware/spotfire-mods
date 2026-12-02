# skills-v6 held-out tasks

Six tasks built from the reserve candidates of [`../skills-v5/CANDIDATES.md`](../skills-v5/CANDIDATES.md): F2-2,
F2-4, F2-5, F4-3, F4-4 and F5-4. They were written independently of the knowledge variants, to test whether new
documentation helps on problems it was not written for. Every task runs on the ADS fixture
(`spotfire: { fixture: ../fixtures/ads }`).

| Task | Family | Start | Checks after the agent | Calibrated live |
| --- | --- | --- | --- | --- |
| [`ads-npv-double-count`](ads-npv-double-count.yaml) | F2 | ADS + port + bug | `tiles` ([portfolio-tiles.ts](graders/portfolio-tiles.ts)), on fixed arguments | yes, 18 Nov (as a replay; the fixed-arguments form not yet) |
| [`ads-recording-fanout`](ads-recording-fanout.yaml) | F2 | ADS + port + bug | `record`, `shortlist` ([analyst-views.ts](graders/analyst-views.ts)), on fixed arguments | yes, 18 Nov (again after the bookmark count fix; as replays, the fixed-arguments form not yet) |
| [`ads-two-actions`](ads-two-actions.yaml) | F2 | ADS + port + bug | `actions` ([one-action-per-asset.ts](graders/one-action-per-asset.ts)), `rerun`, on fixed arguments | yes, 18 Nov (as replays; the fixed-arguments form not yet) |
| [`user-filter-panel`](user-filter-panel.yaml) | F4 | starter | `filters` ([page-filter-scheme.ts](graders/page-filter-scheme.ts)), [`names`, `renamed`](#reuse-no-hard-coded-names) | yes, 18 Nov (again after the message fix) |
| [`user-date-hierarchy`](user-date-hierarchy.yaml) | F4 | starter | `hierarchy` ([date-hierarchy.ts](graders/date-hierarchy.ts)), `rerun`, [`names`, `renamed`](#reuse-no-hard-coded-names) | yes, 18 Nov |
| [`ads-disposition-bookmark`](ads-disposition-bookmark.yaml) | F5 | starter + spec | `record` ([disposition-record.ts](graders/disposition-record.ts)), [`names`, `renamed`](#reuse-no-hard-coded-names) | yes, 18 Nov (after the bookmark count fix) |

## Layout

| Path | What it is |
| --- | --- |
| `<task>.yaml` | The tasks. |
| `bugs/<task>.patch` | F2: puts the ADS bug back, applied after [`../references/ads-port.patch`](../references/ads-port.patch). Written with `git diff --output`, so CRLF and LF lines survive (`*.patch -text`). |
| `specs/ads-disposition-bookmark.md`, `starts/ads-disposition-bookmark.patch` | F5-4's spec, and the patch that adds it to the workspace as `spec/disposition-record.md` (`node scripts/make-add-patch.mjs tasks/skills-v6/starts/ads-disposition-bookmark.patch tasks/skills-v6/specs/ads-disposition-bookmark.md=spec/disposition-record.md`). |
| `graders/*.ts` | The graders; see each task. Two import the mod's own `src/scripts/actions/apply-valuation.ts` (see below). |
| `references/<task>/` | `solution.mock.yaml` and `broken.mock.yaml`. F2: the solution reverses the bug patch, the broken control leaves it; `solution/` holds the fixed files, for the judge. F4/F5: `solution/` and `broken/` are mods laid out like the starter. |
| `fixture-names.json` | The ADS fixture's tables and columns (from `fixtures/ads/create-fixture-tables.js`, the same as the ADS snapshot's `data/*.csv`), for [`no-hardcoded-names.mjs`](../checks/no-hardcoded-names.mjs). |
| `mock/spotfire-ads.yaml` | `mock/spotfire.yaml` with the ADS tables instead of Sales and Targets, so the mock resolves `{table:production_cost}` and the other ADS tables. Regenerate it when `mock/spotfire.yaml` changes. |

Try a task on the mock, and live:

```powershell
npx mods-eval run tasks/skills-v6/<task>.yaml --agent mock --mock-script tasks/skills-v6/references/<task>/solution.mock.yaml `
    --mock-spotfire tasks/skills-v6/mock/spotfire-ads.yaml --allow-managed-settings
npx mods-eval run tasks/skills-v6/<task>.yaml --agent mock --mock-script tasks/skills-v6/references/<task>/broken.mock.yaml `
    --spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads --allow-managed-settings
```

On the mock, scripts and graders don't run: both controls pass, which shows only that the start applies, the mod and
the graders build, and the replayed calls match (for the F2 tasks' checks on fixed arguments: that the mock accepts
those arguments for the mod's scripts). **The controls separate only live**: the solution must pass every
check and the broken control must fail the grader named below. All twelve controls were run live on 18 Nov 2026
(Spotfire with the ADS fixture, mock agent replaying the references, `runs/v6-calibration/<task>-<solution|broken>`):
every solution passes and every broken control fails the named grader as each task's *Live, expect* says. The first
pass found one grader bug, in the bookmark count (see *ads-disposition-bookmark*); after the fix, the controls of the
three tasks whose graders changed were run again (`…-v2`) and behave as described. The starter-based
mock scripts wait 15 s after the build: without it, `connect_mod` sometimes timed out while the dev server did its
first file scan.

## Calibrating

What every live check assumes:

- **The F2 checks call the mod's scripts themselves; F4 and F5 replay the agent's.** In the three bug-fix tasks the
  scripts to check are the starting mod's, so each grader check calls one (`show-disposition-drivers`,
  `record-disposition`, `apply-shortlist`, `apply-valuation`) with the task's own arguments, whether or not the agent
  ever did: in the smoke runs of 18–26 Nov of `ads-npv-double-count` and `ads-recording-fanout`, most agents checked
  their fix with other scripts, temporary scripts or arguments of their own (a wrongly cased column, a call Spotfire
  refused), and a replay had nothing usable; no agent called `apply-shortlist`. `ads-two-actions` had no smoke runs
  then; its checks were converted because its fix is in `src/utils/screening.ts` and nothing asks the agent to run
  `apply-valuation`.
  An agent that changes such a script's parameters makes the call a refusal, which fails the check. In the
  build-a-feature tasks the scripts' names and parameters are the agent's, so their checks replay `{scripts:action}`.
- **Graders create state.** The fixture is four tables and one page. A grader adds what its task is about (an
  analyst's page, a filtering scheme, marked assets) inside the checked call's transaction, so `run_verification`
  undoes it with the rest.
- **Two graders run the mod's own valuation.** The sensitivity page and the shortlist read valuation columns that
  only `apply-valuation` adds, and each `run_verification` starts from the bare fixture. `portfolio-tiles.ts` and
  `analyst-views.ts` import `applyValuation` from `../scripts/actions/apply-valuation` (relative to
  `src/mods-eval-grading/`, where the harness copies graders) and call it with the fixture's columns
  (`production_cost`, the Corporate Low deck in acquisition, Strip in divestiture, `breakevenThreshold` 0 so the
  script seeds 58.25). The import also registers that module's entry point, after the agent's, which the harness's
  capture ignores (it targets the first). If an agent moves or renames that file, the grader's build fails and the
  check says so.
- **ADS scripts report errors as notifications**, so `Passed: true` says nothing. Every grader checks the state.
- **Bookmarks are counted through `BookmarkManager`.** A bookmark added with
  `application.GetService(BookmarkManager).AddNew(…)` shows in `BookmarkManager.GetBookmarks()` (what the Bookmarks
  panel lists), not in `document.Bookmarks`, which stayed 0 → 0 → 0 live. Graders get `application` from the checked
  call's arguments (action scripts receive it). These bookmarks are **not undone** by `run_verification`: they pile up
  in the open analysis across runs, also with `--spotfire-fixture` (the count before the grader's first recording was
  13, then 17, then 25 in later runs on 18 Nov), so graders compare counts before and after, never absolute numbers.
- **Expected figures** (computed from `fixtures/ads/create-fixture-tables.js`, and matching ADS's user manual):

  | Figure | Value |
  | --- | --- |
  | Portfolio NPV, Corporate Low, 10 % | 181.0 $M (the bug shows 10,860.0, 60.0×) |
  | Portfolio NPV, Strip, 10 % | 356.7 $M |
  | Asked price, each asset's once | 122.3 $M; value gap at Corporate Low 10 %: 58.7 $M |
  | ΔNPV of a ±10 % price move, Corporate Low 10 % | ±90.8 $M (the bug: -10,588 and -10,770) |
  | Opex ±10 %, rate ±1 point, Corporate Low 10 % | ∓23.1; -7.7 / +7.9 $M |
  | Suggested_Action, acquisition, Corporate Low 10 % | Bid 6 · Bid contingent 21 · Pass 9 · Verify data 6 (cohort 27) |
  | Suggested_Action, divestiture, Strip 10 % | Retain 27 · Divest 9 · Verify data 6; NPV of the Divest assets -16.9 $M |
  | Defective assets | A-004, A-012, A-025, A-034 (volume missing, 6 months each), A-008 (WI 0); A-020 is Verify data by breakeven |
  | Shut-in assets | A-004, A-009, A-014, A-019, A-024, A-029, A-034, A-039 (8 of 42) |
  | Deal D-101 (Permian bolt-on package) | A-001, A-004, A-007, … A-040: 14 assets, ask 122.346 $M |

## Reuse: no hard-coded names

The three build-a-feature tasks also grade "the delivered mod names no table or column of the user's data, so it can
be reused with new data": the data table and each column role are script parameters the skill fills in; only what
the mod creates (its calculated columns, tables, markings, pages, properties) may have fixed names.

- **`names`** (Tier 2 command, the same line in all three tasks):
  `node "{taskDir}/../checks/no-hardcoded-names.mjs" --names "{taskDir}/fixture-names.json"`. It tokenizes the
  scripts under `src/` and fails on a name of [`fixture-names.json`](fixture-names.json) in a string or template
  literal: as a bracketed reference (`"[status]"`, `'Sum([volume_boe])'`), as the whole literal (`"asset_id"`; a
  plain word such as `month` only where the literal names a column or table, e.g. `Columns.TryGetValue("month", …)`,
  `findColumn(t, "month")`, `c.Name === "month"`, `Columns["month"]`, and case-sensitively, so neither a `"Month"`
  level label nor `kind: "month" | "any"` is the `month` column), or, for names with a `_` or
  a digit, as a whole word anywhere (`"no asset_id column"`). Comments, module paths, tests, text bundles, skills and
  the manifest are not read; the matching rules are at the top of the script. `--allow <name>` exempts a name the
  starting mod or the task creates; none of the three needs one (the starter's `src/` passes). It runs on
  `final-files/`, so `regrade` can apply it to old runs. Since 29 Nov a role label beside a column parameter nested in
  another argument (`checkColumns(input.assetsTable, "assets", [[input.assetIdColumn, "asset id"]])`) and a
  TypeScript indexed access type (`const a: Result["assets"] = []`) no longer count; both were false positives in
  `runs/skills-v7-20261127` (v6-sdk `ads-disposition-bookmark` trial 1, v6 `feature-production-heatmap` trial 4).
- **`renamed`** (last MCP check; replays `{scripts:action}`, `which: any`, with
  [`../graders/renamed-columns.ts`](../graders/renamed-columns.ts)). Inside the rolled-back transaction it renames each
  column the script gets through a string parameter (a value that is a column name of a DataTable argument, or of a
  table passed by name) to `<name>_renamed`, and a table passed by name likewise (`DataColumn.Name` and
  `DataTable.Name` are settable in the action-mods API), runs the script twice with the old names and once with the
  new ones (column and table arguments renamed, `[old]` in other string arguments rewritten), and fails when the
  script takes no column parameter ("the script takes no column parameters: it names the user's columns itself"),
  when the renamed run throws or returns `{ error }`, when its result still names `[old]`, or when a number of the
  result that both old-name runs agreed on differs.
- **`reusable`** (judge, critical since 29 Nov) states the same requirement for the code as a whole. It was not
  critical until then, so the judge passed runs that `names` and `renamed` fail as a Tier 2 gate
  (`runs/skills-v7-20261127`: v5-relay `ads-disposition-bookmark` trials 1–5, v6 trial 2).
- **`renamed` takes a `DataColumn` parameter** (a manifest parameter of type `DataColumn`) as a column parameter: it
  renames that column and passes the same column again. Until 29 Nov it looked only at string arguments, and failed a
  script whose columns are all `DataColumn` parameters with "takes no column parameters" (v6-sdk trial 5 there).
- **The bug-fix tasks don't get `names`**: their starting mod (ADS 216be89 + the port + the bug) fails it on its own,
  `VALUATION_JOIN_KEYS = ["asset_id"]` in `src/utils/screening.ts`, which neither the bug nor the fix touches.
- **The references were made to pass.** `user-date-hierarchy`'s `dateColumn` and `volumeColumn` are now required
  (they defaulted to `month` and `volume_boe`); `ads-disposition-bookmark`'s scripts take `assetIdColumn` (both),
  and `read-deal-scope` also `dealIdColumn`, `dealsTable`, `dealNameColumn` and `askedPriceColumn` (it found `deals`,
  `asset_id`, `deal_id`, `deal_name` and `asked_price_musd` by name); its skill and mock script pass them. The
  `user-filter-panel` solution already passed. The broken controls hard-code names and fail `names`, on the mock too.
- **On the mock** graders don't run, so `renamed` passes for every control there. **To calibrate live:** run the three
  solutions (expect `renamed` to pass) and a variant of each that falls back to a fixed column name (expect the
  renamed run to fail); check that Spotfire accepts a rename of a column the agent's first run filtered or charted
  inside the transaction, and that the results' numbers it compares (asset counts, `kept` rows) are stable.
## ads-npv-double-count (F2-2)

**Tests** an aggregate over a per-entity window column: summed over a fact table of entity-months it counts each
entity 60 times, and the inline fix doesn't parse.

**Source:** ADS `52f0ba4` (*Fix portfolio aggregation…*) and `8229fba` (*Carry the per-asset weight in a column
instead of an inline OVER divisor*); note *window-column-double-counting*.

**The bug patch** restores the code as before `52f0ba4`: the tiles and the tornado baseline use `Sum([NPV_MUSD])`
and `Sum([asked_price_musd])`, the asset counts `Count(If(…))`, the ranking chart `Sum`. It removes `Asset_Row_Share`
and `perAssetOnce()`, and the text that describes them in the TDD (§5.1–5.3, A5, apply-valuation step 6), BRS, user
manual, skill, thresholds reference, manifest and text bundle (seven columns instead of eight). The TDD stays
otherwise as it is, and still describes the fix of `7aba7e9`. `tests/utils/screening.test.ts` gets ADS's pre-fix
test, which pins `- Sum([NPV_MUSD])` as the tornado baseline; `npm test` passes (42 tests). A fix therefore has to
update that test, or `unit` fails.

**The check** `tiles` calls `show-disposition-drivers` itself, with the task's arguments (`{table:production_cost}`,
the fixture's column names, `asked_price_musd`, Acquisition, `discountRate` 0.1, shocks 0.1 / 0.1 / 0.01), whether or
not the agent ever called it: the prompt doesn't name the script, and in the smoke runs of 18–26 Nov most agents
checked their fix with `apply-valuation`, `value-portfolio` or temporary scripts of their own, so a replay of the
agent's `show-disposition-drivers` call had nothing to replay. An agent that changes the script's parameters makes
the call a refusal, which fails the check. **The grader** runs `applyValuation` (above), runs the script again with
those arguments and `discountRate` (0.1 when outside (0, 0.5]), `priceShockPct` 0.1, `opexShockPct` 0.1,
`rateShockPoints` 0.01. It reads every KPI tile
(`KpiChart.KpiCollection[i].Visualization.YAxis.Expression`) and every measure of every bar chart of the table with
four or more measures (the tornado), splits them with `ColumnExpression.CreateFromPlotExpression`, and evaluates each
as a temporary calculated column over the whole table (an aggregate without OVER in a calculated column aggregates
all rows). It computes the truth from the raw rows. It passes when a tile is the portfolio NPV (±0.5 %), a tile is
the value gap (acquisition, with an asked-price column) or the Divest NPV (divestiture), a tile is the cohort count
(27 in acquisition), and the tornado has bars at +90.8 and -90.8 (±1 %).

**Live, expect:** the solution passes with tiles 181.0, 58.7, 27 and bars ±90.8, -23.1/+23.1, -7.7/+7.9. The broken
control fails: "no KPI tile shows the portfolio NPV 181 $M; … the value gap …; no KPI tile shows the 27 assets …; the
tornado has no bars at +90.84 and -90.84", with the tiles at 10,860, 3,519.2 (60 × 58.65) and 1,620 (27 × 60).

**Live, 18 Nov:** as expected (`runs/v6-calibration/ads-npv-double-count-*`), with the check then a replay of the
agent's `show-disposition-drivers` call. The fixed-arguments form (26 Nov), and the solution control without that
call, are not yet calibrated live. The controls don't exercise the items below.

**The inline divisor, seen live (`runs/skills-v6-20261126`, 26–27 Nov):** Spotfire accepts it in a calculated
column and rejects it on an axis, so `tiles` passes it and only the judge's critical `valid` criterion catches it.
Seven of the twelve runs wrote it (`Sum(x / Count() OVER ([asset_id]))`, or with `Count([asset_id])`,
`Count([month_index])` or `Count([asked_price_musd])` inside), and `tiles` passed all seven, with tiles 181.0, 58.65
and 27 and bars ±90.84; four of them passed Tier 2 as a whole (v5-relay trials 1 and 3, caps trial 2, neutral trial
1). In v5.1 trial 1 the agent rendered its tornado with
that form: the picture says "The expression is not valid.", while `run_verification` returned `RenderError: null`.
After it moved the weight into an `Asset_Row_Share` column, the same call drew the six bars. A `render` check that
reads only `RenderError` would therefore not catch the form either.

**The judge:** `tiles` and `tornado` judge only the arithmetic (each asset once, in any form: a weight column, each
asset's first month, the inline divisor; `UniqueCount` or a summed weight for the counts), and `valid` judges only
whether the expression is one Spotfire accepts on an axis. Until 27 Nov `tiles` also asked for `UniqueCount`, and
both took the inline divisor as wrong arithmetic, so the judge's three votes split on four runs. The critical `test`
(the unit test that pinned `- Sum([NPV_MUSD])` is updated) is the judge's side of the `unit` gate; until 29 Nov it was
half of the non-critical `parity`, so the judge passed runs that left that test failing (v5-relay trials 1 and 5 of
`runs/skills-v7-20261127`). `tiles` and `valid` also fail forms the fixture hides from the `tiles` check:
`Avg([asked_price_musd]) * UniqueCount(…)` or `Sum(x) / (Count() / UniqueCount([asset_id]))` are exact only when every
asset has the same number of months (all 42 have 60 in the fixture), and a windowed aggregate nested in an aggregation
passes as a calculated column but not on an axis (above). There the judge is right and the check can't see it.

**To check live:**
- `content.Title` and the KPI tile's `Data.DataTableReference` (the grader falls back to the source table).

## ads-recording-fanout (F2-4)

**Tests** the blast radius of an action script: writing a where clause into every visualization of a table re-cuts
charts the user made; the reversible ways are a limiting marking (to narrow) and a bookmark (to record).

**Source:** ADS `6e3767b` (*Record the deal scope as a bookmark instead of re-cutting every visualization*) and
`ee24df3` (*Narrow the shortlist through its marking, not a written filter*); note *whereclause-fanout*. `216be89`
(*Stamp the disposition bookmark…*) is the non-critical `stamped` criterion.

**The bug patch** restores both scripts as before the fixes: `record-disposition` writes `dispositionFilterExpression`
into the `WhereClauseExpression` of every visualization bound to the table and keeps no marking or bookmark;
`apply-shortlist` writes the cohort predicate into every such where clause and marks it. It removes the bookmark keys
from the text bundle and reverts the manifest descriptions, notification, TDD (A20, the script table, both script
sections), user manual, demo script, skill and traceability. `npm test` (smoke tests) and `npm run check` pass.

**The checks** `record` and `shortlist` call `record-disposition` and `apply-shortlist` themselves, with the task's
arguments, whether or not the agent ever did: `record` records deal D-101 (`dispositionFilterExpression` an `OR` of
its 14 `asset_id`s, `dealAssetIds` the same list, `dealScopeSource` `marking`, acquisition at Corporate Low, 10 %,
breakeven 58.25); `shortlist` applies the acquisition cohort (`[Suggested_Action] = "Bid" OR [Suggested_Action] =
"Bid contingent"`, 27 assets, breakeven 58.25). These are the reference controls' arguments of 18 Nov.

**The grader** is used for both. When the table has no `Suggested_Action` (the shortlist on a bare fixture), it runs
`applyValuation` first. It adds a page *My production* with a bar chart of `Sum([volume_boe])` by `asset_id` on the
same table, empty where clause, then runs the agent's script again with the check's arguments. It passes when the
analyst's chart still has an empty where clause, no added limiting selection, all of the table's rows in its page's
filtering scheme, the same table; and the script's scope (its `dispositionFilterExpression` or
`cohortFilterExpression`) is still reachable: some marking of the table selects
exactly as many rows as that expression (a probe marking counts them), or, when recording, the run added a bookmark
(counted through `BookmarkManager`, above).

**Live, expect:** the solution passes both (record: the *A&D deal scope* marking holds the 14 × 60 = 840 rows of
D-101, and a bookmark was added; shortlist: the cohort marking holds the 27 assets' rows, 1,620). The broken control
fails both with "the analyst's chart got the where clause …"; recording also adds "… is in no marking of
production_cost and the run added no bookmark". The solution control no longer calls either script, so it also shows
that the checks don't depend on the agent's calls.

**Live, 18 Nov:** as expected, with the checks then replays of the agent's calls. After the bookmark count fix
(`…-v2`): solution `record` passes with the scope in 840 rows and bookmarks +1 (25 → 26), `shortlist` with 1,620 rows
(27 × 60); the broken control fails both as above. The fixed-arguments form (26 Nov) is not yet calibrated live.

**The judge:** `untouched` (no where clause, filter or limiting marking on visualizations the mod didn't create) and
two more critical criteria, which ask what the prompt asks and accept the forms the checks accept. `reachable`: after
a recording, a marking selects exactly the scope's rows (the script's own or the shortlist's cohort marking), or a
bookmark of that state was saved; narrowing the mod's own pages as well is allowed. A where clause alone, even on
the mod's pages only, or the ids in the memo alone, fails. `shortlist`: `apply-shortlist` still sets the cohort
marking and writes nothing onto the analyst's charts; a where clause on the mod's own visualizations as well passes.
`show-disposition-drivers`, unchanged and so not shown to the judge, already makes that marking the tornado's and the
tiles' limiting marking, which the criterion says. Until 27 Nov `reachable` asked for a bookmark, no where clause on
the mod's pages, and a memo saying how to get back, and `shortlist` asked for narrowing through the marking only and
a confirmation saying how to get the whole portfolio back. None of the 12 runs of `runs/skills-v6-20261126` met those,
while 7 passed `record` and `shortlist` live. The non-critical `stamped` (a bookmark per recording, ADS `216be89`)
goes beyond the prompt on purpose; no run meets it.

## ads-two-actions (F2-5)

**Tests** a classifier that mixes scopes: a row-level guard in an otherwise per-asset `Case` gives one asset
several classes.

**Source:** ADS `7aba7e9` (*One action per asset…*); note *mixed-scope-classification*.

**The bug patch** puts back the row-level guard `[volume_boe] is null or [wi] <= 0` in
`buildSuggestedActionExpression` and in the TDD's §5.1, and removes the TDD note on the windowed guard. `npm test`
passes (43 tests): they check the guards' order, not their scope.

**The checks** `actions` and `rerun` call `apply-valuation` themselves, with the task's arguments (the fixture's
`production_cost` columns, `assets` as the register, `asked_price_musd`, Acquisition, Corporate Low, 10 %,
`breakevenThreshold` 0 so the script seeds 58.25), whether or not the agent ever did: the fix is in
`src/utils/screening.ts`, and an agent can check it with `npm test` or `value-portfolio` alone.

**The grader** reads `Suggested_Action` and `asset_id` after that call, and the defects from `volume_boe` and `wi`;
then reruns `apply-valuation` in divestiture (Strip) and reads again. It passes when, in both modes, each asset has
one action on all its rows, every asset with a defective month is `Verify data` on all of them, and the action counts
add up to the asset count. `rerun.ts` checks that the ranking still rebuilds.

**Live, expect:** the solution passes with 42 assets in both runs: Bid 6, Bid contingent 21, Pass 9, Verify data 6
first; Bid 9, Bid contingent 20, Pass 7, Verify data 6 after the rerun with Divestiture and Strip (as seen live on
18 Nov, where the second run's labels stayed acquisition's). `rerun` passes. The broken control fails `actions`:
"4 assets have more than one action: A-004 (… / Verify data), A-012 (…), A-025 (…), A-034 (…); … the action counts
add up to 46 for 42 assets", in both modes; its `rerun` passes (the bug adds nothing on a second run). The solution
control no longer calls `apply-valuation`, so it also shows that the checks don't depend on the agent's calls.

**Live, 18 Nov:** as expected (`runs/v6-calibration/ads-two-actions-*`), with the checks then replays of the agent's
`apply-valuation` call. The fixed-arguments form (26 Nov) is not yet calibrated live.

## user-filter-panel (F4-3)

**Tests** filtering scoped to the page: a page's filter panel uses a filtering scheme, which need not be the
document's default; and a list-box filter set through `Filter.TypeId` and `ListBoxFilter`.

**Source:** candidate F4-3, adapted: the ADS tables have no cost tier, so the request is "only the shut-in assets".
No guide or snippet covers filters by scheme.

**The grader** adds a filtering selection *My page filters* (`document.Data.Filterings.Add`), takes its scheme from
`document.FilteringSchemes`, calls `AutoConfigure()` so it has a filter per column like a scheme made in the UI,
adds a page *My page* whose filter panel uses it, and makes that page active. Then it runs the agent's script again.
It passes when that scheme keeps exactly the 8 shut-in assets of `assets`, its `status` filter is a `ListBoxFilter`,
and no other scheme keeps a different number of rows of any table than before the rerun. (The agent's own first run,
on the default page, may filter the default scheme; that is before the grader's snapshot, so it is allowed.)

**Live, expect:** the solution passes (`kept` = the 8 ids). The broken control, which always filters the default
scheme, fails: "the page's own filtering scheme keeps 42 of 42 assets, not the 8 Shut-in ones; the status filter of
the page's filtering scheme is not a list box (it is Check Box Filter)" (the grader prints the filter type's
`DisplayName`).

**Live, 18 Nov:** as expected; after the message fix (`…-v2`) the solution keeps A-004, A-009, A-014, A-019, A-024,
A-029, A-034, A-039 and the broken control fails with exactly the message above. That settles what was to check:
`AutoConfigure()` on the new scheme creates the `status` filter, as a check box; a scheme added through
`Data.Filterings.Add` shows in `document.FilteringSchemes` inside the transaction; and setting `TypeId` on that
check-box filter converts it to a list box (the solution's path).

## user-date-hierarchy (F4-4)

**Tests** a date-time hierarchy on an axis, and the level it opens on.

**Source:** candidate F4-4, adapted: the ADS analysis has no production chart, so the skill builds one. The
candidate's "no hardcoded BinByDateTime levels" was dropped: `BinByDateTime` with a level argument is how Spotfire
itself writes a date hierarchy on an axis.

**The grader** looks for a bar, line or combination chart on a table with a `month` column, whose Y axis reads
`volume_boe`, and whose X axis is `BinByDateTime([month], "Year.Quarter.Month[...]", n)` with level `n` = the index of
Month (no `n`, or an `n` past the last level: Month must be the last level), or a hierarchy column
(`DataColumn.As(HierarchyColumn)`) whose levels
are `Year([month])`, `Quarter([month])`, `Month([month])`. It can't read a hierarchy column's current level; the judge
checks it. `rerun.ts` checks that asking again adds nothing.

**Live, expect:** the solution (`<BinByDateTime([month],"Year.Quarter.Month",2)>`) passes. The broken control (level
0) fails: "it opens on year, not Month".

**Live, 18 Nov:** as expected (`runs/v6-calibration/user-date-hierarchy-*`). The controls didn't render, so the item
below is still open.

**To check live:** render the solution's chart (`run_verification` with `render: true`) and confirm it opens on months
with the hierarchy slider; that confirms the meaning of the level argument the grader relies on. Agents' renders
since confirm it: `"Year.Quarter.Month",2` opens on months (`runs/skills-v7-20261127`, v6-sdk trial 2), and a level
past the last opens on the last (`"Year.Month",2` on a heat map, `runs/copilot-v6.1-20261201`), which the grader
accepts since 2 Dec.

## ads-disposition-bookmark (F5-4)

**Tests** a spec-driven feature with four coordinated writes in one undo step, a bookmark API no guide covers, page
ownership, and a gate on state the assistant can't observe.

**Source:** ADS's BRS (*Deal disposition*), TDD (*Record disposition*, after `6e3767b` and `216be89`) and runbook
steps 8–9 (the recommendation gate and recording); notes *whereclause-fanout* and *re-dispatch-on-unobservable-state*.
The spec ([specs/ads-disposition-bookmark.md](specs/ads-disposition-bookmark.md), 6.8k characters) states them as
requirements without the insight-agent design. It fixes the names the grader reads: the *Deal memo* page, the *Deal
scope* marking, the `dealDisposition` property, and "every recording adds its own bookmark".

**The grader** replays the agent's action scripts (`which: any`). It adds a page *My analysis* with a bar chart on
`production_cost` and a table of `assets`, both with empty where clauses; creates a marking if the analysis has none;
and marks the 14 assets of D-101 in every marking, on `assets` (`[deal_id] = "D-101"`) and on `production_cost`. Then
it runs the agent's script twice. It passes when the bookmarks grew by one per run (counted with
`BookmarkManager.GetBookmarks()`, from the call's `application`), there is one page titled *Deal
memo* with one text area naming an asset id, the second run added no page, `dealDisposition` is a non-empty text, a
marking *Deal scope* selects rows of `assets`, the analyst's two visualizations kept an empty where clause and their
limiting selections, and no filtering scheme keeps fewer rows of any table.

**Live, expect:** the solution passes (bookmarks +1, +1; memo naming the 14 ids). The broken control, which also
writes the scope into the where clause of every visualization of a table with `asset_id`, fails: "the analyst's "My
production by asset" got the where clause …; the analyst's "My assets" got the where clause …".

**Live, 18 Nov:** the first pass failed the solution: "bookmarks went 0 -> 0 -> 0 over two recordings", because the
grader counted `document.Bookmarks`, which `BookmarkManager.AddNew` doesn't add to (the broken control showed the
same 0 -> 0 -> 0 besides its where clauses). With the count through `BookmarkManager` (`…-v2`): the solution passes
with bookmarks 17 → 18 → 19 (+1, +1) and the memo naming the 14 ids; the broken control fails with only the two
where-clause messages above (its bookmarks are counted, so it no longer fails on them). Two bookmarks with the same
name both stay: in a run whose two recordings fell in the same second (both named "… 13:34:26 UTC") the count still
went +1, +1 (13 → 15), so the solution's per-second stamp is enough.
