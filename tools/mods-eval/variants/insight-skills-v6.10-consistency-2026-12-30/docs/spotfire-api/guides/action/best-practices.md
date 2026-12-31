---
name: "action/best-practices"
title: "Best Practices"
version: "1.0.0"
---

## Best Practices

- **Always register entry point**: Every action must call `RegisterEntryPoint(functionName)`
- **Parameter access**: Parameters from `mod-manifest.json` are passed directly as function arguments.
- **Error handling**: Return `{ error }` for what the caller can fix, checked before the first change; don't catch errors to show a notification (see [error handling](error-handling-pattern.md))
- **Transaction setting**: Use `wrapInTransaction: false` for save operations
- **Document access**: `document` is provided directly — no need to resolve via services
- **Service access**: Use `application.GetService(ServiceType)` for additional services
- **Logging**: Use `console.log` for debugging (there is no `console.error`); `run_verification` returns the output
