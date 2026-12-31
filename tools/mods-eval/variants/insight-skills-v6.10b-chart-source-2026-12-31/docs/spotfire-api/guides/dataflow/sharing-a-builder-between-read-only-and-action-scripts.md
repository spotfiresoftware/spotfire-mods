---
name: "dataflow/sharing-a-builder-between-read-only-and-action-scripts"
title: "Sharing a builder between a read-only script and an action script"
version: "1.0.0"
---

## Sharing a builder between a read-only script and an action script

> **Design-level pattern:** see [`read-only-analysis.md`](../../../design-patterns/read-only-analysis.md) for when to apply this.

A skill often needs the same computation twice:
- once in a **read-only script**, which returns the figures to the AI;
- once in an **action script**, which materialises them as a table the user can
  chart and audit.

Write the computation **once**, as a builder function in `src/utils/<domain>.ts`
that returns a `DataFlowBuilder`, and call it from both scripts:

- The read-only script runs the flow and reads the rows: `buildAndExecuteFlow`
  from [`utils/dataflow.ts`](../utils/dataflow.ts).
- The action script adds the same flow as a table: `addOrReplaceTable` from
  [`utils/tables.ts`](../utils/tables.ts). The name is fixed, so every run finds
  the same table and replaces its data, also when it runs with other columns, and
  the charts on it stay bound. It then relates the table to the source table with
  `ensureRelation`, from [`utils/relations.ts`](../utils/relations.ts), which
  also moves the relation to a new key column.

Both scripts get the `ImportContext` from the document with `getImportContext`
([`utils/services.ts`](../utils/services.ts)). A read-only script receives
`document`, a snapshot of the analysis, but no `application`.

Rules:
- **Share the builder, not the built flow.** Each script builds its own
  `DataFlow`; a flow cannot be passed between scripts.
- **Every input comes from a parameter.** The table, the columns and the threshold
  arrive as parameters of both scripts, and the skill passes the same values to
  both. A literal in one script and a parameter in the other makes the chart
  disagree with the figures the AI reported.
- **Return figures ready to quote.** Round in the script, sort in the script,
  compute the totals and the counts in the script. The skill quotes them; the
  model computes nothing.
- **Keep the result small.** Return the entities that matter (below the
  threshold, the lowest 10) and counts, not every row: the result goes into the
  AI's context.
- **Check the inputs and return `{ error }`.** A wrong column name is the AI's
  mistake to fix, so say which columns exist. `Columns.Item.get` throws for a
  missing name; check with `Contains` first.

### `src/utils/margin.ts`

```typescript
import { columnRef } from "./axes";
import { addPivotTransformation, createFlowFromTable } from "./dataflow";

const { AddCalculatedColumnTransformation } = Spotfire.Dxp.Data.Transformations;

/** The inputs that identify one margin computation. Every one comes from a script parameter. */
export interface MarginFlowOptions {
    sourceTable: Spotfire.Dxp.Data.DataTable;
    importContext: Spotfire.Dxp.Data.Import.ImportContext;
    entityColumn: string;
    salesColumn: string;
    costColumn: string;
}

/** The computed columns, besides the entity column and the summed sales and cost columns. */
export const MARGIN_COLUMN = "Margin";

/** The name of the materialised table: fixed, so every script and every run finds the same table. */
export const MARGIN_TABLE_NAME = "Margin by entity";

/**
 * The single definition of the margin computation: one row per entity, with the summed sales and cost and
 * the margin as a fraction of sales. The read-only script reads the rows; the action script materialises the
 * same flow as a table. Returns the builder, so each script builds its own flow.
 */
export function buildMarginFlow(opts: MarginFlowOptions): Spotfire.Dxp.Data.DataFlowBuilder {
    const columns = opts.sourceTable.Columns;
    const dfb = createFlowFromTable(opts.sourceTable, opts.importContext);
    addPivotTransformation(dfb, {
        identity: [{ name: opts.entityColumn, type: columns.Item.get(opts.entityColumn)!.DataType }],
        transfer: [
            { name: opts.salesColumn, type: columns.Item.get(opts.salesColumn)!.DataType, aggregation: "Sum" },
            { name: opts.costColumn, type: columns.Item.get(opts.costColumn)!.DataType, aggregation: "Sum" },
        ],
    });
    const sales = columnRef(opts.salesColumn);
    dfb.AddTransformation(
        new AddCalculatedColumnTransformation(
            MARGIN_COLUMN,
            `If(${sales} <> 0, (${sales} - ${columnRef(opts.costColumn)}) / ${sales})`
        )
    );
    return dfb;
}

/** Checks that the columns exist and are of the right kind; returns the problem, or null. */
export function checkMarginColumns(opts: Omit<MarginFlowOptions, "importContext">): string | null {
    const columns = opts.sourceTable.Columns;
    for (const name of [opts.entityColumn, opts.salesColumn, opts.costColumn]) {
        if (!columns.Contains(name)) {
            const names = Array.from(columns, (c) => c.Name).join(", ");
            return `The table ${opts.sourceTable.Name} has no column "${name}". Pass one of its columns: ${names}.`;
        }
    }
    for (const name of [opts.salesColumn, opts.costColumn]) {
        if (!columns.Item.get(name)!.DataType.IsNumeric) {
            return `The column "${name}" is not numeric. Pass a numeric column for the sales and the cost.`;
        }
    }
    return null;
}
```

### `src/scripts/tools/margin-by-entity.ts` (read-only)

```typescript
import { buildAndExecuteFlow } from "../../utils/dataflow";
import { buildMarginFlow, checkMarginColumns, MARGIN_COLUMN } from "../../utils/margin";
import { getImportContext } from "../../utils/services";

interface EntityMargin {
    name: string;
    sales: number;
    cost: number;
    marginPercent: number | null;
}

/** What the script returns to the AI that runs it: the figures the skill quotes, already rounded. */
interface MarginByEntityResult {
    entityCount: number;
    /** The entities below the threshold, from the lowest margin. */
    belowThreshold: EntityMargin[];
    /** The lowest margins, at most 10, whether below the threshold or not. */
    lowest: EntityMargin[];
    totalSales: number;
    totalCost: number;
    overallMarginPercent: number | null;
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** A read-only script: it reads a snapshot of the analysis and returns its result to the AI. */
function marginByEntity({
    document,
    dataTable,
    entityColumn,
    salesColumn,
    costColumn,
    thresholdPercent,
}: MarginByEntityParameters) {
    const opts = { sourceTable: dataTable, entityColumn, salesColumn, costColumn };
    const problem = checkMarginColumns(opts);
    if (problem) {
        return { error: problem };
    }

    const importContext = getImportContext(document);
    const rows = buildAndExecuteFlow(buildMarginFlow({ ...opts, importContext }), importContext);

    const entities: EntityMargin[] = rows.map((row) => {
        const margin = row[MARGIN_COLUMN] as number | null;
        return {
            name: row[entityColumn] == null ? "(Empty)" : String(row[entityColumn]),
            sales: round((row[salesColumn] as number | null) ?? 0, 2),
            cost: round((row[costColumn] as number | null) ?? 0, 2),
            marginPercent: margin == null ? null : round(margin * 100, 1),
        };
    });
    entities.sort((a, b) => (a.marginPercent ?? Infinity) - (b.marginPercent ?? Infinity));

    const totalSales = rows.reduce((sum, row) => sum + ((row[salesColumn] as number | null) ?? 0), 0);
    const totalCost = rows.reduce((sum, row) => sum + ((row[costColumn] as number | null) ?? 0), 0);
    return {
        entityCount: entities.length,
        belowThreshold: entities.filter((e) => e.marginPercent != null && e.marginPercent < thresholdPercent),
        lowest: entities.slice(0, 10),
        totalSales: round(totalSales, 2),
        totalCost: round(totalCost, 2),
        overallMarginPercent: totalSales === 0 ? null : round(((totalSales - totalCost) / totalSales) * 100, 1),
    };
}

RegisterEntryPoint<MarginByEntityParameters, MarginByEntityResult>(marginByEntity);
```

### `src/scripts/actions/add-margin-page.ts`

```typescript
import { columnRef } from "../../utils/axes";
import { buildMarginFlow, checkMarginColumns, MARGIN_COLUMN, MARGIN_TABLE_NAME } from "../../utils/margin";
import { addOrFindPage, clearPageVisuals } from "../../utils/page";
import { ensureRelation } from "../../utils/relations";
import { getImportContext } from "../../utils/services";
import { addOrReplaceTable } from "../../utils/tables";

const { BarChart } = Spotfire.Dxp.Application.Visuals;

interface AddMarginPageResult {
    tableName: string;
    pageTitle: string;
}

/** An action script: it materialises the same flow the read-only script reads, and shows it. */
function addMarginPage({ document, dataTable, entityColumn, salesColumn, costColumn }: AddMarginPageParameters) {
    const opts = { sourceTable: dataTable, entityColumn, salesColumn, costColumn };
    const problem = checkMarginColumns(opts);
    if (problem) {
        return { error: problem };
    }

    const importContext = getImportContext(document);
    const marginTable = addOrReplaceTable(
        document,
        MARGIN_TABLE_NAME,
        buildMarginFlow({ ...opts, importContext }).Build()
    );
    ensureRelation(
        document,
        dataTable,
        marginTable,
        `${columnRef(dataTable.Name)}.${columnRef(entityColumn)} = ${columnRef(marginTable.Name)}.${columnRef(entityColumn)}`
    );

    const page = addOrFindPage(document, "Margin review");
    clearPageVisuals(page);
    const chart = page.Visuals.AddNew(BarChart);
    chart.Title = `Margin by ${entityColumn}`;
    chart.Data.DataTableReference = marginTable;
    chart.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
    chart.XAxis.Expression = `<${columnRef(entityColumn)}>`;
    chart.YAxis.Expression = `Sum(${columnRef(MARGIN_COLUMN)})`;
    chart.SortedBars = true;

    return { tableName: marginTable.Name, pageTitle: page.Title };
}

RegisterEntryPoint<AddMarginPageParameters, AddMarginPageResult>(addMarginPage);
```

Both scripts are internal and are run by a skill:
see [`skill-runbook.md`](../../../design-patterns/skill-runbook.md). The
read-only script is listed under `readOnlyScripts` (internal by default), the
action script under `scripts` with `"visibility": "internal"`, and the
`thresholdPercent` parameter is `Real`.
