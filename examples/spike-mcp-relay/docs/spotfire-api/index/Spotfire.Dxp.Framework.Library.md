# Spotfire.Dxp.Framework.Library

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/framework/library`, e.g. `import { LibraryException } from "spotfire/dxp/framework/library";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Framework.Library

- **LibraryException** (class; extends Exception): Exceptions thrown for errors encountered at Library service communications.
  - import: `spotfire/dxp/framework/library`
  - FaultCode
- **LibraryExceptionFaultCode** (class; extends Enum): Fault codes for LibraryExceptions.
  - import: `spotfire/dxp/framework/library`
  - static: AttachmentFailure, ClientIsOffline, DatabaseFull, EntryDoesNotExist, EntryExist, EntryTitleInvalid, EntryWrongType, IllegalArgument, InsufficientPermissions, InvalidParent, InvalidSearchExpression, JobCanceled, JobDoesNotExist, JobNotFinished, LibraryAccessControlServiceException, LibraryServiceException, MaximumFolderDepthExceeded, Other, QueryTimeout, Undefined, UnexpectedResult, UnknownType, UserDirectoryException, UserUnauthorized
- **LibraryItem** (class): Represents an item in the library.
  - import: `spotfire/dxp/framework/library`
  - ContentSize [LibraryRead], Created [LibraryRead], Description [LibraryRead], HasBeenAccessed [LibraryRead], Id [LibraryRead], ItemType [LibraryRead], LastAccess [LibraryRead], LastModified [LibraryRead], ParentId [LibraryRead], Path [LibraryRead], Properties [LibraryRead], Signature [LibraryRead], Title [LibraryRead]
- **LibraryItemCollection** (class): Represents a collection of items.
  - import: `spotfire/dxp/framework/library`
  - Count [LibraryRead], Item
  - [Symbol.iterator](), GetEnumerator() [LibraryRead]
- **LibraryItemMetadataSettings** (class): Specifies how the metadata of a library item shall be changed.
  - import: `spotfire/dxp/framework/library`
  - Description [LibraryRead], Description
  - SetKeywords() [LibraryWrite], SetProperty() [LibraryWrite], TryGetKeywords() [LibraryRead], TryGetProperty() [LibraryRead]
- **LibraryItemProperty** (class): Represents a property of a library item.
  - import: `spotfire/dxp/framework/library`
  - Count [LibraryRead], Name [LibraryRead], Item
  - [Symbol.iterator](), GetEnumerator() [LibraryRead]
- **LibraryItemPropertyCollection** (class): Holds a collection of library item properties.
  - import: `spotfire/dxp/framework/library`
  - Count [LibraryRead], Keywords [LibraryRead], Item
  - [Symbol.iterator](), GetEnumerator() [LibraryRead], TryGetProperty() [LibraryRead]
- **LibraryItemRetrievalOption** (class): Describes a metadata kind that shall be retrieved from the library when it is queried.
  - import: `spotfire/dxp/framework/library`
  - static: IncludePath [LibraryRead], IncludeProperties [LibraryRead]
- **LibraryItemSignature** (class): Identifies an item in the library.
  - import: `spotfire/dxp/framework/library`
  - Description [LibraryRead], Id [LibraryRead], ItemType [LibraryRead], ParentId [LibraryRead], Path [LibraryRead], Title [LibraryRead]
- **LibraryItemType** (class): Represent the type of a library item.
  - import: `spotfire/dxp/framework/library`
  - static: ActionMod, Analysis, AnalysisState, AutomationServicesJob, Bookmark, ColorScheme, Column, ConnectionDataSource, DataConnection, DataFunction, DataSource, Filter, Folder, InformationLink, Join, Procedure, SbdfDataFile, Shapes, VisualizationMod
- **LibraryLinks** (class): Declares methods for retrieving links of different types for a library item.
  - import: `spotfire/dxp/framework/library`
  - TryGetRedirectUri() [LibraryRead], TryGetUri() [LibraryRead], TryGetWebPlayerRedirectUri() [LibraryRead], TryGetWebPlayerUri() [LibraryRead]
- **LibraryLinksOption** (class): Options that are used to specified the format for links to library items.
  - import: `spotfire/dxp/framework/library`
  - static: Id [LibraryRead], Path [LibraryRead]
- **LibraryManager** (class): Provides access to the Spotfire library.
  - import: `spotfire/dxp/framework/library`
  - Links [LibraryRead]
  - Copy() [LibraryWrite], CreateFolder() [LibraryWrite], Delete() [LibraryWrite], Move() [LibraryWrite], Search() [LibraryRead], SetLibraryItemMetadata() [LibraryWrite], SetLibraryItemTitle() [LibraryWrite], TryGetItem() [LibraryRead]

## Spotfire.Dxp.Framework.Library.LibraryManager

- **ConflictResolution** (class; extends Enum): When copying or moving library items to a new folder how should any conflict be resolved.
  - static: KeepBoth, KeepNew, KeepOld
