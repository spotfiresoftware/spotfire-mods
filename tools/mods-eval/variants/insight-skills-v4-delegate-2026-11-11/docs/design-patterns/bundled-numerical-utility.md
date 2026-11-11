---
name: bundled-numerical-utility
title: Bundled Numerical Utility
---
# Pattern: Bundled Numerical Utility

## Rules

The key considerations of this pattern; the sections below explain them.

Design-level only.

- **This is also the persistence path for derived rows.** The chat
  orchestrator has no tool that keeps a query result as a data table
  (`create_table_from_query` was retired), adds a calculated column, or
  sets a document property. A forecast table, a scenario table or a
  ranked result therefore always reaches the analysis through an
  accepted action script — which is why the script must run the same
  utility (or receive its output) rather than a second implementation.
- **One implementation, not two.** The whole point of the pattern is that
  the finding and the materialised action share a source of truth. Two
  copies drift; developers mutate one and forget the other, and the
  engineer loses trust when the card and the resulting page disagree.
- **Prefer bundling over a data function *when the utility is small and
  synchronous*.** A ten-line Levenberg–Marquardt or a hundred-line DBSCAN
  belongs in `src/utils/`; the mod stays self-contained and the utility
  runs on the agent thread. A hundred-thousand-line ML pipeline belongs
  in a Python data function called through a bootstrap card — see
  `bootstrap-recommendation.md`.
- **Seed every stochastic step.** Random-restart optimisers, DBSCAN
  initial seeds, k-means centroids — all must be seeded deterministically
  so the card the engineer sees now matches the accepted card's output
  next Monday. The seed is part of the utility's contract, not a hidden
  constant.
- **Cite the utility's numeric contract in the card text.** When the
  agent reports "fitted Arps b = 0.4, Di = 0.02/mo, BIC = 421", the card
  text is the audit trail. The engineer can re-run the utility offline
  and reproduce the numbers. Opaque outputs discredit the whole flow.
- **Utility APIs should take plain data, not context.** The utility
  should be callable from a unit test without a Spotfire session. Any
  utility that needs `context.Document` is not a bundled numerical
  utility — it's an agent helper, and belongs in the agent module.
- **Version the utility with the mod, not independently.** A utility
  update is a behaviour change; ship it under a new mod version, not a
  hotfix that silently changes outputs for analyses already in the field.

## When to use

Apply this pattern when the mod's insight agent and its accepted action
scripts need to run the **same small numerical routine** — a curve fit,
a change-point detector, a chi-square test — and the answer on the card
must match the answer the action produces byte-for-byte.

Tell-tales:

- "The agent fits an Arps decline curve to spot underperforming wells; the
  accepted card writes those forecast rows into the analysis."
- "The agent scores a chamber-drift change-point at the decision level;
  the accepted card annotates the chart at exactly that point."
- The requirement's *finding* and its *materialised output* are computed
  from the same math — done twice, they will drift.

The symptom that pushes you here: the developer implements the fit inside
the agent, then re-implements it inside the action script "so the script
doesn't have to depend on the agent module" — and the two implementations
disagree at the third decimal. The card claims a well is a workover
candidate; the accepted forecast shows it inside the acceptable band.

Skip this pattern when the computation is a single line of arithmetic (a
percentage, a ratio) that a read-only script can compute where it is
needed. Do not move the computation into the skill as a data query
instead: every figure the skill reports or acts on comes from a script
(see [`builtin-or-script.md`](builtin-or-script.md)). In this project the
"agent" is a read-only script, and the "accepted action" an action script;
both import the same utility.

## API touch-points

- The mod bundle layout that hosts the utility (typescript sources under
  `src/`, built with the mod's esbuild config, shared between agents and
  scripts) → `product-features/action-mods.md`.
- Reusing the *result* of an insight-phase DataFlow inside the action
  script's DataFlow (when the shared thing is a table transform, not a
  numerical utility) → [`read-only-analysis.md`](read-only-analysis.md).
- Portfolio scans that call the utility per entity →
  `portfolio-scan-agent.md`.
- Card ranking and text that must agree with the utility's outputs →
  `actionable-recommendations.md`.
