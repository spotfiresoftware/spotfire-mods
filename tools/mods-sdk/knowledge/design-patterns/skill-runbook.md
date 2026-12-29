---
name: skill-runbook
title: Skill Runbook Driving Scripts and Built-In Capabilities
kind: architecture
version: 1.0.0
triggers:
- a workflow the user starts in Ask Spotfire with one request
- an investigation whose next step depends on what the previous one found
- the user should choose a scenario or confirm a change along the way
- "I want an insight agent that …"
implements: []
related_patterns:
- builtin-or-script
- builtin-capabilities
- read-only-analysis
industries: []
---
# Pattern: Skill Runbook Driving Scripts and Built-In Capabilities

## Rules

The key considerations of this pattern; the sections below explain them.

- **A skill has no code, so no fallback.** If a workflow must run to completion
  under every condition, put the sequence in an action script and let the skill
  run that.
- **Marking state can't be probed without changing it.** A read-only script can
  read the marked rows, since it gets the document. Prefer that to asking the AI
  to reason about the marking.
- **The mod is the unit of trust.** The user trusts the mod as a whole, skill and
  scripts. Untrusted, the skill doesn't load.
- **The user can specialise a shipped skill.** Spotfire's AI can save a variation
  of a skill into a mod inside the analysis. Design the shipped skill around
  scripts with parameters, so that a variation changes the runbook, not the code.

## When to use

Apply this pattern whenever the request is a **workflow** rather than a single
script: "help the user find …", "an assistant that reviews …", "check X, then
show Y", or "an insight agent that …". The skill is the runbook. It:
- holds the order of the steps and when to take each one;
- holds the questions to ask the user;
- says how to interpret what each step returns;
- says what to tell the user.

The scripts and Spotfire's built-in capabilities do the work.

Skip it when the user asks for one script and nothing around it. Even then,
consider a short skill, so that Spotfire's AI knows when to run the script.

## The layers

| Layer | Holds | Never holds |
| --- | --- | --- |
| **Skill** (`skills/<id>/SKILL.md`) | Procedure, branch points, questions, thresholds the user may change, vocabulary, the wording of the reply | Code, arithmetic, tool names |
| **Read-only scripts** | Every calculation: the figures the skill reports, ranks or branches on; and reading the analysis: tables, columns, values, marking, charts | Changes to the analysis |
| **Action scripts** | Every change to the analysis, even a single one: see [builtin-or-script.md](builtin-or-script.md) | Decisions the user should make |
| **Built-in capabilities** | Only what no script can do: rendering a chart to check it, knowing whether the AI may edit, running the mod's scripts: see [builtin-capabilities.md](builtin-capabilities.md). They change between Spotfire versions | Reported figures, changes a script can make |

This replaces the insight-agent model. The insight phase is now a read-only script
the skill runs. An accepted card is now an action script the skill runs after the
user confirms. The card text is now the skill's reply, built from the script's
result.

## Writing the runbook

- **Start from the data, through a script.** The first steps find the table and
  columns: a read-only script that resolves the columns for each role, by name and
  type, and returns the candidates. When more than one candidate fits, ask the user
  rather than guess. The skill's **Data it needs** section describes each role in
  plain words ([roles-not-names.md](roles-not-names.md)).
- **Ask the scenario questions upfront and branch on them.** "Quick check or full
  review?", "Which target: plan or last year?". A runbook is plain language that
  Spotfire's AI interprets, so branching on an answer needs no code. Pass the
  answer to the scripts as parameters.
- **Branch on what the scripts return, not on the model's reading of the data.**
  "If the result lists no regions below target, say so and stop. Otherwise …".
  Name the result fields the skill reads, as the script returns them.
- **Quote, don't recompute.** The reply uses the figures in the script's result as
  they are. If the reply needs another figure, such as a share, a difference or a
  rank, the script returns it too.
- **The words are the assistant's.** A script returns figures and facts, never a
  finished sentence for the user. The skill has the assistant write the reply,
  summary or recommendation from them, so the user can ask for another tone,
  length or language. A required wording, such as a closed list of
  recommendations, goes in the skill's references with the rule for choosing an
  entry, and the skill tells the assistant to choose from it. When you port an
  insight agent, its LLM-written text moves to the skill this way, not into a
  script's sentence templates.
- **Surface intermediate results so the user can redirect.** After an analysis
  step, say what was found and what comes next ("3 regions are below target; I'll
  add a chart of their gap next. Change anything?") before taking a step that
  changes the analysis.
- **Confirm before a change.** Before running an action script, state what will
  change: what is added, where, on which data. Then run it when the
  user agrees, or when the user's request already asked for exactly that change.
  Explanatory changes the user asked for, such as "and show it in a chart", need
  no second confirmation. Decisions do: filtering out entities, recording a
  verdict, overwriting a value.
- **Say what happens when changes aren't allowed.** If the AI may not change the
  analysis, give the findings, and tell the user what the change would have been
  and that it needs the assistant to be allowed to edit.
- **Refer to scripts by their name** (the manifest `name`, e.g. **Gap to target**),
  and to parameters by their manifest name. **Never name a built-in tool**:
  describe the capability ("render the new chart"). Steps that use a built-in
  are few: a script does everything a script can.
- **Keep it short.** The whole `SKILL.md` is loaded every time the skill is
  chosen. Put long vocabularies, tables of thresholds or examples in
  `skills/<id>/references/` and tell the runbook when to read them.

## Manifest

- The skill is in `skills[]`. Its `SKILL.md`, and any `references/` files, are
  listed in `files`.
- The scripts the skill runs are internal: read-only scripts, in `readOnlyScripts`,
  are internal by default, and action scripts, in `scripts`, set
  `"visibility": "internal"`. Spotfire's AI can
  run a mod's internal scripts once it has read a skill of the same mod, and lists
  them with that skill's instructions. They don't clutter the Actions flyout.
- Skills are public by default: offered to the user and Spotfire's AI in every
  conversation. Keep public a skill a user would ask for on its own (a mod with one
  skill keeps it public). Set `"visibility": "internal"` on a skill that only makes
  sense after another of the mod, such as a follow-up step: Spotfire's AI reads it
  only once it has read a skill of the same mod.
- Script and parameter `description`s say what each returns and when to use it.
  The skill names the script; the descriptions tell the AI how to call it.

## Worked example

A mod that finds the products, or regions or any other entity, whose margin is
below a threshold and, on request, adds a page that shows the margins. One
read-only script and one action script share one builder. The code is in
[sharing-a-builder-between-read-only-and-action-scripts.md](../spotfire-api/guides/dataflow/sharing-a-builder-between-read-only-and-action-scripts.md).

`skills/margin-review/SKILL.md`:

```markdown
# Margin review

Use this skill when the user asks which products, regions or customers have a low
margin, how margins compare, or where the margin falls short.

## Data it needs

- **Sales table:** one row per sale or order line.
- **Entity:** what the margin is compared across, such as product, region or customer: text.
- **Sales:** the revenue of the row, a number.
- **Cost:** the cost of the row, a number in the same currency as sales.

## Instructions

1. Find the sales data: the table the user names; if they name none and the analysis
   has more than one, ask. Run **Find margin columns** with the table. It returns the
   text columns that could be grouped by (for example Product) and the numeric columns
   that could be sales or cost. If more than one column could be either, ask the user
   which to use.
2. If the user did not give a threshold, ask for one: the margin, in percent, below
   which an entity needs attention. Suggest 30.
3. Run **Margin by entity** with the table, the three columns and the threshold.
   It returns the number of entities, the entities below the threshold and the 10
   lowest, each with its sales, cost and margin in percent, and the overall margin.
4. If no entity is below the threshold, say so with the overall margin from the
   result, and stop.
5. Otherwise, list the entities below the threshold with their margin, as the result
   gives them. Do not compute any other figure.
6. Ask whether to add a page that shows the margins. If the user agrees, or asked for
   it in the first place, run **Add margin page** with the same table and columns.
   Then tell the user the name of the page and of the table it added.
7. If changes to the analysis are not allowed, give the findings and say that the page
   needs the assistant to be allowed to edit.
```

Its manifest has the skill with `skills/margin-review/SKILL.md` in `files`, and three
internal scripts: `find-margin-columns` and `margin-by-entity` in `readOnlyScripts`,
and `add-margin-page` in `scripts`.
