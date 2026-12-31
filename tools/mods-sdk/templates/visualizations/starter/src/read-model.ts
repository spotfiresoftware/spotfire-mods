import { Model } from "./model";

/**
 * The reader: turns the data view into the model with the Spotfire API. Returns "expired" when newer data made this
 * read stale, or a message for the user when the data can't be shown.
 */
export async function readModel(
    dataView: Spotfire.DataView,
    prop: Spotfire.ModProperty<string>
): Promise<Model | "expired" | string> {
    const xHierarchy = await dataView.hierarchy("X");
    if (!xHierarchy) {
        return "Cannot find hierarchy in data view for axis 'X'.";
    }
    const xRoot = await xHierarchy.root();
    if (xRoot == null) {
        return "expired";
    }
    return {
        rowCount: xRoot.rows().length,
        propertyName: prop.name,
        propertyValue: prop.value() ?? "",
    };
}
