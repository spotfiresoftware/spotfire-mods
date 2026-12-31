import { VisualTypeIdentifiers } from "spotfire/dxp/application/visuals";
import { FeatureLayerVisualization, MapChart } from "spotfire/dxp/application/visuals/maps";
import { SbdfLibraryDataSource } from "spotfire/dxp/data/import";
import { LibraryManager } from "spotfire/dxp/framework/library";

export function addShapefileToActiveMapChart({
    document,
    application,
    shapeFileLibraryName
}: AddShapefileToActiveMapChartParameters) {
    const activeVisual = document.ActiveVisualReference;
    if (activeVisual?.TypeId !== VisualTypeIdentifiers.MapChart2) {
        throw new Error("The active visualization is not a map chart.");
    }

    const mapChart = activeVisual.As(MapChart)!;
    const libraryManager = application.GetService(LibraryManager)!;

    const shapeFiles = Array.from(libraryManager.Search(`type::sbdf ${shapeFileLibraryName}`));
    if (shapeFiles.length === 0) {
        throw new Error(`Cannot find shapefile with name '${shapeFileLibraryName}' in the library.`);
    }
    const shapeFileItem = shapeFiles[0];
    const table = document.Data.Tables.Add(shapeFileLibraryName, new SbdfLibraryDataSource(shapeFileItem));

    const featureLayer = OutParam.create(FeatureLayerVisualization);
    mapChart.Layers.AddNewFeatureLayer(table, featureLayer.out);

    // Configure the layer
    featureLayer.Title = `Feature Layer from '${shapeFileLibraryName}'`;
    featureLayer.AutoConfigure();
}

RegisterEntryPoint(addShapefileToActiveMapChart);
