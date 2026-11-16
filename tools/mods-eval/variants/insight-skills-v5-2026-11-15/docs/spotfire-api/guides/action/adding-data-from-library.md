---
name: "action/adding-data-from-library"
title: "Adding Data from Library"
version: "1.0.0"
---

## Adding Data from Library

Import data from a library item into the document. The `addLibraryDataAsTable` helper from `utils/library.ts` wraps the GUID parse, `TryGetItem`, and `SbdfLibraryDataSource` / `InformationLinkDataSource` branching.

**Requires: LibraryRead capability**

```typescript
import { addLibraryDataAsTable } from "../../utils/library";

function add_library_data({ document, application, resources, libraryItemId }: Add_library_dataParameters) {
    try {
        const table = addLibraryDataAsTable(document, application, libraryItemId);
        console.log(`[add_library_data] Added table: ${table.Name}`);
    } catch (error) {
        console.log(`[add_library_data] Aborted: ${error instanceof Error ? error.message : String(error)}`);
    }
}

RegisterEntryPoint(add_library_data);
```

Pass a 4th `tableName` argument to override the default (the library item's title). The helper throws on malformed GUID, missing item, or an unsupported item type — surface the error via `notifyError` (see `utils/notifications.ts`) when the user should be told.
