// mods-eval grader for the portfolio tree map (task skills-v5/user-portfolio-treemap): after the agent's script has
// run, some page has a tree map whose hierarchy is the field and then the asset, whose size is the production
// (volume_boe), and whose color is the status, and every column these expressions name is in the tree map's table, so
// the data behind them is there. Returns what it found.
import { Treemap } from "spotfire/dxp/application/visuals";

function columnsIn(expression: string): string[] {
    return [...expression.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!);
}

export function grade({ document }: { document: Spotfire.Dxp.Application.Document }) {
    const found: string[] = [];
    for (const page of Array.from(document.Pages)) {
        for (const visual of Array.from(page.Visuals)) {
            const treemap = visual.As(Treemap);
            if (!treemap) {
                continue;
            }
            const table = treemap.Data.DataTableReference;
            const hierarchy = treemap.HierarchyAxis.Expression ?? "";
            const size = treemap.SizeAxis.Expression ?? "";
            const color = treemap.ColorAxis.Expression ?? "";
            const problems: string[] = [];
            const field = hierarchy.search(/\[field\]/i);
            const asset = hierarchy.search(/\[asset_(id|name)\]/i);
            if (field < 0 || asset < 0 || field > asset) {
                problems.push(`hierarchy ${JSON.stringify(hierarchy)} is not field, then asset`);
            }
            if (!/volume_boe/i.test(size)) {
                problems.push(`size ${JSON.stringify(size)} is not the production (volume_boe)`);
            }
            if (!/status/i.test(color)) {
                problems.push(`color ${JSON.stringify(color)} is not the status`);
            }
            const missing = table
                ? [...columnsIn(hierarchy), ...columnsIn(size), ...columnsIn(color)].filter((c) => !table.Columns.Contains(c))
                : ["(no data table)"];
            if (missing.length > 0) {
                problems.push(`${table?.Name ?? "the tree map"} has no column ${[...new Set(missing)].join(", ")}`);
            }
            const where = `"${visual.Title}" on "${page.Title}"`;
            if (problems.length === 0) {
                return { page: page.Title, title: visual.Title, table: table!.Name, hierarchy, size, color };
            }
            found.push(`${where}: ${problems.join("; ")}`);
        }
    }
    throw new Error(found.length ? `no tree map is right: ${found.join(" | ")}` : "the analysis has no tree map");
}
