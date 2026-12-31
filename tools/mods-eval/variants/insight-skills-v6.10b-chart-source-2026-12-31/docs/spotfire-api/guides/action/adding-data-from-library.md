---
name: "action/adding-data-from-library"
title: "Adding Data from Library"
version: "2.0.0"
---

## Adding Data from Library

Import data from a library item (an SBDF file or an information link) into the document. The library item is something
the user names, so a malformed id, a missing item or an item of another type is returned as `{ error }`.

**Requires: LibraryRead capability**

```typescript
import { addOrReplaceTable } from "../../utils/tables";

const { LibraryManager, LibraryItem, LibraryItemType } = Spotfire.Dxp.Framework.Library;
const { SbdfLibraryDataSource, InformationLinkDataSource } = Spotfire.Dxp.Data.Import;

function add_library_data({ document, application, libraryItemId, tableName }: Add_library_dataParameters) {
    const manager = application.GetService(LibraryManager);
    if (manager == null) throw new Error("LibraryManager is not available.");

    const id = OutParam.create(System.Guid);
    if (!System.Guid.TryParse(libraryItemId, id.out)) {
        return { error: `'${libraryItemId}' is not a library item id (a GUID).` };
    }
    const item = OutParam.create(LibraryItem);
    if (!manager.TryGetItem(id.value!, item.out)) {
        return { error: `There is no library item with the id '${libraryItemId}'.` };
    }

    const found = item.value!;
    let source: Spotfire.Dxp.Data.DataSource;
    if (found.ItemType === LibraryItemType.SbdfDataFile) {
        source = new SbdfLibraryDataSource(found);
    } else if (found.ItemType === LibraryItemType.InformationLink) {
        source = new InformationLinkDataSource(found.Id);
    } else {
        return { error: `'${found.Title}' is not an SBDF file or an information link.` };
    }

    // A fixed name: a rerun replaces the table's data, so charts on it stay bound.
    const table = addOrReplaceTable(document, tableName, source);
    console.log(`[add_library_data] Table '${table.Name}' has ${table.RowCount} rows.`);
    return { tableName: table.Name, rowCount: table.RowCount };
}

RegisterEntryPoint(add_library_data);
```

To refresh a table that already exists from the same item, `addOrReplaceTable` calls `table.ReplaceData(source)`.
