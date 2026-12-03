import { Document, Page } from "spotfire/dxp/application";
import { LineChart } from "spotfire/dxp/application/visuals";
import { fieldTrend } from "../../utils/fieldTrend";

const PAGE = "Field production trend";

/** A column reference for an expression; a ] in the name is doubled. */
function ref(name: string): string {
    return `[${name.replace(/]/g, "]]")}]`;
}

/** A string literal for an expression. */
function literal(value: string): string {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** The page with this title, emptied, or a new one: asking again rebuilds the chart instead of adding another. */
function page(document: Document, title: string): Page {
    const existing = Array.from(document.Pages).find((p) => p.Title === title);
    if (!existing) {
        return document.Pages.AddNew(title);
    }
    for (const visual of Array.from(existing.Visuals)) {
        existing.Visuals.Remove(visual);
    }
    return existing;
}

/**
 * The Field production trend page: a line chart of the monthly production of each asset of one field, on the user's
 * production table, limited to the field's assets (from the register). The month axis follows the month column's
 * shape: calendar months for a date, the month numbers for a month number.
 */
function showFieldTrend(args: ShowFieldTrendParameters) {
    const { document, productionTable } = args;
    const trend = fieldTrend(args);
    if ("error" in trend) {
        return trend;
    }
    const { asset, month, volume } = trend.columns;
    const target = page(document, PAGE);
    const chart = target.Visuals.AddNew(LineChart);
    chart.Data.DataTableReference = productionTable;
    chart.Data.WhereClauseExpression = `${ref(asset)} in (${trend.assets.map(literal).join(", ")})`;
    chart.Title = `Monthly production per asset, ${trend.field}`;
    chart.XAxis.Expression = trend.monthKind === "date" ? `<BinByDateTime(${ref(month)},"Year.Month",1)>` : `<${ref(month)}>`;
    chart.YAxis.Expression = `Sum(${ref(volume)}) as [Production]`;
    chart.ColorAxis.Expression = `<${ref(asset)}>`;
    document.ActivePageReference = target;
    return { page: PAGE, field: trend.field, assets: trend.assets.length, monthKind: trend.monthKind, x: chart.XAxis.Expression };
}

RegisterEntryPoint(showFieldTrend);
