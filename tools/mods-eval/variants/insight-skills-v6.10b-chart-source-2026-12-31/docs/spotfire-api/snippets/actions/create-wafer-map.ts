import { MarkerShape, MarkerType } from "spotfire/dxp/application/visuals";
import { RenderArea } from "spotfire/dxp/application/visuals/referenceelements";
import {
    ConfigurationSourceType,
    DieLayerVisualization,
    WaferMap,
    WaferMapMarkerLayerVisualization
} from "spotfire/dxp/application/visuals/wafermap";
import { DataType } from "spotfire/dxp/data";
import { Align, VerticalAlign } from "spotfire/dxp/framework/styles";

// Creates a wafer map and optionally adds layers for bin sort data and defects.
// New in 2.6.
export function createWaferMap({
    document,
    configurationTable,
    configurationName,
    binDataTable,
    defectsDataTable
}: CreateWaferMapParameters) {
    let page = document.ActivePageReference;
    if (page == null) {
        page = document.Pages.AddNew();
    }

    // Create the wafer map itself
    const waferMap = page.Visuals.AddNew(WaferMap);
    waferMap.ConfigurationTableReference = configurationTable;

    // Add a basemap layer that shows dies
    const basemap = waferMap.Layers.AddNewBasemapLayer();
    basemap.ConfigurationSourceType = ConfigurationSourceType.Predefined;
    basemap.ConfigurationId = configurationName;
    basemap.DieGrid.Enabled = true;
    basemap.Outline.Enabled = true;

    // Try to add a die layer if a bin data table is provided.
    if (binDataTable != null) {
        const dieXColumn = findColumn(binDataTable, DataType.Integer, "x");
        const dieYColumn = findColumn(binDataTable, DataType.Integer, "y");
        const binColumn = findColumn(binDataTable, DataType.Integer, "bin");
        if (dieXColumn != null && dieYColumn != null && binColumn != null) {
            const dieVis = OutParam.create(DieLayerVisualization);
            const dieLayer = waferMap.Layers.AddNewDieLayer(dieVis.out);
            dieVis.Data.DataTableReference = binDataTable;
            dieVis.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
            dieVis.ConfigurationSourceType = ConfigurationSourceType.Predefined;
            dieVis.ConfigurationId = configurationName;
            dieVis.XDieAxis.Expression = dieXColumn.NameEscapedForExpression;
            dieVis.YDieAxis.Expression = dieYColumn.NameEscapedForExpression;
            const yieldExpression = `Avg(If(${binColumn.NameEscapedForExpression}=1,1.0,0.0)) AS [Yield]`;
            dieVis.ColorAxis.Expression = yieldExpression;

            // Make it the interactive and trellis controlling layer.
            waferMap.InteractiveLayerReference = dieLayer;
            waferMap.TrellisLayerReference = dieLayer;

            // Add a statistics layer showing overall yield in bottom right corner of the panel.
            const statsLayer = waferMap.Layers.AddNewReferenceStatisticLayer();
            statsLayer.Data.DataTableReference = dieVis.Data.DataTableReference;
            statsLayer.ReferenceStatisticCollection.AddNew(yieldExpression);
            statsLayer.RenderArea = RenderArea.InPanels;
            statsLayer.Style = statsLayer.Style.WithTextAlign(Align.Left).WithVerticalAlign(VerticalAlign.Bottom);
        }
    }

    // Try to add a marker layer if a defects data table was specified
    if (defectsDataTable != null) {
        const xColumn = findColumn(defectsDataTable, DataType.Real, "x");
        const yColumn = findColumn(defectsDataTable, DataType.Real, "y");
        if (xColumn != null && yColumn != null) {
            const markerVis = OutParam.create(WaferMapMarkerLayerVisualization);
            const markerLayer = waferMap.Layers.AddNewMarkerLayer(markerVis.out);
            markerVis.Data.DataTableReference = defectsDataTable;
            markerVis.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;
            markerVis.XAxis.Expression = xColumn.NameEscapedForExpression;
            markerVis.YAxis.Expression = yColumn.NameEscapedForExpression;
            markerVis.MarkerByAxis.Expression = "<baserowid()>";
            markerVis.ShapeAxis.DefaultShape = new MarkerShape(MarkerType.Circle);

            // Make it the interactive and trellis controlling layer.
            waferMap.InteractiveLayerReference = markerLayer;
            waferMap.TrellisLayerReference = markerLayer;
        }
    }
}

function findColumn(table: DataTable, dataType: DataType, subString: string): DataColumn | null {
    for (const column of table.Columns) {
        if (column.DataType.Equals(dataType) && column.Name.toLowerCase().includes(subString)) {
            return column;
        }
    }
    return null;
}

RegisterEntryPoint(createWaferMap);
