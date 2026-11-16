import { AnalysisApplication } from "spotfire/dxp/application";
import { ModIdentifier } from "spotfire/dxp/application/mods";
import { NotificationService } from "spotfire/dxp/framework/applicationmodel";
import { LibraryItem, LibraryItemRetrievalOption, LibraryManager } from "spotfire/dxp/framework/library";
import { Exception, Version } from "system";

export function addLatestModVisualization({ document, application, modId }: AddLatestModVisualizationParameters) {

    // Search the library for visualization mods with the specified id.
    const libraryManager = application.GetService(LibraryManager);
    const result = libraryManager?.Search(`type:visualization Spotfire.Mod.Id:${modId}`, LibraryItemRetrievalOption.IncludeProperties);
    if (!result || result.Count === 0) {
        notifyInfo(application, "No matching Mod found", "The library search did not return anything.");
        return;
    }

    // Pick the library item representing the visualization mod with the highest version.
    let latest: LibraryItem = result.Item.get(0)!;
    let latestVersion = getModVersion(latest);
    for (let index = 1; index < result.Count; index++) {
        const item = result.Item.get(index)!;
        const version = getModVersion(item);
        if(version.CompareTo(latestVersion) > 0) {
            latestVersion = version;
            latest = item;
        }
    }

    // Load a visualization mod from the library item into the ModManager.
    // This will cause any existing visualization mods with the same id to be upgraded to the new version.
    const modIdentifier = OutParam.create(ModIdentifier);
    const exception = OutParam.create(Exception);
    if (!document.ModManager.TryLoadVisualizationModFromLibrary(latest, modIdentifier.out, exception.out)) {
        notifyInfo(application, "Failed to load Mod", exception.value.ToString());
        return;
    }

    // Add a new page with one mod visualization.
    const page = document.Pages.AddNew();
    page.AutoConfigure();
    const modVis = page.Visuals.AddNew(modIdentifier);
    modVis.Title = `${modIdentifier.Name}, v${modIdentifier.Version.ToString()} (${modIdentifier.Id})`;
}

function getModVersion(item: LibraryItem) : Version {
    const ps = Array.from(item.Properties);
    const versionString =  ps.filter(p => p.Name == "Spotfire.Mod.Version").map(p => p.Item.get(0))[0];
    const version = OutParam.create(Version);
    if (!Version.TryParse(versionString ?? "", version.out)) {
        return new Version();
    }

    return version;
}

function notifyInfo(application: AnalysisApplication, title: string, summary: string) {
    const ns = application.GetService(NotificationService);
    ns?.AddInformationNotification(title, summary, "");
}

RegisterEntryPoint(addLatestModVisualization);
