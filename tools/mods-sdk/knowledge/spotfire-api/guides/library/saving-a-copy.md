---
name: "library/saving-a-copy"
title: "Saving a Copy"
version: "1.0.0"
---

## Saving a Copy

**Requires: LibraryWrite capability**

SaveCopy saves a copy without changing the current document's origin.

```typescript
import { getService } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption, LibraryItemMetadataSettings } = Spotfire.Dxp.Framework.Library;
const { DocumentSaveSettings, AnalysisApplication } = Spotfire.Dxp.Application;

const libraryManager = getService(document, LibraryManager);
const app = application /* an action script's AnalysisApplication */;

// Get target folder
const folderResults = Array.from(libraryManager.Search('title:"Archive"', LibraryItemRetrievalOption.IncludePath));

if (folderResults.length > 0) {
    const targetFolder = folderResults[0];
    
    const metadata = new LibraryItemMetadataSettings();
    metadata.Description = "Archived copy";
    
    const saveSettings = new DocumentSaveSettings();
    
    // Save a copy (does not update DocumentOrigin)
    const copiedItem = app.SaveCopy(targetFolder, "Backup Copy", metadata, saveSettings);
    
    console.log(`Copy saved as: ${copiedItem.Title}`);
}
```
