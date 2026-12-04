---
name: "insight-agents/dynamic-resolution/complete-dynamic-resolution-pattern"
title: "Complete Dynamic Resolution Pattern"
version: "1.0.0"
---

> **Only for an insight agent script, built when the user asks for one.** Skills, read-only scripts and action scripts take the tables and columns as parameters instead; see [roles, not names](../../../../design-patterns/roles-not-names.md).

## Complete Dynamic Resolution Pattern

Combines [reading the visualization's configuration](../../visualizations/reading-a-visualizations-configuration.md) (`extractVisualConfig`) and [enumerating the tables and columns](enumerating-available-tables-and-columns.md) (`getDocumentTableSchemas`) into a reusable resolution flow for insight agents.

```typescript
function resolveDynamicContext(
    context: Spotfire.Dxp.Application.Insights.VisualInsightAgentContext,
    requiredFeatures: SemanticFeature[],
): { assignments: Record<string, { tableName: string; columnName: string }>; confidence: number } {
    // 1. Extract visualization configuration
    const visualConfig = extractVisualConfig(context.Visual);

    // 2. Enumerate available tables and columns
    const tableSchemas = getDocumentTableSchemas(context.Document);

    // 3. Use LLM to resolve semantic features to actual columns
    const aiModel = context.AiService?.GetDefaultModel();
    if (aiModel == null) {
        throw new Error("AI service not available for dynamic column resolution.");
    }

    context.UserInteraction.ReportProgress("Resolving data context...");
    const resolution = resolveColumnsWithLLM(aiModel, requiredFeatures, tableSchemas, visualConfig);

    if (resolution.confidence < 0.7) {
        throw new Error(
            `Low confidence (${resolution.confidence}) resolving columns. ` +
            `Reasoning: ${resolution.reasoning}. ` +
            `Please verify data table has the required features.`
        );
    }

    return {
        assignments: resolution.assignments,
        confidence: resolution.confidence,
    };
}
```
