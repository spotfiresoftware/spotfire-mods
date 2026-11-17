# Spotfire.Dxp.Application.Insights

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/insights`, e.g. `import { ActionModInsight } from "spotfire/dxp/application/insights";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Insights

- **ActionModInsight** (class; extends AgentInsight) [since 2.5]: Represents an insight produced by an agent in an action mod.
  - import: `spotfire/dxp/application/insights`
- **AgentInsight** (class; extends InsightBase) [since 2.5]: Base class for insights produced by AI-powered insight agents.
  - import: `spotfire/dxp/application/insights`
- **DocumentInsightAgentContext** (class) [since 2.6]: Provides the execution context for a DocumentInsightAgent.
  - import: `spotfire/dxp/application/insights`
  - A2aService [AI], AiService [AI], Document, ImportContext, McpService [AI], UserInteraction
  - ReportResult()
- **InsightBase** (class) [since 2.5]: Common interface for all insight results, whether produced by classic insight modules or by AI-powered insight agents.
  - import: `spotfire/dxp/application/insights`
  - Id
- **InsightImage** (class) [since 2.5]: Contains settings for the image or icon to show for an insight.
  - import: `spotfire/dxp/application/insights`
  - static: ActionIcon(), Binary(), CustomIcon(), InsightIcon(), LivePreview(), None()
- **InsightImageType** (class; extends Enum) [since 2.5]: Defines the types of images that can be shown for an insight.
  - import: `spotfire/dxp/application/insights`
  - static: ActionIcon, Binary, CustomIcon, InsightIcon, LivePreview, None
- **MarkingInsightAgentContext** (class) [since 2.5]: Provides the execution context for a MarkingInsightAgent.
  - import: `spotfire/dxp/application/insights`
  - A2aService [AI], AiService [AI], AnalyzedColumn, Document, ImportContext, McpService [AI], UserInteraction, Visual
  - ReportResult()
- **TextInsight** (class; extends AgentInsight) [since 2.6]: Represents an informational finding that presents text only and has no action to apply.
  - import: `spotfire/dxp/application/insights`
- **UserInteraction** (class) [since 2.5]: Provides methods for an insight agent to interact with the user, including reporting progress and prompting for input.
  - import: `spotfire/dxp/application/insights`
  - GetTools() [AI], PromptUser(), ReportProgress()
- **UserQuestionOption** (class) [since 2.5]: Option to present to the user when prompting via UserInteraction.
  - import: `spotfire/dxp/application/insights`
  - Text, Value
- **VisualInsightAgentContext** (class) [since 2.5]: Provides the execution context for a VisualInsightAgent.
  - import: `spotfire/dxp/application/insights`
  - A2aService [AI], AiService [AI], Document, ImportContext, McpService [AI], UserInteraction, Visual
  - ReportResult()
