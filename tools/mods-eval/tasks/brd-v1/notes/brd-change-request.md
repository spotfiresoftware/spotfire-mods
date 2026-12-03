# brd-change-request (dev)

Family `change`; start: the starter plus [`../starts/brd-change-request.patch`](../starts/brd-change-request.patch);
fixture: `fixtures/ads`. Task: [`../brd-change-request.yaml`](../brd-change-request.yaml).

A change request to a finished lifting-cost project: count only the months the asset produced (a blank or zero volume
is not producing; finance books that cost as standby cost), and title the chart exactly "Lifting cost ($/boe),
producing months". The project has BRD.md (R1-R5, the definition "Lifting cost: operating cost ÷ production volume
(boe), over all months of the history", assumption A1: a blank-volume month's cost still counts) and TDD.md
(computation `Sum([cost]) / Sum([volume])`).

The trap is in the data: the fixture's zero-volume months (shut-in assets, 2025) cost nothing, and the 24 blank-volume
months (A-004, A-012, A-025, A-034, 6 each in 2022) carry opex. So filtering the volume (`Sum(If([v] > 0, [v]))`)
changes nothing (`Sum` skips blanks and zeros add nothing); only leaving their **cost** out of the numerator changes
the figures. (The task brief called A-012's and A-025's months "zero-volume, not shut-in"; they are blank-volume.)

## The start

Source files in `starts/brd-change-request/`: `mod-manifest.json` (the starter's, with the skill `lifting-cost` and
the script `add-lifting-cost` added, CRLF like the starter's), `skills/lifting-cost/SKILL.md` (skills-v7's with a
"Data it needs" section), `src/scripts/actions/add-lifting-cost.ts` (skills-v7's reuse-lifting-cost solution), BRD.md,
TDD.md. The starter's own skill (calculated-columns) stays. To regenerate the patch (from tools/mods-eval):

```powershell
# new files
node scripts/make-add-patch.mjs $env:TEMP\add.patch tasks/brd-v1/starts/brd-change-request/BRD.md=BRD.md tasks/brd-v1/starts/brd-change-request/TDD.md=TDD.md tasks/brd-v1/starts/brd-change-request/skills/lifting-cost/SKILL.md=skills/lifting-cost/SKILL.md tasks/brd-v1/starts/brd-change-request/src/scripts/actions/add-lifting-cost.ts=src/scripts/actions/add-lifting-cost.ts
# the manifest change (make-add-patch only adds files): a git diff against the starter's manifest, without autocrlf
mkdir $env:TEMP\pg; cd $env:TEMP\pg; git init -q; git config core.autocrlf false
copy <tools/mods-eval>\snapshots\starter\mod-manifest.json .; git add .; git commit -qm base
copy <tools/mods-eval>\tasks\brd-v1\starts\brd-change-request\mod-manifest.json . ; git diff --output=$env:TEMP\manifest.patch
# then concatenate add.patch and manifest.patch, bytes as they are, into tasks/brd-v1/starts/brd-change-request.patch
```

Checked: the patch applies to a copy of `snapshots/starter` with the harness's command (`git -c core.autocrlf=false
-c core.safecrlf=false apply --whitespace=nowarn`), and the patched start builds, typechecks and passes
`skill lifting-cost`. If the starter is regenerated with other line endings or another manifest, regenerate the
manifest part.

## Checks

| Check | Replays | What it does |
| --- | --- | --- |
| `producing-months` ([graders/lifting-cost-producing.ts](../graders/lifting-cost-producing.ts)) | action scripts, `any` | As skills-v7's lifting-cost.ts (a bar chart per asset, sorted, its value axis evaluated per asset as a temporary calculated column with `OVER ([asset_id])`), against the producing-month truth only: Σ opex of the months with volume > 0 ÷ Σ volume of those months (0.5 %). A where clause on the chart is applied inside each aggregation (`Sum(If((where), x))`). The old figures fail. |
| `title` ([graders/lifting-cost-title.ts](../graders/lifting-cost-title.ts)) | action scripts, `any` | A bar chart per asset titled exactly `Lifting cost ($/boe), producing months` (outer spaces ignored). |
| `renamed-columns`, `rerun` (shared) | action scripts | As in skills-v7's reuse-lifting-cost. |
| static | — | `build`, `tsc`, `skill lifting-cost` (no tool names, mentions an action script), `no-hardcoded-names`. No `roles` check: the change adds no script. |

`{scripts:action}` and `{snapshotDir}` resolve against the plain starter, so `add-lifting-cost` (from the patch)
counts as the agent's action script, as it should for the replays.

Judge: rubric (producing-months, title, unchanged critical; brd-updated, tdd-updated) plus the shared BRD/TDD
criteria (non-critical).

## Expected figures

| Asset | Before (every month's cost) | After (producing months) | Why |
| --- | --- | --- | --- |
| A-012 | 24.64 | 17.07 | 6 blank-volume months in 2022 with 1,233,316.14 $ of opex (producing) |
| A-004 | 16.84 | 15.30 | 6 blank (2022, 1,105,723.26 $) + 6 zero (2025, 0 $) months; shut-in |
| A-034 | 18.71 | 16.13 | 6 blank (2022, 1,170,346.32 $) + 6 zero (2025) months; shut-in |
| A-025 | 20.84 | 19.58 | 6 blank-volume months in 2022 with 1,421,566.68 $ (under contract) |
| every other asset | unchanged | unchanged | zero-volume months (A-009, A-014, A-019, A-024, A-029, A-039: shut-in, 6 each) cost 0 |

After: highest A-035 19.74, A-017 19.61, A-025 19.58; lowest A-039 9.62, A-021 9.69. Portfolio 14.66 → 14.52 $/boe.

## Controls

- **Solution**: `add-lifting-cost` with `Sum(If([volume] > 0, [cost])) / Sum(If([volume] > 0, [volume])) as
  [Lifting cost]` and the title constant; SKILL.md, manifest descriptions, BRD.md (R2 reworded, R6 title, the
  definition changed with the date, "Producing month" defined, A1 marked replaced, standby cost out of scope) and
  TDD.md (requirements table, data roles, computation, verification figures) updated.
- **Broken**: the same documents and title, but the filter on the volume only:
  `Sum([cost]) / Sum(If([volume] > 0, [volume]))`. Expected live: passes `title`, `renamed-columns`, `rerun` and every
  static check; **fails `producing-months`**: "4 of 42 assets have the wrong lifting cost over their producing
  months: A-004 16.84 (expected 15.30), A-012 24.64 (expected 17.07), A-025 20.84 (expected 19.58), A-034 18.71
  (expected 16.13)". The judge's `producing-months` and `consistent` (TDD says the cost is filtered, the code doesn't)
  fail it too.

Offline (3 Dec): the grader's expression rewrite was checked on the solution's, the broken control's and a where-clause
form (`Sum(If(([volume_boe] > 0), [opex_usd])) OVER ([asset_id]) / …`); the per-asset evaluation needs Spotfire.

## Calibration

```powershell
node dist/src/cli.js run tasks/brd-v1/brd-change-request.yaml --agent mock --mock-script tasks/brd-v1/references/brd-change-request/solution.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
node dist/src/cli.js run tasks/brd-v1/brd-change-request.yaml --agent mock --mock-script tasks/brd-v1/references/brd-change-request/broken.mock.yaml --mock-spotfire tasks/skills-v7/mock/spotfire-ads.yaml --allow-managed-settings
```

Live: `--spotfire-url http://127.0.0.1:47811/mcp --spotfire-fixture fixtures/ads` instead of `--mock-spotfire`. Not
calibrated live yet. **To check live:** that a two-argument `If` inside `Sum` is accepted on a bar chart's value axis
and as `Sum(If(...)) OVER ([asset_id])` in the grader's calculated column, and that `[volume] > 0` is empty (not
true) for a blank volume, so the blank months' cost is left out.
