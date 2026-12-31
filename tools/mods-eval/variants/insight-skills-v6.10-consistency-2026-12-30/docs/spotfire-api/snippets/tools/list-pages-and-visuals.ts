/** A read-only script: lists the pages of the analysis and the visualizations on each page. */
function listPagesAndVisuals({ document }: ListPagesAndVisualsParameters) {
    const activePage = document.ActivePageReference;
    return {
        pages: Array.from(document.Pages, (page) => ({
            title: page.Title,
            active: page === activePage,
            visuals: Array.from(page.Visuals, (visual) => ({
                title: visual.Title,
                type: visual.TypeId.DisplayName,
            })),
        })),
    };
}

RegisterEntryPoint<
    ListPagesAndVisualsParameters,
    {
        pages: {
            title: string;
            active: boolean;
            visuals: { title: string; type: string }[];
        }[];
    }
>(listPagesAndVisuals);
