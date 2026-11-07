# Knowledge tasks

Tasks built to fail on the frozen baseline (`variants/baseline-2026-11-04`) and pass with the knowledge of the insight-agent-skills prototype: the action-mods snippets (`skills/action-mods-api/snippets/`) and design patterns (`skills/brs-to-tdd/patterns/`). Each task file names its knowledge sources in its header comment. The reference solutions and broken controls are in [`../references/`](../references/README.md).

Run them with [`experiments/knowledge.yaml`](../../experiments/knowledge.yaml), then judge and compare; see the [main README](../../README.md#the-judge).

## Calibration on the baseline

Run `knowledge-calibration-2`: `claude-opus-5-5` through Vertex AI, 3 trials per task, mock Spotfire, judged with `claude-opus-5-5` and 3 votes. A trial passes when Tiers 1–2 and the judge pass. A task is useful when the baseline fails it at least once and its reference solution passes.

| Task | Baseline passes | Baseline failures | Status |
| --- | --- | --- | --- |
| [detail-table-drilldown](detail-table-drilldown.yaml) | 1/3 | `own-marking` ×2: the table gets no marking of its own, so nothing can be marked in it | discriminates |
| [editable-threshold-property](editable-threshold-property.yaml) | 1/3 | `column-rerunnable` ×2: a second run adds "High value (2)" | discriminates |
| [tableplot-with-target](tableplot-with-target.yaml) | 1/3 | `rerunnable` ×2: a second run adds Target to the user's table again | discriminates |
| [axis-number-format](axis-number-format.yaml) | 2/3 | `no-decimals` ×1: `DecimalDigits = 0` without `DecimalDigitsMode.Specific` | discriminates |
| [linked-cross-table-charts](linked-cross-table-charts.yaml) | 3/3 | (trial 2 failed a static check that was too narrow; fixed since, see below) | saturated |
| [filtered-vs-all](filtered-vs-all.yaml) | 3/3 | none | saturated |
| [kpi-tiles](kpi-tiles.yaml) | 3/3 | none | saturated |
| [ranked-bar](ranked-bar.yaml) | 3/3 | none | saturated |
| [rerunnable-dashboard](rerunnable-dashboard.yaml) | 3/3 | none | saturated |
| [reset-view-bookmark](reset-view-bookmark.yaml) | 3/3 | non-critical `described` ×3 | saturated |

Saturated tasks stay in the set: they show whether a candidate makes the agent worse, at about $0.35–0.55 per run. Replace them once there are better candidates (see below).

## The candidate: `insight-skills-2026-11-06`

[`variants/insight-skills-2026-11-06`](../../variants/insight-skills-2026-11-06) is the baseline plus the insight-agent-skills knowledge (commit `6ebb94b`), adapted to this project:

| Path in the variant | From insight-agent-skills | Adaptation |
| --- | --- | --- |
| `docs/spotfire-api/guides/<topic>/` | 133 files of `skills/action-mods-api/snippets/`: topics action, visualizations, dataflow, datafunctions, dynamic-resolution, general, general-patterns and library | Left out: the insights, ai and text-bundle topics, and files about the insight phase or LLM calls. Links rewritten, notes about text bundles removed, helper imports pointed at `../../utils/`. The defects in [SNIPPET-ISSUES.md](../references/SNIPPET-ISSUES.md) fixed: the filtering guide rewritten against `api.d.ts`, the bookmark flags' namespace, the KPI titles rule. |
| `docs/spotfire-api/guides/utils/` | 10 of `skills/action-mods-api/utils/*.ts`: dataflow, datafunction, documentProperties, markings, notifications, page, relations, services, tables, visualization | Unchanged; they compile in this project. Left out: the helpers for LLMs, zod schemas, resource files and `PromptUser`. |
| `docs/design-patterns/` | 23 of the 38 patterns in `skills/brs-to-tdd/patterns/`: visualizations, dashboards, drill-down, editable properties, bookmarks, filtering, pages, formatting | Left out: the patterns about insight agents, LLM text, runbooks and agent design. |
| `docs/spotfire-api/guides/README.md`, `docs/design-patterns/README.md` | New | Indexes, and how to read terms such as recommendation phase, TDD, `T("key")` and lint rules in this project. |
| `AGENTS.md`, `docs/spotfire-api/README.md` | Baseline | A pointer to the guides and patterns before writing code for those topics. |

The knowledge tasks' `targets` name the guides and patterns each task depends on, so `compare` reports whether candidate trials read them.

`mods-eval knowledge` measures the variant against the baseline (see [Measuring the knowledge](../../README.md#measuring-the-knowledge)): 208k tokens of text against 33k, and 15 names in its code that appear nowhere in `api.d.ts` (listed in [SNIPPET-ISSUES.md](../references/SNIPPET-ISSUES.md#names-that-do-not-exist-in-the-api)). Fixing those names, and removing guides and patterns that no task needs, are the next steps to make it as simple as it can be.

**First signal** (one trial each, judged with one vote, runs `variant-smoke-agent` and `variant-smoke-agent-2`): the candidate passed all four discriminating tasks (axis-number-format, detail-table-drilldown, editable-threshold-property, tableplot-with-target), and every trial read the targeted guides. Run the full experiment before drawing conclusions.

**Full mock run** (`knowledge-20261106-134047`: `claude-haiku-5-5`, 3 trials, mock Spotfire, judged with `claude-opus-5-5`): the candidate passed 28/36 runs against the baseline's 15/36, with 7 targeted tasks better, 1 worse, 2 unchanged, and no change on the controls. It made up no API names (the baseline: 5). It got worse on axis-number-format, where it followed its own formatting guide, which live Spotfire showed to be wrong (below). kpi-tiles failed on both, because its rubric demanded clearing a default KPI that does not exist.

## Live calibration

With `run_verification` in Spotfire Analyst 74.0, each reference solution and broken control was replayed with the mock agent against live Spotfire, which executes the scripts (runs `live-cal-*`). Three reference solutions threw when they ran, although they compiled, passed the mock and were graded correct by the judge. `Columns.Item.get` throws for a missing column (two references), and `TileAxis.Expression = ""` is refused (one). All three are fixed, and every reference solution now runs without an error. A probe script settled the open questions about the API: see [Verified in live Spotfire](../references/SNIPPET-ISSUES.md#verified-in-live-spotfire). The kpi-tiles, axis-number-format and editable-threshold-property rubrics now state the verified behavior.

The tasks now also run the agent's script themselves after the run (`mcpChecks`), so live, a script that throws fails Tier 2 whatever the agent claimed. Runs before this change are not comparable with live runs.

**First full live run** (`knowledge-20261107-104900`: `claude-haiku-5-5`, 3 trials, live Spotfire 74.0, judged with `claude-opus-5-5`, about $7.65): the candidate passed 22/30 targeted runs against the baseline's 14/30, with 6 targeted tasks better, 1 worse, 3 unchanged, and no change on the controls (6/6 each).

- **Better:** detail-table-drilldown 0/3 → 3/3, linked-cross-table-charts 1/3 → 3/3, editable-threshold-property 0/3 → 1/3, filtered-vs-all, ranked-bar and reset-view-bookmark by one trial each.
- **Worse:** tableplot-with-target 1/3 → 0/3. The judge passed every candidate trial, but two of their scripts threw when the harness ran them, which only live Spotfire shows. One followed the variant's join helper, which empties the table ([SNIPPET-ISSUES.md](../references/SNIPPET-ISSUES.md#verified-in-live-spotfire)). One passed a null column to `TableColumns.Add`. The third failed the static check for copying `utils/dataflow.ts` with its `AddTransformation` calls.
- **Execution caught what static checks and the judge could not:** 4 baseline scripts threw when run, 2 in editable-threshold-property ("Invalid default value for property") and 2 in tableplot-with-target (a column of another table in a table plot). The baseline made up 11 API names across 8 runs, the candidate 1.
- **Assertions:** the axis-number-format trials that assigned a formatter of the wrong data type to an axis's formatter slots failed Spotfire's debug assertions, now logged to `Spotfire.Dxp.Asserts.log` instead of stopping the experiment with a dialog.

### What the calibration showed

- **The baseline is strong on anything the prompt states.** In the first calibration, the prompts spelled out each requirement ("other visualizations must keep their format", "tell me to mark a region"), and the baseline passed every task, all criteria included: the generated API index and the `api.d.ts` doc comments lead it to the right member (`SortedBars`, `UseActiveFiltering`, `LimitingMarkingsEmptyBehavior`, `KpiCollection`). The prompts were then rewritten to ask only for the outcome and leave unstated the expert defaults the knowledge supplies.
- **What fails is unstated defaults and undocumented semantics.** All four failures are knowledge-shaped: re-running a script that changes the user's data (the snippets' idempotency rules), the null default of `MarkingReference` (the drill-down pattern), and `DecimalDigitsMode` (the number-formatting snippet). Good new tasks will come from the same places.
- **Static checks need real agent code.** Two checks rejected correct baseline code: a property name taken from a constant (`\${${NAME}}`), and `Relations.Add` called through a local alias. Both were widened. Tier 2 cannot be re-graded after a run, so those two trials keep their Tier 2 failure in `report.json`. Validate each new check against real agent output, not only against the controls.
- **The judge is consistent on these rubrics.** Across 30 calibration trials and 20 controls, 3 votes split only on non-critical criteria, and every control was graded as designed.

### Next candidates

From the snippets, in the same shape as the tasks that discriminate: a requirement the user doesn't state, or API behavior that the docs don't make obvious.

- Re-run safety elsewhere: a script that adds a calculated column, a filtering scheme or a document property, without the prompt mentioning re-runs.
- Calculated columns whose name collides with a referenced column ("Circular reference found"), or that refer to another table.
- A map chart built with explicit layers (`MapChart2`, no `AutoConfigureLayers`); needs geographic columns in the mock analysis.
