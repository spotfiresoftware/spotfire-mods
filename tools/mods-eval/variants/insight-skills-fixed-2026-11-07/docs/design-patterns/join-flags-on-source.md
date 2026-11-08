---
name: join-flags-on-source
title: Join Per-Entity Flags on Source
kind: architecture
version: 1.0.0
brs_triggers:
- the recommendation phase materialises a per-entity supporting table
- at least one visualization in scope binds to the source entity table
- 'read-only-analysis.md covers production of the per-entity supporting table'
- '[derived-display-table.md](derived-display-table.md) covers the inverse shape'
- the recommendation only adds visualizations bound to the per-entity table itself
- the join would surface conflicting column names
tdd_sections_affected:
- '1.4'
- '4'
- '5'
- '8'
implements:
- snippet: dataflow/joins-and-unions-note.md
  anchor: worked-example-join-a-per-entity-metrics-table-onto-its-source
- snippet: dataflow/table-relations.md
- snippet: dataflow/entity-level-columns-on-entity-period-tables.md
related_patterns:
- read-only-analysis
- derived-display-table
- visualization-number-formatting
- actionable-recommendations
industries: []
---
# Pattern: Join Per-Entity Flags on Source

## When to use

Apply this pattern when **all** of these are true:

- The recommendation phase materialises a **per-entity** supporting table — one row per categorised entity (well, asset, customer, batch, die, …) carrying at least one categorisation flag (`is_underperformer`, `is_downtrend`, `is_problem_well`, …) and/or one headline measure (`gap_pct`, `slope_pct_per_day`, `daily_gap_bopd`, …).
- At least one visualization in scope binds to the **source** entity table — the user-supplied table the agent was invoked from, typically one row per entity per period (the "long" table) — and needs to **categorise** rows by the per-entity flags (`Color By [is_problem_well]`, `Trellis By [is_downtrend]`, `Filter [gap_pct] > 0.25`).

The combination is common — it is the natural shape whenever the recommendation produces "verdicts on rows the user already has". Sibling patterns govern the adjacent cases:

- [`read-only-analysis.md`](read-only-analysis.md) covers *production* of the per-entity supporting table (and its `addOrReuseXxxTable` materialisation helper).
- [`derived-display-table.md`](derived-display-table.md) covers the inverse shape — when the **agent-owned** derived table is the *bound* table for the visualization. This pattern covers the case where the user's existing source table stays the bound table and only needs *augmentation*.

The symptom that should make you reach for this pattern: a source-bound visualization's `Color By` / `Trellis By` / `Filter` axis needs to reference a column that lives on the per-entity table, and `ensureRelation` alone is not enough — axis expressions cannot read across a relation as a categorical, and single-table calc-column expressions (`Lookup(..., [other_table].[col])`) fail with `Column 'other_table.col' refers to a non existing table`.

It does **not** apply when:

- The recommendation only adds visualizations bound to the per-entity table itself (e.g. a sorted bar chart of "top N underperformers"). The per-entity table is the bound table; no join back is needed.
- The join would surface conflicting column names — the agent must rename or namespace its flag columns first. That is a separate concern, not addressed here.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Must state explicitly that the agent will **additively** mutate the user's source table schema by appending the allow-listed flag/measure columns from the per-entity table. Existing source columns and formatters are not touched. The user accepts this side-effect by invoking the agent. If the design instead intends `InnerJoin` (silently dropping un-analysable entities from source-bound visuals), record that as a deliberate decision here. |
| Section 1.4 (Goals / Non-functional) | When the agent uses reactive thresholds (the persistent data function exposes parameters like `gap_pct_threshold` the user can widen later), record **"visuals re-categorise automatically on data-function refresh"** as an explicit goal. This is the primary user-facing benefit of the pattern and motivates it over the simpler "pass the IDs" alternative. |
| Section 4 (Agent details) | The insight phase must **not** compute or pass CSV-of-IDs script arguments to recommendation-phase action scripts. Keep CSV-shaped values only when the LLM card-text prompt context names specific entities (e.g. "the top 5 wells underperforming today" in a headline) — those are confined to the insight script's prompt payload and never reach `CreateScriptInvocation`. The action manifest is correspondingly slimmer. |
| Section 5 (Shared Data Pipelines) | Must list the **allow-list** of columns surfaced on the source — typically all classification flags plus one or two headline measures the visuals colour or filter by. Internal metrics columns (intermediate flags, the join-key duplicate, debug-only fields) are explicitly excluded so the source does not balloon with columns the user did not ask for. |
| Section 5 (Action scripts) — per visualization | Visualization specs whose `Color By` / `Trellis By` / `Filter` axes reference any allow-listed column may name the column directly (`[is_problem_well]`) rather than via a calc-column kludge or a cross-table `Lookup` — the column is now on the bound source table, so single-table axis rules just work. |
| Section 5 (Action scripts) — per script | Every recommendation-phase action script that binds a visualization to the source table calls the join helper after `ensureRelation(...)`. The helper is idempotent (probe-based), so scripts invoke it defensively without coordinating order. |
| Section 5 (Action scripts) — filter expressions | Action scripts MUST filter source-bound or metrics-bound visuals on the live flag columns directly: `WhereClauseExpression = "[<flag>] = TRUE"` (or a disjunction like `"[is_underperformer] = TRUE OR [is_downtrend] = TRUE OR [is_problem_well] = TRUE"` for union buckets). Do **not** declare a `String` action-script parameter carrying a comma-separated list of entity IDs from the insight phase — the joined flag column is the single source of truth and re-categorises automatically when the persistent data function refreshes. The empty-set short-circuit (`notifyInfo("No <bucket> detected") + return`) is unnecessary too — the visual renders empty under current thresholds and re-populates on refresh, which is the deterministic UX. |
| Section 8 (Utilities) | The join helper itself lives in the same domain-utility file as the per-entity-table materialisation helper. The allow-list is an exported constant in the same file (e.g. `export const METRICS_SOURCE_FLAG_COLUMNS = [...] as const;`) so every action script reads the same source of truth. |

## API touch-points

- The canonical `ensureColumnsJoinedOnto<DestinationTable>(destinationTable, rightTable, joinKey, keepColumns)` helper shape, the five `AddColumns` / `AddColumnsSettings` / `Dictionary<DataColumnSignature, DataColumnSignature>` / `List<DataColumnSignature>` / `JoinType.LeftOuterJoin` / `DataTableDataSource` API gotchas, the idempotency-probe pattern, and the `LeftOuterJoin` vs `InnerJoin` decision → [snippets/dataflow.md § Worked example: join a per-entity metrics table onto its source](../spotfire-api/guides/dataflow/joins-and-unions-note.md#worked-example-join-a-per-entity-metrics-table-onto-its-source)
- The downstream-cascade simplifications (action manifest shrinks, insight phase shrinks, visuals become reactive to data-function refreshes, empty-set short-circuits and calc-column kludges become unnecessary) → same snippet section, "Downstream cascade" sub-section
- The per-entity table production (the `addOrReuseXxxTable` helper this pattern composes with) → governed by [`read-only-analysis.md`](read-only-analysis.md) (data-function exception) and its API touch-points
- The cross-table `Relation` registration (`ensureRelation`) that this pattern's join follows → [snippets/dataflow.md § Table Relations](../spotfire-api/guides/dataflow/table-relations.md)
- Composing and aggregating the per-entity columns on the long table — a classifier whose `When` branches mix `OVER ([entity])` terms with raw per-period terms assigns different classes to different rows of one entity (lift row-level predicates with `Max(If(…, 1, 0)) OVER ([entity]) = 1`); and the `OVER` columns repeat per row, so `Sum([col])` across entities multiplies by the period count and the divisor must be its own row-share calculated column → [snippets/dataflow § Entity-level columns on entity-period tables](../spotfire-api/guides/dataflow/entity-level-columns-on-entity-period-tables.md)
- Column-level number formatting on the per-entity table's headline measures (so the surfaced columns inherit the right format on source-bound charts) → governed by [`visualization-number-formatting.md`](visualization-number-formatting.md)

## Key considerations

- **`LeftOuterJoin` is almost always correct.** Entities the per-entity table did not compute a row for (insufficient history, excluded by filter, etc.) must remain visible on source-bound visualizations with null categorisation values — silently dropping them via `InnerJoin` changes what the user sees and breaks the contract that source-bound visualizations show every entity. Choose `InnerJoin` only when the design *intends* to hide un-analysable entities and record that as a Section 1.4 assumption.
- **Idempotency is mandatory, not optional.** Every recommendation-phase action script invokes the helper independently — there is no central coordinator that calls it once. The helper must probe for any already-surfaced flag column on the destination and bail out without re-adding the join, otherwise `AddColumns` will either throw on duplicate column names or silently stack a second join (data corruption). The probe-based shape is documented in the snippet — do not invent a counter / flag-on-the-document alternative.
- **Allow-list, not full join.** Per-entity tables almost always carry internal columns (intermediate flags, debug fields, the join-key duplicate). Surfacing them on the source bloats it with columns the user did not ask for and pollutes the column picker on every visualization. The pattern's allow-list — recorded in Section 5's Shared Data Pipelines table — is the contract for which columns the user accepts. The right-hand join key is never in the ignored list: Spotfire merges it with the destination's key by itself, and ignoring it empties the destination table (no columns, no rows, no error; verified in Spotfire 74.0). **When the agent also applies `actionable-recommendations.md`**, the `suggested_action` enum, any `<entity>_pattern` cohort column, and the `newly_flagged_Nd` / `recovered_Nd` W-o-W diff columns all belong in the allow-list — not in the ignored list — because every source-bound visual (current and engineer-built-later) needs to be able to colour / trellis / filter on them. The algorithmic side of those columns is owned by `actionable-recommendations.md`; this pattern owns the *surfacing*.
- **Calc-column kludges and CSV-of-IDs script parameters become obsolete — together.** Any prior agent design that (a) added a `[<flag>_flag]` calc column on the source backed by a literal `[id] IN (...)` set extracted from the per-entity table, AND/OR (b) declared a `String` action-script parameter carrying a comma-separated ID list (`flaggedWellIds`, `allFlaggedIds`, plus accompanying `topN` counts) computed by the insight phase and parsed by the action script into `[col] IN (...)` filters, is superseded by the join. **Both fall out together** — they were two halves of the same "the insight phase tells the action phase which entities to filter to" coupling, and the joined flag column makes the insight phase's enumeration unnecessary because the action script can ask the data directly (`[<flag>] = TRUE`). Refactor both out — the calc-column expression drifts on metrics refresh, the CSV parameter freezes the visual to the moment of invocation, and together they bloat both the manifest and every script with the same dozen lines of plumbing.
- **Visuals become reactive to data-function refreshes.** With the IN-list / calc-column approach the agent baked the flagged set into the visualization at the moment of `CreateScriptInvocation`. With the joined flag column the visual's filter reads the live column, so re-running the persistent data function (the user widens `gap_pct_threshold`, say) flows through the registered `AddColumns` transformation node and re-categorises every visual automatically — the engineer does not have to re-invoke the insight agent. This is the primary user-facing benefit of the pattern and is the reason TDDs that include this pattern should mention reactive refresh as a goal in Section 1.4.
- **Companion to [`read-only-analysis.md`](read-only-analysis.md).** That pattern owns *producing* the per-entity table (the `readXxxRows` / `addOrReuseXxxTable` paired helpers); this pattern owns *surfacing selected columns of it back onto the source*. The two are typically applied together in the recommendation phase — `addOrReuseXxxTable` first, `ensureRelation` next, this pattern's helper last.
- **Surfaced window columns double-count when aggregated across entities, and mis-classify when mixed with period-level terms.** Once a per-entity value sits on the long source table it repeats once per period, so any Section 5 visualization spec that totals it across entities (`Sum([npv])` on a KPI tile, `Count(If(...))` of flagged entities) must specify the row-share weighting or `UniqueCount` — record the share column in the Section 5 allow-list alongside the flags. And any Section 3 classifier (`suggested_action`) evaluated on that table must have **every** branch at entity scope — a data-quality guard reading raw `[volume]` next to economic branches reading `OVER ([entity])` columns labels some of an entity's periods `Verify data` and the rest with an action. See the API touch-point above.
- **Companion to `derived-display-table.md`.** That pattern covers the opposite shape — an agent-owned derived table that becomes the *bound* table for the visualization. Use this pattern when the source table remains the bound table and only needs augmentation; use `derived-display-table.md` when the visualization needs a re-shaped table entirely.
