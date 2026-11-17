# Spotfire.Dxp.Data.Import

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data/import`, e.g. `import { DataTableDataSource } from "spotfire/dxp/data/import";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Data.Import

- **DataTableDataSource** (class; extends DataSource): This class exposes a DataTable as a DataSource.
  - import: `spotfire/dxp/data/import`
  - DocumentTitle, IsLinkable
- **DataTableDataSourceUpdateBehavior** (class; extends Enum): Represents the update behavior of a data table data source.
  - import: `spotfire/dxp/data/import`
  - static: Automatic, Manual
- **FileDataSource** (class; extends DataSource) [since 2.1]: Abstract base class for file data sources.
  - import: `spotfire/dxp/data/import`
  - DataOriginIsStream, DocumentTitle, IsLinkable
- **ImportContext** (class): This is a context object that is used by a DataTransformation during import.
  - import: `spotfire/dxp/data/import`
  - ParameterManager
  - GetService()
- **InformationLinkDataSource** (class; extends DataSource): Data source for information links.
  - import: `spotfire/dxp/data/import`
  - DocumentTitle [LibraryRead], Id [LibraryRead], Id, IsLinkable [LibraryRead], Parameters [LibraryRead], Parameters
  - static: BrowseForInformationLink() [LibraryRead], FindAll() [LibraryRead], GetInformationLinkDescriptor() [LibraryRead]
- **InformationLinkDescriptor** (class; extends InformationModelElementDescriptor): Container class for information around InformationLink.
  - import: `spotfire/dxp/data/import`
  - FilterParameters [LibraryRead], NamedParameters [LibraryRead], ReferencedParameters [LibraryRead]
  - GetReferencedElementDescriptor() [LibraryRead]
- **InformationLinkDescriptorCollection** (class): Collection of InformationLinkDescriptors
  - import: `spotfire/dxp/data/import`
  - Count [LibraryRead], First [LibraryRead]
  - [Symbol.iterator](), GetEnumerator() [LibraryRead]
- **InformationLinkParameter** (class): Defines a runtime parameter in an information link execution.
  - import: `spotfire/dxp/data/import`
  - ElementIdentifier [LibraryRead], Expression [LibraryRead], ExternalDataType [LibraryRead], ParameterId [LibraryRead], Values [LibraryRead]
  - static: CreateFilterParameter() [LibraryRead], CreateNamedParameter() [LibraryRead], CreateReferencedParameter() [LibraryRead]
- **InformationModelElementDescriptor** (class): Container class for metadata around InformationModel elements.
  - import: `spotfire/dxp/data/import`
  - Description [LibraryRead], Identifier [LibraryRead], Name [LibraryRead], Path [LibraryRead], Properties [LibraryRead]
- **SbdfFileDataSource** (class; extends FileDataSource) [since 2.1]: Data Source for SBDF files and streams.
  - import: `spotfire/dxp/data/import`
- **SbdfLibraryDataSource** (class; extends DataSource): A SBDF data source that loads data from the library.
  - import: `spotfire/dxp/data/import`
  - Id [LibraryRead]
- **StdfFileDataSource** (class; extends FileDataSource) [since 2.1]: Data Source for STDF files and streams.
  - import: `spotfire/dxp/data/import`
- **TextDataReaderSettings** (class): Settings for the TextFileDataSource class.
  - import: `spotfire/dxp/data/import`
  - AllowNewlinesInQuotedFields, CodePage, ColumnNameConcatenation, ColumnNameNullValueReplacement, ColumnNameNullValueReplacementString, ColumnNameRows, CommentPrefix, ConstantFieldCount, CultureName, DataTypesGivenName, DefaultColumnName, HasQuoteChar, HasTrailingSeparator, IgnoreColumns, IgnoreRows, MinimumFieldCount, NullValueDescriptor, QuoteChar, QuoteCharEscape, ReadOnly, Separator, StartReadingRow, TypesRow
  - AddColumnNameRow(), AddColumnNameRows(), AddIgnoreColumn(), AddIgnoreColumns(), AddIgnoreRow(), AddIgnoreRows(), AddPercentColumn(), ClearColumnNameRows(), ClearColumnNames(), ClearDataTypes(), ClearFormatters(), ClearIgnoreColumns(), ClearIgnoreRows(), ClearParsers(), ClearPercentColumns(), Clone(), GetColumnName(), GetColumnOffset(), GetDataType(), GetDataTypeName(), GetFormatter(), GetInvariantCurrencySymbol(), GetParser(), HasMoreHeaders(), IsPercentColumn(), RemoveColumnName(), RemoveColumnNameRows(), RemoveDataType(), RemoveFormatter(), RemoveIgnoreColumns(), RemoveIgnoreRows(), RemoveParser(), RemovePercentColumn(), SetColumnName(), SetDataType(), SetFormatter(), SetInvariantCurrencySymbol(), SetParser(), ValidateUniqueLines()
  - static: ValidateColumnType(), VerifyDefaultColumnName()
- **TextFileDataSource** (class; extends FileDataSource): Data Source for delimited text files.
  - import: `spotfire/dxp/data/import`
  - Settings

## Spotfire.Dxp.Data.Import.TextDataReaderSettings

- **ColumnNameNullValueReplacementType** (class; extends Enum): Defines how null values should be replaced.
  - static: FromLeft, None, ReplacementString
