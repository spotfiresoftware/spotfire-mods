import { DataColumn } from "spotfire/dxp/data";
import { Predicate } from "system";

export function findColumnsWithPredicate({ table }: FindColumnsWithPredicateParameters) {
    console.log(`Searching for all time columns in table '${table.Name}'.`);
    const predicate = new Predicate(DataColumn, dc => dc.DataType.IsTime);
    const columns = table.Columns.FindAll(predicate);

    for (const column of columns) {
        console.log(`Found time column '${column.Name}'.`);
    }
}

RegisterEntryPoint(findColumnsWithPredicate);
