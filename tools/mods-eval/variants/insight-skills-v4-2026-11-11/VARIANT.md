# insight-skills-v4-2026-11-11

v3 (`insight-skills-v3-2026-11-09`, 25/25 on the skills-v2 tasks) with the changes the skills-v2 run pointed to:
fewer files to find, rules first, and exact API code where agents guessed. Evidence:
`runs/skills-v2-20261109/report/*.csv`, [FINDINGS-2026-11-10.md](../../tasks/knowledge/FINDINGS-2026-11-10.md); the API
code was verified on live Spotfire (`run_verification`, read back or rendered) on 2026-11-11.

## What changed from v3

| Change | Why (skills-v2 run, v3) |
| --- | --- |
| **Routing table** in `.claude/skills/spotfire-mod-design/SKILL.md`: what you build → the files to read, by request type, for all patterns and guide topics. | `design-patterns/README.md` (read in 23/25 runs) was 11% of v3's knowledge context and folder listings 12%: agents searched for the right file. |
| **Rules first:** the 26 patterns open with their "Key considerations" as **Rules** (moved from the end); the most-routed guides (drill-down, multi-chart page, creating visualizations, page management) open with rules. | Agents read partially (`page.ts`: 17 of 18 reads); the rules were at the end. |
| **Split guides:** `expression-language.md` into seven topic files under `expression-language/`, `guides/action/document-properties.md` into four under `document-properties/`; each starts with its rules; the old paths are short indexes with the rules. | The two largest guides (~5k tokens each) were read whole for one topic. |
| **New guide `guides/dataflow/reading-data-values.md`:** typed vs generic cursors, dates (`System.DateTime`, `.Year`, `.Month`), type checks, two tables, which rows, where to calculate. All code verified on the fixture. | API lookups left in v3 were mostly reading data (`DataValueCursor`, `CurrentDataValue`, dates) in 4 of 5 tasks. |
| **New guide `guides/visualizations/bar-chart-colors-and-layout.md`:** fixed colors per category (`ColorAxis.Coloring.SetColorForCategory`, `CategoryKey`, `Color.FromArgb`), side by side or stacked (`StackMode`), several measures and `(Column Names)`. Verified and rendered. | Categorical colors in 4/5 order-bands runs, bar layout in 4/5 what-if runs were looked up in `api.d.ts`. |
| **Exact code for the names agents guessed:** a "Names that don't exist" table at the top of `pitfalls.md` linking to the code; the cursor snippets (`summarize-numeric-column.ts`, `read-column-values.ts`, `get-marked-rows.ts`) say which cursor they use; the wrong advice in `guides/utils/markings.ts` fixed. | `DataValueCursor.Create(col).CurrentValue` in 9/25 v3 runs: our snippets used typed cursors (`CurrentValue`) and `markings.ts` told agents to use the generic `Create` with `CurrentValue`. Also `getFullYear`, `IsDateOrDateTime`, `CategoryKey` namespace. |
| **AGENTS.md trimmed** 10.5k → 6.7k characters, without dropping a rule: topic detail is in the skills; the doc-reading advice points to the routing table. Fixed: it named starter files that no longer exist (`calculated-columns`, `describe-table`). | v3's instruction files added ~4.4k tokens to every request. Instructions (AGENTS.md, CLAUDE.md, skill descriptions): 12.3k → 8.1k characters. |

Size: 248 files, 215k tokens (v3: 235, 210k); the agent reads far fewer of them.

Not tailored to tasks: the guides use the fixture's columns for verified figures, but the examples avoid the new
held-out tasks' answers (`tasks/skills-v3`, written before this variant; e.g. the color example colors products, the
two-table example looks up prices).

## Apply

```yaml
- name: insight-skills-v4-2026-11-11
  dir: ../variants/insight-skills-v4-2026-11-11
  include: [docs, AGENTS.md, CLAUDE.md, .claude]
```
