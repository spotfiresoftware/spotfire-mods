---
name: "dataflow/using-library-items-as-data-sources"
title: "Using Library Items as Data Sources"
version: "1.0.0"
---

## Using Library Items as Data Sources

Use SBDF data files or information links from the library as data sources.

```typescript
import { getImportContext } from "../../utils/services";

const { SbdfLibraryDataSource, InformationLinkDataSource } = Spotfire.Dxp.Data.Import;
const { LibraryItemType } = Spotfire.Dxp.Framework.Library;

const item: Spotfire.Dxp.Framework.Library.LibraryItem = /* get library item */ null as any;
let result = `Library Item: ${item.Title}\n`;
let dataSource = null;

if (item.ItemType === LibraryItemType.SbdfDataFile) {
    dataSource = new SbdfLibraryDataSource(item);
} else if (item.ItemType === LibraryItemType.InformationLink) {
    dataSource = new InformationLinkDataSource(item);
}

if (dataSource != null) {
    result += `  - Columns:\n`;
    for (const column of getDataSourceColumns(dataSource, getImportContext(document))) {
        result += `    - ${column.Name} (${column.DataType.Name})\n`;
    }
}
```
