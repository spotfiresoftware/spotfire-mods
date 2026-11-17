# Spotfire.Dxp.Framework.Ai

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/ai`, e.g. `import { ActionAiTool } from "spotfire/dxp/framework/ai";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.Ai

- **ActionAiTool** (class; extends AiTool) [since 2.5]: Represents an AI tool that can be passed to chat completion to allow the model to invoke callbacks with structured arguments.
  - import: `spotfire/dxp/framework/ai`
- **AiChatHistory** (class) [since 2.5]: Represents the chat history for an AI conversation.
  - import: `spotfire/dxp/framework/ai`
  - AddAssistantMessage() [AI], AddSystemMessage() [AI], AddToolMessage() [AI], AddUserMessage() [AI]
- **AiModel** (class) [since 2.5]: Provides access to AI model chat completion capabilities.
  - import: `spotfire/dxp/framework/ai`
  - ChatCompletion() [AI]
- **AiModelException** (class; extends Exception) [since 2.5]: Exception thrown when an AI model request fails.
  - import: `spotfire/dxp/framework/ai`
  - HttpStatusCode [AI], IsRetryable [AI], ModelName [AI], ProviderErrorMessage [AI]
- **AiModelTag** (class) [since 2.6]: Well-known tags that an administrator can assign to an AI model.
  - import: `spotfire/dxp/framework/ai`
  - static: Coding, Fast, LongContext, Multilingual, Streaming, Thinking, Vision
- **AiService** (class) [since 2.5]: Provides access to AI model services for chat completion.
  - import: `spotfire/dxp/framework/ai`
  - HasModels [AI]
  - GetDefaultModel() [AI], GetModel() [AI]
- **AiTool** (class) [since 2.5]: A tool which can be invoked by an LLM with structured input parameters.
  - import: `spotfire/dxp/framework/ai`
  - Name [AI]
- **CompletionSettings** (class) [since 2.5]: Settings for controlling AI model chat completion behavior, such as structured output format.
  - import: `spotfire/dxp/framework/ai`
  - StructuredOutputFormat [AI], StructuredOutputFormat

## Spotfire.Dxp.Framework.Ai.ActionAiTool

- **ToolCallback** (class) [since 2.5]: Tool callback to be invoked by the AI model.
