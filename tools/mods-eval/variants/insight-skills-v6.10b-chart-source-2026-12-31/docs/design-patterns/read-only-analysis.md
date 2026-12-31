---
name: read-only-analysis
title: Read-Only Analysis Script with a Shared Builder
kind: architecture
version: 1.0.0
triggers:
- a skill reports, ranks or compares figures computed from the data
- the skill branches on a computed result (anything below a threshold, the largest gap)
- the same figures should also be shown as a table or chart in the analysis
implements:
- snippet: dataflow/sharing-a-builder-between-read-only-and-action-scripts.md
- snippet: action/idempotent-recommendation-phase-helpers.md
- snippet: dataflow/table-relations.md
- snippet: action/obtaining-importcontext-in-action-scripts.md
related_patterns:
- builtin-or-script
- skill-runbook
- join-flags-on-source
- derived-display-table
- editable-document-property
industries: []
---
# Pattern: Read-Only Analysis Script with a Shared Builder

## Rules

The key considerations of this pattern; the sections below explain them.

- **Share the builder, not the built `DataFlow`.** The read-only script runs on a
  snapshot, the action script on the live document; each builds its own flow
  from the same function.
- **Parity.** The figures the AI reports and the table the action script adds must
  agree. They do when both come from one builder with the same inputs. They
  don't when one side computes in JavaScript and the other in a transformation, or
  when one side hardcodes a value the other takes as a parameter.
- **Compute in the flow; finish in the script.** Aggregations, ratios and flags
  go in the flow, so the materialised table has them too. Sorting, rounding,
  top-N and counts for the reply can be done in the read-only script's
  TypeScript, which is just as deterministic.
- **Every input is a parameter.** The table, the columns and thresholds are
  parameters of both scripts. The skill resolves them once (a read-only script
  that finds the candidate columns, then the user when more than one fits) and
  passes the same values to both.
- **A threshold the user tunes** belongs in the read-only script's parameters,
  not in the materialised table. If the table or a chart must follow it too, keep
  it in a document property: see [editable-document-property.md](editable-document-property.md).
- **A fixed table name, never `CreateUniqueName`.** The mod owns the name, so a
  second run, by the user or the skill, with the same or other inputs, finds the
  table and replaces its data (`addOrReplaceTable`) instead of adding a copy.
  Don't delete and re-add it: the charts on it would lose their table.
- **Always relate the table to its source**, so marking in a chart of either
  table highlights the other. To filter or color the user's own visualizations by
  a computed flag, join the flag onto the source table:
  see [join-flags-on-source.md](join-flags-on-source.md).
- **Return a small result.** The result goes into the AI's context. Return the
  entities the skill will talk about and counts for the rest, not every row.
  Round to the precision the reply needs.
- **Errors are for the AI.** Return `{ error }` naming what is wrong and what
  exists ("the table has no column X; its numeric columns are …"), so the AI can
  correct the call. Throw only for bugs.
- **Verify both.** `run_verification` runs a read-only script on a snapshot and
  returns its `Result`. Check the figures against values you know. It runs an
  action script in a transaction it rolls back. A read-only assertion script can
  check what the action script added.

## When to use

Apply this pattern whenever a skill needs a **computed figure**: a total per
entity, a gap to target, a rate, a ranking, the entities that fail a test. In
the insight-agent model this was the insight phase. Here it is a read-only
script that the skill runs, which returns the figures to Spotfire's AI.

Add the second half, an action script that **materialises the same
computation**, when the user should also see or audit the figures in the
analysis: a table of the per-entity results, a chart of it, flags joined onto
the source table.

## Why a read-only script

- **Deterministic.** The same data gives the same figures every time, computed by
  code anyone can review. The model's own arithmetic, or a figure read off a
  chart, is neither.
- **Always available.** It changes nothing, so it runs without confirmation and
  even when the AI may not edit the analysis.
- **Safe to run on every turn.** It runs on a snapshot of the document, so the
  skill can run it again after the user changes a filter or a threshold.

## Structure

| Part | Holds |
| --- | --- |
| **`src/utils/<domain>.ts`** | `build<Metric>Flow(opts)`, returning a `DataFlowBuilder`: the only definition of the computation. A fixed table name the mod owns, the computed column names and the join keys, as exports. An input check that returns the problem as text. |
| **Read-only script** (`src/scripts/tools/`) | Checks the inputs, runs the flow (`buildAndExecuteFlow`), and returns a compact, rounded result: the entities that matter, counts and totals. |
| **Action script** (`src/scripts/actions/`), optional | Checks the same inputs, adds the same flow as a table (`addOrReplaceTable`, which replaces the table's data when it exists, so a run with other arguments rebuilds it in place), relates it to the source (`ensureRelation`), and adds the visualizations. |
| **Skill** | Runs the read-only script, quotes its result, and runs the action script, with the same parameter values, when the user wants it shown. |

The worked code is in [sharing-a-builder-between-read-only-and-action-scripts.md](../spotfire-api/guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md).
