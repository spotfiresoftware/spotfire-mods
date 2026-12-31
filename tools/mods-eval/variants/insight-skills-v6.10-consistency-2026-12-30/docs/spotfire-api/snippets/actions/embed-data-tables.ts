import { DataTableSaveSettings } from "spotfire/dxp/data";

export function embedDataTables({ document }: EmbedDataTablesParameters) {
    // Loop through all data tables current in the analysis.
    for (const table of document.Data.Tables) {
        // Create save settins with 'useLinkedData' disabled.
        const settings = new DataTableSaveSettings(table, false, true);

        // Add the save settings to the active settings of the document.
        document.Data.SaveSettings.DataTableSettings.Add(settings);
    }
}

RegisterEntryPoint(embedDataTables);
