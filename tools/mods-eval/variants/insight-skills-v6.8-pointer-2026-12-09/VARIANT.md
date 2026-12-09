# insight-skills-v6.8-pointer-2026-12-09

`insight-skills-v6.7-pointer-2026-12-08` with the user's questions moved after the agent has looked at the analysis,
and asked a few at a time with choices. From the manual check of test6 (9 Dec): the pairing message also listed every
business question, before the agent had seen the data, which is a lot to answer at once and can't offer the analysis's
tables, columns and values as choices.

`docs/coding-agent/instructions.md`, "Connect to Spotfire first":
- step 2: the pairing message asks only to pair; the questions come at step 5;
- new step 5, "Ask what only the user can define": the two-analysts test and the kinds of terms (moved from step 2),
  with "what you just read doesn't settle these" and "don't record your pick as an assumption instead";
- new "Asking the user": at most three questions per message, numbered with lettered choices and a pick (answerable
  as "1b, 2a" or "use your picks"), choices from the analysis, the client's question tool when it has one;
- without pairing: step 5's questions without the analysis's choices.

"Requirements and design", Open questions: "ask all of them in one message" → as in "Asking the user".
`instructions-visualization.md`: the same, in its one sentence.

Risk: in v6.4 (questions after looking) the agents settled the business terms themselves (asked in 3 of 12 brd-v1 dev
runs; FINDINGS-2026-12-05); v6.4b moved them into the pairing message together with the two-analysts test (9 of 9).
Which of the two did it is not known.

**Marking on every visualization** (also from the manual check of test6: the chart the mod added had no marking, so
nothing could be selected in it; in claude-v6.7, 6 of the 8 runs that added a chart or table left it without one, and
the judge passed them all). `Visuals.AddNew` leaves `Data.MarkingReference` unset; `AutoConfigure()` sets the default
marking (checked in Spotfire, 9 Dec), but scripts that set the axes or columns themselves don't call it. Set it to
`document.Data.Markings.DefaultMarkingReference` unless the design gives the chart another marking:
- `.claude/skills/spotfire-pages-and-charts/SKILL.md` (and `docs/coding-agent/skills/…`): a first rule, "Every chart
  gets a marking";
- `docs/coding-agent/instructions.md`, Project rules: the same in one bullet;
- `docs/spotfire-api/guides/action/creating-visualizations.md`: a rule and the example sets it;
- `docs/spotfire-api/guides/general/common-pitfalls.md`: a row; `docs/spotfire-api/guides/utils/page.ts`: the example.
The other 19 knowledge files whose examples add a chart or table with no marking (neither `MarkingReference` nor
`AutoConfigure()`) are left for the knowledge consistency review
(tasks/knowledge/PLAN-knowledge-consistency.md).

Two changes in one variant: if a condition fails, find which part caused it before adopting either.

Everything else as v6.7. Evaluations turn off Claude Code's `AskUserQuestion` (the simulated user answers in text).
