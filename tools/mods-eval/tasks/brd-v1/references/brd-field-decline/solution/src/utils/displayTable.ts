import { Document } from "spotfire/dxp/application";
import { DataTable } from "spotfire/dxp/data";
import { StdfFileDataSource } from "spotfire/dxp/data/import";

export interface DisplayColumn {
    name: string;
    type: "String" | "Integer" | "Real";
}

function escape(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/\r?\n/g, "\\n");
}

/**
 * Writes rows into a table the mod owns, by name: replaces its data when it exists already, so asking again adds no
 * second table. The rows come from the shared computation, run on the user's tables by the action script itself.
 */
export function writeDisplayTable(document: Document, name: string, columns: DisplayColumn[], rows: (string | number | null)[][]): DataTable {
    const stream = new System.IO.MemoryStream();
    const writer = new System.IO.StreamWriter(stream);
    const line = (values: string[]) => writer.Write(values.join(";") + ";\r\n");
    writer.Write("\\! filetype=Spotfire.DataFormat.Text; version=1.0;\r\n");
    line(columns.map((c) => escape(c.name)));
    line(columns.map((c) => (c.type === "Integer" ? "Int" : c.type)));
    for (const row of rows) {
        line(row.map((v) => (v === null || (typeof v === "number" && !Number.isFinite(v)) ? "\\?" : escape(String(v)))));
    }
    writer.Flush();
    stream.Position = 0;
    const source = new StdfFileDataSource(stream);
    const existing = OutParam.create(DataTable);
    if (document.Data.Tables.TryGetValue(name, existing.out)) {
        existing.value.ReplaceData(source);
        return existing.value;
    }
    return document.Data.Tables.Add(name, source);
}
