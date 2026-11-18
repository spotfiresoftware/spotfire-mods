import { Visualization } from "spotfire/dxp/application/visuals";
import { DataFilteringSelection } from "spotfire/dxp/data";

export function removeUnreferencedFilteringSchemes({ document }: RemoveUnreferencedFilteringSchemesParameters) {
    const referencedFilterings: DataFilteringSelection[] = [];
    for (const page of document.Pages) {
        for (const visual of page.Visuals) {
            const visualization = visual.As(Visualization);
            if (visualization?.Data == null) {
                continue;
            }

            if (visualization.Data.UseActiveFiltering) {
                referencedFilterings.push(page.ActiveFilteringSelectionReference);
            }

            for (const selection of visualization.Data.Filterings) {
                const filtering = selection.TryCast(DataFilteringSelection);
                if (filtering != null) {
                    referencedFilterings.push(filtering);
                }
            }
        }
    }

    const unreferencedFilterings = Array.from(document.FilteringSchemes).filter(
        filtering => !referencedFilterings.includes(filtering.FilteringSelectionReference)
    );
    for (const filtering of unreferencedFilterings) {
        document.Data.Filterings.Remove(filtering.FilteringSelectionReference);
    }
}

RegisterEntryPoint(removeUnreferencedFilteringSchemes);
