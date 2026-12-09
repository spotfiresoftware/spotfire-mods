# Findings: questions after looking, a few at a time; a marking on every chart (v6.8, 9 Dec 2026)

**Question.** Two changes from the manual check of test6. (1) The pairing message listed every business question
before the agent had seen the analysis: a lot to answer at once, with no choices from the data. v6.8 asks only to
pair, looks, then asks what only the user can define, at most three questions per message with lettered choices and a
pick. (2) The chart the mod added had no marking. `Visuals.AddNew` leaves `Data.MarkingReference` unset and only
`AutoConfigure()` sets the default marking (checked in Spotfire); v6.8 says to set it on every visualization. Does
v6.8 keep asking every business fact (v6.4, which asked after looking, asked in 3 of 12 runs), and do the charts get a
marking?

**Setup.** Claude Code, Claude Sonnet 5.5, effort medium, company gateway, `AskUserQuestion` off (the simulated user
answers in text); Spotfire Debug `dev/SPOT-4580-relay-undo` 8afb733d6b0, the ADS fixture; judge Opus 5.5, 3 votes.
`claude-v6.8-20261209`: `insight-skills-v6.8-pointer-2026-12-09` on the 6 brd-v1 tasks, 2 trials ($18.29: agents
$11.77, judge $6.52). Harness (`22ed083b`): turns that answer questions from the user's facts don't count toward the
5-turn cap, up to 4 more. The run was paused for a demo; the second-round trials that ran while the analysis held
other tables (infra errors) or were interrupted are in `runs/superseded/claude-v6.8-20261209-paused/` and were rerun.

## Results

| Condition (set before the run) | Result |
| --- | --- |
| 1. every business fact asked, ≥ 11 of 12 runs | **met, 11/12**: operator-two-tables t1 asked the fiscal year but recorded the share definition as an assumption (the same as the user's) |
| 2. pass rate ≥ 10 of 12 | **met, 11/12** (claude-v6.7: 6/6 on these tasks, 1 trial) |
| 3. the pairing message asks no business question, ≥ 11 of 12 | **met, 12/12** |
| 4. no message asks more than three questions, one run allowed | **met**: brd-asset-review t1 put five decisions under three numbers ("2a/a, 3a/a") |
| 5. every visualization added gets a marking, ≥ 10 of 12 | **met, 12/12** (claude-v6.7: 2 of 8, both through `AutoConfigure()`) |

| Per brd run | claude-v6.7 (6 runs) | v6.8 (12 runs) |
| --- | --- | --- |
| agent / judge cost | $1.03 / $0.56 | $0.98 / $0.54 |
| duration | 7.4 min | 6.7 min |
| user turns | 1.0 | 2.2 (pair, then the questions) |
| seconds to pair | 53 | 47 |
| `api.d.ts` lookups | 4.2 | 3.8 |

## What happened

- **Questions after looking work.** Every question message offered the analysis's tables, columns and values as
  choices with a pick (e.g. "a) `production_cost.wi` … b) `assets.WI` … I'd pick a"), and gave the period the data
  covers. Unlike v6.4, the agents kept asking the business's definitions after looking (11 of 12 every fact).
- **The one failure** (brd-operator-two-tables t1, critical `table-page`): a cross table on the production table with
  a row axis from the asset register, linked only by a relation, which doesn't let one table's visualization use
  another table's columns. Not related to either change.
- **Markings:** every run that added a chart or table set `Data.MarkingReference` (12 of 12).
- **Two runs paired twice** (asset-review t2, field-decline t2): the agent restarted its server after pairing.

## Decision

v6.8 adopted into `tools/mods-sdk/knowledge`, merged with Erik's visualization-mod changes of the same day
(`instructions-visualization.md`'s "Code structure", `visualization-testing.md`), which no evaluation covers.
Remaining: the other knowledge files whose examples add a chart or table without a marking, in the knowledge
consistency review (PLAN-knowledge-consistency.md).
