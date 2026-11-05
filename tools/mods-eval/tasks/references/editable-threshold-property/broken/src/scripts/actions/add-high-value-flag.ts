import { DataProperty, DataPropertyClass, DataType } from "spotfire/dxp/data";

interface AddHighValueFlagResult {
    column: string;
    threshold: number;
}

const PROPERTY_NAME = "highValueThreshold";

/** Flags rows with Sales above a user-editable document property. */
function addHighValueFlag({ document, dataTable, defaultThreshold }: AddHighValueFlagParameters) {
    const sales = dataTable.Columns.Item.get("Sales");
    if (!sales) {
        return { error: `The table ${dataTable.Name} has no Sales column.` };
    }

    const registry = document.Data.Properties;
    const existing = OutParam.create(DataProperty);
    if (!registry.TryGetProperty(DataPropertyClass.Document, PROPERTY_NAME, existing.out)) {
        const property = DataProperty.CreateCustomPrototype(PROPERTY_NAME, DataType.Real, DataProperty.DefaultAttributes);
        registry.AddProperty(DataPropertyClass.Document, property);
    }
    document.Properties.Set(PROPERTY_NAME, defaultThreshold);

    const expression = `If(${sales.NameEscapedForExpression} > DocumentProperty("${PROPERTY_NAME}"), "Yes", "No")`;
    const column = dataTable.Columns.AddCalculatedColumn("High value", expression);
    if (!column.IsValid) {
        dataTable.Columns.Remove(column);
        return { error: `The expression ${expression} is not valid for ${dataTable.Name}.` };
    }

    return { column: column.Name, threshold: defaultThreshold };
}

RegisterEntryPoint<AddHighValueFlagParameters, AddHighValueFlagResult>(addHighValueFlag);
