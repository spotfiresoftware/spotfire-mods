---
name: "dataflow/entity-level-columns-on-entity-period-tables"
title: "Entity-level columns on entity-period tables — composing them and aggregating them"
version: "1.1.0"
---

## Entity-level columns on entity-period tables — composing them and aggregating them

> **Design-level pattern:** [`brs-to-tdd/patterns/join-flags-on-source.md`](../../../design-patterns/join-flags-on-source.md) is what puts per-entity values on a long (entity-period) source table in the first place; both halves below are consequences of that pattern. The guard-first classifier ordering comes from `actionable-recommendations.md`.

A fact table with one row per entity **per period** (well-month, asset-quarter, SKU-week) carries two kinds of column, and Spotfire does not tell them apart:

- **entity-level** — defined `… OVER ([entity_id])`, so the value is repeated on every row of the entity and is constant within it;
- **period-level** — raw columns read row by row (`[volume]`, `[weight]`, `[price]`), different on every row.

A calculated column is evaluated **per row**, and an axis aggregate runs over **rows**. Every failure in this section comes from mixing the two grains without noticing, and none of them errors: the column computes, the chart renders, and the number is plausible until someone counts. The same root confusion shows up from two sides — *composing* a per-entity value from mixed-scope terms (§ 1) and *aggregating* a per-entity value across rows (§ 2).

### 1. Composing — every term in a classifier must share one scope

The classification the whole mod is built around — one value per entity from a closed vocabulary, data-quality guard first, then action classes in decreasing severity — is a `Case` calculated column. If its economic branches read `OVER ([entity_id])` columns while its data-quality guard reads raw per-period columns, the guard is true on the entity's defective periods and false on the rest, and the **same entity receives different classes on different rows**: `Verify data` for three months, `Bid` for the other fifty-seven. Symptoms: a single ranking bar split across colours, class counts that exceed the entity count, and a data-quality class coexisting with an action class for one entity — exactly what the vocabulary is designed to prevent. Sample data hides it: only a handful of entities have defective periods, so four split bars out of forty read as a rendering artefact.

Lift a row-level predicate to the entity with the any-row / every-row idiom, and **say which one you chose in a comment** — the two differ only by the aggregate name and reviewers will not infer the intent:

```text
Max(If(<row-level predicate>, 1, 0)) OVER ([key]) = 1     -- true if ANY row of the entity qualifies
Min(If(<row-level predicate>, 1, 0)) OVER ([key]) = 1     -- true only if EVERY row qualifies
```

For a data-quality guard, "any" is almost always the intended reading: one bad period is enough to hold the entity back from a recommendation.

```typescript
// Every term below is entity-scoped. The guard is windowed so the verdict is the
// entity's, not the period's: `Max(...) OVER` = ANY defective period disqualifies.
const defectiveEntity =
    `Max(If([volume] is null or [weight] <= 0, 1, 0)) OVER ([entity_id])`;

const classification = [
    `Case`,
    `    When ${defectiveEntity} = 1 Then "Verify data"`,          // data-quality short-circuit FIRST
    `    When [breakeven] > ${MULTIPLE} * ${threshold} Then "Verify data"`, // [breakeven] is … OVER ([entity_id])
    `    When [npv] > [asked_price] Then "Bid"`,                    // both OVER ([entity_id])
    `    When [npv] > 0 Then "Negotiate"`,
    `    Else "Pass"`,
    `End`,
].join("\n");
table.Columns.AddCalculatedColumn("suggested_action", classification);
```

Guard clauses are only as good as their scope — a guard that evaluates at a finer grain than the entity being classified does not actually hold anything back. Lint `W036` asks you to confirm the scope whenever a file builds `When … Then` branches and also defines `OVER ([key])` columns; a deliberately per-period classification opts out with `// lint:row-level-classifier`.

### 2. Aggregating — a window column summed across rows is multiplied by the group size

A calculated column defined with `OVER ([key])` — `Sum([row_value] / [discount]) OVER ([entity_id])`, `First([flag]) OVER ([well_id])`, `Avg([x]) OVER ([group])` — repeats its value on **every row of the group**. Once such a per-entity value sits on the long table it appears once per period, so aggregating it across entities afterwards double-counts, and nothing looks wrong: the chart renders, the tile shows a plausible number in the right units, and an LLM narrating the card will treat the inflated figure as a finding.

- `Sum([NPV])` returns Σ(value × periods per entity), not Σ(value) — 60× on a 60-period table.
- `Count(If(<cond>, [entity_id]))` counts matching **rows**, not matching entities.
- A delta mixing the two — `<row-level sum> - Sum([window column])` — is dominated by the inflated term and collapses to ≈ −(group size × real value) for **every** variant, which reads as "all drivers cluster tightly" and gets narrated as a finding.

**The correcting weight must be its own calculated column.** A windowed aggregate may not be nested inside another aggregation in an axis expression, so the inline divisor is rejected at render with **"The expression is not valid."** (lint `E017`):

```text
Sum([Metric] / (Count() OVER ([entity_id])))      -- INVALID: Count() OVER nested inside Sum
```

Materialise the weight once, on the same table and in the same builder that creates the metrics — each row's fraction of its group:

```typescript
// Created alongside the metric columns (same builder — a shared utility cannot
// own it, because it must land on the table the metrics land on).
const COL_ENTITY_ROW_SHARE = "entity_row_share";
columns.push({
    name: COL_ENTITY_ROW_SHARE,
    // Carries the windowed row count into a column, because an axis expression
    // may not nest `Count() OVER (...)` inside an aggregation.
    expression: `1 / (Count() OVER (${ref(cols.entityIdColumn)}))`,
});

/** One entity's worth of a per-entity column, per row — for aggregates that span entities. */
export function perEntityOnce(columnName: string): string {
    return `[${columnName}] * [${COL_ENTITY_ROW_SHARE}]`;
}
```

| Aggregate | Wrong | Right |
|---|---|---|
| Total across groups | `Sum([Metric])` (lint `W035`) | `Sum([Metric] * [entity_row_share])` — `Sum(${perEntityOnce(COL_NPV)})` |
| … with the divisor inline | `Sum([Metric] / (Count() OVER ([key])))` — **invalid expression** (lint `E017`) | as above |
| Count of groups | `Count(If(cond, [key]))` (lint `W035`) | `UniqueCount(If(cond, [key]))` |
| One bar per group | `Sum([Metric])` | `Avg([Metric])` — the category axis already groups, and the column is constant across the group's rows |

One share column serves every per-group value on the table — including columns the analyst supplied — so prefer it to a `_SUM` twin per metric. It re-evaluates against the visible rows, so the weighting survives filtering. Add it to the mod's column allow-list like any other column, and name it for what it holds (a share) rather than for the operation it enables.

**Never mix the two shapes in one expression.** `Sum([asked_price]) - Sum([NPV])` where one operand is row-level and the other is an `OVER` column is the sensitivity-chart failure above; weight both, or neither.

### Cross-check the headline against the chart

Whenever an agent computes a headline in TypeScript (one value per entity, summed in code) while the paired action script plots the same quantity as an axis expression, the two **must agree** — and comparing them once during implementation is the cheapest way to catch this whole class of error. A generated narrative will not notice an order-of-magnitude discrepancy; string-level unit tests over expression text prove composition, never validity. The inline-divisor "fix" passed such tests, passed lint, passed the project gate, and failed on every affected visualization at render.
