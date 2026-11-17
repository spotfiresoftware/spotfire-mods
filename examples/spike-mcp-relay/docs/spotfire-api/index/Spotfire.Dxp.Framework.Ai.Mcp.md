# Spotfire.Dxp.Framework.Ai.Mcp

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/ai/mcp`, e.g. `import { McpEndpoint } from "spotfire/dxp/framework/ai/mcp";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.Ai.Mcp

- **McpEndpoint** (class) [since 2.6]: An endpoint for a single MCP (Model Context Protocol) server configured for the current session, returned by GetMcpEndpoints.
  - import: `spotfire/dxp/framework/ai/mcp`
  - Description [AI], Id [AI], Name [AI], ServerUrl [AI]
  - GetTools() [AI]
- **McpService** (class) [since 2.6]: The MCP (Model Context Protocol) entry point.
  - import: `spotfire/dxp/framework/ai/mcp`
  - GetMcpEndpoints() [AI]
- **McpToolsRetrievalResult** (class) [since 2.6]: The result of a GetTools call.
  - import: `spotfire/dxp/framework/ai/mcp`
  - Status [AI], Tools [AI]
- **McpToolsRetrievalStatus** (class; extends Enum) [since 2.6]: How a GetTools call ended.
  - import: `spotfire/dxp/framework/ai/mcp`
  - static: AuthorizationRequired, Failed, Success
