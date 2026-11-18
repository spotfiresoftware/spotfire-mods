import { TablePlot } from "spotfire/dxp/application/visuals";
import {
    StdfColumnMetadata,
    StdfTableMetadataBuilder,
    StdfTableWriter,
    StdfValueType
} from "spotfire/dxp/data/formats/stdf";
import { StdfFileDataSource } from "spotfire/dxp/data/import";
import { Byte } from "system";
import { MemoryStream } from "system/io";
import { Encoding } from "system/text";

function createTableUsingStdf({document, tableName, createTableVisualization } : CreateTableUsingStdfParameters) {
    const builder = new StdfTableMetadataBuilder();
    builder.AddColumn(new StdfColumnMetadata("country", StdfValueType.String));
    builder.AddColumn(new StdfColumnMetadata("population", StdfValueType.Double));
    builder.AddColumn(new StdfColumnMetadata("flag", StdfValueType.Binary));

    const stream = new MemoryStream();
    const writer = new StdfTableWriter(stream, builder.Build(), Encoding.UTF8, "2.0");

    const pngBytes =  [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 86, 0, 0, 0, 54, 2, 3, 0, 0, 0,
        32, 204, 134, 62, 0, 0, 0, 1, 115, 82, 71, 66, 0, 174, 206, 28, 233, 0, 0, 0, 4, 103, 65, 77, 65, 0, 0, 177, 143, 
        11, 252, 97, 5, 0, 0, 0, 9, 80, 76, 84, 69, 61, 66, 219, 255, 255, 0, 255, 255, 255, 176, 127, 22, 56, 0, 0, 0, 9,
        112, 72, 89, 115, 0, 0, 14, 195, 0, 0, 14, 195, 1, 199, 111, 168, 100, 0, 0, 0, 38, 73, 68, 65, 84, 56, 203, 99, 
        128, 0, 198, 208, 208, 0, 6, 76, 48, 42, 60, 140, 133, 67, 177, 129, 128, 225, 37, 156, 48, 136, 194, 123, 84, 152,
        142, 194, 12, 12, 0, 3, 81, 116, 15, 182, 26, 220, 121, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];
    writer.WriteValue("Sweden");
    writer.WriteValue(10.49);
    writer.WriteValue(TypedArray.create(Byte, new Uint8Array(pngBytes)));
    writer.WriteLine();

    writer.Flush();
    stream.Position = 0;
    const table = document.Data.Tables.Add(tableName, new StdfFileDataSource(stream));
    writer.Close();

    if (createTableVisualization) {
        const tablePlot = document.ActivePageReference!.Visuals.AddNew(TablePlot);
        tablePlot.Data.DataTableReference = table;
        tablePlot.AutoConfigure();
    }
}

RegisterEntryPoint(createTableUsingStdf);