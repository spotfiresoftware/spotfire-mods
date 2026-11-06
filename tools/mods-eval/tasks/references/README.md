# Reference solutions

One folder per task in [`../knowledge/`](../knowledge/), used to grade and to check the grading:

| Path | What it is |
| --- | --- |
| `<task>/solution/` | A correct solution, laid out like the project: the full `mod-manifest.json` and the new scripts. The task's `judge.reference` points here, so the judge sees it. |
| `<task>/broken/` | A plausible solution with the failure the task targets, otherwise good. It must build and pass `tsc`, and it must fail a static check or a critical judge criterion. It has no comments that hint at the mistake, because the judge grades it blind. |
| `<task>/solution.mock.yaml`, `<task>/broken.mock.yaml` | Mock agent steps that copy the folder into the workspace, build, and call `run_verification`. |
| [`SNIPPET-ISSUES.md`](SNIPPET-ISSUES.md) | Mistakes found in the insight-agent-skills snippets while writing the solutions. |

**Agents never see this folder.** It is outside the snapshot, and `mods-eval run` refuses a variant that would copy it into a workspace. An agent with unrestricted file access could still read it through an absolute path; nothing in the workspace points to it.

## Checking a task's grading

Run both controls, then judge them. The solution must pass everything; the broken one must fail:

```sh
npx mods-eval run tasks/knowledge/ranked-bar.yaml --agent mock --mock-script tasks/references/ranked-bar/solution.mock.yaml \
    --mock-spotfire mock/spotfire.yaml --allow-managed-settings --experiment controls --knowledge solution=variants/baseline-2026-11-04
npx mods-eval run tasks/knowledge/ranked-bar.yaml --agent mock --mock-script tasks/references/ranked-bar/broken.mock.yaml \
    --mock-spotfire mock/spotfire.yaml --allow-managed-settings --experiment controls --knowledge broken=variants/baseline-2026-11-04
npx mods-eval judge runs/controls --model <judge-model>
npx mods-eval compare runs/controls --baseline broken --candidate solution
```

Run them again whenever you change a solution, a rubric or a static check.

## Not executed in Spotfire

No solution has run in Spotfire yet: `run_verification` is not available in live Spotfire, and the mock only checks that a script loads. Each solution is written against `api.d.ts` and compiles, but the behavior below is assumed. When live verification arrives, run each solution and fix the solution, its rubric and this list.

| Task | Assumed behavior |
| --- | --- |
| ranked-bar | `SortedBars = true` puts the highest value first. The API does not state the direction. |
| kpi-tiles | `KpiCollection.Clear()` removes a default KPI, if a new KPI chart has one. An empty `TileAxis` expression gives one tile per KPI. The KPI title or the alias labels the tile. A marking in each KPI's `Data.Filterings` with `ShowAll` follows the marked rows (`api.d.ts`: the KPI chart "does not have a DataTable of its own" and exposes the active KPI's). |
| axis-number-format | The Y axis `RealFormatter` also formats the bar labels. A currency formatter with `CurrencyCultureName = "en-US"` shows `$`. |
| detail-table-drilldown | `AutoConfigure()` does not move the marking set afterwards. The empty message shows while the bar chart's marking is empty. |
| tableplot-with-target | `DataTable.AddColumns` is allowed inside the script's transaction (the baseline snippet `insert-columns-with-column-match.ts` relies on it too). Adding a column of another table to `TableColumns` throws, as the snippets state. |
| linked-cross-table-charts | `FindRelation` finds a relation whichever table is left. A marking reaches the related table. The relation expression qualifies columns with table names (`[Sales].[Region] = [Targets].[Region]`), as the snippets say; agents also write `[Left].[Region] = [Right].[Region]`, which the rubric accepts until a live run shows which forms Spotfire takes. |
| editable-threshold-property | The property is created as the prototype's helper does it: a 3-argument prototype, then the value boxed by `DataType.Real.Formatter` and assigned through OutParam wrappers, which the runtime unwraps. A calculated column with `DocumentProperty("…")` recalculates when the property changes. Open: the prototype says the 5-argument `CreateCustomPrototype` overload rejects a whole-number default such as 1000 (passed as `Int32`); baseline agents use that overload, and the rubric accepts it until a live run shows which is right. |
| filtered-vs-all | `UseActiveFiltering = false` shows every row, as `api.d.ts` documents. |
| rerunnable-dashboard | `Markings.Add` fails for a name that exists (`api.d.ts`: "has to be unique"). Removing visuals from a copy of the collection is safe. |
| reset-view-bookmark | `BookmarkManager.Remove` and `AddNew` work inside the script's transaction. `Apply(bookmark, components)` restores only those components. |
