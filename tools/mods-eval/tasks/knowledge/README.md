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

### The fixed candidate: `insight-skills-fixed-2026-11-07`

[`variants/insight-skills-fixed-2026-11-07`](../../variants/insight-skills-fixed-2026-11-07) is `insight-skills-2026-11-06` with two kinds of changes:
- **Its facts fixed:** what the live runs and `api.d.ts` showed to be wrong. They are listed in the first table below.
- **Spotfire's newer concepts taught:** skills, built-in capabilities and read-only scripts, listed in the second
  table below.

Nothing else is removed or reorganised. The first kind changes what the knowledge tasks measure; the second is
what the [skill tasks](../skills/README.md) measure.

| Fix | Where | Why |
| --- | --- | --- |
| Axis formatting assigns a formatter of each slot's own data type | `utils/visualization.ts` (`applyIntegerFormat`, `applyNumberFormat`, `applyPercentageFormat`), `visualizations/number-formatting-on-visualizations.md`, `design-patterns/visualization-number-formatting.md` | The slots of a new chart are null, so "change the existing formatter, skip nulls" did nothing (axis-number-format got worse); one formatter type in every slot fails Spotfire's assertions. |
| The right-hand join key never goes in `ignoredColumns` | `utils/dataflow.ts` (`ensureColumnsJoinedOntoTable`'s comments), `dataflow/joins-and-unions-note.md`, `design-patterns/join-flags-on-source.md` | Ignoring the key empties the table (tableplot-with-target got worse). |
| `Item.get` throws for a missing name; check with `Contains` or `TryGetValue` | `spotfire-api/pitfalls.md` | The baseline's text says it returns null. |
| The 15 names unknown to `api.d.ts`, and wrong API paths | 7 guides, `utils/notifications.ts` and 2 patterns; see [SNIPPET-ISSUES.md](../references/SNIPPET-ISSUES.md#names-that-do-not-exist-in-the-api) | Heat map clustering, on-demand tables, waterfall subtotals, .NET collections, scatter plot size, library item types, data function inputs. Where the API cannot do what a guide promised (linkage and distance, on-demand setup), the guide now says so. |

The 5-argument `CreateCustomPrototype` and the KPI chart's default KPI needed no fix: the variant already warned against the first, and never claimed the second.

**Verified:** `mods-eval knowledge` finds 0 unknown names (15 before), and 208k tokens before the concept update. The changed helpers and guide code compile in a project built from the starter, with the helpers copied into `src/utils` as agents do. They also run through `run_verification` on the fixture tables in Spotfire 74.0, with no assertion failures:
- the formatter helpers fill every slot; the raw currency example formats 12345.678 as `$12,346`;
- the join adds only `Target` to all 1,200 rows, and does nothing when run again;
- the heat map dendrograms, waterfall totals, collections and on-demand lookup run as written.

#### Skills, built-in capabilities and read-only scripts

The toolkit was written for insight agents. Spotfire has since moved on in three ways:
- **Skills** drive the investigation.
- **Built-in tools** do much of what agents and action scripts did.
- **Read-only scripts** take the place of the insight phase.

The variant now teaches this model, and keeps every calculation in deterministic scripts:

| Change | Where |
| --- | --- |
| Which part does each step: a built-in capability, a read-only script (every figure the AI reports or acts on) or an action script (multi-step, one undo step, reproducible). Querying data is for exploring only. | `design-patterns/builtin-or-script.md`, from `agent-vs-builtin-tools.md` |
| The skill as runbook: questions, branches on script results, quoting rather than computing, confirming before a change, no tool names | `design-patterns/skill-runbook.md`, from `skill-runbook-over-agents.md` and `runtime-user-prompt.md` |
| The read-only script as the insight phase, with a builder shared with the action script that materialises the same figures | `design-patterns/read-only-analysis.md`, from `cross-phase-dataflow.md`; worked code in `guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md` |
| What Spotfire's AI can do itself, by capability and without tool names, from the sf-engr-dxp source of 2026-11-07; what remains when editing is off | `design-patterns/builtin-capabilities.md` |
| The insight-agent terms mapped to skills and scripts; references to the unported patterns pointed at the new ones; rules that had the skill compute (`run_sql` as the audit trail) or named tools rewritten | `guides/README.md` "Reading the guides", `design-patterns/README.md` "Start here", `bundled-numerical-utility.md`, `marking-roles-and-re-marking.md`, `editable-document-property.md` and 13 patterns' links |
| Skill-first "What to build", the decision rules, and verifying read-only scripts with `run_verification` (`Script.Result`) | `AGENTS.md` |

The toolkit's claim that no built-in adds a calculated column, a data table or a document property is out of date:
the document verbs do all three.

**Verified:**
- `mods-eval knowledge`: 0 unknown names, 219k tokens, 222 files.
- The guide's code compiles in a starter project.
- Its read-only script (`margin-by-entity`) runs through `run_verification` on a snapshot in Spotfire built from
  sf-engr-dxp `8d95543`, and returns per-product margins that match a computation from the fixture's generator. That
  includes reading a `DataFlow` with `getImportContext(document)` in a read-only script.
- The action half (`add-margin-page`), taken verbatim from the guide, passes `run_verification` live too. A read-only
  assertion showed the materialised `Margin by Product` table with the same sales and cost per product as the
  read-only script's result, and the new page with its chart. It needs a Spotfire built without sf-engr-dxp
  `98d2a5c`; see [the skill tasks' calibration](../skills/README.md#calibration).

### The lean candidate: `insight-skills-lean-2026-11-08`

[`variants/insight-skills-lean-2026-11-08`](../../variants/insight-skills-lean-2026-11-08) is the fixed candidate
trimmed. Its knowledge is the same; there is less around it. `AGENTS.md` and the four "Start here" patterns are
identical to the fixed variant's, so the two compare the trimming alone.

| Change | Why |
| --- | --- |
| `utils/visualization.ts` (12.6k tokens) split into `visualContext`, `axes`, `kpi`, `formatting`, `palette`, `maps` and `tablePlot`; every guide's imports and links point at the new files | Agents copied whole helper files into their projects; now the largest is 6.8k tokens (`dataflow.ts`) and a chart needs only its own file |
| The patterns' "TDD decisions forced by this pattern" sections and their front matter (except `name` and `title`) removed | Checklists for the toolkit's design documents, not rules for scripts: 58k characters |
| Sentences about the toolkit's linter (`W0xx`, `E0xx`, `lint_typescript.py`, `// lint:` opt-outs) removed; `T("…")` text-bundle calls replaced with string literals | References to tools this project does not have |

**Measured:** 203k tokens against 219k (-7%), off-project references 10 against 62 (the 10 left are imports of the
toolkit's own helpers in examples), still 0 unknown names. The split helpers type-check together in a starter project,
and every relative link resolves.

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
