import { ModIdentifier } from "spotfire/dxp/application/mods";

export function addModVisualizationFromAnalysis({
    document,
    modId,
    dataTable,
    axisName,
    axisExpression,
}: AddModVisualizationFromAnalysisParameters) {
    // The visualization mods the analysis has (also one loaded from a development server with connect_mod) and those
    // the user pinned. Unlike a library search, this needs no capability. Take the highest version with the id.
    let mod: ModIdentifier | null = null;
    for (const candidate of Array.from(document.ModManager.GetVisualizationModsIncludingPinned())) {
        if (candidate.Id === modId && (mod === null || candidate.Version.CompareTo(mod.Version) > 0)) {
            mod = candidate;
        }
    }
    if (mod === null) {
        return { error: `The analysis has no visualization mod '${modId}', and the user hasn't pinned one.` };
    }

    const page = document.Pages.AddNew(mod.Name);
    const visual = page.Visuals.AddNew(mod);
    visual.Data.DataTableReference = dataTable;
    visual.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference;

    // An axis is found by the name the mod's manifest gives it, which another version of the mod may not have.
    const axis = visual.Axis(axisName);
    if (!axis) {
        document.Pages.Remove(page);
        return { error: `The visualization mod '${modId}' has no axis named '${axisName}'.` };
    }
    axis.Expression = axisExpression;
    document.ActivePageReference = page;
    return { page: mod.Name, version: mod.Version.ToString() };
}

RegisterEntryPoint(addModVisualizationFromAnalysis);
