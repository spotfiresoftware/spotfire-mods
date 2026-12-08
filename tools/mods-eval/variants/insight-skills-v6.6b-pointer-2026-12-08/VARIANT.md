# insight-skills-v6.6b-pointer-2026-12-08

`insight-skills-v6.6-pointer-2026-12-07` (v6.5 + pairing in fixes) with one wording fixed. In claude-v6.6-20261207,
"a fix … connects exactly as above" brought step 2's business questions into a bug fix once in 9 runs
(ads-payback-window t2: four questions defining "payback" before fixing a bug whose report already said what was wrong;
the agent then waited and never fixed it).

`docs/coding-agent/instructions.md`, "Connect to Spotfire first":
- step 2: the business questions are for a new request or a change to what the mod computes or builds;
- the paragraph after the steps: a fix connects with steps 1–3 when it first needs Spotfire (to look at the data or to
  verify), keeps the definitions the mod and its documents already use, and asks only what the report and those
  documents leave open; it doesn't ask the user to define terms the mod already implements.

Everything else as v6.6 (see its VARIANT.md), including `instructions-visualization.md`.
