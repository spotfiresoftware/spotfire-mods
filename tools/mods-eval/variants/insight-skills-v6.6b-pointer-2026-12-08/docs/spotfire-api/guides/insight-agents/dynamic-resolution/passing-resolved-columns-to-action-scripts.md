---
name: "insight-agents/dynamic-resolution/passing-resolved-columns-to-action-scripts"
title: "Passing Resolved Columns to Action Scripts"
version: "1.0.0"
---

> **Only for an insight agent script, built when the user asks for one.** Skills, read-only scripts and action scripts take the tables and columns as parameters instead; see [roles, not names](../../../../design-patterns/roles-not-names.md).

## Passing Resolved Columns to Action Scripts

When creating script invocations from the insight agent, pass the dynamically resolved column names as parameters so the action script does not need to re-resolve them. The action script takes them like any other column parameter; see [roles, not names](../../../../design-patterns/roles-not-names.md). Pass per-visualization `vizTitle` / `vizDescription` strings the same way — one pair per chart the script will create. These are distinct from the insight card's own `title` / `description`.

```typescript
// In the insight agent, after resolution + LLM interpretation of the metric:
const invocation = utils.CreateScriptInvocation("build_production_chart", {
    dataTable: new ActionModScriptArgumentNode(mainTable),
    timeColumn: new ActionModScriptArgumentLiteral(assignments.timeColumn.columnName),
    valueColumn: new ActionModScriptArgumentLiteral(assignments.productionRate.columnName),
    groupColumn: new ActionModScriptArgumentLiteral(assignments.wellIdentifier.columnName),
    // Per-visualization annotation (NOT the insight card text).
    vizTitle: new ActionModScriptArgumentLiteral(productionVizTitle),
    vizDescription: new ActionModScriptArgumentLiteral(productionVizDescription),
});
```
