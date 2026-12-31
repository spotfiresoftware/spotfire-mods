---
name: "library/creating-library-folders"
title: "Creating Library Folders"
version: "1.0.0"
---

## Creating Library Folders

**Requires: LibraryWrite capability**

```typescript
import { getService } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption, LibraryItemMetadataSettings } = Spotfire.Dxp.Framework.Library;

const libraryManager = getService(document, LibraryManager);

// Get parent folder
const parentResults = Array.from(libraryManager.Search('title:"Projects"', LibraryItemRetrievalOption.IncludePath));

if (parentResults.length > 0) {
    const parentFolder = parentResults[0];
    
    const metadata = new LibraryItemMetadataSettings();
    metadata.Description = "Auto-created folder for project outputs";
    
    const newFolder = libraryManager.CreateFolder(parentFolder, "ProjectOutputs", metadata);
    
    console.log(`Created folder: ${newFolder.Title} at ${newFolder.Path}`);
}
```
