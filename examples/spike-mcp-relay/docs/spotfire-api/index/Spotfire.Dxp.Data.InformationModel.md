# Spotfire.Dxp.Data.InformationModel

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data/informationmodel`, e.g. `import { DataSourceItemPath } from "spotfire/dxp/data/informationmodel";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Data.InformationModel

- **DataSourceItemPath** (class): Represents a path to a a metadata item in a data source in Information Services.
  - import: `spotfire/dxp/data/informationmodel`
  - Catalog [LibraryWrite], Procedure [LibraryWrite], Schema [LibraryWrite], Table [LibraryWrite]
  - static: CreateCatalog() [LibraryWrite], CreateProcedure() [LibraryWrite], CreateSchema() [LibraryWrite], CreateTable() [LibraryWrite]
- **ExternalDataType** (class; extends Enum): Specifies the data type of data source columns in the information model.
  - import: `spotfire/dxp/data/informationmodel`
  - static: Blob, Boolean, Clob, Currency, Date, DateTime, Integer, LongInteger, Real, SingleReal, String, Time, Undefined
- **InformationModelManager** (class): Provides access to Information Services.
  - import: `spotfire/dxp/data/informationmodel`
  - CreateDefaultInformationModel() [LibraryWrite]
- **NameConflictStrategy** (class; extends Enum): Represents a strategy for resolving name conflicts when saving to the library.
  - import: `spotfire/dxp/data/informationmodel`
  - static: CreateUniqueName, Ignore, Replace, ThrowException
