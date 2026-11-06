---
name: "library/getting-item-by-id"
title: "Getting Item by ID"
version: "1.0.0"
---

## Getting Item by ID

```typescript
const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;

const libraryManager = context.ImportContext.GetService(LibraryManager)!;

// If you have a GUID from a previous search or stored reference
const itemId = System.Guid.Parse("12345678-1234-1234-1234-123456789abc");

const { item, found } = libraryManager.TryGetItem(itemId, LibraryItemRetrievalOption.IncludePath);

if (found) {
    console.log(`Found item: ${item.Title}`);
    console.log(`Path: ${item.Path}`);
}
```
