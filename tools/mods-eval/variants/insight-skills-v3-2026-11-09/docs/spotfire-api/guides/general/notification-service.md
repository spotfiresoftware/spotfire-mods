---
name: "general/notification-service"
title: "Notification Service"
version: "1.0.0"
---

## Notification Service

Use `NotificationService` to show messages to the user in action scripts.

⚠️ **Namespace:** `Spotfire.Dxp.Framework.ApplicationModel` (NOT `Spotfire.Dxp.Framework`)

```typescript
const { NotificationService } = Spotfire.Dxp.Framework.ApplicationModel;

const notifSvc = document.Context.GetService(NotificationService);

// Success message
notifSvc?.AddInformationNotification("Script Name", "Operation completed successfully.", "");

// Error message
notifSvc?.AddErrorNotification("Script Name", "Something went wrong.", "Details here.");
```
