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
    const sales = dataTable.Columns.Item.get("Sales");
    if (!sales) {
        return { error: `The table ${dataTable.Name} has no Sales column.` };
    }

    // The user owns the value: create the property with the default only when it does not exist,
    // and never overwrite a value the user may have changed since an earlier run.
    const registry = document.Data.Properties;
    const existing = OutParam.create(DataProperty);
    const propertyCreated = !registry.TryGetProperty(DataPropertyClass.Document, PROPERTY_NAME, existing.out);
    if (propertyCreated) {
        const property = DataProperty.CreateCustomPrototype(
            PROPERTY_NAME,
            "Sales above this value are flagged as high value.",
            defaultThreshold,
            DataType.Real,
            DataProperty.DefaultAttributes
        );
        registry.AddProperty(DataPropertyClass.Document, property);
        document.Properties.Set(PROPERTY_NAME, defaultThreshold);
    }

    // The expression refers to the property, so the column is recalculated when the user edits it.
    const expression = `If(${sales.NameEscapedForExpression} > DocumentProperty("${PROPERTY_NAME}"), "Yes", "No")`;
    let column = dataTable.Columns.Item.get(COLUMN_NAME);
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
