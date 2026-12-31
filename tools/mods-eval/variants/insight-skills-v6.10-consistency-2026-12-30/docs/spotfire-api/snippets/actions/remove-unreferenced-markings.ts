import { Visualization } from "spotfire/dxp/application/visuals";
import { DataMarkingSelection } from "spotfire/dxp/data";

export function removeUnreferencedMarkings({ document }: RemoveUnreferencedMarkingsParameters) {
    const referencedMarkings: DataMarkingSelection[] = [];
    for (const page of document.Pages) {
        for (const visual of page.Visuals) {
            const visualization = visual.As(Visualization);
            if (visualization?.Data == null) {
                continue;
            }

            if (visualization.Data.MarkingReference != null) {
                referencedMarkings.push(visualization.Data.MarkingReference);
            }

            for (const selection of visualization.Data.Filterings) {
                const marking = selection.TryCast(DataMarkingSelection);
                if (marking != null) {
                    referencedMarkings.push(marking);
                }
            }
        }
    }

    const unreferencedMarkings = Array.from(document.Data.Markings).filter(
        marking => !referencedMarkings.includes(marking)
    );
    for (const marking of unreferencedMarkings) {
        document.Data.Markings.Remove(marking);
    }
}

RegisterEntryPoint(removeUnreferencedMarkings);
