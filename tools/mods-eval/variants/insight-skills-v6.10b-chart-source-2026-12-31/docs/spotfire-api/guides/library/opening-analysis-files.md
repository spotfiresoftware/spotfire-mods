---
name: "library/opening-analysis-files"
title: "Opening Analysis Files"
version: "1.0.0"
---

## Opening Analysis Files

**Requires: LibraryRead capability**

```typescript
import { getService } from "../../utils/services";

const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;
const { DocumentOpenSettings, AnalysisApplication } = Spotfire.Dxp.Application;

const libraryManager = getService(document, LibraryManager);
const app = application /* an action script's AnalysisApplication */;

// Search for the analysis file
const results = Array.from(libraryManager.Search('title:"Quarterly Report" AND type::dxp', LibraryItemRetrievalOption.IncludePath));

if (results.length > 0) {
    const analysisItem = results[0];
    
    // Create open settings
    const openSettings = new DocumentOpenSettings();
    
    // Open the analysis
    app.Open(analysisItem, openSettings);
    
    console.log(`Opened: ${analysisItem.Title}`);
}
```
