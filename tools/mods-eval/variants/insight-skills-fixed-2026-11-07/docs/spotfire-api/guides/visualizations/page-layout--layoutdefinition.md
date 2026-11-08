---
name: "visualizations/page-layout--layoutdefinition"
title: "Page Layout — `LayoutDefinition`"
version: "1.0.0"
---

## Page Layout — `LayoutDefinition`

`Page.ApplyLayout()` accepts either a `TileMode` (uniform tiling — use for small-multiples grids and other pages where every visual carries equal weight; note `TileMode.Evenly` assigns slots in *reverse* `Visuals.AddNew` order) or a `LayoutDefinition` builder (explicit nesting for asymmetric dashboards where the screen order matches the `.Add()` order — pick this when the page has a definite master/detail reading order). See `action.md` — Picking between SideBySide and Stacked for the orientation heuristic — the decision is driven by axis shape, not chart type or aesthetics.

> **A page with no `ApplyLayout` call is not "unordered" — it is reverse-ordered.** Visuals added with `Visuals.AddNew` fill the default stacked layout in reverse call order, so the last visual added appears first on screen (observed on Spotfire 15.1: heat map → bar → table added, rendered table → bar → heat map). This is the same reversal `TileMode.Evenly` exhibits, and it applies whether or not you ever call `ApplyLayout`. A script that adds visuals in narrative order and skips `ApplyLayout` publishes that narrative backwards. The SDK typings do not specify a default slot order for either path, so treat the direction as observed behaviour rather than contract — the conclusion is the same either way: **if the script owns the page, it owns the reading order, and only an explicit `LayoutDefinition` guarantees that screen order matches `.Add()` order.** Lint rule `W032` fires when a script calls `addOrFindPage(...)`, adds two or more visuals, and never calls `ApplyLayout`.

> **Type annotations for conditional visuals — use the full namespace path.** A `LayoutDefinition` that nests one chart conditionally (e.g. a gap-line overlay that only exists when a forecast is loaded) typically forces a `let chart: ChartType | null = null;` declaration *above* the `if` branch so the variable is in scope for the later `layout.Add(chart.Visual!)` call. The destructured short name from `const { LineChart } = Spotfire.Dxp.Application.Visuals;` is a value, not a type — `let gapLine: LineChart | null = null;` fails to compile. Use the full namespace path on the annotation: `let gapLine: Spotfire.Dxp.Application.Visuals.LineChart | null = null;`. See action.md § Destructured class symbols from `Spotfire.Dxp.Application.Visuals` are values, not types for the full rationale.

```typescript
// Quick path — uniform tiling. Use for multi-visual action scripts where all
// visuals deserve equal real estate.
page.ApplyLayout(Spotfire.Dxp.Application.Layout.TileMode.Evenly);

// Explicit path — nested sections.
const { LayoutDefinition } = Spotfire.Dxp.Application.Layout;
const layout = new LayoutDefinition();
layout.BeginStackedSection();                  // vertical stack
  layout.BeginSideBySideSection();             // top row: scatter + bar
    layout.Add(scatter.Visual!);               // .Visual is `Visual | null` (see note)
    layout.Add(bar.Visual!);
  layout.EndSection();
  layout.Add(table.Visual!);                   // bottom row: full-width details
layout.EndSection();
page.ApplyLayout(layout);
```

**Reading-order worked example — summary on top, drill-downs beneath.** The block above demonstrates the nesting syntax; this is the more common analytical shape and makes the ordering point concrete. A three-visual *vertical* stack gives each visual roughly a third of the page height — usually too short for a bar chart or a table to be useful — so pairing the two drill-downs side by side is the default fix, not a refinement:

```typescript
// Summary on top, drill-downs side by side beneath. Screen order matches
// .Add() order, which is why LayoutDefinition is preferred over TileMode
// whenever the page tells a story from top to bottom.
const { LayoutDefinition } = Spotfire.Dxp.Application.Layout;
const layout = new LayoutDefinition();
layout.BeginStackedSection();
  layout.Add(summary.Visual!);            // full-width headline (heat map, KPI, …)
  layout.BeginSideBySideSection();
    layout.Add(breakdown.Visual!);        // e.g. bar chart
    layout.Add(details.Visual!);          // e.g. table plot
  layout.EndSection();
layout.EndSection();
page.ApplyLayout(layout);
```

> **The `!` non-null assertion on `.Visual` is intentional.** The typed visualization wrapper (`BarChart`, `LineChart`, …) declares `Visual` as `Visual | null` in `api.d.ts`, so `strictNullChecks` (on by default in scaffolder-generated `tsconfig.json`) rejects `layout.Add(bar.Visual)` without the assertion. The `null` branch is unreachable on the line immediately after `Visuals.AddNew(...)` — the call populates `.Visual` synchronously — so the assertion is safe rather than a deferred-failure risk. Use a runtime null guard only when you have stored the wrapper across an asynchronous boundary, which the action-script pattern does not do.

Two cases, each with its own imperative — do not read the second as permission to skip the first:

- **Script creates the page** (paired with `addOrFindPage` from `utils/page.ts`): **call `ApplyLayout`.** The script owns the page, so it owns the reading order — and the default is reverse-ordered, so omitting the call is a decision to publish the narrative backwards, not a decision to stay neutral. Enforced by `W032`. Ownership also means **rebuilding**: call `clearPageVisuals(page)` right after `addOrFindPage` so a re-applied card replaces its charts instead of stacking another copy (`addOrFindPage` is idempotent at the page level only). Enforced by `W039`.
- **Script augments a page the user already arranged:** **skip `ApplyLayout`.** The user's prior layout is preserved unless `ApplyLayout` is called explicitly, and overwriting a layout the user built by hand is destructive and cannot be undone by re-running the card.
