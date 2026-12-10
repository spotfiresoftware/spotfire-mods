---
name: "datafunctions/canonical-pattern-single-or-multiple-inputsoutputs"
title: "Canonical Pattern (Single or Multiple Inputs/Outputs)"
version: "1.0.0"
---

## Canonical Pattern (Single or Multiple Inputs/Outputs)

Every data-function call — whether it has one table in/out or many — uses `executeMultiInputDataFunction`. The example below shows a multi-input case (two tables joined inside the Python function) with a scalar string input naming the dynamically resolved target column.

```typescript
import { executeMultiInputDataFunction } from "../../utils/executeMultiInputDataFunction";
import { searchLibraryForDataFunction, readInvocationOutput } from "../../utils/datafunction";

function runFeatureImportance({ context, resources, utils }: VisualContext) {
    // Locate the data function in the library (title + agent display name in description).
    // The third argument MUST be the display name written into the SFD <Description>
    // ("Used by <display name>."), NOT the snake_case agent id.
    const dataFunctionDef = searchLibraryForDataFunction(
        context.ImportContext,
        "Random Forest Feature Importance",
        "Pump Health Agent"
    );

    // Resolve target/features columns dynamically from the visualization context
    // (see insight-agents/dynamic-resolution/overview.md). Pass them in as scalar string inputs.
    const targetColumnName = /* resolved at runtime */ "Target";

    // Single call — tables + scalars in one payload.
    const { invocation, dispose } = executeMultiInputDataFunction(
        dataFunctionDef,
        context.ImportContext,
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
        for (const row of rows) {
            const feature = row["Feature"] as string;
            const importance = row["Importance"] as number;
            // Process output data...
        }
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
    context.ImportContext,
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
2. The TS call site or shared options interface (e.g., a `MyFeatureOptions` that fans out into the `strings: [...]` block) so the new parameter is plumbed end-to-end from the resolver/manifest down into the args payload.

This is especially easy to miss when the same data function is invoked from multiple scripts (insight + several recommendation actions): all call sites need the new field. A shared options interface plus a single `buildMultiInputArgs(opts)` helper keeps the fan-out consistent — declare one `…Options` interface in `src/utils/<feature>.ts` that owns the parameter list, and have every script destructure from a manifest-provided parameter set of the same shape.
