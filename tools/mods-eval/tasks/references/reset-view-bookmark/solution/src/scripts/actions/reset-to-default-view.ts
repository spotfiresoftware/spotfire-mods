import { BookmarkComponentFlags } from "spotfire/dxp/application";
import { BookmarkManager } from "spotfire/dxp/application/analyticitems";

interface ResetToDefaultViewResult {
    bookmark: string;
}

const BOOKMARK_NAME = "Default view";

/** Restores the filters and marked rows saved in the "Default view" bookmark, and nothing else. */
function resetToDefaultView({ application }: ResetToDefaultViewParameters) {
    const manager = application.GetService(BookmarkManager);
    if (!manager) {
        return { error: "Bookmarks are not available in this analysis." };
    }
    const bookmark = Array.from(manager.GetBookmarks()).find((b) => b.Name === BOOKMARK_NAME);
    if (!bookmark) {
        return { error: `There is no "${BOOKMARK_NAME}" bookmark. Run Save default view first.` };
    }
    // Apply only filters and marking, even if the bookmark was captured with more components.
    const components = BookmarkComponentFlags.FilterSettings.Or(BookmarkComponentFlags.MarkedRecords);
    if (!manager.CanApply(bookmark, components)) {
        return { error: `The "${BOOKMARK_NAME}" bookmark no longer matches the data. Run Save default view again.` };
    }
    manager.Apply(bookmark, components);
    return { bookmark: BOOKMARK_NAME };
}

RegisterEntryPoint<ResetToDefaultViewParameters, ResetToDefaultViewResult>(resetToDefaultView);
