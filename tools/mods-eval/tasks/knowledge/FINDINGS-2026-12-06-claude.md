# Findings: v6.5 on Claude Code, parity with Copilot (6 Dec 2026)

**Question.** The release supports two agents: VS Code with Copilot, and Claude Code. All evaluations since v6 ran on
Copilot. Does the release knowledge (v6.5, = test5) work as well on Claude Code? Copilot credits are now short, so later
evaluations run on Claude Code and Copilot only checks parity.

**Setup.** `experiments/claude-v6.5.yaml`, experiment `claude-v6.5-20261206` (16:40–18:11): Claude Code with Claude
Sonnet 5.5 (the model of the Copilot runs), effort medium, through the company AI gateway. Same 10 tasks, Spotfire build
(Debug `dev/SPOT-4580-relay-undo` 4f3cfde) and judge (Opus 5.5, 3 votes) as `copilot-v6.5-20261205`. **1 trial**, so
this shows parity problems, not a ranking of the agents. Started from bash, not `run-unattended.ps1`.

## Results

| Task | Claude Code | Copilot v6.5 (valid runs) |
| --- | --- | --- |
| brd-field-trend-grain (dev) | pass | 3/3 |
| brd-operator-two-tables (dev) | pass | 1/3 |
| brd-asset-review (dev) | fail | 1/3 |
| brd-underperformers (dev) | fail, see below | 3/3 |
| brd-field-decline (held out) | pass | none (set aside, grader bug) |
| brd-deal-net-volume (held out) | pass | 1/2 |
| reuse-lifting-cost | pass | 3/3 |
| ads-recording-fanout | fail | 2/3 |
| feature-production-heatmap | pass | 2/3 |
| ads-payback-window | pass | 3/3 |
| **Total** | **7/10** | dev 8/12, regression 10/12 |

**Cost:** $8.22 for the agent (Claude Code's own estimate) and $4.36 for the judge, $12.58 for 10 runs; 59 agent-minutes.
No Copilot units.

## Parity of the release's behaviours

- **Connect first and pairing:** every run paired, in 47–91 s (Copilot: 100–500 s). No run hit the user-turn cap. One
  run (brd-field-trend-grain) asked to pair again after a server restart.
- **Business terms:** every BRD run asked all the facts the user knows (2 of 2, 1 of 1, 3 of 3). Copilot asked none of
  them in 7 of 17 BRD runs (`asked 0 of N`, counting the set-aside brd-field-decline runs), including both of its
  brd-operator-two-tables failures.
- **Question turns:** 3 of 10 runs had a turn other than pairing; within the condition of at most one per task.

No release behaviour is missing on Claude Code.

## The three failures

- **brd-asset-review:** finance's portfolio rule (net to working interest, producing assets only) also applied to the
  per-asset ranking: 9 assets missing, figures net. It's the same mistake as Copilot's two failures (FINDINGS-2026-12-06).
  This is a knowledge gap shared by both agents, not a parity problem.
- **brd-underperformers: likely a false negative.** The agent checked the page with the user's 20 % threshold through a
  temporary test script (12 rows, matched SQL), deleted it, and then ran the real action script once, as an edge case
  (threshold 99 %, empty table). `replayAgentCall` with `which: any` can only replay calls of scripts still in the mod,
  so the only replayable call was the edge case. The judge passed every criterion.
  *Harness option:* when the only replayable calls produce an empty result, replay them with the read-only script's
  arguments for the shared parameters, or report "not verified" instead of a fail.
- **ads-recording-fanout:** the fix stops filtering the user's charts but keeps the deal's assets only on the mod's own
  pages and in a document property, with no marking or bookmark (critical `reachable`). Known flaky task: Copilot 2/3,
  Claude Code v5 2/5.

## Small things both agents share

- The final message rarely lists each requirement as met or not (non-critical `report` failed in 4 of 6 BRD runs).
- Skills don't say what will be added before running an action script (non-critical `skill`, 2 runs).

## Conclusion

Claude Code is in parity with Copilot on v6.5. No change to the knowledge or the release is needed for Claude Code.
Future evaluations can run on Claude Code, with Copilot only for a 1-trial check of changes that could affect the agents
differently.
