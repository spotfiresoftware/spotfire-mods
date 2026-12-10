import { LayoutDefinition } from "spotfire/dxp/application/layout";
import { DataProperty, DataPropertyAttributes, DataPropertyClass, DataType } from "spotfire/dxp/data";

export function layoutAndRotate({ document }: LayoutAndRotateParameters) {
    if (document.ActivePageReference == null) {
        throw new Error("No active page open.");
    }

    const page = document.ActivePageReference;
    const visuals = Array.from(page.Visuals);

    if (visuals.length < 2) {
        throw new Error("No or too few visualizations on the current page to properly layout.");
    }

    // Find out what index was used last rotation and increment it.
    const indexProperty = getIndexProperty();
    const nextIndex = (indexProperty.Value + 1) % visuals.length;
    const largeVisual = visuals[nextIndex];

    // Store the index for next run.
    indexProperty.Value = nextIndex;

    const layout = new LayoutDefinition();
    layout.BeginSideBySideSection();

    // Stack with a single visualization to be able to define proportion.
    layout.BeginStackedSection(70);
    layout.Add(largeVisual);
    layout.EndSection();

    // Second section containing all other visualizations stacked.
    layout.BeginStackedSection(30);
    for (const visual of visuals.filter(v => v !== largeVisual)) {
        layout.Add(visual);
    }
    layout.EndSection();

    layout.EndSection();

    // Apply the layout
    page.ApplyLayout(layout);

    /**
     * Gets the index of the visualization which was enlarged the last time this script ran.
     * @returns A property containing the index of the visualization which is currently enlarged.
     */
    function getIndexProperty(): DataProperty & { get Value(): number } {
        const propertyName = "script.layout.index";
        const property = OutParam.create(DataProperty);
        if (!document.Data.Properties.TryGetProperty(DataPropertyClass.Document, propertyName, property.out)) {
            // Hide the document property in the UI.
            const attributes = DataProperty.DefaultAttributes.Xor(DataPropertyAttributes.IsVisible);
            property.value = DataProperty.CreateCustomPrototype(propertyName, 0, DataType.Integer, attributes);
            document.Data.Properties.AddProperty(DataPropertyClass.Document, property);
        }

        const propertyValue = property.value;
        // Validate that the property is of the correct type.
        if (typeof propertyValue !== "number") {
            throw new Error(`Property ${propertyName} has unexpected type.`);
        }

        return propertyValue;
    }
}

RegisterEntryPoint(layoutAndRotate);
