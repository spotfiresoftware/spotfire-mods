---
name: "action/accessing-document-services"
title: "Accessing Document Services"
version: "1.0.0"
---

## Accessing Document Services

Get services to interact with the document in the recommendation phase.

```typescript
const { DataManager } = Spotfire.Dxp.Data;
const { LibraryManager } = Spotfire.Dxp.Framework.Library;
const { NotificationService } = Spotfire.Dxp.Framework.ApplicationModel;

function my_action({ document, application, resources }: My_actionParameters) {
    // `document` and `application` are provided directly — no need to resolve them
    const dataManager = document.Data;

    // Get services via application.GetService()
    const libraryManager = application.GetService(LibraryManager);
    const notifSvc = application.GetService(NotificationService);

    console.log(`Document has ${dataManager.Tables.Count} tables`);
}

RegisterEntryPoint(my_action);
```
