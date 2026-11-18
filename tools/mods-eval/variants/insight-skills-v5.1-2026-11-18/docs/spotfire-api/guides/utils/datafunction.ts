/**
 * @spec-id utilities.datafunction
 *
 * Data function loading, invocation building, and execution utilities.
 */

import { readDataFromReader } from "./dataflow";

const { LibraryManager, LibraryItemRetrievalOption } = Spotfire.Dxp.Framework.Library;
const { DataFunctionDefinition, DataFunctionInvocationBuilder, DataFunctionExecutorService, TableOutputBuilder, ParameterType } = Spotfire.Dxp.Data.DataFunctions;
const { DataValue, DataSourcePromptMode } = Spotfire.Dxp.Data;
const { DataTableDataSource } = Spotfire.Dxp.Data.Import;

// ─── Data Function Search ───────────────────────────────────────────────────

/**
 * Search the Spotfire library for a data function by title and agent name.
 *
 * `agentName` MUST be the agent **display name** (e.g. `"Pump Health Agent"`) —
 * the same string that `tdd-to-datafunction` writes into the SFD `<Description>`
 * as `"Used by <display name>."`. Passing the snake_case agent id
 * (e.g. `"pump_health_agent"`) will not match and the search will fall through
 * to the title-only fallback.
 *
 * Returns the first matching DataFunctionDefinition or throws.
 */
export function searchLibraryForDataFunction(
    importContext: Spotfire.Dxp.Data.Import.ImportContext,
    title: string,
    agentName: string
): Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition {
    const libraryManager = importContext.GetService(LibraryManager)!;

    const searchExpression =
        `title:"${title}" AND description:"*${agentName}*" AND type::datafunction`;

    const results = Array.from(libraryManager.Search(searchExpression));

    if (results.length === 0) {
        // Fallback: search by title keyword only
        const fallback = Array.from(
            libraryManager.Search(`title:"*${title.split(" ")[0]}*" AND type::datafunction`)
        );
        if (fallback.length === 0) {
            throw new Error(`Data function not found: "${title}" (agent: ${agentName})`);
        }
        return DataFunctionDefinition.Load(fallback[0], libraryManager);
    }

    return DataFunctionDefinition.Load(results[0], libraryManager);
}

// ─── Single Invocation ──────────────────────────────────────────────────────

/**
 * Execute a data function via DataFunctionExecutorService with the given invocation builder.
 * Returns the invocation (caller reads outputs from it).
 */
export function executeDataFunction(
    invocationBuilder: Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocationBuilder,
    importContext: Spotfire.Dxp.Data.Import.ImportContext
): Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocation {
    const invocation = invocationBuilder.Build();
    const executorService = importContext.GetService(DataFunctionExecutorService)!;
    executorService.Execute(invocation);
    return invocation;
}

// ─── Multi-Input Data Function Execution ────────────────────────────────────

export interface MultiInputArgs {
    tables?: { paramName: string; table: Spotfire.Dxp.Data.DataTable }[];
    strings?: { paramName: string; value: string }[];
    integers?: { paramName: string; value: number }[];
    reals?: { paramName: string; value: number }[];
    booleans?: { paramName: string; value: boolean }[];
}

/**
 * Execute a data function with mixed inputs (tables + scalars).
 * Handles reader creation from tables, scalar DataValue binding, and execution.
 * Returns the invocation and a dispose() function for cleanup.
 */
export function executeMultiInputDataFunction(
    definition: Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition,
    importContext: Spotfire.Dxp.Data.Import.ImportContext,
    args: MultiInputArgs
): { invocation: Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocation; dispose: () => void } {
    const builder = new DataFunctionInvocationBuilder(definition, importContext);
    const disposables: { dispose: () => void }[] = [];

    for (const { paramName, table } of args.tables ?? []) {
        const ds = new DataTableDataSource(table);
        const conn = ds.Connect(importContext, DataSourcePromptMode.None);
        const reader = conn.ExecuteQuery2();
        disposables.push({ dispose: () => { reader.Dispose(); conn.Dispose(); } });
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
    const executor = importContext.GetService(DataFunctionExecutorService)!;
    executor.Execute(invocation);

    return {
        invocation,
        dispose: () => {
            for (const d of disposables.reverse()) {
                try { d.dispose(); } catch { /* ignore */ }
            }
        }
    };
}

/**
 * Read one named table-typed output of a `DataFunctionInvocation` into an
 * array of plain row objects. Wraps `invocation.GetOutput(name)` plus the
 * standard `DataRowReader` column-map + MoveNext loop.
 *
 * Caller must still invoke the `dispose()` returned by
 * `executeMultiInputDataFunction` to release the underlying readers / connections.
 */
export function readInvocationOutput(
    invocation: Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocation,
    outputName: string
): Record<string, unknown>[] {
    return readDataFromReader(invocation.GetOutput(outputName));
}

/**
 * Open the `DataRowReader` for one named table-typed output of a
 * `DataFunctionInvocation`, hand it to the caller's `body` function, and
 * `Dispose()` it on exit (including on exception).
 *
 * Use this when the consumer only needs an aggregate over a large output
 * (a count, a `Set` of distinct ids, a min/max, a top-k, …) and you want to
 * stream the reader rather than materialize every row × every column into a
 * plain-JS array via `readInvocationOutput`. See
 * `snippets/datafunctions.md § When NOT to use readInvocationOutput` for the
 * sizing rule and the per-row streaming pattern.
 *
 * This helper only manages the reader lifecycle — it does not iterate rows or
 * resolve columns for you. The caller writes the `MoveNext()` loop and reads
 * only the `Cursor.CurrentDataValue`s for the columns the aggregate needs, so
 * the per-cell CLR/JS boundary cost stays proportional to
 * `rows × columns-actually-read` instead of `rows × allColumns`.
 */
export function withInvocationOutputReader<T>(
    invocation: Spotfire.Dxp.Data.DataFunctions.DataFunctionInvocation,
    outputName: string,
    body: (reader: Spotfire.Dxp.Data.DataRowReader) => T
): T {
    const reader = invocation.GetOutput(outputName);
    try {
        return body(reader);
    } finally {
        try { reader.Dispose(); } catch { /* ignore */ }
    }
}

// ─── Persistent Data Function (Live Preview / Recommendation phases) ────────

export interface PersistentInputArgs {
    /**
     * Bind a whole table to a table-typed input parameter. The expression is built as a
     * qualified, comma-separated list of every column in the table.
     */
    tables?: { paramName: string; table: Spotfire.Dxp.Data.DataTable }[];
    /**
     * Bind one or more columns (from a single table) to a column-typed input parameter.
     * Pass the source `table` so each column can be qualified as `[Table].[Column]`.
     */
    columns?: {
        paramName: string;
        table: Spotfire.Dxp.Data.DataTable;
        columns: Spotfire.Dxp.Data.DataColumn[];
    }[];
    /** Scalar inputs are bound by literal expression. */
    strings?: { paramName: string; value: string }[];
    integers?: { paramName: string; value: number }[];
    reals?: { paramName: string; value: number }[];
    booleans?: { paramName: string; value: boolean }[];
}

export interface AddPersistentDataFunctionOptions {
    /** Display name of the data function on the document. */
    name: string;
    /**
     * Mapping from each table-typed output parameter on the definition to the name of the
     * DataTable that should be materialized on the document.
     *
     * Every table-typed output parameter on the definition must appear as a key here; the
     * utility throws if an output parameter is missing or unknown.
     */
    outputTables: Record<string, string>;
    /** Inputs to bind on the data function. */
    inputs: PersistentInputArgs;
    /**
     * If true and a data function or any of the output tables already exist with these
     * names, remove them first. If false (default), reuse the existing output tables when
     * **all** of them are present and return them without re-creating the data function.
     * Set to true when input bindings may have changed.
     */
    replaceExisting?: boolean;
}

/**
 * Attach a data function to the document so its outputs become refreshable DataTables.
 * Use this in Live Preview and Recommendation phases — never in the Insight phase, where
 * the document is read-only (use `executeMultiInputDataFunction` instead).
 *
 * Returns a record keyed by output parameter name, where each value is the materialized
 * DataTable ready to be referenced from a visual.
 */
export function addPersistentDataFunction(
    document: Spotfire.Dxp.Application.Document,
    definition: Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition,
    options: AddPersistentDataFunctionOptions
): Record<string, Spotfire.Dxp.Data.DataTable> {
    const { name, outputTables, inputs, replaceExisting = false } = options;

    // Validate that every key in outputTables matches a table-typed output parameter on
    // the definition, and that every such output parameter is covered.
    const tableOutputParams = collectTableOutputs(definition);
    const definedParamNames = new Set(tableOutputParams.map(p => p.Name as unknown as string));
    for (const key of Object.keys(outputTables)) {
        if (!definedParamNames.has(key)) {
            throw new Error(`Unknown table output parameter '${key}' on '${definition.DisplayName}'.`);
        }
    }
    for (const param of tableOutputParams) {
        if (!(((param.Name as unknown as string)) in outputTables)) {
            throw new Error(`Missing outputTables entry for table output parameter '${param.Name}' on '${definition.DisplayName}'.`);
        }
    }

    // Idempotency: if all output tables already exist and we are not replacing, reuse them.
    const existing: Record<string, Spotfire.Dxp.Data.DataTable> = {};
    let allExist = true;
    for (const param of tableOutputParams) {
        const paramName = param.Name as unknown as string;
        const tableName = outputTables[paramName];
        const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
        if (document.Data.Tables.TryGetValue(tableName, out.out)) {
            existing[paramName] = out.value!;
        } else {
            allExist = false;
        }
    }
    if (allExist && !replaceExisting) {
        return existing;
    }
    if (replaceExisting) {
        for (const df of Array.from(document.Data.DataFunctions)) {
            if (df.Name === name) { document.Data.DataFunctions.Remove(df); }
        }
        for (const tableName of Object.values(outputTables)) {
            const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
            if (document.Data.Tables.TryGetValue(tableName, out.out)) {
                document.Data.Tables.Remove(out.value!);
            }
        }
    }

    const dataFunction = document.Data.DataFunctions.AddNew(name, definition);

    // Bind inputs by parameter name. SetInput accepts only expression strings or
    // ActionDataViewDefinition — we build expressions from the live document references.
    for (const { paramName, table } of inputs.tables ?? []) {
        dataFunction.Inputs.SetInput(findInputParam(definition, paramName), buildColumnsExpression(table, Array.from(table.Columns)));
    }
    for (const { paramName, table, columns } of inputs.columns ?? []) {
        dataFunction.Inputs.SetInput(findInputParam(definition, paramName), buildColumnsExpression(table, columns));
    }
    for (const { paramName, value } of inputs.strings ?? []) {
        dataFunction.Inputs.SetInput(findInputParam(definition, paramName), `"${value.replace(/"/g, '""')}"`);
    }
    for (const { paramName, value } of inputs.integers ?? []) {
        dataFunction.Inputs.SetInput(findInputParam(definition, paramName), `${Math.trunc(value)}`);
    }
    for (const { paramName, value } of inputs.reals ?? []) {
        dataFunction.Inputs.SetInput(findInputParam(definition, paramName), `${value}`);
    }
    for (const { paramName, value } of inputs.booleans ?? []) {
        dataFunction.Inputs.SetInput(findInputParam(definition, paramName), value ? "True" : "False");
    }

    // Wire each table-typed output parameter to a new DataTable.
    for (const param of tableOutputParams) {
        const tableName = outputTables[param.Name as unknown as string];
        dataFunction.Outputs.SetTableOutput(param, new TableOutputBuilder(tableName));
    }

    // Block until the output tables are materialized so callers can immediately reference them.
    dataFunction.ExecuteSynchronously();

    const result: Record<string, Spotfire.Dxp.Data.DataTable> = {};
    for (const param of tableOutputParams) {
        const paramName = param.Name as unknown as string;
        const tableName = outputTables[paramName];
        const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
        if (!document.Data.Tables.TryGetValue(tableName, out.out)) {
            throw new Error(`Output table '${tableName}' (parameter '${paramName}') was not materialized by '${name}'.`);
        }
        result[paramName] = out.value!;
    }
    return result;
}

function buildColumnsExpression(
    table: Spotfire.Dxp.Data.DataTable,
    columns: Spotfire.Dxp.Data.DataColumn[]
): string {
    // `NameEscapedForExpression` escapes only the local identifier; the `[Table].`
    // qualifier must be prepended explicitly so the data function binds correctly
    // when the document has columns of the same name in multiple tables.
    const tableExpr = table.NameEscapedForExpression as unknown as string;
    return columns.map(c => `${tableExpr}.${c.NameEscapedForExpression as unknown as string}`).join(", ");
}

function findInputParam(
    definition: Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition,
    name: string
): Spotfire.Dxp.Data.DataFunctions.InputParameter {
    for (const p of definition.InputParameters) {
        if (p.Name === name) { return p; }
    }
    throw new Error(`Input parameter not found on data function '${definition.DisplayName}': ${name}`);
}

function collectTableOutputs(
    definition: Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition
): Spotfire.Dxp.Data.DataFunctions.OutputParameter[] {
    const tables: Spotfire.Dxp.Data.DataFunctions.OutputParameter[] = [];
    for (const p of definition.OutputParameters) {
        if (p.ParameterType === ParameterType.Table) { tables.push(p); }
    }
    if (tables.length === 0) {
        throw new Error(`Data function '${definition.DisplayName}' has no table output parameters.`);
    }
    return tables;
}
