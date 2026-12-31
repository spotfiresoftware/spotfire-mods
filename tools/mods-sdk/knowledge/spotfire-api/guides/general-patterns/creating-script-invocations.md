---
name: "general-patterns/creating-script-invocations"
title: "Creating Script Invocations"
version: "1.0.0"
---

## Creating Script Invocations

Build an invocation of one of the mod's action scripts, for an action trigger on a visualization (see [Action triggers on visualizations](../action/action-triggers-on-visualizations.md)).

```typescript
const { ActionModScriptArgumentLiteral, ActionModScriptArgumentNode } = Spotfire.Dxp.Application.Mods;

// `utils` is in every action script's parameters.
// utils.CreateScriptInvocation is type-safe per scriptId: the compiler
// validates that the argument object lists every parameter declared in
// mod-manifest.json for that script with the correct argument class.
//
// DO NOT call `new ActionModScriptInvocation(...)` — the constructor is not
// part of the Action Mods runtime API. DO NOT build a `List<KeyValuePair>` of
// arguments — list the parameters explicitly as named properties so the
// compiler can enforce the shape.
const action = utils.CreateScriptInvocation("my-action", {
    reportId: new ActionModScriptArgumentLiteral("REPORT_123"),
    threshold: new ActionModScriptArgumentLiteral(0.95),
    enabled: new ActionModScriptArgumentLiteral(true),
    dataTable: new ActionModScriptArgumentNode(table),
});
```

All action-script parameters are required (see [Reading Script Arguments](../action/reading-script-arguments.md)). When there is no real value to pass, substitute a default literal the script recognizes: `""` for `String`, `0` for `Real` / `Integer`, `false` for `Boolean`.
