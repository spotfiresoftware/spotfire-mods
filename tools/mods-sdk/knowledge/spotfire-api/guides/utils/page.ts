/**
 * @spec-id utilities.page
 *
 * Page lookup, read-only find, creation and rebuild helpers for action scripts.
 */

/**
 * Find a page by exact title, or `null`. The read-only counterpart to
 * {@link addOrFindPage}, for a script that wants to touch a page only if some
 * other script already built it — creating it would leave the analyst an empty
 * page they never asked for, and (because `addOrFindPage` also assigns
 * `ActivePageReference`) would navigate them to it.
 *
 * The common shape is a two-script pair where one script builds the analysis
 * page and a later script, which the user may never run, adds to a separate
 * page. The script that fills the page owns its creation (`addOrFindPage` when
 * it has something to put on it) and every other script that touches the page
 * uses `findPage` and returns `{ error }` on `null` — otherwise every user
 * who doesn't run the later script ends up with an empty page.
 */
export function findPage(
    document: Spotfire.Dxp.Application.Document,
    title: string
): Spotfire.Dxp.Application.Page | null {
    for (const p of document.Pages) {
        if ((p.Title as unknown as string) === title) return p;
    }
    return null;
}

/**
 * Find a page by exact title; otherwise add a new page with that title. Makes the
 * returned page active, so the user sees what the script built: call it for the
 * page the script fills, not for pages it only reads.
 *
 * Idempotent **at the page level only**: re-running an action script that calls this
 * with the same desiredTitle returns the existing page instead of creating duplicates —
 * but the page keeps the visualizations it already has, and `Visuals.AddNew` appends
 * unconditionally. Call `clearPageVisuals(page)` before rebuilding, otherwise every
 * rerun stacks another copy of every chart.
 *
 * **Call this only from a script that populates the page.** A script that
 * merely wants to touch a page some *other* script owns should use
 * {@link findPage} and no-op on `null` — pre-creating an empty page leaves
 * the analyst an empty tab and (because this helper also sets
 * `ActivePageReference`) navigates them to it. See the doc for `findPage`.
 */
export function addOrFindPage(
    document: Spotfire.Dxp.Application.Document,
    desiredTitle: string
): Spotfire.Dxp.Application.Page {
    for (const p of document.Pages) {
        if ((p.Title as unknown as string) === desiredTitle) {
            document.ActivePageReference = p;
            return p;
        }
    }

    const page = document.Pages.AddNew(desiredTitle);
    document.ActivePageReference = page;
    return page;
}

/**
 * Remove the visualizations a mod-owned page already carries, so re-running the
 * script that builds it rebuilds rather than duplicates.
 *
 * `Visuals.AddNew` always adds, so every run of a script that builds a page
 * would otherwise leave another copy of every chart on it.
 *
 * Pass `typeIds` to clear only the visualizations this script owns when the page
 * is shared with another script. Note the table-plot identifier is
 * `VisualTypeIdentifiers.Table`, NOT `TablePlot`, even though the class is
 * `TablePlot`.
 *
 *     const page = addOrFindPage(document, "Overview");
 *     clearPageVisuals(page);                                   // page owned by this script
 *     const chart = page.Visuals.AddNew(BarChart);
 *     chart.Data.DataTableReference = table;
 *     chart.Data.MarkingReference = document.Data.Markings.DefaultMarkingReference; // selectable
 *     clearPageVisuals(memoPage, [VisualTypeIdentifiers.Table]); // page shared with another script
 *
 * Returns the number of visuals removed.
 */
export function clearPageVisuals(
    page: Spotfire.Dxp.Application.Page,
    typeIds?: Spotfire.Dxp.Framework.DocumentModel.TypeIdentifier[]
): number {
    const doomed: Spotfire.Dxp.Application.Visual[] = [];
    for (const visual of page.Visuals) {
        if (typeIds == null || typeIds.some((typeId) => visual.TypeId === typeId)) {
            doomed.push(visual);
        }
    }
    // Collected first: removing while enumerating the live collection is unsafe.
    for (const visual of doomed) {
        page.Visuals.Remove(visual);
    }
    return doomed.length;
}
