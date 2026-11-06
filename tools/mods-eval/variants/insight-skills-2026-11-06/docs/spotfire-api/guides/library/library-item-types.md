---
name: "library/library-item-types"
title: "Library Item Types"
version: "1.0.0"
---

## Library Item Types

```typescript
const { LibraryItemType } = Spotfire.Dxp.Framework.Library;

function getLibraryItemTypeString(itemType: Spotfire.Dxp.Framework.Library.LibraryItemType): string {
    switch (itemType) {
        case LibraryItemType.SbdfDataFile:
            return "SBDF Data File";
        case LibraryItemType.DataConnection:
            return "Data Connection";
        case LibraryItemType.InformationLink:
            return "Information Link";
        case LibraryItemType.AnalysisFile:
            return "Analysis File (DXP)";
        case LibraryItemType.Folder:
            return "Folder";
        default:
            return "Other";
    }
}
```
