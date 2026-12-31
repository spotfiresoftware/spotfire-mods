import { SbdfLibraryDataSource } from "spotfire/dxp/data/import";
import { LibraryItem, LibraryItemType, LibraryManager } from "spotfire/dxp/framework/library";
import { Guid } from "system";

export function replaceTableWithLibraryData({
    application,
    libraryGuid,
    table
}: ReplaceTableWithLibraryDataParameters) {
    const manager = application.GetService(LibraryManager);
    if (manager == null) {
        throw new Error("LibraryManager is unavailable.");
    }

    const guid = OutParam.create(Guid);
    if (!Guid.TryParse(libraryGuid, guid.out)) {
        throw new Error(`The provided library ID '${libraryGuid}' is not a valid GUID.`);
    }

    const item = OutParam.create(LibraryItem);
    if (!manager.TryGetItem(guid, item.out)) {
        throw new Error(`A library item with the id '${libraryGuid}' could not be found.`);
    }

    if (item.ItemType !== LibraryItemType.SbdfDataFile) {
        throw new Error("The library item is not an SBDF file.");
    }
    const ds = new SbdfLibraryDataSource(item);

    try {
        table.ReplaceData(ds);
    } catch (e) {
        throw new Error(`Failed to replace table with library data, exception: ${e}`);
    }
}

RegisterEntryPoint(replaceTableWithLibraryData);
