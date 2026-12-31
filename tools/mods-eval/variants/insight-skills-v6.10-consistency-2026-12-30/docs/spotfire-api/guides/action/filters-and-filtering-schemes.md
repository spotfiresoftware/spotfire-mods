---
name: "action/filters-and-filtering-schemes"
title: "Filters and Filtering Schemes"
version: "1.0.0-mods-eval"
---

## Filters and Filtering Schemes

> **Design-level pattern:** see [`filtering-scheme-scenarios.md`](../../../design-patterns/filtering-scheme-scenarios.md) for when a mod introduces additional filtering schemes.

Every DataTable auto-generates a filter widget per column at load time. Mods rarely need to *add* a filter. The common work is (1) creating additional **filtering selections** (each shown as a filtering scheme) so different visualizations can hold different filter states over the same data, and (2) choosing per visualization which filtering it follows.

### What a visualization follows

Two members of `VisualizationData` decide which rows a visualization shows:

- **`Data.UseActiveFiltering`** (default `true`): the visualization follows the filtering scheme of its page's filter panel. Set it to `false` and the filter panel no longer filters it; only the selections in `Data.Filterings` do. This is how a visualization "always shows every row" without touching the user's filters.
- **`Data.Filterings`** (`VisualizationFilteringCollection`): extra selections that limit the data, markings or filtering selections (`DataSelection`). A row must pass every one. `Add` only adds a selection that is not already there; there is no `Clear`, use `RemoveAt` or `ReplaceAll`.

```typescript
// Ignore the filter panel and any other filtering: this chart always shows all rows.
allRows.Data.UseActiveFiltering = false;
while (allRows.Data.Filterings.Count > 0) {
    allRows.Data.Filterings.RemoveAt(0);
}
```

Never reset or change the user's filters to make one visualization show everything.

### Idempotent filtering selection creation

Filtering selections live in `document.Data.Filterings` (`DataFilteringSelectionCollection`). `Add(name)` fails when the name is taken by any filtering or marking selection, so look it up first:

```typescript
import { DataFilteringSelection } from "spotfire/dxp/data";

function ensureFilteringSelection(document: Spotfire.Dxp.Application.Document, name: string): DataFilteringSelection {
    const existing = OutParam.create(DataFilteringSelection);
    if (document.Data.Filterings.TryGetValue(name, existing.out)) {
        return existing.value;
    }
    return document.Data.Filterings.Add(name);
}
```

### Limit a visualization by a specific filtering selection

```typescript
const whatIf = ensureFilteringSelection(document, "What-if");

// Follow only the What-if filtering, not the page's filter panel.
chart.Data.UseActiveFiltering = false;
chart.Data.Filterings.Add(whatIf);
```

`document.FilteringSchemes` lists the filtering schemes; each `FilteringScheme` has a `FilteringSelectionReference` (its `DataFilteringSelection`) and a `DefaultFilterCollection` of filters. A page's filter panel shows one scheme at a time: `page.FilterPanel.FilteringSchemeReference`.

### Filter types

Changing a filter's type (e.g. to a check box filter) is rarely right: it overrides the user's choice. It is not covered here; look up `FilterTypeIdentifiers` in `node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/index/` if it is asked for.
