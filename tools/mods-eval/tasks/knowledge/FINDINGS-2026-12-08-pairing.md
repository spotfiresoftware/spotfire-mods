# Findings: pairing in fixes, v6.6 and v6.6b on Claude Code (7–8 Dec 2026)

**Question.** In bug fixes, Copilot on v6.5 sometimes ended with "to verify, run `npm run dev` and `npm run dev:pair`"
instead of pairing itself with the URL shown (5 of 27 runs, 4 of them in ads-payback-window and ads-recording-fanout;
FINDINGS-2026-12-06). Does wording that makes the agent run the commands and show the URL, also in fixes, do any harm?

**What this can show.** Claude Code on v6.5 already showed the URL every time (0 of 10 runs), so these runs check for
harm on Claude Code, not for the fix on Copilot. Copilot is short of credits; a Copilot check comes later.

**Setup.** Claude Code, Claude Sonnet 5.5, effort medium, company gateway; Spotfire Debug `dev/SPOT-4580-relay-undo`
4f3cfde (pid 17380), the ADS fixture; judge Opus 5.5, 3 votes; 3 trials.

- `claude-v6.6-20261207`: `insight-skills-v6.6-pointer-2026-12-07` on three bug-fix tasks and two BRD tasks (15 runs,
  $16.53). The first start stopped on an extra table left in the analysis (no cost). brd-field-trend-grain t3 timed
  out while the PC slept and was redone; the original is in `runs/superseded/`.
- `claude-v6.6b-20261208`: `insight-skills-v6.6b-pointer-2026-12-08` on the three bug-fix tasks (9 runs, $8.58).
- Harness changes between the two (8 Dec), with tests: a message showing the pairing URL always gets a reply
  (`classifyStop`), and `no-hardcoded-names.mjs` counts an index as naming a column only on Spotfire's `Columns` or
  `Tables`. claude-v6.6 and claude-v6.5 were regraded with the fixed name check (no model calls).

## Results

| Task | v6.5 (6 Dec, 1 trial) | v6.6 | v6.6b | Claude Code, Nov (v6-sdk, 5 trials) |
| --- | --- | --- | --- | --- |
| ads-payback-window | 1/1 | 2/3 | **3/3** | 4/5 |
| ads-npv-double-count | – | 2/3 | **3/3** | 4/5 |
| ads-recording-fanout | 0/1 | 0/3 | 1/3 | 2/5 |
| brd-field-trend-grain | 1/1 | 3/3 (after regrade) | – | – |
| brd-underperformers | 0/1 (false negative) | 3/3 | – | – |

**Pairing turns without the URL** (outcomes "ran npm run dev", "npm run dev failed", "no pairing URL"): v6.6 0 of 16,
v6.6b 1 of 17 (ads-recording-fanout t2: the agent wrote "I'll start the dev server and give you the connect URL" and
ended its turn before doing so; the simulated user then started it). Every other request to pair showed the URL with
its key and the steps.

## What happened

- **v6.6 brought business questions into a fix** (1 of 9 bug-fix runs). Its wording, "a fix … connects exactly as
  above", included step 2's questions: ads-payback-window t2 asked four questions defining "payback" before fixing a bug
  whose report said what was wrong, then waited. The simulated user had no facts to give, and the harness then read the
  agent's next message ("paste `http://127.0.0.1:…` …") as done, so the run ended unfixed. Both are fixed: v6.6b says a
  fix connects with steps 1–3 and keeps the definitions the mod already uses; the harness replies to any message with a
  pairing URL.
- **v6.6b:** two runs say outright that they ask no definitions ("This is a fix to the existing `Payback_Months`
  definition … so I have no new business definitions to ask you about"). One (ads-payback-window t3) still asked one
  such question, with its pick ("undiscounted or discounted? I'd keep it undiscounted"), together with the pairing, and
  passed.
- **Server churn** remains the main source of extra turns: the agent's server stops or the `spotfire` tools don't appear
  after pairing, so it asks to pair again or to restart the MCP server (ads-npv-double-count t3: 5 user turns, the agent
  stopped its own server mid-verification). Not caused by v6.6; a candidate for the next change ("keep the server
  running until the work is verified").
- **ads-recording-fanout** fails on what the fix does, not pairing: the deal's assets end up only on the mod's own pages
  and in a document property, with no marking or bookmark (critical `reachable`). v6 with the knowledge in the project
  passed it 5/5 on 27 Nov; every SDK-knowledge version since is 0–2 of 3–5. A separate knowledge gap.
- **Harness false results found and fixed:** brd-underperformers (v6.5) failed because the only replayable call of the
  action was the agent's edge case (threshold 99 %); not fixed (see FINDINGS-2026-12-06-claude). brd-field-trend-grain
  (v6.6 t2) was flagged for `columns["field"]`, the agent's own record keyed by a role label; fixed and regraded.

## Conditions (set before the v6.6b run)

1. No pairing turn without the URL: **not quite**, 1 of 17 (an announced but unstarted server).
2. No bug-fix run asks the user to define a term the mod already implements: **not quite**, 1 of 9 asked one question
   with its pick (v6.6: 1 of 9 asked four and failed).
3. Pass rates not below v6.6: **met** (7/9 against 4/9).

## Recommendation

Adopt v6.6b into the SDK knowledge: it does no harm on Claude Code and does better on the bug-fix tasks than v6.6, and
it addresses what Copilot did in fixes. The two lapses are single runs and mild. Check it on Copilot with one trial of
ads-payback-window and ads-recording-fanout when credits allow, then build test6.
