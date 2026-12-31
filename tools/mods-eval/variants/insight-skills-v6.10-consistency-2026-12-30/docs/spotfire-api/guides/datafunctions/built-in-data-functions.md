---
name: "datafunctions/built-in-data-functions"
title: "Built-In Data Functions"
version: "1.0.0"
---

## Built-In Data Functions

Spotfire provides several built-in data functions that don't require library access.

```typescript
import { getImportContext, getService } from "../../utils/services";

const { DataFunctionInvocationBuilder, DataFunctionExecutorService, BuiltInDataFunction } = Spotfire.Dxp.Data.DataFunctions;
const { DataValue } = Spotfire.Dxp.Data;

// The built-in data functions (all of them in mods-api 2.8; prefer the "2" versions):
// - BuiltInDataFunction.CrsTransformationForCoordinates2  (coordinate transformation)
// - BuiltInDataFunction.CrsTransformationForGeometries2   (geometry transformation)
// - BuiltInDataFunction.DynamicTimeWarping                (DTW analysis)
// - BuiltInDataFunction.GeographicAreaOfPolygons          (polygon area calculation)
// - BuiltInDataFunction.GeographicDistanceMatrix2         (distance matrix calculation)
// - BuiltInDataFunction.GeographicNearestNeighbors2       (nearest neighbours)
// - BuiltInDataFunction.MissingDataSummary                (missing values per column)
// - BuiltInDataFunction.TimeSeriesResampling              (resample a time series)
// - BuiltInDataFunction.TimeSeriesSmoothing               (smooth a time series)
// To attach one to the document, `document.Data.DataFunctions.AddNew(name, builtIn)`; its
// `DataFunctionDefinition` lists the parameters, and `addPersistentDataFunction` accepts it.

/** A read-only script; longitudeReader and latitudeReader are DataRowReaders over the input columns. */
function useBuiltInDataFunction({ document }: UseBuiltInDataFunctionParameters) {
    // Create invocation using built-in data function
    const invocationBuilder = new DataFunctionInvocationBuilder(
        BuiltInDataFunction.CrsTransformationForCoordinates2,
        getImportContext(document)
    );
    
    // Add inputs specific to this built-in function
    invocationBuilder.AddInput("x_or_longitude", longitudeReader);
    invocationBuilder.AddInput("y_or_latitude", latitudeReader);
    invocationBuilder.AddInput(System.String, "source_crs", DataValue.Create(System.String, "wgs84"));
    invocationBuilder.AddInput(System.String, "target_crs", DataValue.Create(System.String, "web mercator"));
    
    // Execute
    const invocation = invocationBuilder.Build();
    const executorService = getService(document, DataFunctionExecutorService);
    executorService.Execute(invocation);
    
    // Get output
    const output = invocation.GetOutput("projected_coords_df");
    // Process results...
}

RegisterEntryPoint(useBuiltInDataFunction);
```
