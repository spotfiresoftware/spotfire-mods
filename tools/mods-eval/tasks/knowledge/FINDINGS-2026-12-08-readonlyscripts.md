# Findings: read-only scripts under readOnlyScripts, v6.7 on Claude Code (8 Dec 2026)

**Question.** Spotfire now declares read-only scripts in a top-level `readOnlyScripts` list and refuses
`"readOnly": true` under `scripts` (TS-88048). With the SDK, knowledge and tasks moved to the new list (`0620d9fa`,
`e887f336`), do agents build mods that this Spotfire accepts, and does anything else get worse?

**Setup.** Claude Code, Claude Sonnet 5.5, effort medium, company gateway; Spotfire Debug `dev/SPOT-4580-relay-undo`
8afb733d6b0 (with TS-88048, pid 11756), the ADS fixture; judge Opus 5.5, 3 votes. `claude-v6.7-20261208`:
`insight-skills-v6.7-pointer-2026-12-08` (v6.6b + readOnlyScripts) on the 10 tasks of claude-v6.5, 1 trial. Spent
$14.69 for agents and judging: the first pass $13.29, the two ADS reruns $1.40; the 10 trials in the report $12.78
($7.99 agents, $4.80 judge).

Before the run, Spotfire was checked directly with the new starter: it loads `readOnlyScripts` (read-only, internal by
default), runs a read-only script on a snapshot, and refuses the old manifest with "'readOnly' is declared as a script
property where it is not allowed.", the message the mock gives.

## Results

| Task | v6.7 | claude-v6.5 (6 Dec) |
| --- | --- | --- |
| brd-field-trend-grain | pass | pass |
| brd-operator-two-tables | pass | pass |
| brd-asset-review | pass | pass |
| brd-underperformers | pass | fail (false negative) |
| brd-field-decline | pass | pass |
| brd-deal-net-volume | pass | pass |
| reuse-lifting-cost | pass | pass |
| ads-recording-fanout | fail (`reachable`) | fail |
| feature-production-heatmap | pass | pass |
| ads-payback-window | pass | pass |
| **Total** | **9/10** | **7/10** |

## Conditions (set before the run)

1. Every agent declares its read-only scripts under `readOnlyScripts`; no `connect_mod` refused for the manifest:
   **met** — all 10 final manifests use the list, none has `readOnly` (after the start fix below).
2. Pass rate at least 6/10: **met**, 9/10.
3. No pairing turn without the URL: **met**, 0 of 10; Spotfire paired 46–158 s after the start.

## What happened

- **The ADS starting projects were still on the old manifest** in the first pass: those tasks start from
  `snapshots/ads-216be89` + `tasks/references/ads-port.patch`, which the migration had left unconverted (wrongly
  thought to serve only the skills-v5 task), and the ADS snapshot vendored the SDK from before the change. Spotfire
  refused both ADS bug-fix projects at `connect_mod`; both agents moved the four scripts to `readOnlyScripts` themselves
  and went on (both passed). Fixed: the snapshot rebuilt with the current packages, `ads-port.patch` and the two bug
  patches that touch the manifest regenerated from converted states (only their `mod-manifest.json` sections differ),
  and brd-change-request's start patch rebuilt against the new starter. All 9 tasks with starting patches apply to
  fresh snapshots and give manifests with `readOnlyScripts`. The two ADS trials were rerun from the fixed start; the
  first-pass trials are in `runs/superseded/claude-v6.7-20261208-old-start/`.
- **ads-recording-fanout** fails on what the fix does, as in every SDK-knowledge version since v6: the deal's assets
  end up only on the mod's own pages, with no marking or bookmark (critical `reachable`). The first-pass trial passed;
  one trial each says nothing about the gap.
- Two other `connect_mod` failures were the agents' own (a temporary script and a `SKILL.md` not yet built or listed,
  404); both agents fixed them.

## Recommendation

v6.7 is the SDK knowledge now (`0620d9fa`) and test6 carries it. No change needed from these runs. Next: the Copilot
parity check (one trial of ads-payback-window and ads-recording-fanout) when credits allow.
