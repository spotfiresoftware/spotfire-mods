---
name: "datafunctions/reusable-multi-input-execution-utility"
title: "Reusable Multi-Input Execution Utility"
version: "1.0.0"
---

## Reusable Multi-Input Execution Utility

Extract this helper into `src/utils/` to avoid duplicating invocation-builder boilerplate across scripts. Every script that calls a data function with mixed inputs (tables + scalars) should import and call `executeMultiInputDataFunction` rather than inlining the builder logic.

```typescript
type DataTable = Spotfire.Dxp.Data.DataTable;
type DataFunctionDefinition = Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition;

interface MultiInputArgs {
    tables?: { paramName: string; table: DataTable }[];
    strings?: { paramName: string; value: string }[];
    integers?: { paramName: string; value: number }[];
    reals?: { paramName: string; value: number }[];
    booleans?: { paramName: string; value: boolean }[];
}

export function executeMultiInputDataFunction(
    definition: DataFunctionDefinition,
    importContext: Spotfire.Dxp.Application.ImportContext,
    args: MultiInputArgs
): { invocation: Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocation; dispose: () => void } {
    const { DataFunctionInvocationBuilder, DataFunctionExecutorService, DataValue } =
        Spotfire.Dxp.Data.DataFunctions;

    const builder = new DataFunctionInvocationBuilder(definition, importContext);
    const readers: Spotfire.Dxp.Data.DataRowReader[] = [];

    for (const { paramName, table } of args.tables ?? []) {
        const reader = (table as any).GetRowReader();
        readers.push(reader);
        builder.AddInput(paramName, reader);
    }
    for (const { paramName, value } of args.strings ?? []) {
        builder.AddInput(System.String, paramName, DataValue.Create(System.String, value));
    }
    for (const { paramName, value } of args.integers ?? []) {
        builder.AddInput(System.Int32, paramName, DataValue.Create(System.Int32, value));
    }
    for (const { paramName, value } of args.reals ?? []) {
        builder.AddInput(System.Double, paramName, DataValue.Create(System.Double, value));
    }
    for (const { paramName, value } of args.booleans ?? []) {
        builder.AddInput(System.Boolean, paramName, DataValue.Create(System.Boolean, value));
    }

    const invocation = builder.Build();
    const executor = importContext.GetService(DataFunctionExecutorService);
    executor.Execute(invocation);

    return {
        invocation,
        dispose: () => {
            for (const r of readers.reverse()) {
                try { r.Dispose(); } catch { /* ignore */ }
            }
        }
    };
}
```

### Usage

```typescript
import { executeMultiInputDataFunction } from "../../utils/executeMultiInputDataFunction";

const { invocation, dispose } = executeMultiInputDataFunction(definition, context.ImportContext, {
    tables: [{ paramName: "in_data", table: myTable }],
    strings: [{ paramName: "target_col", value: "Revenue" }],
    reals: [{ paramName: "threshold", value: 0.85 }]
});

try {
    const output = invocation.GetOutput("out_result");
    // ... process output
} finally {
    dispose();
}
```
