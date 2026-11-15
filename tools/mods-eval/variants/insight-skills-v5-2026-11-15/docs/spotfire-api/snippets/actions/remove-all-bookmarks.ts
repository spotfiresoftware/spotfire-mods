import { BookmarkManager } from "spotfire/dxp/application/analyticitems";

export function removeAllBookmarks({ application }: RemoveAllBookmarksParameters) {
    const bookmarkManager = application.GetService(BookmarkManager);
    if (bookmarkManager == null) {
        throw new Error("BookmarkManager is not available.");
    }

    for (const bookmark of bookmarkManager.GetBookmarks()) {
        console.log(`Removing bookmark with name '${bookmark.Name}'.`);
        bookmarkManager.Remove(bookmark);
    }
}

RegisterEntryPoint(removeAllBookmarks);
