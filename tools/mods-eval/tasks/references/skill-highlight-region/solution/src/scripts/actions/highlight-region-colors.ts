import { BarChart, CategoryKey } from "spotfire/dxp/application/visuals";
import { DataValueCursor, IndexSet } from "spotfire/dxp/data";
import { Color } from "system/drawing";

const GRAY: [number, number, number] = [190, 190, 190];

function rgb(hex: string): [number, number, number] | null {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

/** Colors one region's bars in a bar chart and every other region gray; colors the chart by region first if needed. */
export function highlightRegionColors({ document, chart, regionColumn, region, color }: HighlightRegionColorsParameters) {
    const visual = chart ?? document.ActivePageReference?.ActiveVisualReference ?? null;
    const bars = visual?.As(BarChart);
    if (!visual || !bars) {
        return { error: "Pass a bar chart: the active visualization is not one." };
    }
    const table = bars.Data.DataTableReference;
    if (!table) {
        return { error: `The chart "${visual.Title}" has no data table.` };
    }
    const column = table.Columns.Item.get(regionColumn);
    if (!column) {
        const names = Array.from(table.Columns, (c) => c.Name).join(", ");
        return { error: `The table ${table.Name} has no column "${regionColumn}". Its columns: ${names}.` };
    }
    const highlight = rgb(color);
    if (!highlight) {
        return { error: `Pass the color as #RRGGBB, e.g. #FF8C00 for orange, not "${color}".` };
    }

    const cursor = DataValueCursor.CreateFormatted(column);
    const regions = new Set<string>();
    for (const _row of table.GetRows(new IndexSet(table.RowCount, true), cursor)) {
        if (cursor.IsCurrentValueValid) regions.add(cursor.CurrentValue);
    }
    if (!regions.has(region)) {
        return { error: `"${region}" is not a value of ${regionColumn}. The regions are: ${[...regions].sort().join(", ")}.` };
    }

    const expression = `<[${regionColumn}]>`;
    const recolored = bars.ColorAxis.Expression !== expression;
    if (recolored) bars.ColorAxis.Expression = expression;
    bars.ColorAxis.Coloring.Clear();
    for (const r of regions) {
        const [red, green, blue] = r === region ? highlight : GRAY;
        bars.ColorAxis.Coloring.SetColorForCategory(new CategoryKey(r), Color.FromArgb(red, green, blue));
    }
    return {
        chart: visual.Title,
        highlighted: region,
        color,
        gray: [...regions].filter((r) => r !== region).sort(),
        coloredByRegionNow: recolored
    };
}

RegisterEntryPoint(highlightRegionColors);
