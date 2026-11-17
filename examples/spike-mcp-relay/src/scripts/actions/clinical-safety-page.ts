const { BarChart } = Spotfire.Dxp.Application.Visuals;
const { TileMode } = Spotfire.Dxp.Application.Layout;

function clinicalSafetyPage({
    document,
    dataTable,
    termColumn,
    severityColumn,
}: ClinicalSafetyPageParameters) {
    const term = Array.from(dataTable.Columns).find(column => column.Name === termColumn);
    const severity = Array.from(dataTable.Columns).find(column => column.Name === severityColumn);
    if (!term || !severity) {
        return { error: "The selected term or severity column is not in the adverse event table. Describe the table and choose its columns again." };
    }

    const pageTitle = "Adverse Event Overview";
    if (Array.from(document.Pages).some(page => page.Title === pageTitle)) {
        return { error: `A page named '${pageTitle}' already exists. It was not changed; remove or rename it before creating another.` };
    }

    const page = document.Pages.AddNew(pageTitle);
    const markingName = "Adverse Event Overview Selection";
    const markingOut = OutParam.create(Spotfire.Dxp.Data.DataMarkingSelection);
    const marking = document.Data.Markings.TryGetValue(markingName, markingOut.out)
        ? markingOut.value!
        : document.Data.Markings.Add(markingName);

    for (const [title, column] of [
        ["Adverse event records by term", term],
        ["Adverse event records by severity", severity],
    ] as const) {
        const chart = page.Visuals.AddNew(BarChart);
        chart.Data.DataTableReference = dataTable;
        chart.AutoConfigure();
        chart.Data.MarkingReference = marking;
        chart.Title = title;
        chart.XAxis.Expression = `<${column.NameEscapedForExpression}>`;
        chart.YAxis.Expression = "Count()";
    }
    page.ApplyLayout(TileMode.Evenly);
    document.ActivePageReference = page;
    return { pageTitle, countMeaning: "Each count is a number of event records, not distinct patients." };
}

RegisterEntryPoint<ClinicalSafetyPageParameters, { pageTitle: string; countMeaning: string }>(clinicalSafetyPage);
