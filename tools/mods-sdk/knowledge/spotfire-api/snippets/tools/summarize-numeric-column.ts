import { DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

// Typed cursor: CreateNumeric has CurrentValue. The generic DataValueCursor.Create(column) has no CurrentValue;
// it has CurrentDataValue.ValidValue. Dates: CreateTime, a System.DateTime with .Year and .Month.
// See node_modules/@spotfire/mods-sdk/knowledge/spotfire-api/guides/dataflow/reading-data-values.md.

/** A read-only script: reads every value of a numeric column and returns a summary to the AI. */
function summarizeNumericColumn({ column }: SummarizeNumericColumnParameters) {
    if (!column.DataType.IsNumeric) {
        return {
            error: `The column '${column.Name}' is of type ${column.DataType.Name}. Pick a numeric column.`,
        };
    }

    const table = column.Context.GetAncestor(DataTable)!;
    const cursor = DataValueCursor.CreateNumeric(column);
    let count = 0;
    let empty = 0;
    let sum = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const _row of table.GetRows(new IndexSet(table.RowCount, true), cursor)) {
        if (!cursor.IsCurrentValueValid) {
            empty++;
            continue;
        }
        const value = cursor.CurrentValue;
        count++;
        sum += value;
        min = Math.min(min, value);
        max = Math.max(max, value);
    }

    // Return plain JavaScript values: they are serialized to JSON for the AI.
    return count === 0
        ? { count, empty }
        : { count, empty, min, max, mean: sum / count };
}

RegisterEntryPoint<
    SummarizeNumericColumnParameters,
    { count: number; empty: number; min?: number; max?: number; mean?: number }
>(summarizeNumericColumn);
