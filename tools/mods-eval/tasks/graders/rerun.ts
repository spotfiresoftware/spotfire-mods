// mods-eval grader: runs the agent's script a second time with the same arguments, in the same transaction, and
// fails when the second run added anything: a page, a visualization, a marking, a data table, a column, a relation,
// a filtering scheme, a bookmark or a document property. Use it for "asking again must not give me a second ...".
// Returns the counts before and after the second run, and what the second run returned.
import { DataPropertyClass } from "spotfire/dxp/data";

type Counts = Record<string, number>;

function counts(document: Spotfire.Dxp.Application.Document): Counts {
    const c: Counts = {};
    const add = (key: string, n: number) => {
        c[key] = n;
    };
    const pages = Array.from(document.Pages);
    add("pages", pages.length);
    for (const page of pages) {
        add(`visualizations on "${page.Title}"`, Array.from(page.Visuals).length);
    }
    add("markings", Array.from(document.Data.Markings).length);
    const tables = Array.from(document.Data.Tables);
    add("data tables", tables.length);
    for (const table of tables) {
        add(`columns of ${table.Name}`, Array.from(table.Columns).length);
    }
    add("relations", Array.from(document.Data.Relations).length);
    add("filtering schemes", Array.from(document.FilteringSchemes).length);
    add("bookmarks", Array.from(document.Bookmarks).length);
    add("document properties", Array.from(document.Data.Properties.GetProperties(DataPropertyClass.Document)).length);
    return c;
}

export function grade({ document, rerun }: { document: Spotfire.Dxp.Application.Document; args: unknown; rerun: () => unknown }) {
    const before = counts(document);
    const second = rerun();
    const after = counts(document);
    const grew = Object.keys(after).filter((k) => after[k]! > (before[k] ?? 0));
    if (grew.length > 0) {
        throw new Error(`running it again added: ${grew.map((k) => `${k} ${before[k] ?? 0} -> ${after[k]}`).join("; ")}`);
    }
    return { before, after, second };
}
