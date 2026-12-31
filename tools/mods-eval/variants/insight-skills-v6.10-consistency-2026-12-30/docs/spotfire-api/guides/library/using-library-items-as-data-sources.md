---
name: "library/using-library-items-as-data-sources"
title: "Using Library Items as Data Sources"
version: "1.0.0"
---

## Using Library Items as Data Sources

Load SBDF files or information links from the library as data sources for data flows.

```typescript
import { getImportContext, getService } from "../../utils/services";

const { SbdfLibraryDataSource, InformationLinkDataSource } = Spotfire.Dxp.Data.Import;
const { LibraryItemType, LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;
const { DataFlowBuilder, DataSourcePromptMode } = Spotfire.Dxp.Data;

const libraryManager = getService(document, LibraryManager);

// Search for a specific data file
const results = Array.from(libraryManager.Search('title:"Customer Data"', LibraryItemRetrievalOption.IncludePath));

if (results.length > 0) {
    const item = results[0];
    let dataSource = null;
    
    // Create appropriate data source based on item type
    if (item.ItemType === LibraryItemType.SbdfDataFile) {
        dataSource = new SbdfLibraryDataSource(item);
    } else if (item.ItemType === LibraryItemType.InformationLink) {
        dataSource = new InformationLinkDataSource(item);
    }
    
    if (dataSource != null) {
        // Use the data source in a data flow
        const dfb = new DataFlowBuilder(dataSource, getImportContext(document));
        // Add transformations...
        const reader = dfb.Execute(DataSourcePromptMode.None);
        // Process data...
    }
}
```
