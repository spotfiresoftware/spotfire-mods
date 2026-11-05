import { BookmarkComponentFlags } from "spotfire/dxp/application";
import { BookmarkManager } from "spotfire/dxp/application/analyticitems";

interface SaveDefaultViewResult {
    bookmark: string;
    replaced: boolean;
}

const BOOKMARK_NAME = "Default view";

/** Saves the current filters and marked rows as the "Default view" bookmark. */
function saveDefaultView({ application }: SaveDefaultViewParameters) {
    const manager = application.GetService(BookmarkManager);
    if (!manager) {
        return { error: "Bookmarks are not available in this analysis." };
    }
    // Names are not unique in the bookmark manager: remove the earlier one so there is only one.
    const earlier = Array.from(manager.GetBookmarks()).filter((b) => b.Name === BOOKMARK_NAME);
    for (const bookmark of earlier) {
        manager.Remove(bookmark);
    }
    // Capture only filters and marking. A bookmark with every component would also restore pages,
    // visualizations and layout when it is applied.
    manager.AddNew(BOOKMARK_NAME, BookmarkComponentFlags.FilterSettings.Or(BookmarkComponentFlags.MarkedRecords));
    return { bookmark: BOOKMARK_NAME, replaced: earlier.length > 0 };
}

RegisterEntryPoint<SaveDefaultViewParameters, SaveDefaultViewResult>(saveDefaultView);
