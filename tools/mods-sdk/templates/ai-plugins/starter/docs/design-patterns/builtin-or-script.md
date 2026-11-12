---
name: builtin-or-script
title: Built-In Capability, Read-Only Script or Action Script
kind: architecture
version: 1.0.0
brs_triggers:
- any request for a skill, an analysis workflow or a change to the analysis
- a figure the AI reports, ranks, compares or acts on
- an edit the AI could make with a built-in capability
tdd_sections_affected: []
implements: []
related_patterns:
- builtin-capabilities
- skill-runbook
- read-only-analysis
industries: []
---
# Pattern: Built-In Capability, Read-Only Script or Action Script

## Rules

The key considerations of this pattern; the sections below explain them.

- **Don't wrap a built-in in a script.** An action script that only sets one axis
  expression, or a read-only script that only lists the columns of a table, adds
  code to maintain and does what Spotfire's AI already does. The starter's
  *Describe table* script is an example to copy the structure of, not a reason to
  write one per table.
- **Don't do a script's job with built-ins.** Five built-in edits in a row build a
  dashboard that differs a little on every run, can't be undone in one step, and
  can't be verified before it runs. That is an action script.
- **Read-only scripts are the skill's measuring instruments.** Give each one a
  clear question ("the gap to target per region"), parameters for everything that
  varies (the table, the columns, the threshold), and a compact result the skill
  can quote: see [read-only-analysis.md](read-only-analysis.md).
- **Editing can be off.** Read-only scripts and the inspecting capabilities still
  work then; action scripts and built-in edits don't. A skill whose analysis is in
  read-only scripts still answers the question.
- **Insight agents** (`agents[]`) are the older way to package analysis and
  recommendations. A skill with read-only and action scripts replaces them. Build
  an agent only on explicit request.

## When to use

Apply this pattern **first**, for every step of a skill and for every script you
are asked to write. It decides which of three parts does the step:
- **A built-in capability:** Spotfire's AI uses its own tools, as the skill
  describes. See [builtin-capabilities.md](builtin-capabilities.md).
- **A read-only script:** deterministic code that reads the analysis and returns
  a result. Runs on a snapshot, can't change anything, and runs even when the AI
  may not edit.
- **An action script:** deterministic code that changes the analysis, as one undo
  step.

The skill drives all three. See [skill-runbook.md](skill-runbook.md).

## Decision matrix

Ask these in order; the first "yes" decides.

| Question | If yes |
| --- | --- |
| Does the step compute a figure: a total, ratio, ranking, gap, flag, statistic, threshold test? | **Read-only script.** Every number the AI reports to the user, branches on or passes to an action comes from a script, never from the model's own arithmetic. |
| Does the step only find or check something: which tables or columns exist, a column's type, its distinct values, whether it has nulls, what a chart shows? | **Built-in capability**: describe, search, render, or query data for exploring. |
| Does the step change the analysis in several coordinated steps (a page with linked visualizations, a computed table and the charts on it), or must the change be one undo step, or exactly reproducible each time it runs? | **Action script.** It runs in one transaction, so it is undone as a whole, and it does the same thing every time. |
| Does the step materialise computed data: a table of per-entity results, flags joined onto the user's table? | **Action script**, which reuses the read-only script's builder: see [read-only-analysis.md](read-only-analysis.md). |
| Is the step a single change the user asks for: set an axis, a title or a color; add one calculated column; set a document property's value; mark rows; filter? | **Built-in capability.** No script needed. The skill says what to change and asks for confirmation when the user hasn't asked for this change in so many words. |

## Calculation stays in scripts

- **The model never computes a reported figure.** Language models get arithmetic
  wrong, and a figure computed in the chat cannot be checked or reproduced. A
  read-only script computes the same numbers from the same data every time, and its
  code can be reviewed.
- **Querying data is for exploring, not for answers.** The built-in query is fine
  for checking the data while working out what to do: distinct regions, whether a
  date column has gaps, a quick row count. Every figure that ends up in the reply,
  or that drives a decision or an action, comes from a read-only script.
  - The query also ignores the user's filtering and marking.
  - It returns at most 100 rows.
  - It can be refused for tables in external systems.
- **Rendering is for checking, not for numbers.** A rendered chart shows what the
  user sees. Use it to confirm that a script did what was intended. Don't use it as
  a source of figures to quote.
- **A calculated column added with a verb is still a calculation**, but a
  deterministic one: Spotfire evaluates the expression. So a single calculated
  column the user asks for is a built-in step. A set of related columns that must
  agree with each other, or with a script's result, belongs in an action script
  that shares the script's builder.

## Edits: built-in or action script

| Built-in capability | Action script |
| --- | --- |
| One change, named by the user: "make the bars blue", "add a column Margin = Profit / Sales" | A feature: "build a dashboard of …", "add the gap analysis" |
| The user sees and confirms each change | The whole change is undone as one step |
| Varies with the request | The same result every time it runs; testable with `run_verification` |
| Nothing to build or ship | Code in the mod, reviewed and versioned |

When in doubt between the two, prefer the action script for anything the skill will
do again on every run. Prefer the built-in for one-off adjustments.
