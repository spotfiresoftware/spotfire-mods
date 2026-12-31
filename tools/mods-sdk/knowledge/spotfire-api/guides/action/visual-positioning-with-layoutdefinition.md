---
name: "action/visual-positioning-with-layoutdefinition"
title: "Visual Positioning with LayoutDefinition"
version: "1.0.0"
---

## Visual Positioning with LayoutDefinition

Use `Page.ApplyLayout()` with a `LayoutDefinition` builder **whenever the page has a definite reading order** (master/detail, or any asymmetric arrangement where the `.Add()` order needs to match the screen order). For symmetric pages where every visual carries equal weight, `ApplyLayout(TileMode.Evenly)` is shorter (see previous section).

> **Pass `.Visual!` (with the `!` non-null assertion), not `.Visual`.** The typed visualization wrapper (`BarChart`, `ScatterPlot`, `TablePlot`, …) declares `Visual` as `Visual | null` in `api.d.ts`, so `strictNullChecks` (on by default in scaffolder-generated `tsconfig.json`) rejects `layout.Add(bar.Visual)` with `Argument of type 'Visual | null' is not assignable to parameter of type 'Visual'`. The `null` branch is unreachable on the line immediately after `Visuals.AddNew(...)` — the call populates `.Visual` synchronously — so the assertion is safe rather than a deferred-failure risk. Use a runtime null guard only when you have stored the wrapper across an asynchronous boundary, which the action-script pattern does not do. Do **not** reach for `as any` — that suppresses the unrelated brand-field check elsewhere on the wrapper and defeats the type system.

```typescript
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
const { BarChart, ScatterPlot, TablePlot } = Spotfire.Dxp.Application.Visuals;
const { LayoutDefinition } = Spotfire.Dxp.Application.Layout;

const page = addOrFindPage(document, "Dashboard");  // the mod's own page (utils/page.ts)
clearPageVisuals(page);

// Configure each one as the spotfire-pages-and-charts skill says:
// title, table, marking, then AutoConfigure() and axes.
const bar = page.Visuals.AddNew(BarChart);
const scatter = page.Visuals.AddNew(ScatterPlot);
const table = page.Visuals.AddNew(TablePlot);

// Build layout: top row side-by-side, bottom row full-width
const layout = new LayoutDefinition();
layout.BeginStackedSection();              // vertical stack
  layout.BeginSideBySideSection();         // horizontal row
    layout.Add(bar.Visual!);               // .Visual is `Visual | null` — assert non-null
    layout.Add(scatter.Visual!);
  layout.EndSection();
  layout.Add(table.Visual!);
layout.EndSection();

page.ApplyLayout(layout);
```

### Layout Patterns

| Layout | Pattern |
|--------|---------|
| Side by side | `BeginSideBySideSection` → `Add(v.Visual!)` → `EndSection` |
| Stacked (top/bottom) | `BeginStackedSection` → `Add(v.Visual!)` → `EndSection` |
| Grid (2×2) | Stacked of two SideBySide sections |
| Nested | Sections can nest arbitrarily |

> **Picking between `BeginSideBySideSection` and `BeginStackedSection` is an axis-shape decision, not an aesthetic one.** The orientation must give each visual's *primary* axis the page real estate it needs to read.
>
> | Orientation | Pick when |
> |---|---|
> | `BeginSideBySideSection` (horizontal row) | Both visuals have short or reflowable axes — short measure axes, a small categorical axis (≲ 15 values), a map (no preferred aspect ratio). Half page width is enough to read either visual without losing the encoding. |
> | `BeginStackedSection` (vertical stack) | At least one visual has a wide-range axis — a long time-bin chronology (`<BinByDateTime([t], "Year.Month", n)>` over more than ~12 cells, a multi-year `<Month([t])>` axis, a continuous date range over more than ~12 months), a long ordinal category axis, a wide cross-table — that needs full page width. Stacking gives each visual the full width for its long axis. The downside is vertical scrolling on small monitors, which is the lesser failure: a wide axis at half width is unreadable; a stacked layout at half height is merely cropped. |
>
> Aspect ratio lives on the *axis*, not on the chart type — a side-by-side pair of bar charts is usually fine, a side-by-side pair where one chart bins time by month over years is not. When in doubt, stack: full-width then scroll is a recoverable affordance; a crushed time axis silently destroys the read the visual encodes.

### Adding visuals
Pass the visualization's `.Visual!` property to `Add()` (the trailing `!` is required — see the non-null-assertion callout above). Do not pass a proportion — sizing is distributed evenly within the parent section.
