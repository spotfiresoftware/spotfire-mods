---
name: "library/getting-item-by-id"
title: "Getting Item by ID"
version: "1.0.0"
---

## Getting Item by ID

```typescript
import { getService } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

const libraryManager = getService(document, LibraryManager);

// If you have a GUID from a previous search or stored reference
const itemId = System.Guid.Parse("12345678-1234-1234-1234-123456789abc");

const item = OutParam.create(Spotfire.Dxp.Framework.Library.LibraryItem);
if (libraryManager.TryGetItem(itemId, item.out, LibraryItemRetrievalOption.IncludePath)) {
    console.log(`Found item: ${item.value!.Title}`);
    console.log(`Path: ${item.value!.Path}`);
}
```
