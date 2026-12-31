---
name: "action/page-layout--tilemode-for-symmetric-pages-layoutdefinition-when-reading-order-matters"
title: "Page Layout — `TileMode` for symmetric pages, `LayoutDefinition` when reading order matters"
version: "1.0.0"
---

## Page Layout — `TileMode` for symmetric pages, `LayoutDefinition` when reading order matters

**`TileMode.Evenly` is the right choice when every visual on the page carries equal weight** (e.g., a small-multiples grid, a symmetric KPI strip). When the page has a definite reading order (a master visual that should sit at top-left, with details flowing right/down from it), reach for `LayoutDefinition` instead. The cost of the explicit builder is four extra lines; the cost of accepting `TileMode.Evenly`'s slot order in a master/detail page is silently inverting your script's intent.

```typescript
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
const { TileMode } = Spotfire.Dxp.Application.Layout;

const page = addOrFindPage(document, "Overview");   // the mod's own page (utils/page.ts)
clearPageVisuals(page);
page.Visuals.AddNew(LineChart);    // configure each one as the spotfire-pages-and-charts skill says:
page.Visuals.AddNew(ScatterPlot);  // title, table, marking, then AutoConfigure() and axes
page.Visuals.AddNew(TablePlot);

page.ApplyLayout(TileMode.Evenly); // small-multiples / symmetric pages only
```

> **`TileMode.Evenly` fills slots in reverse `Visuals.AddNew` order.** The visual added *last* lands in the top-left slot — the reader's primary reading position. The visual added *first* lands last. This is correct for a small-multiples grid (where the order is irrelevant) but inverts the intent of any script that builds master visuals first and detail visuals second. If reading order matters, either reverse the `AddNew` order to compensate (works but is counter-intuitive — the code that adds the master last reads as "least important"), or use a `LayoutDefinition` builder (see next section) where the `.Add()` order is the screen order.

Other `TileMode` values, for reference: `Horizontally` (each visual gets full-width rows), `Vertically` (each gets full-height columns), `Maximize` (active visual large, others minimal). Reach for `LayoutDefinition` (see next section) only when these built-in modes are not enough.
