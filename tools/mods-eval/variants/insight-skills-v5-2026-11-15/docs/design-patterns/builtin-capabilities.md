---
name: builtin-capabilities
title: Spotfire's AI's Built-In Capabilities, and the Script That Does It Instead
kind: architecture
version: 2.0.0
brs_triggers:
- deciding whether a skill step needs a script
- a skill step that inspects, renders, edits or queries the analysis
tdd_sections_affected: []
implements: []
related_patterns:
- builtin-or-script
- skill-runbook
- read-only-analysis
industries: []
---
# Reference: Spotfire's AI's Built-In Capabilities, and the Script That Does It Instead

## Rules

- **Script first.** When a script can do what a built-in capability does, the
  skill runs the script: an action script for a change, a read-only script for
  reading. The table below says which. See [builtin-or-script.md](builtin-or-script.md).
- **Built-in tools and verbs change between Spotfire versions**: names, arguments
  and behaviour. Use one only when no script can do the step, and check such steps
  again on each new Spotfire version.
- **Never write a tool name or its arguments in a `SKILL.md`.** Describe what to
  do ("render the chart and check that the bars are sorted"), and let the AI pick
  the tool: Spotfire's AI sees the current tools, with their own descriptions, on
  every turn.

The AI in Spotfire (Ask Spotfire) has built-in tools for working with the analysis.
Scripts cannot call them: they are the AI's tools, not part of the script API. A
script gets its data through the API; the skill passes values between tools and
scripts.

## Capabilities

| Capability | What it gives the skill | Use instead |
| --- | --- | --- |
| **Current context** | The analysis, active page and visualization, the marking, and whether the AI may change the analysis | A read-only script for the active page and visualization (`document.ActivePageReference`, `page.ActiveVisualReference`) and the marked rows. **Built-in only:** whether the AI may change the analysis |
| **Overview and search** | What the analysis contains, and entities found by name, type, expression or path | A read-only script that lists or finds them (`document.Pages`, `document.Data.Tables`, `table.Columns`) and returns what the skill needs |
| **Describe an entity** | An entity's settings, children, and its **verbs**, the actions it supports | A read-only script that reads the settings the skill needs |
| **Change settings** | Axis expressions, titles, filter and legend settings, the table or marking a visualization uses | An action script |
| **Run a verb** | Adding entities and changing data; see the list below | An action script; the guides show the API for most of the verbs below |
| **Render** | A visualization or page as drawn (an image), and the plotted values | **Built-in only.** To check a result; figures come from read-only scripts |
| **Query data** | Rows from a SQL query over a data table; ignores filtering and marking, at most 100 rows | A read-only script that reads the values: `spotfire-api/guides/dataflow/reading-data-values.md` |
| **Functions** | Which expression functions a data table supports | **Built-in.** In-database tables support fewer than in-memory ones |
| **Library** | Search the library, describe assets, add one to the analysis | An action script for adding an asset (snippet `replace-table-with-library-data.ts`) |
| **Actions** | Find, load and run the scripts of the mods in the analysis | **Built-in only:** how a skill runs its own mod's scripts |
| **Skills** | List skills and read one, with its resources | **Built-in only.** Reading a skill also makes its mod's internal scripts runnable |
| **Skill authoring** | Save, rename or delete skills in a mod inside the analysis | **Built-in only.** For prototyping by the user; a shipped mod is not built this way |
| **Data functions** (recent builds) | Describe, run or save library data functions | An action script: `spotfire-api/guides/datafunctions/` |
| **Insight agents** | Start agents, read their results, apply their recommendations | Older model; this project builds agents only on explicit request |

### Verbs

The verbs an entity has are listed when it is described. They show what can be
changed; in a skill, an action script makes the change. In Spotfire 74.0 they include:

- **Data tables:** add a calculated column, add columns (join), add rows, add a transformation, add a data table (e.g. a copy), add a relation, replace the data table or a data source, delete build steps or transformations, set key columns.
- **Data columns:** rename, delete, hide, set the categorization, sort order, display values, geocoding or description.
- **Pages and visualizations:** add a page or a visualization, duplicate, delete, move a visualization to another page, arrange a page, switch a visualization's type, create a details visualization, add layers, fitting models or table columns.
- **Markings and filters:** mark rows, limit a visualization by a marking, clear the limits, set a filter's range or selection, reset the filters.
- **Document properties:** add a document property, set its value.
- **Colors:** set a color or a category's color.

The verbs differ between Spotfire versions; the script API for the same change is
type-checked when the mod is built.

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
