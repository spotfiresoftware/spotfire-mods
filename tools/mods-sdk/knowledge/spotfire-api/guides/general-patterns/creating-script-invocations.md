---
name: "general-patterns/creating-script-invocations"
title: "Creating Script Invocations"
version: "1.0.0"
---

## Creating Script Invocations

Build the action-script invocation that an insight card hands off to the recommendation phase.

```typescript
const { ActionModScriptArgumentLiteral, ActionModScriptArgumentNode } = Spotfire.Dxp.Application.Mods;

// `utils` is provided as an argument to every insight function.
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

All action-script parameters are required (see [Reading Script Arguments](../action/reading-script-arguments.md)). When the insight agent has no real value to pass, substitute a sentinel default literal: `""` for `String`, `0` for `Real` / `Integer`, `false` for `Boolean`.
