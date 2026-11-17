# Spotfire.Dxp.Framework.ApplicationModel

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/applicationmodel`, e.g. `import { ConnectivityService } from "spotfire/dxp/framework/applicationmodel";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.ApplicationModel

- **ConnectivityService** (class): Provides information about the Spotfire Server, such as its URL, whether or not it is currently available, etc.
  - import: `spotfire/dxp/framework/applicationmodel`
  - IsOnline, ServerPublicUri
- **DocumentOperation** (class; extends DocumentNode; implements ITransactions): Represents an operation on a document.
  - import: `spotfire/dxp/framework/applicationmodel`
  - IsBroken
  - Execute()
- **NotificationService** (class): This service contains a list of notifications that contains information that the user might want to know.
  - import: `spotfire/dxp/framework/applicationmodel`
  - AddErrorNotification(), AddErrorNotificationWithActions(), AddInformationNotification(), AddInformationNotificationWithActions(), AddWarningNotification(), AddWarningNotificationWithActions()
- **ParameterManager** (class): The ParameterManager manages the parameters associated with a document.
  - import: `spotfire/dxp/framework/applicationmodel`
  - TryGetParameterValue()
