---
name: "general-patterns/reading-data-from-datarowreader"
title: "Reading Data from DataRowReader"
version: "1.0.0"
---

## Reading Data from DataRowReader

Common pattern for reading data from data flows or data sources.

```typescript
function readDataFromReader(reader: Spotfire.Dxp.Data.DataRowReader): any[] {
    const results: any[] = [];
    
    // Map columns by name for easy access
    const cols: { [key: string]: Spotfire.Dxp.Data.DataRowReaderColumn } = {};
    for (const col of reader.Columns) {
        cols[col.Name] = col;
    }
    
    // Read rows
    while (reader.MoveNext()) {
        const row: any = {};
        
        for (const colName of Object.keys(cols)) {
            const cursor = cols[colName].Cursor;
            const dataValue = cursor.CurrentDataValue;
            
            // Handle null values
            if (dataValue.HasValidValue) {
                row[colName] = dataValue.ValidValue;
            } else {
                row[colName] = null;
            }
        }
        
        results.push(row);
    }
    
    return results;
}
```
