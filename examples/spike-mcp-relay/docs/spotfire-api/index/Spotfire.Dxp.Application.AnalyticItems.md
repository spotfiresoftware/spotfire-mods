# Spotfire.Dxp.Application.AnalyticItems

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/analyticitems`, e.g. `import { Bookmark } from "spotfire/dxp/application/analyticitems";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.AnalyticItems

- **Bookmark** (class): Represents a bookmark.
  - import: `spotfire/dxp/application/analyticitems`
  - Author, Components, Id, IsPublic, Modified, Name
- **BookmarkContext** (class): Represents a tool context class for the Bookmark, which contains information about which bookmark the tool is being launched for.
  - import: `spotfire/dxp/application/analyticitems`
  - Bookmark, BookmarkManager
- **BookmarkLinks** (class): Declares methods for retrieving links of different types for a bookmark.
  - import: `spotfire/dxp/application/analyticitems`
  - TryGetRedirectUri(), TryGetUri(), TryGetWebPlayerRedirectUri(), TryGetWebPlayerUri()
- **BookmarkManager** (class): Manages the bookmarks in the document and in the library.
  - import: `spotfire/dxp/application/analyticitems`
  - Links
  - AddNew(), Apply(), CanApply(), Dispose(), GetBookmarks(), GetService(), Remove(), SavePrivateCopy(), Search(), SetName(), SetPublicVisibility(), TryGetBookmark(), Update()
