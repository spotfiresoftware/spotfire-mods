import { Document, Page } from "spotfire/dxp/application";
import { TablePlot } from "spotfire/dxp/application/visuals";
import { DataTable } from "spotfire/dxp/data";
import { StdfFileDataSource } from "spotfire/dxp/data/import";

export interface ColumnSpec {
    name: string;
    type: "text" | "number";
}

function escapeStdf(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/\r?\n/g, "\\n");
}

/**
 * Writes the rows into the mod's own table: replaces the data of the table with that name, or adds it. Asking again
 * refreshes the same table instead of adding another. The rows are written in Spotfire's text data format.
 */
export function writeTable(document: Document, name: string, columns: ColumnSpec[], rows: (string | number)[][]): DataTable {
    const stream = new System.IO.MemoryStream();
    const writer = new System.IO.StreamWriter(stream);
    const line = (values: string[]) => writer.Write(values.join(";") + ";\r\n");
    writer.Write("\\! filetype=Spotfire.DataFormat.Text; version=1.0;\r\n");
    line(columns.map((c) => escapeStdf(c.name)));
    line(columns.map((c) => (c.type === "text" ? "String" : "Real")));
    for (const row of rows) {
        line(row.map((v) => (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v)) ? "\\?" : escapeStdf(String(v)))));
    }
    writer.Flush();
    stream.Position = 0;
    const source = new StdfFileDataSource(stream);
    const found = OutParam.create(DataTable);
    if (document.Data.Tables.TryGetValue(name, found.out)) {
        found.value.ReplaceData(source);
        return found.value;
    }
    return document.Data.Tables.Add(name, source);
}

/** The page with this title, emptied, or a new one: asking again rebuilds its visuals instead of adding more. */
export function emptiedPage(document: Document, title: string): Page {
    const existing = Array.from(document.Pages).find((p) => p.Title === title);
    if (!existing) {
        return document.Pages.AddNew(title);
    }
    for (const visual of Array.from(existing.Visuals)) {
        existing.Visuals.Remove(visual);
    }
    return existing;
}

/** A table of every column of the table, in order. */
export function addTablePlot(page: Page, table: DataTable, title: string): TablePlot {
    const plot = page.Visuals.AddNew(TablePlot);
    plot.Data.DataTableReference = table;
    plot.Title = title;
    plot.TableColumns.Clear();
    for (const column of Array.from(table.Columns)) {
        plot.TableColumns.Add(column);
    }
    return plot;
}
