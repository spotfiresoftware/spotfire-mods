# Spotfire.Dxp.Framework.Ai.A2A

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/ai/a2a`, e.g. `import { A2aEndpoint } from "spotfire/dxp/framework/ai/a2a";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.Ai.A2A

- **A2aEndpoint** (class) [since 2.7]: An endpoint for a single A2A (Agent2Agent) agent registered for the current session, returned by GetA2aEndpoints.
  - import: `spotfire/dxp/framework/ai/a2a`
  - Description [AI], Id [AI], Name [AI]
  - GetTool() [AI]
- **A2aService** (class) [since 2.7]: The A2A (Agent2Agent) entry point.
  - import: `spotfire/dxp/framework/ai/a2a`
  - GetA2aEndpoints() [AI]
- **A2aToolRetrievalResult** (class) [since 2.7]: The result of a GetTool call.
  - import: `spotfire/dxp/framework/ai/a2a`
  - Status [AI], Tool [AI]
- **A2aToolRetrievalStatus** (class; extends Enum) [since 2.7]: How a GetTool call ended.
  - import: `spotfire/dxp/framework/ai/a2a`
  - static: AuthorizationRequired, Failed, Success
