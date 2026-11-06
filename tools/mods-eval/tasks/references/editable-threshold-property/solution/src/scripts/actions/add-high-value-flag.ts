import { CalculatedColumn, DataProperty, DataPropertyClass, DataType } from "spotfire/dxp/data";

interface AddHighValueFlagResult {
    column: string;
    threshold: number;
    propertyCreated: boolean;
}

const PROPERTY_NAME = "highValueThreshold";
const COLUMN_NAME = "High value";

/** Flags rows with Sales above a user-editable document property. */
function addHighValueFlag({ document, dataTable, defaultThreshold }: AddHighValueFlagParameters) {
    // Columns.Item.get throws for a column that does not exist, so check with Contains first.
    if (!dataTable.Columns.Contains("Sales")) {
        return { error: `The table ${dataTable.Name} has no Sales column.` };
    }
    const sales = dataTable.Columns.Item.get("Sales")!;

    // The user owns the value: create the property with the default only when it does not exist,
    // and never overwrite a value the user may have changed since an earlier run.
    const registry = document.Data.Properties;
    const existing = OutParam.create(DataProperty);
    const propertyCreated = !registry.TryGetProperty(DataPropertyClass.Document, PROPERTY_NAME, existing.out);
    if (propertyCreated) {
        // Box the default as a Real through the formatter. The prototype says the 5-argument CreateCustomPrototype
        // overload passes a whole number such as 1000 as an Int32, which Spotfire rejects as an invalid default.
        const typedValue = OutParam.create(System.Object);
        if (!DataType.Real.Formatter.TryParse(String(defaultThreshold), typedValue.out)) {
            return { error: `${defaultThreshold} is not a valid threshold.` };
        }
        const property = OutParam.create(DataProperty);
        property.value = DataProperty.CreateCustomPrototype(PROPERTY_NAME, DataType.Real, DataProperty.DefaultAttributes);
        // The runtime unwraps the OutParam wrappers to the DataProperty and the boxed value.
        registry.AddProperty(DataPropertyClass.Document, property);
        property.Value = typedValue;
    }

    // The expression refers to the property, so the column is recalculated when the user edits it.
    const expression = `If(${sales.NameEscapedForExpression} > DocumentProperty("${PROPERTY_NAME}"), "Yes", "No")`;
    let column = dataTable.Columns.Contains(COLUMN_NAME) ? dataTable.Columns.Item.get(COLUMN_NAME) : null;
    const calculated = column?.As(CalculatedColumn);
    if (column && !calculated) {
        return { error: `The table ${dataTable.Name} already has a column "${COLUMN_NAME}" that is not calculated.` };
    }
    if (calculated) {
        calculated.Expression = expression;
    } else {
        column = dataTable.Columns.AddCalculatedColumn(COLUMN_NAME, expression);
    }
    if (!column!.IsValid) {
        return { error: `The expression ${expression} is not valid for ${dataTable.Name}.` };
    }

    return { column: column!.Name, threshold: Number(document.Properties.Get(PROPERTY_NAME)), propertyCreated };
}

RegisterEntryPoint<AddHighValueFlagParameters, AddHighValueFlagResult>(addHighValueFlag);
