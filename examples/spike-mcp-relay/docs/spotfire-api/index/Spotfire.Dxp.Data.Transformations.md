# Spotfire.Dxp.Data.Transformations

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/data/transformations`, e.g. `import { AddCalculatedColumnTransformation } from "spotfire/dxp/data/transformations";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Data.Transformations

- **AddCalculatedColumnTransformation** (class; extends ExpressionTransformationWrapper): Represents a DataTransformation that uses an ExpressionTransformation to create a new calculated column.
  - import: `spotfire/dxp/data/transformations`
  - Expression, Formatter, ResultColumnName
- **ChangeDataTypeTransformation** (class; extends ExpressionTransformationWrapper): Represents a DataTransformation that uses an ExpressionTransformation to change the DataType of one or more columns.
  - import: `spotfire/dxp/data/transformations`
- **ChangeNameTransformation** (class; extends ExpressionTransformationWrapper): Represents a DataTransformation that uses an ExpressionTransformation to change the name of one or more columns.
  - import: `spotfire/dxp/data/transformations`
  - ColumnNameExpression, ColumnsToRename
- **ColumnAddition** (class): Represents an added calculated column in the expression transformation.
  - import: `spotfire/dxp/data/transformations`
  - ColumnNameExpression, Expression, Formatter
- **ColumnAdditionCollection** (class; implements IList, ICollection): Represents a collection of columns to add.
  - import: `spotfire/dxp/data/transformations`
  - Count, IsReadOnly, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), CopyTo(), GetEnumerator(), IndexOf(), Insert(), Remove(), RemoveAt()
- **ColumnAggregation** (class): A column aggregation is the combination of a DataColumnSignature representing a column and a string holding an Aggregation Method name.
  - import: `spotfire/dxp/data/transformations`
  - Aggregation, Column
- **ColumnRemoval** (class): Represents a removal of one or several columns.
  - import: `spotfire/dxp/data/transformations`
  - ColumnSelection
- **ColumnRemovalCollection** (class; implements IList, ICollection): Represents a collection of columns to remove.
  - import: `spotfire/dxp/data/transformations`
  - Count, IsReadOnly, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), CopyTo(), GetEnumerator(), IndexOf(), Insert(), Remove(), RemoveAt()
- **ColumnReplacement** (class): Represents a replacement of one or several columns with a column formed from an expression in the expression transformation.
  - import: `spotfire/dxp/data/transformations`
  - ColumnNameExpression, ColumnSelection, Expression, Formatter
- **ColumnReplacementCollection** (class; implements IList, ICollection): Represents a collection of columns to replace.
  - import: `spotfire/dxp/data/transformations`
  - Count, IsReadOnly, Item
  - [Symbol.iterator](), Add(), Clear(), Contains(), CopyTo(), GetEnumerator(), IndexOf(), Insert(), Remove(), RemoveAt()
- **ColumnSelection** (class): Defines a selection of columns.
  - import: `spotfire/dxp/data/transformations`
  - DataColumnSignatures, Expression
  - GetColumns()
- **DataFunctionTransformation** (class; extends DataTransformation): Represents a data transformation that uses an external function as a filter.
  - import: `spotfire/dxp/data/transformations`
  - FunctionDefinition
- **DataTransformationTypeIdentifiers** (class): Defines the identifiers for built-in data transformations.
  - import: `spotfire/dxp/data/transformations`
  - static: PivotDataTransformation, UnpivotDataTransformation
- **ExcludeColumnsTransformation** (class; extends ExpressionTransformationWrapper): Represents a DataTransformation that uses an ExpressionTransformation to exclude a set of columns.
  - import: `spotfire/dxp/data/transformations`
  - ColumnsToExclude
- **ExpressionTransformation** (class; extends DataTransformation): The expression transformation allows adding, replacing, and/or deleting columns.
  - import: `spotfire/dxp/data/transformations`
  - ColumnAdditions, ColumnRemovals, ColumnReplacements, WhereClause
  - static: ColumnNameSymbol
- **ExpressionTransformationWrapper** (class; extends DataTransformation): A wrapper for a number of simple DataTransformations.
  - import: `spotfire/dxp/data/transformations`
  - AsExpressionTransformation()
- **FilterRowsTransformation** (class; extends ExpressionTransformationWrapper): Represents a DataTransformation that uses an ExpressionTransformation to only keep the rows that match the given Expression.
  - import: `spotfire/dxp/data/transformations`
  - Expression
- **PivotTransformation** (class; extends DataTransformation): Pivots tall-skinny data into short-wide data.
  - import: `spotfire/dxp/data/transformations`
  - CategoryColumns, CategorySeparator, IdentityColumns, ResultNamingExpression, TransferColumns, TransferNamingExpression, ValueColumns
- **ReplaceColumnTransformation** (class; extends ExpressionTransformationWrapper): Represents a DataTransformation that uses an ExpressionTransformation to replace an existing column with a calculated column.
  - import: `spotfire/dxp/data/transformations`
  - ColumnToReplace, Expression, Formatter, ResultColumnName
- **ReplaceSpecificValueTransformation** (class; extends ReplaceValuesBaseTransformation): Represents a DataTransformation that replaces values on specific rows, or on a single specific row.
  - import: `spotfire/dxp/data/transformations`
  - RowIdentifyingColumnSignatures, RowIdentifyingColumnValues, WarnWhenReplacingMultipleValues
- **ReplaceValuesBaseTransformation** (class; extends ExpressionTransformationWrapper): Represents a base class for the replace value transformations.
  - import: `spotfire/dxp/data/transformations`
  - Column, NewValue, OriginalValue
- **ReplaceValuesTransformation** (class; extends ReplaceValuesBaseTransformation): Represents a DataTransformation that replaces all values in a column that match a given value.
  - import: `spotfire/dxp/data/transformations`
- **UnpivotTransformation** (class; extends DataTransformation): Transforms short-wide data into tall-skinny data.
  - import: `spotfire/dxp/data/transformations`
  - CategoryName, CategoryType, IdentityColumns, RemoveNull, ResultName, ResultType, ValueColumns
