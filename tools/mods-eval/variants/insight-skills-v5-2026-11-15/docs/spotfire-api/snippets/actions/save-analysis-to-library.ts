import { DocumentSaveSettings } from "spotfire/dxp/application";
import {
    LibraryItem,
    LibraryItemMetadataSettings,
    LibraryItemRetrievalOption,
    LibraryItemType,
    LibraryManager
} from "spotfire/dxp/framework/library";

export function saveAnalysisToLibrary({ application, libraryFolder, title }: SaveAnalysisToLibraryParameters) {
    const libraryManager = application.GetService(LibraryManager)!;

    const folderItem = getOrCreateLibraryFolder(libraryManager, libraryFolder);
    console.log(`Saving analysis to '${joinPath(folderItem.Path, title)}'`);
    application.SaveAs(folderItem, title, new LibraryItemMetadataSettings(), new DocumentSaveSettings());
}

/**
 * Gets or creates a library folder with the given path. If it does not exist then the folder structure
 * is recursively created by splitting the path on "/".
 */
function getOrCreateLibraryFolder(libraryManager: LibraryManager, folderPath: string) {
    const folderItem = OutParam.create(LibraryItem);
    if (
        !libraryManager.TryGetItem(
            folderPath,
            LibraryItemType.Folder,
            folderItem.out,
            LibraryItemRetrievalOption.IncludePath
        )
    ) {
        const parentFolder = OutParam.create(LibraryItem);
        if (!libraryManager.TryGetItem("/", LibraryItemType.Folder, parentFolder.out)) {
            throw new Error("Cannot retrieve library root.");
        }

        let parent = parentFolder.value;
        const pathParts = folderPath.split("/");
        for (const part of pathParts) {
            // Skip initial "/" root if it exists.
            if (part === "") {
                continue;
            }

            const path = joinPath(parent.Path, part);
            if (
                !libraryManager.TryGetItem(
                    path,
                    LibraryItemType.Folder,
                    parentFolder.out,
                    LibraryItemRetrievalOption.IncludePath
                )
            ) {
                console.log(`Creating library folder with path '${path}'`);
                parent = libraryManager.CreateFolder(parent, part, new LibraryItemMetadataSettings());
            }
        }

        folderItem.value = parent;
    }

    return folderItem.value;
}

function joinPath(left: string, right: string) {
    return left.split("/").concat(right.split("/")).join("/").replace("//", "/");
}

RegisterEntryPoint(saveAnalysisToLibrary);
