/**
 * @spec-id utilities.dataflow
 *
 * DataFlow building, DataRowReader parsing, and column inspection utilities.
 */

import { getColumnByName } from "./tables";

const { Dictionary, List } = System.Collections.Generic;
const { AddColumnsSettings, DataFlowBuilder, DataSourcePromptMode, DataColumnSignature, DataType, JoinType } = Spotfire.Dxp.Data;
const { DataTableDataSource } = Spotfire.Dxp.Data.Import;
const { AddCalculatedColumnTransformation, PivotTransformation, ColumnAggregation } = Spotfire.Dxp.Data.Transformations;

/**
 * Read all rows from a DataRowReader into an array of plain objects.
 * Handles null values via HasValidValue check.
 *
 * Values are returned as their raw `.ValidValue` — a JS `string`/`number`/
 * `boolean` for scalar column types, and a `System.DateTime` for `Date` /
 * `DateTime` / `Time` columns. To convert a `System.DateTime` value to a
 * JS millisecond timestamp (or `Date`), use `spotfireDateToMs` /
 * `spotfireDateToJs` below — do NOT call `new Date(String(value))`
 * directly; `System.DateTime`'s stringification is engine-dependent and
 * often unparseable by the JS `Date` constructor.
 */
export function readDataFromReader(reader: Spotfire.Dxp.Data.DataRowReader): Record<string, unknown>[] {
    const results: Record<string, unknown>[] = [];

    const cols: { [key: string]: Spotfire.Dxp.Data.DataRowReaderColumn } = {};
    for (const col of reader.Columns) {
        cols[col.Name] = col;
    }

    while (reader.MoveNext()) {
        const row: Record<string, unknown> = {};
        for (const colName of Object.keys(cols)) {
            const dataValue = cols[colName].Cursor.CurrentDataValue;
            row[colName] = dataValue.HasValidValue ? dataValue.ValidValue : null;
        }
        results.push(row);
    }

    return results;
}

/**
 * .NET epoch (0001-01-01 UTC) → Unix epoch (1970-01-01 UTC) offset,
 * measured in `System.DateTime` ticks (100-nanosecond intervals).
 * `Ticks - _TICKS_AT_UNIX_EPOCH` yields ticks since 1970; divide by
 * 10_000 to get milliseconds.
 */
const _TICKS_AT_UNIX_EPOCH = 621_355_968_000_000_000;

/**
 * Convert a Spotfire DataFlow date-column value to a JS millisecond
 * timestamp (or 0 when the value is null / unparseable).
 *
 * DataFlow-column reads (`readDataFromReader`, direct
 * `Cursor.CurrentDataValue.ValidValue`) return `System.DateTime`
 * instances for `Date` / `DateTime` / `Time` columns. Three ways to
 * convert; this helper tries them in order:
 *
 *   1. **`.Ticks` accessor** — 100-ns intervals since 0001-01-01 UTC.
 *      Authoritative; engine-independent. This is the intended path.
 *   2. **`.ToString("o")`** — .NET's round-trip ISO-8601 format, which
 *      the JS `Date` constructor parses reliably. Used when the
 *      wrapper hides `.Ticks` but exposes `.ToString`.
 *   3. **`new Date(String(value))`** — last resort. May return NaN on
 *      engines where `System.DateTime`'s default `toString()` is not
 *      ISO-parseable; this helper returns 0 in that case.
 *
 * Never call `new Date(String(dateColumnValue))` directly — that's the
 * failure mode this helper exists to prevent (a `Date` column that
 * `String()`s to something like `"System.DateTime"` or a culture-
 * specific format silently produces NaN, which downstream comparisons
 * misinterpret as `1970-01-01`).
 *
 * Returns 0 for null / undefined / unparseable input; callers that
 * need to distinguish "epoch" from "no value" should null-check the
 * raw column value themselves before calling.
 */
export function spotfireDateToMs(value: unknown): number {
    if (value == null) return 0;
    if (value instanceof Date) return value.getTime();
    const dt = value as { Ticks?: number | bigint; ToString?: (fmt?: string) => string };
    if (dt.Ticks != null) {
        return Math.floor((Number(dt.Ticks) - _TICKS_AT_UNIX_EPOCH) / 10_000);
    }
    if (typeof dt.ToString === "function") {
        const t = new Date(dt.ToString("o")).getTime();
        if (!Number.isNaN(t)) return t;
    }
    const t = new Date(String(value)).getTime();
    return Number.isNaN(t) ? 0 : t;
}

/**
 * Convert a Spotfire DataFlow date-column value to a JS `Date`, or
 * `null` when the value is null / unparseable. Parallel to
 * `spotfireDateToMs` but preserves the null / epoch distinction that
 * the ms variant flattens to 0.
 */
export function spotfireDateToJs(value: unknown): Date | null {
    if (value == null) return null;
    if (value instanceof Date) return value;
    const dt = value as { Ticks?: number | bigint; ToString?: (fmt?: string) => string };
    if (dt.Ticks != null) {
        return new Date(Math.floor((Number(dt.Ticks) - _TICKS_AT_UNIX_EPOCH) / 10_000));
    }
    if (typeof dt.ToString === "function") {
        const d = new Date(dt.ToString("o"));
        if (!Number.isNaN(d.getTime())) return d;
    }
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Build a DataFlow from a DataFlowBuilder, execute it, and return all rows.
 * Disposes reader and connection automatically.
 */
export function buildAndExecuteFlow(
    dfb: Spotfire.Dxp.Data.DataFlowBuilder,
    importContext: Spotfire.Dxp.Data.Import.ImportContext
): Record<string, unknown>[] {
    const dataFlow = dfb.Build();
    const conn = dataFlow.Connect(importContext, DataSourcePromptMode.None);
    const reader = conn.ExecuteQuery2();

    try {
        return readDataFromReader(reader);
    } finally {
        reader.Dispose();
        conn.Dispose();
    }
}

/**
 * Inspect available columns at any stage of a data source / data flow.
 * Returns an array of { name, dataType } objects.
 */
export function getDataSourceColumns(
    dataSource: Spotfire.Dxp.Data.DataSource,
    importContext: Spotfire.Dxp.Data.Import.ImportContext
): { name: string; dataType: string }[] {
    const conn = dataSource.Connect(importContext, DataSourcePromptMode.None);
    const reader = conn.ExecuteQuery2();
    const columns: { name: string; dataType: string }[] = [];
    try {
        for (const col of reader.Columns) {
            columns.push({ name: col.Name as string, dataType: col.DataType.Name as string });
        }
    } finally {
        reader.Dispose();
        conn.Dispose();
    }
    return columns;
}

/**
 * Get all columns from a data table as { name, dataType } pairs.
 */
export function getTableColumns(
    table: Spotfire.Dxp.Data.DataTable
): { name: string; dataType: string }[] {
    const columns: { name: string; dataType: string }[] = [];
    for (const col of table.Columns) {
        columns.push({ name: col.Name as string, dataType: col.DataType.Name as string });
    }
    return columns;
}

/**
 * Create a DataFlowBuilder starting from an existing data table.
 */
export function createFlowFromTable(
    table: Spotfire.Dxp.Data.DataTable,
    importContext: Spotfire.Dxp.Data.Import.ImportContext
): Spotfire.Dxp.Data.DataFlowBuilder {
    const ds = new DataTableDataSource(table);
    return new DataFlowBuilder(ds, importContext);
}

/**
 * Add a calculated column to a DataTable via the in-transaction
 * `Columns.AddCalculatedColumn` API, guarded by a `TryGetValue` check so
 * repeated invocations are idempotent.
 *
 * Safe to call from action scripts (which run inside an ambient transaction).
 * For pipelines that build a DataTable from scratch via DataFlowBuilder, use
 * `addCalculatedColumnTransformation` instead.
 *
 * Cross-table caveat: calculated-column expressions cannot reference other
 * tables with `[OtherTable].[col]` syntax — that is allowed only in axis
 * expressions. Also: never name the column the same as a column it references
 * (triggers "Circular reference found").
 *
 * Returns true when the column was added, false when it already existed.
 */
export function addOrUpdateCalculatedColumn(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string,
    expression: string
): boolean {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (table.Columns.TryGetValue(columnName, out.out)) {
        return false;
    }
    table.Columns.AddCalculatedColumn(columnName, expression);
    return true;
}

/**
 * Add a calculated column to a DataTable via `AddCalculatedColumnTransformation`.
 * Opens a new transaction — DO NOT call from inside an action script (will
 * throw "Attempt to create a transaction snapshot inside a transient
 * transaction"). Use `addOrUpdateCalculatedColumn` there instead.
 *
 * Intended for non-action-script callers building data pipelines.
 *
 * Returns true when the column was added, false when it already existed.
 */
export function addCalculatedColumnTransformation(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string,
    expression: string
): boolean {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (table.Columns.TryGetValue(columnName, out.out)) {
        return false;
    }
    const tx = new AddCalculatedColumnTransformation(columnName, expression);
    table.AddTransformation(tx);
    return true;
}

/**
 * Add a string-valued constant column to a DataFlow via
 * `AddCalculatedColumnTransformation`. Names the "collapse trick" idiom
 * (a `_GroupAll = "ALL"` column used as the sole identity column of a
 * downstream `PivotTransformation`, which then folds every source row into a
 * single output row).
 *
 * Use directly on a `DataFlowBuilder`, not on a materialized `DataTable`. The
 * `value` is quoted and embedded-quotes are doubled per Spotfire expression-
 * literal escaping.
 *
 * Example — collapse every row of `sourceTable` to one row:
 *   const dfb = new DataFlowBuilder(new DataTableDataSource(sourceTable), importContext);
 *   addConstantColumn(dfb, "_GroupAll", "ALL");
 *   // ...AddCalculatedColumnTransformation for per-row indicators...
 *   addPivotTransformation(dfb, {
 *       identity: [{ name: "_GroupAll", type: DataType.String }],
 *       transfer: [{ name: "Failed", type: DataType.Integer, aggregation: "Sum" }],
 *   });
 *
 * See snippets/dataflow.md § "Deriving Display Tables from an Existing DataTable".
 */
export function addConstantColumn(
    dfb: Spotfire.Dxp.Data.DataFlowBuilder,
    columnName: string,
    value: string
): void {
    const literal = `"${value.replace(/"/g, '""')}"`;
    dfb.AddTransformation(new AddCalculatedColumnTransformation(columnName, literal));
}

export interface PivotColumn {
    name: string;
    type: Spotfire.Dxp.Data.DataType;
}

export interface PivotTransfer extends PivotColumn {
    /**
     * Spotfire aggregation method name (e.g., "Sum", "Avg", "Median", "Count",
     * "First", "Last"). Passed directly to `ColumnAggregation`'s second arg.
     */
    aggregation: string;
}

export interface PivotOptions {
    /**
     * Columns that uniquely identify each output row. Required, non-empty.
     * For the single-row "collapse" idiom, pass a single constant column
     * created via `addConstantColumn(dfb, "_GroupAll", "ALL")`.
     */
    identity: ReadonlyArray<PivotColumn>;
    /**
     * Columns to spread into per-value output columns ("cross-tab"). Default:
     * empty (no spread, all aggregations land as single columns named by
     * `transferNamingExpression`). When non-empty, `transferNamingExpression`
     * MUST contain `%C` to avoid output-column name collisions across category
     * values.
     */
    category?: ReadonlyArray<PivotColumn>;
    /**
     * Aggregations that survive into the output table. ALWAYS declared here —
     * NOT in `valueColumns`. Per `PivotTransformation`'s api.d.ts contract,
     * `ValueColumns` is ignored when `CategoryColumns` is empty (and even when
     * it is not, `TransferColumns` is the slot whose aggregations preserve the
     * original column names via `%T`).
     */
    transfer: ReadonlyArray<PivotTransfer>;
    /**
     * Output-column naming template. Default `"%T"` (preserve original short
     * names) — correct ONLY when `category` is empty. When `category` is
     * non-empty, override with a template that includes `%C` (e.g.,
     * `"%T for %C"` or `"%M(%T) for %C"`).
     */
    transferNamingExpression?: string;
}

/**
 * Add a `PivotTransformation` to a DataFlow via a typed-options surface that
 * hides the .NET `List<DataColumnSignature>` / `List<ColumnAggregation>`
 * ceremony AND removes three load-bearing footguns by signature:
 *
 *   1. Aggregations live in `transfer`, never in a separate "value columns"
 *      slot — so the "put sums in `ValueColumns` and watch them silently
 *      disappear when `CategoryColumns` is empty" trap is impossible.
 *   2. `category` defaults to empty (the common single-row collapse case) and
 *      is always constructed as an empty List, not null, regardless.
 *   3. `transferNamingExpression` defaults to `"%T"` so the output column
 *      names match the input names by default (the desired behavior for the
 *      single-row collapse).
 *
 * Single-row collapse (every source row → one output row):
 *   addConstantColumn(dfb, "_GroupAll", "ALL");
 *   addPivotTransformation(dfb, {
 *       identity: [{ name: "_GroupAll", type: DataType.String }],
 *       transfer: [
 *           { name: "Failed", type: DataType.Integer, aggregation: "Sum" },
 *           { name: "Total",  type: DataType.Integer, aggregation: "Sum" },
 *       ],
 *   });
 *
 * Per-category aggregation (one output row per category value):
 *   addPivotTransformation(dfb, {
 *       identity: [{ name: "well_id", type: DataType.String }],
 *       transfer: [{ name: "barrels", type: DataType.Real, aggregation: "Sum" }],
 *   });
 *
 * Cross-tab (categories spread into per-value columns — needs `%C` template):
 *   addPivotTransformation(dfb, {
 *       identity: [{ name: "month", type: DataType.Date }],
 *       category: [{ name: "well_id", type: DataType.String }],
 *       transfer: [{ name: "barrels", type: DataType.Real, aggregation: "Sum" }],
 *       transferNamingExpression: "%T for %C",
 *   });
 *
 * See snippets/dataflow.md § "Deriving Display Tables from an Existing DataTable".
 */
export function addPivotTransformation(
    dfb: Spotfire.Dxp.Data.DataFlowBuilder,
    options: PivotOptions
): void {
    if (options.identity.length === 0) {
        throw new Error("addPivotTransformation: `identity` must contain at least one column.");
    }
    if (options.transfer.length === 0) {
        throw new Error("addPivotTransformation: `transfer` must contain at least one aggregation.");
    }

    const pivot = new PivotTransformation();

    const idList = new List(DataColumnSignature);
    for (const c of options.identity) {
        idList.Add(new DataColumnSignature(c.name, c.type));
    }
    pivot.IdentityColumns = idList;

    const catList = new List(DataColumnSignature);
    for (const c of options.category ?? []) {
        catList.Add(new DataColumnSignature(c.name, c.type));
    }
    pivot.CategoryColumns = catList;

    const transferList = new List(ColumnAggregation);
    for (const t of options.transfer) {
        transferList.Add(new ColumnAggregation(new DataColumnSignature(t.name, t.type), t.aggregation));
    }
    pivot.TransferColumns = transferList;

    pivot.TransferNamingExpression = options.transferNamingExpression ?? "%T";

    dfb.AddTransformation(pivot);
}

/**
 * Look up a supporting DataTable by deterministic name; build and import it on
 * first call, reuse it on subsequent calls (idempotent across repeated insight
 * clicks and shared across sibling cards from the same agent).
 *
 * `buildFlow` is called lazily — only when the table is absent — so an
 * expensive pipeline is not rebuilt on every reuse.
 *
 * Reserved for the Live Preview / Recommendation phase (mutates the document).
 * Never use `CreateUniqueName` for shared supporting tables — that defeats reuse.
 *
 * Do NOT pass a `buildFlow` that wraps a Python data function via
 * `executeMultiInputDataFunction(...)` + `readRowsAsSbdfFileDataSource(reader, dataManager)`.
 * That composition severs data lineage to the data function — the resulting
 * supporting table is a one-shot SBDF import with no link back to the source
 * columns, so the user cannot inspect or refresh it. For data-function outputs
 * in action scripts use `addPersistentDataFunction` instead — see
 * `snippets/datafunctions.md` § Sharing inputs between Insight and Action phases.
 *
 * See snippets/dataflow.md § "Reusing the Insight Phase DataFlow in the Action Script".
 */
export function getOrCreateSupportingTable(
    document: Spotfire.Dxp.Application.Document,
    tableName: string,
    buildFlow: () => Spotfire.Dxp.Data.DataFlow
): Spotfire.Dxp.Data.DataTable {
    const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
    if (document.Data.Tables.TryGetValue(tableName, out.out)) {
        return out.value!;
    }
    const dataFlow = buildFlow();
    return document.Data.Tables.Add(tableName, dataFlow);
}

/**
 * Join a subset of columns from `rightTable` onto `destinationTable` via
 * `DataTable.AddColumns` with a `LeftOuterJoin`. Idempotent — bails out if any
 * column from `keepColumns` is already present on the destination.
 *
 * - `joinKey` maps `destinationKeyColumn` on the destination to
 *   `rightKeyColumn` on the right-hand table.
 * - `keepColumns` is the allow-list of right-hand columns to surface on the
 *   destination. Every other right-hand column is added to the
 *   `ignoredColumns` list so the destination table does not balloon with
 *   internal scratch columns — except the right-hand join key, which is
 *   never ignored (gotcha 6 below).
 *
 * Returns `true` when the join was newly added, `false` when an earlier
 * invocation had already added it.
 *
 * Pre-condition: caller already registered a `Relation` between the two tables
 * via {@link ensureRelation} (so cross-table marking propagates) — this helper
 * exposes the columns to source-bound axis expressions, which the relation
 * alone cannot do.
 *
 * Encapsulates five `AddColumns` API gotchas that all live below the level of
 * a TypeScript compile error and that an LLM bypasses the helper to avoid at
 * its peril:
 *
 * 1. The map must be `Dictionary<DataColumnSignature, DataColumnSignature>`
 *    constructed via `new Dictionary(DataColumnSignature, DataColumnSignature)`
 *    per ClearScript's open-generic-instantiation convention. A plain `{}` or
 *    JavaScript `Map` throws at runtime.
 * 2. The ignored-columns list must be `List<DataColumnSignature>` constructed
 *    via `new List(DataColumnSignature)`. A plain `[]` throws.
 * 3. The `dataSource` argument is `DataSource`, not `DataTable` — wrap the
 *    right-hand table with `new DataTableDataSource(rightTable)`.
 * 4. `JoinType.LeftOuterJoin` is a static readonly read as a value;
 *    `new JoinType.LeftOuterJoin()` throws.
 * 5. `AddColumnsSettings` has multiple overloads — pick the
 *    `(map, joinType, ignoredColumns)` overload whenever the destination needs
 *    only a subset of the right-hand columns; the no-ignored-list overloads
 *    copy every right-hand column and balloon the destination.
 * 6. Never put the right-hand join key in `ignoredColumns`. Spotfire merges it
 *    with the destination's key by itself, so it does not duplicate the
 *    destination's key; ignoring it instead empties the destination table (no
 *    columns, no rows, no error). Verified in Spotfire 74.0.
 *
 * `LeftOuterJoin` is hard-coded because the recommendation phase almost always
 * wants entities without a matching right-hand row preserved with null values
 * — silently dropping them via `InnerJoin` changes what the user sees and
 * breaks the contract that source-bound visualizations show every entity. When
 * `InnerJoin` is the deliberate design, call `AddColumns` directly at the call
 * site and record the choice in the TDD's Section 1.4 assumptions per
 * `brs-to-tdd/patterns/join-flags-on-source.md`.
 *
 * See snippets/dataflow.md § "Worked example: join a per-entity metrics table
 * onto its source" for the prose context, the downstream-cascade enumeration
 * (CSV-of-IDs script parameters and calc-column kludges become obsolete
 * together), and `brs-to-tdd/patterns/join-flags-on-source.md` for when to
 * apply this pattern in a TDD.
 */
export function ensureColumnsJoinedOntoTable(
    destinationTable: Spotfire.Dxp.Data.DataTable,
    rightTable: Spotfire.Dxp.Data.DataTable,
    joinKey: { destinationKeyColumn: string; rightKeyColumn: string },
    keepColumns: readonly string[]
): boolean {
    // Idempotency probe — any keep-column on the destination means the join
    // was already added on a prior invocation.
    const probe = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    for (const name of keepColumns) {
        if (destinationTable.Columns.TryGetValue(name, probe.out)) return false;
    }
    const map = new Dictionary(DataColumnSignature, DataColumnSignature);
    map.Add(
        new DataColumnSignature(getColumnByName(destinationTable, joinKey.destinationKeyColumn)),
        new DataColumnSignature(getColumnByName(rightTable, joinKey.rightKeyColumn))
    );
    // Ignore every right-hand column outside the keep-set so the destination
    // does not balloon. The right-hand join key stays out of the ignored list:
    // Spotfire merges it with the destination's key, and ignoring it empties
    // the destination table.
    const keep = new Set<string>([joinKey.rightKeyColumn, ...keepColumns]);
    const ignored = new List(DataColumnSignature);
    for (const col of rightTable.Columns) {
        if (!keep.has(String(col.Name))) ignored.Add(new DataColumnSignature(col));
    }
    const settings = new AddColumnsSettings(map, JoinType.LeftOuterJoin, ignored);
    destinationTable.AddColumns(new DataTableDataSource(rightTable), settings);
    return true;
}

/**
 * Stream the rows from a `DataRowReader` into an SBDF-backed in-memory
 * `DataSource` via `DataManager.CreateDataWriter(SbdfDataWriter)`. Used by the
 * Insight phase to feed data-function output (or any other reader-shaped
 * source) into a new `DataFlowBuilder` when the document cannot be mutated.
 *
 * Streams directly from the reader to a `MemoryStream` — does not materialize
 * the rows in JavaScript memory. The SBDF format preserves column data types,
 * so downstream axis expressions like `Sum([gap_pct])` work as expected.
 *
 * **Single-use.** The returned `DataSource` can drive exactly one `DataFlow`.
 * `SbdfFileDataSource` takes ownership of the underlying stream and closes it
 * after the consuming `DataFlow` finishes; building a second `DataFlowBuilder`
 * against the same `DataSource` raises `Cannot access a closed Stream`. When
 * one data-function execution must feed multiple sequential `DataFlow`s (e.g.
 * one pass-through flow for typed rows + one transformed flow for headline
 * aggregates that the SVG thumbnail consumes), use {@link readReaderAsSbdfStream}
 * instead.
 *
 * Insight phase only. Do NOT use in Live Preview / Recommendation phases —
 * there, attach the data function persistently via `addPersistentDataFunction`
 * so the output remains a refreshable, lineage-preserving DataTable. This rule
 * also applies transitively: do not hide a `readRowsAsSbdfFileDataSource(...)`
 * call inside a `buildXxxDataFlow()` helper that an action script then passes
 * to `getOrCreateSupportingTable` — the resulting supporting table would be a
 * one-shot SBDF import with no lineage back to the data function, so the user
 * cannot inspect or refresh it from *Data > Data Functions*.
 */
export function readRowsAsSbdfFileDataSource(
    dataRowReader: Spotfire.Dxp.Data.DataRowReader,
    dataManager: Spotfire.Dxp.Data.DataManager
): Spotfire.Dxp.Data.DataSource {
    const sbdfStream = new System.IO.MemoryStream();
    const sbdfWriter = dataManager.CreateDataWriter(
        Spotfire.Dxp.Data.Export.DataWriterTypeIdentifiers.SbdfDataWriter
    );
    sbdfWriter.Write(sbdfStream, dataRowReader);
    sbdfStream.Seek(0, System.IO.SeekOrigin.Begin);
    return new Spotfire.Dxp.Data.Import.SbdfFileDataSource(sbdfStream);
}

/**
 * Stream a `DataRowReader` into an in-memory SBDF buffer once and return a
 * factory that wraps the captured bytes in a fresh `SbdfFileDataSource` per
 * call, so the same data-function output can drive multiple sequential
 * `DataFlow`s.
 *
 * Returns `{ createSource, dispose }` instead of a single `DataSource` because
 * `SbdfFileDataSource` takes ownership of its stream and closes it after the
 * consuming `DataFlow` finishes — sharing or rewinding a single `MemoryStream`
 * raises `Cannot access a closed Stream` on the second use. Each
 * `createSource()` call therefore copies the captured bytes into a brand-new
 * `MemoryStream`.
 *
 * Use this (rather than {@link readRowsAsSbdfFileDataSource}) whenever one
 * data-function execution needs to feed two or more `DataFlow`s — most
 * commonly when the Insight phase reads typed rows AND applies a shared
 * transformation helper for cross-phase parity (the same helper the
 * Recommendation phase calls against the persisted data-function output table
 * via `addPersistentDataFunction`). See `snippets/dataflow.md` § "Handling
 * Data Function Output by Phase" for the canonical cross-phase pattern.
 *
 * Insight phase only — same lineage / refreshability constraints as
 * {@link readRowsAsSbdfFileDataSource}.
 *
 * **ClearScript host-object pitfalls.** The intermediate `BinaryWriter` is
 * required because the only `MemoryStream` / `Stream` members exposed by the
 * Spotfire ambient `System.IO` surface are the no-arg `MemoryStream()` ctor,
 * `ToArray()`, `Length`, and `Position`. Specifically, none of the following
 * are reachable from script:
 *
 *   - `new System.IO.MemoryStream(byte[], bool)` → `Type 'System.IO.MemoryStream' has no constructor that matches the specified arguments`
 *   - `byte[].Length`                            → `The property get method is unavailable or inaccessible`
 *   - `Stream.Write(byte[], int, int)`           → `Stream.Write is not a function`
 *
 * `BinaryWriter.Write(byte[])` is the only single-overload, fully-typed way
 * to populate the fresh stream from a captured `byte[]` without `as any`
 * casts.
 */
export function readReaderAsSbdfStream(
    dataRowReader: Spotfire.Dxp.Data.DataRowReader,
    dataManager: Spotfire.Dxp.Data.DataManager
): {
    createSource: () => Spotfire.Dxp.Data.DataSource;
    dispose: () => void;
} {
    const writeStream = new System.IO.MemoryStream();
    const sbdfWriter = dataManager.CreateDataWriter(
        Spotfire.Dxp.Data.Export.DataWriterTypeIdentifiers.SbdfDataWriter
    );
    sbdfWriter.Write(writeStream, dataRowReader);
    const bytes = writeStream.ToArray();

    return {
        createSource: () => {
            const fresh = new System.IO.MemoryStream();
            const bw = new System.IO.BinaryWriter(fresh);
            bw.Write(bytes);
            bw.Flush();
            fresh.Position = 0;
            return new Spotfire.Dxp.Data.Import.SbdfFileDataSource(fresh);
        },
        dispose: () => {
            /* captured byte[] is GC-managed; nothing to release explicitly. */
        },
    };
}
