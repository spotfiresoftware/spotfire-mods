---
name: spotfire-mod-design
description: Use first, when the user asks for something new in this Spotfire project - something they want to ask Spotfire's assistant, a page or chart to be set up, figures to be computed, or a value they want to change. Turns the request into the parts to build - a skill for Spotfire's AI, read-only scripts, action scripts or nothing - before writing code.
---

# From the user's request to the parts

Users describe what they want, not the parts. Read the request like this:

| The user says | Build |
| --- | --- |
| something Spotfire's assistant (the AI, Ask Spotfire) should be able to do or answer | a **skill** (`skills/<id>/SKILL.md`) that tells Spotfire's AI what to do, and the scripts it runs |
| an answer with figures: totals, rankings, comparisons, changes over time, checks against a limit | a **read-only script** that computes them and returns them; the skill quotes them and never does its own arithmetic |
| something added to the analysis: a page, charts, a table, columns, a grouping | an **action script** for anything of several steps, or that must come out the same every time; the skill says what it will add, then runs it |
| one small change, e.g. a color, a title, one axis | nothing new: the skill lets Spotfire's AI make the edit itself |
| an input the user wants to adjust in the analysis and watch the result follow | a **document property** that the expressions read, and a way to edit it (skill `spotfire-document-properties`) |
| an input the user gives when asking | a **parameter** of the script, which the skill asks the user for |

Whatever the request, assume the user will ask again: a second run must not duplicate anything
(skill `spotfire-pages-and-charts`).

Then read the "Start here" patterns in `docs/design-patterns/README.md`:
`builtin-or-script.md`, `skill-runbook.md`, `read-only-analysis.md`.

Before writing code, load the skill for the topic: `spotfire-expressions` for any expression,
`spotfire-pages-and-charts` for pages, charts and selections,
`spotfire-document-properties` for values the user edits.

Finish with the verification in `AGENTS.md`: every script you wrote has passed
`run_verification` on the user's data, and the figures were checked against a total you know.
