---
name: builtin-or-script
title: Script First; Built-In Capability Only When No Script Can
kind: architecture
version: 2.0.0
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
# Pattern: Script First; Built-In Capability Only When No Script Can

## Rules

The key considerations of this pattern; the sections below explain them.

- **Script first.** When a script and a built-in capability of Spotfire's AI
  (a tool or a verb) can both do a step, the skill runs a script:
  - an **action script** for every change to the analysis, even a single one;
  - a **read-only script** for every figure, and for reading or checking the
    analysis: its tables, columns, values, marking, pages and charts.

  A script does the same thing on every run, is reviewed and versioned with the
  mod, and is tested with `run_verification`. That is what makes a skill
  deterministic and its results reproducible.
- **Existing skills too.** When you change a skill, review every step, also the
  ones the request doesn't mention: a step that a built-in tool or verb does
  (building a chart, marking rows, setting a property, filtering) moves to a
  script wherever a script can do it. A skill that is half scripts and half
  built-ins is only half reproducible.
- **Built-ins only for what no script can do**, such as rendering a chart to look
  at it, or knowing whether the AI may change the analysis: see
  [builtin-capabilities.md](builtin-capabilities.md). **Built-in tools and verbs
  change between Spotfire versions**: their names, arguments and behaviour. Keep
  such steps few, describe them by what they do, never by a tool name, and check
  them again on each new Spotfire version.
- **A single change is a small action script.** "Make the bars blue" is an action
  script with parameters (the chart, the category, the color) that the skill
  runs. Write general scripts, with parameters for what varies, not one script
  per request.
- **Read-only scripts are the skill's measuring instruments.** Give each one a
  clear question ("the gap to target per region"), parameters for everything that
  varies (the table, the columns, the threshold), and a compact result the skill
  can quote: see [read-only-analysis.md](read-only-analysis.md).
- **Editing can be off.** Read-only scripts still run then; action scripts and
  built-in edits don't. A skill whose analysis is in read-only scripts still
  answers the question.
- **Insight agents** (`agents[]`) are the older way to package analysis and
  recommendations. A skill with read-only and action scripts replaces them. Build
  an agent only on explicit request.

This is about what the mod's **skill** has Spotfire's AI do. Your own verification
while you build the mod uses the Spotfire MCP tools, as `AGENTS.md` says.

## When to use

Apply this pattern **first**, for every step of a skill and for every script you
are asked to write. It decides which of three parts does the step:
- **An action script:** deterministic code that changes the analysis, as one undo
  step.
- **A read-only script:** deterministic code that reads the analysis and returns
  a result. Runs on a snapshot, can't change anything, and runs even when the AI
  may not edit.
- **A built-in capability:** Spotfire's AI uses its own tools, as the skill
  describes. Only for what no script can do: see
  [builtin-capabilities.md](builtin-capabilities.md).

The skill drives all three. See [skill-runbook.md](skill-runbook.md).

## Decision matrix

Ask these in order; the first "yes" decides.

| Question | If yes |
| --- | --- |
| Does the step compute a figure: a total, ratio, ranking, gap, flag, statistic, threshold test? | **Read-only script.** Every number the AI reports to the user, branches on or passes to an action comes from a script, never from the model's own arithmetic. |
| Does the step change the analysis in any way: a color, a title, an axis, a calculated column, a document property's value, marking or filtering rows, a page of linked charts, a computed table? | **Action script.** It runs in one transaction, so it is undone as a whole, and it does the same thing every time. Materialised results reuse the read-only script's builder: see [read-only-analysis.md](read-only-analysis.md). |
| Does the step find or check something: which tables or columns exist, a column's type, its distinct values, whether it has nulls, the marked rows, the active page or chart, a chart's settings? | **Read-only script** that returns what the skill needs, e.g. the candidate columns for a role, or the regions a chart shows. |
| Can only a built-in capability do the step: render a chart to see it, know whether the AI may change the analysis, run the mod's scripts? | **Built-in capability**, described by what it does. It may behave differently in another Spotfire version. |

## Why scripts first

| | Script | Built-in tool or verb |
| --- | --- | --- |
| Same result every run | Yes: the code decides | No: the model picks the tools and their arguments on each run |
| Reviewed and tested | Code in the mod, versioned; tested with `run_verification` | Nothing to review or test before it runs |
| Across Spotfire versions | The API is declared by the manifest's `apiVersion` and type-checked when the mod is built | Tool names, arguments and verbs change between versions |
| Undo | One step per script run | One step per edit |

## Calculation stays in scripts

- **The model never computes a reported figure.** Language models get arithmetic
  wrong, and a figure computed in the chat cannot be checked or reproduced. A
  read-only script computes the same numbers from the same data every time, and its
  code can be reviewed.
- **Read data with a script, not the built-in query.** A read-only script reads
  the values it needs, in the rows the user's filtering or marking selects when
  that matters. The built-in query:
  - ignores the user's filtering and marking;
  - returns at most 100 rows;
  - can be refused for tables in external systems.
- **Rendering is for checking, not for numbers.** No script can render a chart, so
  a skill may render one to confirm that a script did what was intended. Don't use
  it as a source of figures to quote.
- **A calculated column is added by an action script**, with the expression as a
  parameter when it varies. A set of related columns that must agree with each
  other, or with a script's result, shares the script's builder.
