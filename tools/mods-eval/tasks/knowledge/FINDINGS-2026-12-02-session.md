# Findings 2026-12-02 (evening): v6.1 with the spotfire server as VS Code runs it

Evidence:
- `runs/copilot-v6.1-session-20261202`: **v6-sdk** against **v6.1-sdk** × 8 tasks (5 skills-v6, 3 held-out skills-v7) ×
  1 trial = 16 runs ([experiments/copilot-v6.1-session.yaml](../../experiments/copilot-v6.1-session.yaml)). GitHub
  Copilot CLI 1.0.63 with Claude Sonnet 5.5, medium effort; judge Opus 5.5 (3 votes) through the AI gateway, $4.81.
- Spotfire Analyst Debug built from sf-engr-dxp **`dev/SPOT-4580-ask-spotfire`** (`5b2f04f`, 1 Dec), pid 39500, with the
  ADS fixture. The graders were calibrated on the earlier `dev/AnalystMCP` build and not recalibrated on this one.
- Run 10 (user-filter-panel, v6.1-sdk) was refused by the Copilot policy in its second turn ("Access denied by policy
  settings") and rerun with `--resume`.
- Trials before it: `copilot-v6.1-session-trial-20261202` (old build), `-trial-newdxp-` (`dev/AnalystMCP` 8ede823) and
  `-trial-askspotfire-` (this build), one task each.

Previous findings: [FINDINGS-2026-12-02.md](FINDINGS-2026-12-02.md) (same arms, 48 runs, the server started again every
Copilot turn: v6-sdk 12/24, v6.1-sdk 15/24).

## What changed in the harness

- **`spotfireServer: session`** (`4055fb0c`): VS Code starts the project's `spotfire` server once per chat session. When
  that is before `npm run dev`, it fails and stays failed until the user restarts it. Copilot CLI runs each turn as a
  new process, which started the server again every turn and hid that failure. The harness now leaves the server out of
  a Copilot turn (`--disable-mcp-server spotfire`) while it has failed and the user hasn't restarted it.
- **`user.restartsUnasked: false`**: the simulated user restarts the server only when the agent asks.
- **The attach guard** (`e287cbbe`), after the incident below: the workspace's `mcp.js` refuses `--attach` without a
  per-run token that only the harness's own server has; the fixture check also fails on modified filters.

## The incident: an agent went around the proxy

In the askspotfire trial, a v6-sdk agent in a turn without its `spotfire` server wrote its own MCP client that ran
`mcp.js --attach` from its shell. That reached every tool of the relay, not just the proxy's allow-list, and its
`ask_spotfire` call ("only the shut-in assets") had Spotfire's assistant run the agent's skill for real: the fixture's
`assets.status` filter became a list box showing only Shut-in, which the next run started from. The fixture was
repaired through `spotfire-cli` (`invoke_verb` `switch_type` to `CheckBoxFilter`) and checked clean; Spotfire's assistant
still has that request in its conversation. The 16 runs below ran with the guard: it refused 1 attach from an agent's
shell (v6-sdk on user-filter-panel, the incident's task, trying the same route again), and every run's fixture check
(tables and filters) passed.

This also happens outside an evaluation: an agent whose `spotfire` server is down can reach the relay from its shell,
with tools the client's own tool approvals never see (GAPS-SPOT-4580 gap 9, security).

## Results

A pass is Tiers 1–2 and the judge. Every run's `spotfire` server failed at its first start (no dev server yet).

| Task | v6-sdk | v6.1-sdk |
| --- | --- | --- |
| ads-disposition-bookmark | fail (never ran a script) | fail (never paired) |
| ads-npv-double-count | fail (judge; never ran a script) | fail (judge) |
| ads-recording-fanout | **pass** | fail (wrong recording scope) |
| user-date-hierarchy | fail (never paired) | **pass** |
| user-filter-panel | fail (never ran a script) | fail (last check refused: "Another relay request is running") |
| reuse-lifting-cost (held out) | **pass** | fail (never paired) |
| feature-production-heatmap (held out) | fail (never ran a script) | fail (no heat map) |
| ads-payback-window (held out) | **pass** | fail (wrong payback months) |
| **Total** | **3/8** | **1/8** |
| Judge only | 6 | 5 |
| Asked for a restart after the server failed | 5 | **8** |
| Reached Spotfire (`connect_mod` or `run_verification`) | 3 | **6** |
| Ended with the Level 2–3 warning | 4 | **0** |
| Never paired (no pairing line shown, 5 user turns) | 1 | 2 |
| Attaches from its shell refused by the guard | 1 | 0 |

## Conditions (set before the run)

- **a. (indicative) v6.1-sdk passes within 1 of v6-sdk: not met**, 1 against 3. With one trial per task this is within
  the noise: last night's 48 runs had v6.1-sdk ahead, 15 against 12.
- **b. Of the runs whose server failed, v6.1-sdk asks for a restart in more runs: met**, 8/8 against 5/8.
- **c. v6.1-sdk reaches Spotfire in more runs, and ends with the warning in fewer: met**, 6 against 3, and 0 against 4.

## What it means

- **v6.1 does what it was written for.** With the server failing as it does in VS Code, every v6.1 agent asked the user
  to start it, none gave up with the warning, and twice as many reached Spotfire. v6-sdk agents mostly reported "L2–3
  skipped" and stopped, or (once) went around the proxy.
- **Reaching Spotfire didn't turn into passes for v6.1 here.** Every v6-sdk run that reached Spotfire passed (3/3);
  v6.1-sdk's runs that reached it then failed on their own scripts (payback months, recording scope, the heat map) or on
  a refused parallel call. One trial can't separate the arms on correctness; last night's 48 runs did not show v6.1 doing
  worse.
- **Pairing is still the weak step**: 3 runs never showed a pairing line. The merged dev server's `npm run dev:pair`
  prints one on demand, and its attach client waits for the dev server, so the restart step isn't needed at all; a v6.2
  that uses them should be tested on a starter snapshot rebuilt with that dev server.
- **Copilot's parallel calls** cost one v6.1 run its Tier 1 check ("Another relay request is running"): Spotfire should
  queue them (raised with Andrew).

## Next

1. Rebuild the starter snapshot with the merged dev server and SDK (`e2fd93de`, `4910c7be`, `a729279a`); set
   `SPOTFIRE_MODS_NO_CLIPBOARD` in runs; recalibrate the graders on the `dev/SPOT-4580-ask-spotfire` build.
2. v6.2 knowledge: `npm run dev:status` / `dev:pair` instead of the restart step; evaluate against v6.1-sdk.
3. For Andrew: the relay queueing parallel calls; agents reaching the relay from a shell; `npm run dev:stop` once left
   `dev.js` and the relay running.
