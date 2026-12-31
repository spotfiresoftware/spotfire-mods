---
name: "datafunctions/canonical-pattern-single-or-multiple-inputsoutputs"
title: "Canonical Pattern (Single or Multiple Inputs/Outputs)"
version: "1.0.0"
---

## Canonical Pattern (Single or Multiple Inputs/Outputs)

Every data-function call in a read-only script — whether it has one table in/out or many — uses `executeMultiInputDataFunction`. The example below shows a multi-input case (two tables joined inside the Python function) with a string input naming the target column, which the script receives as a parameter.

```typescript
import { executeMultiInputDataFunction, readInvocationOutput, searchLibraryForDataFunction } from "../../utils/datafunction";
import { getImportContext } from "../../utils/services";

function runFeatureImportance({ document, targetTable, featuresTable, targetColumnName }: RunFeatureImportanceParameters) {
    const importContext = getImportContext(document);
    // Find the data function in the library by its title; { error } when it isn't there.
    const dataFunctionDef = searchLibraryForDataFunction(importContext, "Random Forest Feature Importance");
    if ("error" in dataFunctionDef) return dataFunctionDef;

    // Single call — tables + scalars in one payload.
    const { invocation, dispose } = executeMultiInputDataFunction(
        dataFunctionDef,
        importContext,
        {
            tables: [
                { paramName: "in_target_df",   table: targetTable },
                { paramName: "in_features_df", table: featuresTable }
            ],
            strings: [
                { paramName: "in_target_column", value: targetColumnName }
            ]
        }
    );

    try {
        const rows = readInvocationOutput(invocation, "out_df");
        return {
            features: rows.map((row) => ({ feature: String(row["Feature"]), importance: row["Importance"] as number })),
        };
    } finally {
        dispose();
    }
}

RegisterEntryPoint(runFeatureImportance);
```

### Single-input/single-output is the same shape

A data function with one table in and one table out uses the same call — just one entry in `tables` and no `strings`/`integers`/etc. unless dynamic column names are passed:

```typescript
const { invocation, dispose } = executeMultiInputDataFunction(
    dataFunctionDef,
    importContext,
    {
        tables: [{ paramName: "in_df", table: mainTable }],
        strings: [
            { paramName: "in_time_column",  value: timeColumnName  },
            { paramName: "in_value_column", value: valueColumnName }
        ]
    }
);
```

### Required: every SFD input must be bound

Every `<Input><Name>…</Name>` declared in the data function's `.sfd` definition **must** appear exactly once across the `tables` / `strings` / `integers` / `reals` arrays of the `executeMultiInputDataFunction` payload. Omitting one — even an "optional" scalar the Python function tolerates with a default — raises this runtime error from the executor:

```
Error: Failed to get input <in_param_name> from the data function invocation.
    at executeMultiInputDataFunction (… :line:col) ->     executor.Execute(invocation);
```

The SFD `<Input>` list is the contract; the wrapping TypeScript helper or call site is the implementation of that contract. When you add or remove an input in the `.sfd`, update **both** sides in the same change:

1. The SFD `<Input>` block (and the function signature in the Python source).
2. The TS call site or shared options interface (e.g., a `MyFeatureOptions` that fans out into the `strings: [...]` block) so the new parameter is plumbed end-to-end from the manifest down into the args payload.

This is especially easy to miss when the same data function is invoked from multiple scripts (a read-only script and one or more action scripts): all call sites need the new field. A shared options interface plus a single `buildMultiInputArgs(opts)` helper keeps the fan-out consistent — declare one `…Options` interface in `src/utils/<feature>.ts` that owns the parameter list, and have every script destructure from a manifest-provided parameter set of the same shape.
