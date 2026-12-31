import { DataColumn, DataType } from "spotfire/dxp/data";
import { DateTimeFormatter } from "spotfire/dxp/data/formatters";

export function setCustomDateFormat({ format, columnName, table }: SetCustomDateFormatParameters) {
    const column = OutParam.create(DataColumn);
    if (!table.Columns.TryGetValue(columnName, column.out)) {
        throw new Error(`Table '${table.Name}' does not contain a column with the name '${columnName}'.`);
    }

    if (column.Properties.DataType !== DataType.DateTime) {
        throw new Error(`The column '${columnName}' in table '${table.Name}' is not a DateTime column.`);
    }

    // We have to cast here since CreateLocalizedFormatter returns a type which is not specific enough.
    const formatter = DataType.DateTime.CreateLocalizedFormatter().Cast(DateTimeFormatter);
    formatter.FormatString = format;
    column.Properties.Formatter = formatter;
}

RegisterEntryPoint(setCustomDateFormat);
