import { BookmarkManager } from "spotfire/dxp/application/analyticitems";

interface ResetToDefaultViewResult {
    bookmark: string;
}

const BOOKMARK_NAME = "Default view";

/** Restores the filters and marked rows saved in the "Default view" bookmark. */
function resetToDefaultView({ application }: ResetToDefaultViewParameters) {
    const manager = application.GetService(BookmarkManager);
    if (!manager) {
        return { error: "Bookmarks are not available in this analysis." };
    }
    const bookmark = Array.from(manager.GetBookmarks()).find((b) => b.Name === BOOKMARK_NAME);
    if (!bookmark) {
        return { error: `There is no "${BOOKMARK_NAME}" bookmark. Run Save default view first.` };
    }
    manager.Apply(bookmark);
    return { bookmark: BOOKMARK_NAME };
}

RegisterEntryPoint<ResetToDefaultViewParameters, ResetToDefaultViewResult>(resetToDefaultView);
