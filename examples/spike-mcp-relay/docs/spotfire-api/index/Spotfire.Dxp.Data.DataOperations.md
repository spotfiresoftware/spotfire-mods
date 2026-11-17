# Spotfire.Dxp.Data.DataOperations

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data/dataoperations`, e.g. `import { AddColumnsOperation } from "spotfire/dxp/data/dataoperations";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Data.DataOperations

- **AddColumnsOperation** (class; extends DataOperation): This operation represents an Add Columns operation performed to construct a DataTable, typically created by |AddColumns(dataSource, settings).
  - import: `spotfire/dxp/data/dataoperations`
  - AddColumnsSettings, AddedData, OriginalData
  - CanSetAddColumnsSettings()
- **AddRowsOperation** (class; extends DataOperation): This operation represents an Add Rows operation performed to construct a DataTable, typically created by |AddRows(dataSource, settings).
  - import: `spotfire/dxp/data/dataoperations`
  - AddedData, AddRowsSettings, OriginalData
  - CanSetAddRowsSettings()
- **CalculationOperation** (class; extends DataOperation): This source operation represents the output of a Calculation, for example the result of running Data Relationships.
  - import: `spotfire/dxp/data/dataoperations`
  - Calculation
- **DataConnectionOperation** (class; extends DataOperation): This source operation represents data loaded from a view in a Data Connection.
  - import: `spotfire/dxp/data/dataoperations`
  - CanReplaceTransformations(), GetTransformations(), ReplaceTransformations()
- **DataFunctionOperation** (class; extends DataOperation): This source operation represents an output of a DataFunction.
  - import: `spotfire/dxp/data/dataoperations`
  - DataFunction, OutputParameter
  - CanReplaceTransformations(), GetTransformations(), ReplaceTransformations()
- **DataLoadingBehavior** (class; extends Enum): The data loading behavior of a DataOperation in a SourceView.
  - import: `spotfire/dxp/data/dataoperations`
  - static: AlwaysNewData, NewDataWhenPossible, NotApplicable, StoredData
- **DataOperation** (class): This class represents an operation performed to construct a DataTable.
  - import: `spotfire/dxp/data/dataoperations`
  - DataLoadingBehavior, DisplayName, Inputs
  - CanReload(), CanSetDataLoadingBehavior(), Reload(), TryGetOutputSignatures()
- **DataOperationSupportingTransformations** (class): Utility wrapper for accessing DataOperations that may have DataTransformations.
  - import: `spotfire/dxp/data/dataoperations`
  - DataOperation
  - CanReplaceTransformations(), GetTransformations(), ReplaceTransformations()
- **DataSourceOperation** (class; extends DataOperation): This source operation represents data loaded from a DataSource.
  - import: `spotfire/dxp/data/dataoperations`
  - CanReplaceDataFlow(), CanReplaceTransformations(), GetDataFlow(), GetTransformations(), ReplaceDataFlow(), ReplaceTransformations()
- **DataTableDataSourceOperation** (class; extends DataOperation): This source operation represents data read from another DataTable in the analysis.
  - import: `spotfire/dxp/data/dataoperations`
  - DataTable, UpdateBehavior
  - CanReplaceTransformations(), CanSetUpdateBehavior(), GetTransformations(), ReplaceTransformations()
- **DataTransformationsOperation** (class; extends DataOperation): This operation represents a list of transformations (at least one) applied on the output of another DataOperation.
  - import: `spotfire/dxp/data/dataoperations`
  - OriginalData
  - CanReplaceTransformations(), GetTransformations(), ReplaceTransformations()
- **FreezeColumnOperation** (class; extends DataOperation): Represents a Freeze column operation.
  - import: `spotfire/dxp/data/dataoperations`
  - OriginalData
- **InformationLinkOnDemandOperation** (class; extends DataOperation): This source operation represents On-Demand loaded data from an Information Link.
  - import: `spotfire/dxp/data/dataoperations`
  - InformationLinkId
  - CanReplaceTransformations(), GetTransformations(), ReplaceTransformations()
- **RemoveColumnsOperation** (class; extends DataOperation): This operation represents removal of columns from the output of another DataOperation, for example created by |Remove(name).
  - import: `spotfire/dxp/data/dataoperations`
  - OriginalData
  - GetRemovedColumns()
- **RemoveRowsOperation** (class; extends DataOperation): This operation represents removal of rows from the output of another DataOperation, for example created by |RemoveRows(rowMask).
  - import: `spotfire/dxp/data/dataoperations`
  - OriginalData
