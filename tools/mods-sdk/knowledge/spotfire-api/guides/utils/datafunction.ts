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

/** A service from the import context; a missing one is a bug in the script's setup, so it throws. */
function requireService<T>(
    importContext: Spotfire.Dxp.Data.Import.ImportContext,
    type: TypeRefParam<T>,
    name: string,
): JsType<T> {
    const service = importContext.GetService(type);
    if (service == null) throw new Error(`The import context has no ${name}.`);
    return service;
}

/**
 * Find a data function in the Spotfire library by its exact title, optionally
 * only among items whose description contains `descriptionContains` (for
 * example the name of the mod that ships it, when titles may repeat).
 *
 * Returns `{ error }` when no data function matches: the library item is
 * something the user or an administrator provides, so its absence is a result
 * the caller reports, not a bug.
 */
export function searchLibraryForDataFunction(
    importContext: Spotfire.Dxp.Data.Import.ImportContext,
    title: string,
    descriptionContains?: string
): Spotfire.Dxp.Data.DataFunctions.DataFunctionDefinition | { error: string } {
    const libraryManager = requireService(importContext, LibraryManager, "LibraryManager");
    const quoted = title.replace(/"/g, '\\"');
    const description = descriptionContains == null
        ? ""
        : ` AND description:"*${descriptionContains.replace(/"/g, '\\"')}*"`;
    const results = Array.from(
        libraryManager.Search(`title:"${quoted}"${description} AND type::datafunction`)
    );
    if (results.length === 0) {
        return { error: `No data function titled "${title}" in the library${descriptionContains == null ? "" : ` with "${descriptionContains}" in its description`}.` };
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
    const executorService = requireService(importContext, DataFunctionExecutorService, "DataFunctionExecutorService");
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
    const executor = requireService(importContext, DataFunctionExecutorService, "DataFunctionExecutorService");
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
 * `datafunctions/reading-data-function-outputs.md` for the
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

// ─── Persistent Data Function (action scripts) ──────────────────────────────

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
     * If true, rebuild: remove a data function with this name, add it again with these
     * inputs, and write its outputs into the existing output tables (`Outputs.SetReplaceDataOutput`),
     * so charts on them stay bound. If false (default), return the existing output tables
     * unchanged when **all** of them are present. Set to true when the inputs may have changed.
     */
    replaceExisting?: boolean;
}

/**
 * Attach a data function to the document so its outputs become refreshable DataTables.
 * For an action script; a read-only script uses `executeMultiInputDataFunction` instead.
 *
 * An output table that already exists is never removed: on a rebuild the data function
 * writes into it, because removing a table and adding it again leaves the charts on it
 * with no table. Checked in Spotfire 15.3: a rebuild keeps one data function and one
 * output table, writes the new rows into it, and the charts on it stay bound.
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
    for (const df of Array.from(document.Data.DataFunctions)) {
        if (df.Name === name) { document.Data.DataFunctions.Remove(df); }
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

    // Wire each table-typed output parameter into its table: the existing one, or a new one.
    for (const param of tableOutputParams) {
        const paramName = param.Name as unknown as string;
        const current = existing[paramName];
        if (current != null) {
            dataFunction.Outputs.SetReplaceDataOutput(param, current);
        } else {
            dataFunction.Outputs.SetTableOutput(param, new TableOutputBuilder(outputTables[paramName]));
        }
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
