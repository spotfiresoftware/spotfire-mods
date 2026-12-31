/**
 * @spec-id utilities.tables
 *
 * DataTable and DataColumn lookup helpers. Wrap the noisy
 * `OutParam.create(...)` + `TryGetValue(...)` pattern so call sites read as a
 * single expression and never forget the null-check.
 *
 * A table or column the user named (a parameter) that isn't there is the
 * caller's mistake, not a bug: look it up with the `tryGet*` variants and
 * return `{ error }` naming the role and what exists (`availableNames`).
 * The throwing variants are for names the mod owns, where a miss is a bug.
 *
 * The mod's own tables have a fixed name, one per role, and are rebuilt in
 * place on every run: `addOrReplaceTable` from a data source (a `DataFlow`
 * derived from the user's table, a data function's output), `writeTable` from
 * values the script computed.
 */

/**
 * Look up a DataTable by name. Throws with the list of available table names
 * when not found.
 */
export function getTableByName(
    document: Spotfire.Dxp.Application.Document,
    tableName: string
): Spotfire.Dxp.Data.DataTable {
    const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
    if (!document.Data.Tables.TryGetValue(tableName, out.out)) {
        const available = Array.from(document.Data.Tables)
            .map((t: any) => t.Name as string)
            .join(", ");
        throw new Error(`DataTable '${tableName}' not found. Available: [${available}]`);
    }
    return out.value!;
}

/**
 * Look up a DataTable by name without throwing. Returns null when absent.
 */
export function tryGetTableByName(
    document: Spotfire.Dxp.Application.Document,
    tableName: string
): Spotfire.Dxp.Data.DataTable | null {
    const out = OutParam.create(Spotfire.Dxp.Data.DataTable);
    if (!document.Data.Tables.TryGetValue(tableName, out.out)) {
        return null;
    }
    return out.value!;
}

/**
 * Look up a DataColumn by name on the given table. Throws with the list of
 * available column names when not found.
 */
export function getColumnByName(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string
): Spotfire.Dxp.Data.DataColumn {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (!table.Columns.TryGetValue(columnName, out.out)) {
        const available = Array.from(table.Columns)
            .map((c: any) => c.Name as string)
            .join(", ");
        throw new Error(
            `Column '${columnName}' not found on '${table.Name}'. Available: [${available}]`
        );
    }
    return out.value!;
}

/**
 * Look up a DataColumn by name on the given table without throwing.
 * Returns null when absent.
 */
export function tryGetColumnByName(
    table: Spotfire.Dxp.Data.DataTable,
    columnName: string
): Spotfire.Dxp.Data.DataColumn | null {
    const out = OutParam.create(Spotfire.Dxp.Data.DataColumn);
    if (!table.Columns.TryGetValue(columnName, out.out)) {
        return null;
    }
    return out.value!;
}

/** The names in a collection of tables or columns, for an `{ error }` that says what exists. */
export function availableNames(items: Iterable<{ Name: string }>): string {
    return Array.from(items, (i) => i.Name).join(", ");
}

/** The type of a column `writeTable` writes. */
export type WrittenColumnType = "string" | "number" | "integer" | "boolean" | "date" | "datetime";

/** One column of a table `writeTable` writes: its name and type. */
export interface WrittenColumn {
    name: string;
    type: WrittenColumnType;
}

/** A value `writeTable` writes: `null` is a missing value; a date is a `Date` (its UTC date and time). */
export type WrittenValue = string | number | boolean | Date | null;

/**
 * Finds the mod's table `name` and replaces its data with `source`, or adds the
 * table when there is none, and returns it. A `DataFlow` is a source too, so a
 * table derived from the user's table is rebuilt from the current arguments on
 * every run, not reused stale.
 *
 * Replacing keeps the table: the visualizations, relations and column formats on
 * it stay. Removing it and adding it again leaves the visualizations on it with
 * no table, even when the new one has the same name (checked in Spotfire).
 *
 * `source` is read once; build a new one for each call.
 */
export function addOrReplaceTable(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    source: Spotfire.Dxp.Data.DataSource
): Spotfire.Dxp.Data.DataTable {
    const existing = tryGetTableByName(document, name);
    if (existing) {
        existing.ReplaceData(source);
        return existing;
    }
    return document.Data.Tables.Add(name, source);
}

/**
 * Writes rows of values the script computed into the mod's table `name`, with
 * typed columns, and returns the table.
 *
 * - **Typed:** numbers arrive as numbers and dates as dates, so numeric axes and
 *   number formats work.
 * - **Rebuilt in place:** when a table of that name exists, its data is replaced
 *   (`ReplaceData`), so the charts, relations and column formats on it stay;
 *   removing it and adding it again leaves those charts with no table.
 *   Otherwise the table is added. Give it a fixed name, one per role.
 *
 * It writes the rows as text and reads them with fixed column types
 * (`TextFileDataSource`). Writing JavaScript numbers to an STDF or other typed
 * writer fails: a number reaches .NET as the narrowest type that holds it (3 as
 * Int32, 1.5 as Single), which a Double column rejects.
 *
 * Prefer a table derived from the user's table with transformations when they
 * can compute it (`derived-display-table.md`): it keeps lineage. Use this for
 * what they can't, such as a fit, a ranking with ties or a forecast.
 *
 * @param rows One array per row, a value per column, in the order of `columns`.
 */
export function writeTable(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    columns: WrittenColumn[],
    rows: WrittenValue[][]
): Spotfire.Dxp.Data.DataTable {
    const lines = [columns.map((c) => quoted(c.name)).join(",")];
    for (const row of rows) {
        lines.push(columns.map((c, i) => textValue(c.type, row[i] ?? null)).join(","));
    }
    const source = (): Spotfire.Dxp.Data.DataSource => {
        const stream = new System.IO.MemoryStream();
        const writer = new System.IO.StreamWriter(stream);
        writer.Write(lines.join("\n"));
        writer.Flush();
        stream.Position = 0;
        const settings = new Spotfire.Dxp.Data.Import.TextDataReaderSettings();
        settings.Separator = ",";
        settings.CultureName = "en-US";
        settings.AllowNewlinesInQuotedFields = true;
        settings.AddColumnNameRow(0);
        columns.forEach((c, i) => settings.SetDataType(i, DATA_TYPES[c.type]()));
        return new Spotfire.Dxp.Data.Import.TextFileDataSource(stream, settings);
    };
    return addOrReplaceTable(document, name, source());
}

const DATA_TYPES: Record<WrittenColumnType, () => Spotfire.Dxp.Data.DataType> = {
    string: () => Spotfire.Dxp.Data.DataType.String,
    number: () => Spotfire.Dxp.Data.DataType.Real,
    integer: () => Spotfire.Dxp.Data.DataType.Integer,
    boolean: () => Spotfire.Dxp.Data.DataType.Boolean,
    date: () => Spotfire.Dxp.Data.DataType.Date,
    datetime: () => Spotfire.Dxp.Data.DataType.DateTime
};

/** A field in quotes, quotes doubled: any text, commas and line breaks included. */
function quoted(text: string): string {
    return `"${text.replace(/"/g, '""')}"`;
}

/** A value as the reader parses it with the column's type and the en-US culture; empty for a missing value. */
function textValue(type: WrittenColumnType, value: WrittenValue): string {
    if (value === null || (typeof value === "number" && !Number.isFinite(value))) {
        return "";
    }
    switch (type) {
        case "string":
            return quoted(String(value));
        case "number":
        case "integer":
            return String(value);
        case "boolean":
            return value ? "True" : "False";
        case "date":
        case "datetime": {
            const d = value instanceof Date ? value : new Date(String(value));
            if (Number.isNaN(d.getTime())) {
                return "";
            }
            // The UTC parts, without a zone, so the value reads back as the same Date (spotfireDateToJs).
            return type === "date" ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 23).replace("T", " ");
        }
    }
}
