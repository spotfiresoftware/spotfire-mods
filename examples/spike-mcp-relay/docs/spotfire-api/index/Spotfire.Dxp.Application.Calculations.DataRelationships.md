# Spotfire.Dxp.Application.Calculations.DataRelationships

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application/calculations/datarelationships`, e.g. `import { ComparisonMethod } from "spotfire/dxp/application/calculations/datarelationships";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application.Calculations.DataRelationships

- **ComparisonMethod** (class; extends Enum): Used to select a statistical method in the data relationships calculation.
  - import: `spotfire/dxp/application/calculations/datarelationships`
  - static: Anova, ChiSquare, KruskalWallis, LinearRegression, LinearRegressionWithInterceptAndSlope, Spearman
- **DataRelationshipsCalculationResults** (class; extends CalculationResults; implements ITransactions): Contains the output of a DataRelationshipsCalculation
  - import: `spotfire/dxp/application/calculations/datarelationships`
  - OutputTable
  - TryGetColumn()
- **DataRelationshipsCalculationSettings** (class; extends CalculationSettings; implements ITransactions): Defines the input to a DataRelationshipsCalculation
  - import: `spotfire/dxp/application/calculations/datarelationships`
  - ComparisonMethod, DataFilteringSelectionReference, XColumns, YColumns
  - ApplyPreferences(), SavePreferences()
- **DataRelationshipsColumnCollection** (class; implements ICollection): Represents a collection of DataColumns selected as input for a DataRelationshipsCalculation.
  - import: `spotfire/dxp/application/calculations/datarelationships`
  - Count, IsReadOnly
  - [Symbol.iterator](), Add(), AddRange(), Clear(), Contains(), CopyTo(), GetEnumerator(), Remove(), ReplaceAll()
- **Measure** (class; extends Enum): All possible output columns from the DataRelationshipsCalculation.
  - import: `spotfire/dxp/application/calculations/datarelationships`
  - static: a, b, Chi2Stat, Df, DfBtwn, DfWthn, FStat, HStat, N, PValue, R, RSq, S2Btwn, S2Wthn, X, Y
