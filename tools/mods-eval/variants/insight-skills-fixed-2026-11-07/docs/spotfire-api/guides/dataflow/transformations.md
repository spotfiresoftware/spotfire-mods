---
name: "dataflow/transformations"
title: "Transformations"
version: "1.0.0"
---

## Transformations

Nearly all Spotfire built-in transformations can be used in the data flow. Below are commonly used transformations.

### AddCalculatedColumnTransformation

Add a calculated column using Spotfire expression language.

```typescript
const { AddCalculatedColumnTransformation } = Spotfire.Dxp.Data.Transformations;

dfb.AddTransformation(new AddCalculatedColumnTransformation(
    "Residual",
    `[Production] - [Fitted Production]`
));
```

### PivotTransformation

Pivot data for reshaping from long to wide format, or aggregating metrics across dimensions.

```typescript
const { List } = System.Collections.Generic;
const { DataColumnSignature, DataType } = Spotfire.Dxp.Data;
const { ColumnAggregation, PivotTransformation } = Spotfire.Dxp.Data.Transformations;

const pivotTransformation = new PivotTransformation();

// Identity columns - category columns used to group data in the pivot
const identityColumns = new List(DataColumnSignature);
identityColumns.Add(new DataColumnSignature("Well_ID", DataType.String));
pivotTransformation.IdentityColumns = identityColumns;

// Category columns - columns that will be pivoted
const categoryColumns = new List(DataColumnSignature);
categoryColumns.Add(new DataColumnSignature("Marking", DataType.String));
pivotTransformation.CategoryColumns = categoryColumns;

// Value columns - measure columns that will be aggregated
const valueColumns = new List(ColumnAggregation);
valueColumns.Add(new ColumnAggregation(new DataColumnSignature("Well_ID", DataType.Real), "Count"));
pivotTransformation.ValueColumns = valueColumns;

dfb.AddTransformation(pivotTransformation);
```

### UnpivotTransformation

Unpivot (melt) multiple value columns into a single column with a category column. Uses a no-arg constructor with property setters.

```typescript
const { List } = System.Collections.Generic;
const { DataColumnSignature, DataType } = Spotfire.Dxp.Data;
const { UnpivotTransformation } = Spotfire.Dxp.Data.Transformations;

// UnpivotTransformation uses no-arg constructor + property setters (NOT constructor args)
const unpivot = new UnpivotTransformation();

// Identity columns — passed through and repeated for each unpivoted value
const identityColumns = new List(DataColumnSignature);
identityColumns.Add(new DataColumnSignature("wafer_id", DataType.String));
identityColumns.Add(new DataColumnSignature("lot_id", DataType.String));
unpivot.IdentityColumns = identityColumns;

// Value columns — these columns will be merged into one result column
const valueColumns = new List(DataColumnSignature);
valueColumns.Add(new DataColumnSignature("Site1", DataType.Real));
valueColumns.Add(new DataColumnSignature("Site2", DataType.Real));
// ... add all columns to unpivot
unpivot.ValueColumns = valueColumns;

// Category column — holds the original column names after unpivot
unpivot.CategoryName = "category_column";

// Result column — holds the merged values
unpivot.ResultName = "measurement_value";

// Optional: remove rows where the value is null
unpivot.RemoveNull = true;

dataTable.AddTransformation(unpivot);
```

### DataFunctionTransformation — do not use

**Rule (single source of truth).** Every data-function call from a script goes through the `executeMultiInputDataFunction` utility (insight phase, transient) or the `addPersistentDataFunction` utility (live-preview / recommendation phases, persistent). Do **not** add a `DataFunctionTransformation` to a `DataFlowBuilder`, and do **not** call `DataFunctionInvocationBuilder` or `DataFunctionExecutorService` directly. The lint rule `E004` enforces the `DataFunctionTransformation` half (any mention fires); `E005` enforces the direct-construction half.

**Why** — these three reasons cover the closed set of motivations; downstream snippets back-reference this list rather than restating it:

1. **Dynamic column resolution.** Data functions receive column names as scalar string inputs (`in_time_column`, `in_value_column`, …) per the dynamic-resolution rule. `DataFunctionInvocationBuilder` accepts scalar string inputs alongside table inputs; `DataFunctionTransformation` cannot pass scalar inputs and therefore forces column names to be hardcoded inside the Python function — a direct violation of the rule.
2. **Multi-input data functions.** The DataFlow API has no `JoinTransformation` / `UnionTransformation`, so a multi-input Python data function is the only join/union path available in the insight phase (see [§ Joins and Unions Note](#joins-and-unions-note) below). Only `DataFunctionInvocationBuilder` can bind more than one table input; `DataFunctionTransformation` is single-input.
3. **One pattern for every case.** Single-input / single-output flows through the same call shape as multi-input / multi-output, eliminating the decision tree and keeping reader-lifecycle / `dispose()` handling in one place (`executeMultiInputDataFunction`).

**Where the rule appears.** Canonical body lives here. Other sites are back-references: `datafunctions.md` (top § "Choosing the execution pattern by phase" + § Best Practices), `dataflow.md` (§ Joins and Unions Note, plus the inline reminder in the `buildMetricDataFlow` example earlier in this file), and `brs-to-tdd/instructions/brs-to-tdd-instructions.md` (data-function rule paragraph). If a fourth site needs to mention the rule, link here rather than restate.

### ExcludeColumnsTransformation

Exclude specific columns from the data flow.

```typescript
const { List } = System.Collections.Generic;
const { DataColumnSignature } = Spotfire.Dxp.Data;
const { ExcludeColumnsTransformation } = Spotfire.Dxp.Data.Transformations;

const columnsToExclude = new List(DataColumnSignature);
for (const column of getDataSourceColumns(dfb.Build(), context.ImportContext)) {
    if (column.Name !== "Target") {
        columnsToExclude.Add(new DataColumnSignature(column.Name, column.DataType));
    }
}
dfb.AddTransformation(new ExcludeColumnsTransformation(columnsToExclude));
```

**Removing a specific column by name:**

```typescript
const { List } = System.Collections.Generic;
const { DataColumnSignature, DataType } = Spotfire.Dxp.Data;
const { ExcludeColumnsTransformation } = Spotfire.Dxp.Data.Transformations;

// Exclude a specific known column (e.g., after unpivot removes the intermediate category column)
const excludeCols = new List(DataColumnSignature);
excludeCols.Add(new DataColumnSignature("temp_column", DataType.String));
dataTable.AddTransformation(new ExcludeColumnsTransformation(excludeCols));
```
