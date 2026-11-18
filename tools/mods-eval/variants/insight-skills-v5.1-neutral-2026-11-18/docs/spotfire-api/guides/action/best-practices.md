---
name: "action/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Always register entry point**: Every action must call `RegisterEntryPoint(functionName)`
- **Parameter access**: Parameters from `mod-manifest.json` are passed directly as function arguments.
- **Error handling**: return `{ error }` (or rethrow) so the failure reaches the caller; a `NotificationService` notification only alongside it ([error-handling-pattern](error-handling-pattern.md))
- **Transaction setting**: Use `wrapInTransaction: false` for save operations
- **Document access**: `document` is provided directly — no need to resolve via services
- **Service access**: Use `application.GetService(ServiceType)` for additional services
- **Logging**: Use `console.log/error` for debugging
