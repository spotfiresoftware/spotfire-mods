---
name: "datafunctions/built-in-data-functions"
title: "Built-In Data Functions"
version: "1.0.0"
---

## Built-In Data Functions

Spotfire provides several built-in data functions that don't require library access.

```typescript
const { DataFunctionInvocationBuilder, DataFunctionExecutorService, BuiltInDataFunction } = Spotfire.Dxp.Data.DataFunctions;

// Available built-in data functions:
// - BuiltInDataFunction.CrsTransformationForCoordinates2  (coordinate transformation)
// - BuiltInDataFunction.CrsTransformationForGeometries2   (geometry transformation)
// - BuiltInDataFunction.DynamicTimeWarping                (DTW analysis)
// - BuiltInDataFunction.GeographicAreaOfPolygons          (polygon area calculation)
// - BuiltInDataFunction.GeographicDistanceMatrix          (distance matrix calculation)
// - BuiltInDataFunction.GeographicLengthOfLines           (line length calculation)
// - BuiltInDataFunction.ParseGeometry                     (parse geometry formats)
// - BuiltInDataFunction.SimplifyGeometry                  (reduce geometry complexity)
// and more...

function useBuiltInDataFunction({ context, resources, utils }: VisualContext) {
    // Create invocation using built-in data function
    const invocationBuilder = new DataFunctionInvocationBuilder(
        BuiltInDataFunction.CrsTransformationForCoordinates2,
        context.ImportContext
    );
    
    // Add inputs specific to this built-in function
    invocationBuilder.AddInput("x_or_longitude", longitudeReader);
    invocationBuilder.AddInput("y_or_latitude", latitudeReader);
    invocationBuilder.AddInput(System.String, "source_crs", DataValue.Create(System.String, "wgs84"));
    invocationBuilder.AddInput(System.String, "target_crs", DataValue.Create(System.String, "web mercator"));
    
    // Execute
    const invocation = invocationBuilder.Build();
    const executorService = context.ImportContext.GetService(DataFunctionExecutorService)!;
    executorService.Execute(invocation);
    
    // Get output
    const output = invocation.GetOutput("projected_coords_df");
    // Process results...
}

RegisterEntryPoint(useBuiltInDataFunction);
```
