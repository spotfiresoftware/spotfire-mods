import { MapChart, Projection } from "spotfire/dxp/application/visuals/maps";

export function setProjectionForMapchartLayer({
    visual,
    useCustomProjection
}: SetProjectionForMapchartLayerParameters) {
    const mapchart = visual.As(MapChart);
    if (mapchart == null) {
        throw new Error(`Visualization '${visual.Title}' is not a map chart.`);
    }

    // Creating a projection using an EPSG code.
    const projection = new Projection("EPSG:3857");

    // Creating a projection using an proj4 definition.
    const customProjection = new Projection(
        "CustomIdentifierPrefix:1",
        "+proj=aeqd +lat_0=0 +lon_0=0 +x_0=0 +y_0=0 +units=m +datum=WGS84 +no_defs",
        "Generated CRS"
    );

    for (const layer of mapchart.Layers) {
        if (useCustomProjection) {
            layer.Projection = customProjection;
        } else {
            layer.Projection = projection;
        }
    }
}

RegisterEntryPoint(setProjectionForMapchartLayer);
