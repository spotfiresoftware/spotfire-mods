---
name: builtin-capabilities
title: What Spotfire's AI Can Do Without a Script
kind: architecture
version: 1.0.0
brs_triggers:
- deciding whether a skill needs a script at all
- a skill step that inspects, renders, edits or queries the analysis
tdd_sections_affected: []
implements: []
related_patterns:
- builtin-or-script
- skill-runbook
- read-only-analysis
industries: []
---
# Reference: What Spotfire's AI Can Do Without a Script

The AI in Spotfire (Ask Spotfire) has built-in tools for working with the analysis.
A skill can tell it to use them, so many steps need no script at all. This page
lists them **by capability**. It deliberately leaves out tool names:
- Names and argument schemas change between Spotfire versions.
- Spotfire's AI already sees the current tools, with their own descriptions, on
  every turn.

In a `SKILL.md`, describe **what to do** ("describe the data table and read its
columns", "render the chart and check that the bars are sorted"), and let the AI
pick the tool. **Never write a tool name or its arguments in a `SKILL.md`.**

Scripts cannot call any of these tools. They are the AI's tools, not part of the
script API. A script gets its data through the API; the skill passes values
between tools and scripts.

## Capabilities

| Capability | What it gives the skill | Notes |
| --- | --- | --- |
| **Current context** | The analysis, active page and visualization, the marking, and whether the AI may change the analysis | A good first step for "this chart", "what I'm looking at" |
| **Overview and search** | What the analysis contains (counts per type, top-level entities), and entities found by name, type, expression or path | Returns addresses ("refs") that the other capabilities take |
| **Describe an entity** | An entity's settings, which of them are writable, its children, and its **verbs**, the actions it supports, with their arguments | The verbs list is the authoritative set for that entity. Describe before deciding something cannot be done |
| **Change settings** | Axis expressions, titles, filter and legend settings, which table or marking a visualization uses | Each edit is read back and reported; an edit reported as not applied changed nothing |
| **Run a verb** | Adding entities and changing data. See the list below | One verb per call; each is its own undo step |
| **Render** | A visualization or page as drawn (an image, on vision-capable models), and the plotted values after aggregation and filtering | Use it to check a result, or to read what a chart shows |
| **Query data** | Rows from a SQL query over any data table | Ignores the user's filtering and marking; at most 100 rows. **Explore only:** see [builtin-or-script.md](builtin-or-script.md) |
| **Functions** | Which expression functions a data table supports | In-database tables support fewer than in-memory ones |
| **Library** | Search the library, describe assets, and add one to the analysis | Adding an asset changes the analysis |
| **Actions** | Find, load and run the scripts of the mods in the analysis, and run saved action configurations | How a skill runs its own mod's scripts |
| **Skills** | List skills and read one, with its resources | Reading a skill also makes its mod's internal scripts runnable |
| **Skill authoring** | Save, rename or delete skills and their resources in a mod inside the analysis | For prototyping by the user; a shipped mod is not built this way |
| **Data functions** (recent builds) | Describe, run or save library data functions; a run is transient, or registers the function in the analysis | Only trusted data functions run |
| **Insight agents** | Start agents, read their results, answer their prompts, apply their recommendations | Older model; this project builds agents only on explicit request |

### Verbs

The verbs an entity has are listed when it is described. In Spotfire 74.0 they include:

- **Data tables:** add a calculated column, add columns (join), add rows, add a transformation, add a data table (e.g. a copy), add a relation, replace the data table or a data source, delete build steps or transformations, set key columns.
- **Data columns:** rename, delete, hide, set the categorization, sort order, display values, geocoding or description.
- **Pages and visualizations:** add a page or a visualization, duplicate, delete, move a visualization to another page, arrange a page, switch a visualization's type, create a details visualization, add layers, fitting models or table columns.
- **Markings and filters:** mark rows (it reports how many matched), limit a visualization by a marking, clear the limits, set a filter's range or selection, reset the filters.
- **Document properties:** add a document property, set its value.
- **Colors:** set a color or a category's color.

The toolkit's older documents say that no built-in can add a calculated column, a
data table or a document property. That is no longer true.

## When the AI may not change the analysis

When the user's *Allow assistant to edit* setting or the AI-assisted authoring
license is off, Spotfire's AI loses every capability that changes the analysis:
- setting changes, verbs and adding library assets;
- applying insight recommendations;
- running action scripts, which are not even offered.

What remains: current context, overview and search, describe, render, query data,
functions, skills, and **read-only scripts**.

So a skill whose answer comes from read-only scripts still works at such a site.
The steps that change the analysis should say what to tell the user when changes
are not allowed: what the change would be, and that they can make it or allow the
assistant to edit.

## Trust

A skill's mod must be trusted before its instructions load, and its scripts run.
Spotfire asks the user when it is not. A skill cannot work around a declined trust
prompt, so it should not try.
