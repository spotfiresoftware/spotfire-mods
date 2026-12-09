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
 * page and a later script writes a recommendation onto a separate page once
 * the user accepts it. The recommendation script should own the page's
 * creation (`addOrFindPage` when it has something to put on it) and every
 * other script that touches the page should reach for `findPage` and no-op
 * on `null` — otherwise every user who declines the recommendation ends up
 * with an empty tab in the strip.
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
 * Find a page by exact title; otherwise add a new page, suffixing with `(2)`, `(3)`, ...
 * if the desired name is taken. Makes the returned page active.
 *
 * Idempotent **at the page level only**: re-running an action script that calls this
 * with the same desiredTitle returns the existing page instead of creating duplicates —
 * but the page keeps the visualizations it already has, and `Visuals.AddNew` appends
 * unconditionally. Call `clearPageVisuals(page)` before rebuilding, otherwise every
 * re-applied card stacks another copy of every chart (lint W039).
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

    let title = desiredTitle;
    let suffix = 2;
    const existingTitles = new Set<string>();
    for (const p of document.Pages) {
        existingTitles.add(p.Title as unknown as string);
    }
    while (existingTitles.has(title)) {
        title = `${desiredTitle} (${suffix})`;
        suffix += 1;
    }

    const page = document.Pages.AddNew(title);
    document.ActivePageReference = page;
    return page;
}

/**
 * Remove the visualizations a mod-owned page already carries, so re-running the
 * script that builds it rebuilds rather than duplicates.
 *
 * Accepting an insight card re-runs its whole action script, and a card that
 * ships ranked sub-cards runs the same script once per accepted sub-card — five
 * accepted cards would otherwise leave five copies of every chart on the page.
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
