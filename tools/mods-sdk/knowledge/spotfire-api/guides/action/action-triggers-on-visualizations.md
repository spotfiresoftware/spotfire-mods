---
name: "action/action-triggers-on-visualizations"
title: "Action Triggers on Visualizations"
version: "2.0.0"
---

## Action Triggers on Visualizations

An **action trigger** puts a button or a menu entry on a visualization that runs one of the mod's action scripts.
`visualization.ActionTriggers.Add(accessPoint, invocation)` takes where it shows and what it runs.
`ActionTriggers` is on the `Visual`, which a `Visualization` parameter gives; for a chart the script adds, use
`page.Visuals.AddNew(BarChart).Visual!`.

- **`ActionTriggerAccessPointDisplay.ContextMenuItem`** — an entry in the visualization's right-click menu.
- **`ActionTriggerAccessPointDisplay.FloatingButton`** — a button floating on the visualization.
- **`ActionTriggerAccessPointDisplay.TitleBarButton`** — a button in the visualization's title bar.

The invocation comes from `utils.CreateScriptInvocation(scriptId, arguments)`: `utils` is in every action script's
parameters, and the compiler checks the arguments against the script's parameters in `mod-manifest.json`. Do not
`new ActionModScriptInvocation(...)`: it has no constructor. The arguments are bound when the trigger is added, not
when the user uses it.

```typescript
const { ActionTriggerAccessPointDisplay } = Spotfire.Dxp.Application.Actions;
const { ActionModScriptArgumentLiteral } = Spotfire.Dxp.Application.Mods;

function add_review_triggers({ visualization, utils }: Add_review_triggersParameters) {
    // One script can back several triggers, each with its own access point and arguments.
    const setReviewState = (value: string) =>
        utils.CreateScriptInvocation("set-document-property", {
            propertyName: new ActionModScriptArgumentLiteral("ReviewState"),
            type: new ActionModScriptArgumentLiteral("String"),
            value: new ActionModScriptArgumentLiteral(value),
        });

    const triggers = visualization.ActionTriggers;
    triggers.Add(ActionTriggerAccessPointDisplay.ContextMenuItem, setReviewState("Reviewed"));
    triggers.Add(ActionTriggerAccessPointDisplay.FloatingButton, setReviewState("Rejected"));
}

RegisterEntryPoint(add_review_triggers);
```

### Argument kinds

- **`ActionModScriptArgumentLiteral`** — a fixed value: number, string, boolean or date.
- **`ActionModScriptArgumentNode`** — a document node: a data table, a visualization, a page.
- **`ActionModScriptArgumentExpression(table, expression)`** — an expression on a table.
- **`ActionModScriptArgumentDataView(table, expression, selections)`** — rows of a table, limited by markings or
  filterings; use it when the script works on the rows the user marked.

### Running it again

`ActionTriggers.Add` always adds, so a rerun of the setup script would add a second copy of each trigger. Remove the
mod's own triggers of that script first: each trigger's `ActionModScript` (null for other kinds of trigger) gives its
`ScriptId`.

```typescript
function removeTriggersOf(visualization: Spotfire.Dxp.Application.Visual, scriptId: string): void {
    const doomed = Array.from(visualization.ActionTriggers).filter(
        (t) => t.ActionModScript != null && t.ActionModScript.ScriptId === scriptId,
    );
    // Collected first: removing while enumerating the live collection is unsafe.
    for (const trigger of doomed) visualization.ActionTriggers.Remove(trigger);
}
```

`ScriptId` is the script's id in `mod-manifest.json`, and the trigger's `DisplayName` is the script's `name` there
(checked in Spotfire 15.3).
