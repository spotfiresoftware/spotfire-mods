import { DataProperty, DataPropertyClass, DataType } from "spotfire/dxp/data";
import { Object as SystemObject } from "system";

export function setDocumentProperty({ document, propertyName, type, value }: SetDocumentPropertyParameters) {
    const dataType = DataType.FromName(type);
    const typedValue = OutParam.create(SystemObject);

    if (dataType.Formatter.TryParse(value, typedValue.out)) {
        const properties = document.Data.Properties;
        const property = OutParam.create(DataProperty);
        if (!properties.TryGetProperty(DataPropertyClass.Document, propertyName, property.out)) {
            property.value = DataProperty.CreateCustomPrototype(propertyName, dataType, DataProperty.DefaultAttributes);
            properties.AddProperty(DataPropertyClass.Document, property);
            console.log(
                `Document property with name '${propertyName}' does not exist. Creating it with type '${dataType.Name}'.`
            );
        }

        console.log(`Setting value of '${propertyName}' to '${dataType.Formatter.Format(typedValue)}'.`);
        property.Value = typedValue;
    } else {
        throw new Error(`Failed to parse '${value}' as type '${dataType.Name}'.`);
    }
}

RegisterEntryPoint(setDocumentProperty);
