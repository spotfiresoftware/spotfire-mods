# Plan: knowledge consistency, API accuracy and API lookups

Status of the review of the coding agent's knowledge (`tools/mods-sdk/knowledge`). Kept up to date by the session
doing the review, at the end of each step, so the work can be picked up from this file alone.

**Started:** 9 Dec 2026. **Status:** not started. **Baseline knowledge:** v6.7 (`0620d9fa`), or v6.8 if adopted
(`variants/insight-skills-v6.8-pointer-2026-12-09`, evaluation `experiments/claude-v6.8.yaml`).

## Why

A chart the agent's mod added had no marking, so nothing could be selected in it (manual check of test6, 9 Dec).
`Visuals.AddNew` leaves `Data.MarkingReference` unset; `AutoConfigure()` sets the default marking (checked in Spotfire),
but scripts that configure the chart themselves skip it. In `claude-v6.7-20261208`, 6 of the 8 runs that added a chart
or table left it without a marking, and the judge passed them all; 19 of the 36 knowledge files whose examples add a
chart or table give it none. v6.8 adds the rule where agents read it; the
examples are not fixed. The knowledge grew guide by guide and was never checked as a whole for rules every script must
follow, or against the API.

## Goals

1. **Invariants:** rules every script, chart, table of rows, page and data table must follow, whatever the
   visualization type or pattern, stated once where the agent reads them, with every guide, pattern, snippet and helper
   consistent with them.
2. **API accuracy:** every API name, signature, namespace, enum, nullability and behaviour claim in the knowledge right
   for the shipped `api.d.ts` (mods-api 2.8), and behaviour claims checked in live Spotfire.
3. **Fewer API lookups:** v4 knowledge 0.2 searches of `api.d.ts` per run (small tasks); v6.5 3.4, v6.7 2.7 (brd tasks
   4–17 each), mostly for building or replacing a data table from computed values (`TextFileDataSource`,
   `TextDataReaderSettings`, `ReplaceData`, `StreamWriter`, `SetDataType`). Copilot runs record no lookups (harness gap).

## Steps

| # | Step | Status | Result |
| --- | --- | --- | --- |
| 1 | Candidate invariants from `api.d.ts`, Spotfire behaviour and the knowledge: rule, reason, per visualization type, exceptions | not started | |
| 2 | Agree the invariants with the user | not started | |
| 3 | Audit: every example and helper against the invariants (scripted) | not started | |
| 4 | Audit: compile the knowledge's code (181 TypeScript blocks in 117 files, 16 `utils/*.ts`, 43 snippets) against `api.d.ts` | not started | |
| 5 | Audit: contradictions between files (guides, patterns, pitfalls, instructions, skills) | not started | |
| 6 | Audit: behaviour claims checked in live Spotfire (`scripts/relay-call.mjs`), and those not checked | not started | |
| 7 | Lookups: what agents search and why the knowledge doesn't answer it; knowledge where they read (e.g. a data table from computed values) | not started | |
| 8 | Harness: count API lookups in Copilot runs | not started | |
| 9 | Fixes as a new variant, with VARIANT.md | not started | |
| 10 | Judge-independent checks for the key invariants (`tasks/checks/`, e.g. marking: `scripts/check-marking.mjs`); a compile test for the knowledge's code if the user agrees | not started | |
| 11 | Experiment with conditions set before the run (pass rate, invariant checks, lookups per run on the same tasks) | not started | |
| 12 | FINDINGS file; if adopted, the variant's `docs/` to `tools/mods-sdk/knowledge` and a test release | not started | |

## Decisions

(none yet)

## Open questions

(none yet)

## Produced

(none yet)

## How to work here

- Evaluations on Claude Code: `SPOTFIRE_PID=<pid> scripts/run-claude.sh experiments/<x>.yaml <experiment> <baseline
  variant>` in `tools/mods-eval`, in the background. Copilot only for small parity checks, after asking (credits).
- One live Spotfire run at a time, with `CodingAgentTestFixture-ADS.dxp` open and no extra tables; coordinate with the
  user when another session evaluates on the same Spotfire.
- No task wording, terms, data shapes or fixture names in the knowledge (results would be inflated).
- About $0.6–1.3 per Claude Code run with judging; give the estimate before a run.
- Related: `GAPS-SPOT-4580.md` (version tags, mod types), the findings files in this folder.
