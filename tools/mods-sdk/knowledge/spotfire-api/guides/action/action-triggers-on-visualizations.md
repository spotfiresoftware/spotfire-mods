---
name: "action/action-triggers-on-visualizations"
title: "Action Triggers on Visualizations"
version: "1.0.0"
---

## Action Triggers on Visualizations

> **Design-level pattern:** see `brs-to-tdd/patterns/ai-tool-augmented-agent.md` for tool-driven agents; general action-mod-script triggers are documented at the `action-mods` product-feature.

An **action trigger** binds a visualisation event (click on a visual item, right-click menu entry, marking change) to an Action Mod script invocation, an IronPython script, or a bookmark apply. Modern mods wire click / right-click triggers to their own scripts so users can act on data from any chart.

### Wire a right-click menu entry to a script

The most common pattern: add a named context-menu entry that invokes an Action Mod script with typed arguments pulled from the row the user right-clicked.

```typescript
import { ActionModScriptArgumentLiteral } from "Spotfire.Dxp.Application.Mods";

const visualization = /* the source visualisation */;

// utils.CreateScriptInvocation is provided by the runtime; do NOT `new`
// ActionModScriptInvocation directly (the constructor does not exist).
const invocation = utils.CreateScriptInvocation("open-entity-detail", {
    entityId: new ActionModScriptArgumentLiteral(/* placeholder — resolved at click time */ ""),
});

visualization.ActionTriggers.Add({
    Trigger: "RightClick",           // or "Click", "MarkingChange"
    Label: "Open detail view",       // menu-item text
    Invocation: invocation,
    // Optional: only show for markers matching a filter on the underlying data.
});
```

### Trigger-type choice

- **Click** — fires on single-click of a visual item (marker, bar, wedge). Best for lightweight actions (open a detail view, drill into rows).
- **RightClick** — appears in the visualisation's right-click menu with a named label. Best for actions that need discoverability without hijacking the primary click gesture.
- **MarkingChange** — fires whenever the marking updates. Best for reactive workflows (recompute a supporting table, refresh a preview).

### Argument-shape choice

- **`ActionModScriptArgumentLiteral`** — scalar (number / string / boolean / datetime); use when the value is fixed at trigger-registration time.
- **`ActionModScriptArgumentExpression`** — evaluated against the row the user acted on; use when the value comes from a column of the clicked row.
- **`ActionModScriptArgumentDataView`** — the whole DataView (rows + columns + marking + filtering state) passed to the script; use when the script needs the full context (e.g., all marked rows, not just the clicked one).
- **`ActionModScriptArgumentNode`** — reference to a document node (visualisation, page, marking) resolved by identity; use for cross-visualisation coordination.

### Idempotency for setup scripts

Triggers should be added only once — re-running the recommendation must not stack duplicate menu entries. Probe the `ActionTriggers` collection first (by Label) before Add.

```typescript
function ensureActionTrigger(viz, label: string, factory: () => any) {
    for (const t of viz.ActionTriggers) {
        if (t.Label === label) return t;  // already registered
    }
    return viz.ActionTriggers.Add(factory());
}
```
