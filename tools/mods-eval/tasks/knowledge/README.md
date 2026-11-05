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
