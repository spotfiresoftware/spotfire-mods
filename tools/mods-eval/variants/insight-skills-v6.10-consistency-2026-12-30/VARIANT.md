# insight-skills-v6.10-consistency-2026-12-30

The knowledge after the knowledge consistency review (tasks/knowledge/PLAN-knowledge-consistency.md, with
INVARIANTS-knowledge.md and AUDIT-knowledge.md beside it). `docs/` is the shipped `tools/mods-sdk/knowledge` (v6.8 plus
the visualization-mod code-structure and testing sections), changed so that:
- every example follows the review's invariants;
- the API it shows matches mods-api 2.8 and live Spotfire;
- the help agents searched `api.d.ts` for is where they read.

`AGENTS.md` and `CLAUDE.md` are v6.8's. `.claude/skills` is generated from `docs/coding-agent/skills` as
`mods-sdk coding-agent update` does.

## What changed

**One way to do each thing, stated once and followed by every example:**
- **Pages:** the mod's pages come from `addOrFindPage`, by a fixed title, and the mod clears and rebuilds only its own
  pages. `addOrFindPage` no longer adds " (2)" to a taken title.
- **Charts:** every chart gets a title, a data table and a marking. The marking is the default one unless the design
  separates it, and it is set before `AutoConfigure()`.
- **Tables:** each role has one table with a fixed name, rebuilt in place (`addOrReplaceTable`, `ReplaceData`). Never
  remove and re-add a table that charts use, and never use `CreateUniqueName`.
- **Errors:** return `{ error }` for a problem the user can fix. No catch-to-notify, and no `GetService(...)!`
  (`getService`/`requireService` say which service is missing).
- **Names:** every name in an expression is escaped, with a new `columnRef(name)` in `utils/axes.ts` or
  `NameEscapedForExpression`. Six guides had their own escaping function, and one guide recommended an unescaped
  `[${joinKey}]` as correct.
- **Runtime:** action scripts run in a bare, isolated V8 engine, in the wording from the review comment on S5, in
  `instructions.md` and `pitfalls.md`.
- **Wording:** insight-agent phases, cards, toasts and lint numbers are rewritten in the skills' terms. They are left
  only in the translation tables and the `insight-agents/` folder.
- **Domain:** the oil-and-gas words from the evaluation tasks (well, decline, barrels, `production_bbl`) are gone.

**Helpers (`docs/spotfire-api/guides/utils/`):**
- **New:**
  - `writeTable`: typed rows the script computed, written as CSV text and rebuilt in place;
  - `addOrReplaceTable`, `availableNames`, `addFilterRowsTransformation`, `getService`, `requireService`, `columnRef`.
- **Changed:**
  - `addOrUpdateCalculatedColumn` reports added/updated/unchanged/`{ error }`;
  - `ensureColumnsJoinedOntoTable` joins only the missing columns and returns `{ error }` for a missing column;
  - `ensureRelation` updates an existing relation's expression;
  - `addPersistentDataFunction` rebuilds into the existing output tables (`SetReplaceDataOutput`) and never removes
    a table;
  - `searchLibraryForDataFunction` returns `{ error }`;
  - `configureTablePlotColumns` checks every name before changing anything;
  - `readMarkedColumnValues` returns `{ error }`.
- **Removed:** `getOrCreateSupportingTable`.

**Where agents looked things up (step 7):**
- **Tables from computed values:** `writeTable`, and when to use it rather than transformations
  (`derived-display-table.md`, `deriving-display-tables…md`, the pages-and-charts skill).
- **Chart members:** a short list in the pages-and-charts skill.
- **Joins and filters:** `ensureColumnsJoinedOntoTable` and `addFilterRowsTransformation`.
- **Manifest parameter types:** in the instructions.
- **Snippets:** `snippets/README.md` now says where the official action snippets differ from the project rules and
  that the rules win. The snippets themselves are unchanged.

**Guides rewritten in full:** about 15, for example error handling, entry points, services, diagnostic logging, data
from the library, action triggers, the helpers for running a script again, and the KPI summary pattern. About 60
others were edited. The list is in the review's PLAN, step 9.

**Visualization mods (`instructions-visualization.md`):** project rules for W3–W6 and W8–W11:
- `signalRenderComplete` on error paths as well;
- marking operations;
- still rendering for export;
- text from data set as text;
- document writes only from user actions.

## Checked in Spotfire 15.3 (no model credits)

- `AddTransformation` works in action scripts through both `run_verification` and `ask_spotfire`. The "transient
  transaction" error happens only in insight-agent previews, so the ban is gone. End-to-end verification stays the
  route for `wrapInTransaction: false` scripts.
- **Charts:** `AutoConfigure()` keeps a marking set before it. It sets none when a marking is in `Filterings`, clears
  the where clause, and picks a table when none is set. It adds one KPI tile and one map layer.
- **Tables:** removing a table and adding it back leaves its charts with no table; `ReplaceData` keeps them bound.
  `writeTable` round-trips typed values.
- **Typed writers:** an STDF writer rejects JavaScript numbers, which .NET receives as Int32 or Single.
- **Joins and relations:** `ensureColumnsJoinedOntoTable` adds nothing on a rerun and adds an extra keep column.
  `ensureRelation` moves a relation to a new key.
- **Data functions:** run again with `replaceExisting`, `addPersistentDataFunction` keeps one data function and one
  output table, writes the new rows into it, and the chart on it stays bound.
- **Action triggers:** `ScriptId` is the manifest's script id, and `DisplayName` is the script's manifest name.
  `ActionTriggers` is on `Visual`, not on the chart.
- **Built-in data functions:** the list now matches the API. `ParseGeometry` and `SimplifyGeometry` don't exist.
- **Logging:** an action script's `console.log` is returned by `run_verification` and written to Spotfire's log.

## Checks without a model

| Check | Shipped knowledge | This variant |
| --- | --- | --- |
| Type errors (`audit/compile-knowledge.mjs`) | 79 in 35 files | 29 in 20 files* |
| Invariant findings (`audit/audit-invariants.mjs`) | 370 | 141 |
| Broken relative links | not measured | 0 |

\* The remaining 29 type errors are fragments that use undeclared names (a `return` outside a function, a module
defined elsewhere in the guide) plus 2 in `snippets/`. The remaining invariant findings are mostly:
- literal column names in illustrations (S1, 62);
- `AddTransformation`, which is allowed now and only counted (15);
- `Item.get` after a `Contains` check (14);
- the official snippets.

## Not in this variant

- **Visualization starter template** (`tools/mods-sdk/templates`, outside the knowledge). It doesn't call
  `signalRenderComplete()` on its error paths (W8), and it reads and draws in one function (W12). Fix it in the repo
  when this is adopted.
- **Evaluation of visualization mods:** no tasks yet. That's a separate step after this review.

## Risk

There are many changes in one variant, so a condition that fails can't be traced to one change by this run. The
evaluation's conditions are set before the run (PLAN step 11). A failure is traced by reading the runs: which rule
or helper the agent followed.
