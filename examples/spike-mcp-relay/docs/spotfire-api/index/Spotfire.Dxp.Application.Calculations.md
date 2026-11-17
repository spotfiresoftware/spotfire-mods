# Spotfire.Dxp.Application.Calculations

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data`, `spotfire/dxp/application/calculations`, e.g. `import { Calculation } from "spotfire/dxp/data";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Calculations

- **Calculation** (class; extends Calculation; implements ITransactions): Base class for calculations.
  - import: `spotfire/dxp/data`
  - CalculationResults, CalculationSettings
- **CalculationCollection** (class; extends DocumentNodeListBase; implements ITransactions): A collection of calculation instances.
  - import: `spotfire/dxp/application/calculations`
  - Item
  - [Symbol.iterator](), AddNew(), Contains(), FindCalculations(), Remove(), TryGetCalculation()
- **CalculationDependency** (class; extends DocumentNode; implements ITransactions): Abstract base class for a single dependency for a calculation.
  - import: `spotfire/dxp/application/calculations`
- **CalculationDependencyCollection** (class; extends DocumentNode; implements ITransactions): Abstract typed base class for dependencies for a calculation.
  - import: `spotfire/dxp/application/calculations`
  - [Symbol.iterator](), GetEnumerator()
- **CalculationDependencyIdentifier** (class): Used to uniquely identify a dependency of a calculation.
  - import: `spotfire/dxp/application/calculations`
  - CompareTo()
- **CalculationResults** (class; extends DocumentNode; implements ITransactions): Abstract base class for calculation results.
  - import: `spotfire/dxp/application/calculations`
- **CalculationResultsIdentifier** (class): Used to uniquely identify a result in CalculationResults.
  - import: `spotfire/dxp/application/calculations`
  - CompareTo()
- **CalculationSettings** (class; extends DocumentNode; implements ITransactions): Base class for calculation settings.
  - import: `spotfire/dxp/application/calculations`
  - IsNew, UpdateBehavior
  - ValidateSettings()
- **CalculationSettingsValidationResult** (class): Report from the CalculationSettings validation.
  - import: `spotfire/dxp/application/calculations`
  - Errors, IsValid, Warnings
  - AddError(), AddWarning()
- **CalculationTypeIdentifiers** (class): Defines the type identifiers for built-in calculations
  - import: `spotfire/dxp/application/calculations`
  - static: DataRelationships, KMeansClustering, LineSimilarity, StandIn
- **ColumnsCalculationResult** (class; extends DocumentNode; implements ITransactions): Keeps references to columns resulting from a calculation and corresponding to a particular CalculationResultsIdentifier.
  - import: `spotfire/dxp/application/calculations`
  - Columns, DataTable
- **DataColumnCalculationDependency** (class; extends CalculationDependency; implements ITransactions): A calculation dependency on a single column.
  - import: `spotfire/dxp/application/calculations`
- **DataColumnCalculationDependencyCollection** (class; extends CalculationDependencyCollection; implements ITransactions): A calculation dependency on a group of columns.
  - import: `spotfire/dxp/application/calculations`
  - Columns, DataTable
  - [Symbol.iterator]()
- **DataSelectionCalculationDependency** (class; extends CalculationDependency; implements ITransactions): Represents a calculation dependency on a DataSelection
  - import: `spotfire/dxp/application/calculations`
  - DataSelection
- **ResultAccumulator** (class): Accumulator used to add the results of a calculation.
  - import: `spotfire/dxp/application/calculations`
  - AddColumns(), AddTable(), Dispose()
