import { Document } from "spotfire/dxp/application";
import { FilteringScheme, FilterTypeIdentifiers, ListBoxFilter } from "spotfire/dxp/application/filters";
import { DataColumn, DataTable, DataValueCursor, IndexSet } from "spotfire/dxp/data";

function column(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    return table.Columns.TryGetValue(name, found.out) ? found.value : null;
}

/** The filtering scheme of the page the user is on: the one its filter panel shows. */
function pageScheme(document: Document): { scheme: FilteringScheme; page: string } {
    const page = document.ActivePageReference;
    const scheme = page?.FilterPanel?.FilteringSchemeReference ?? document.FilteringSchemes.DefaultFilteringSchemeReference;
    return { scheme, page: page ? String(page.Title) : "" };
}

/** The column's distinct values, as the filter shows them. */
function distinctValues(table: DataTable, col: DataColumn): Set<string> {
    const cursor = DataValueCursor.CreateFormatted(col);
    const out = new Set<string>();
    for (const _ of table.GetRows(new IndexSet(table.RowCount, true), cursor)) {
        if (cursor.CurrentDataValue.HasValidValue) {
            out.add(String(cursor.CurrentValue));
        }
    }
    return out;
}

/**
 * Sets the list-box filter of a column, in the filtering scheme of the page the user is on, to the given values:
 * other values are filtered out. Empty values reset that filter to all values. Other filtering schemes, and so other
 * pages with their own scheme, are untouched.
 */
export function filterPage({ document, dataTable, columnName, values }: FilterPageParameters) {
    const col = column(dataTable, columnName);
    if (!col) {
        return { error: `${dataTable.Name} has no column ${columnName}.` };
    }
    const wanted = (values ?? "").split(",").map((v) => v.trim()).filter((v) => v !== "");
    const available = distinctValues(dataTable, col);
    const missing = wanted.filter((v) => !available.has(v));
    if (missing.length > 0) {
        return { error: `${columnName} has no value ${missing.join(", ")}. Its values are: ${[...available].sort().join(", ")}.` };
    }

    const { scheme, page } = pageScheme(document);
    const filters = scheme.Item.get(dataTable);
    if (!filters) {
        return { error: `The filtering scheme of this page has no filters for ${dataTable.Name}.` };
    }
    const filter = filters.Contains(col) ? filters.Item.get(col) : filters.AddNewFilter(FilterTypeIdentifiers.ListBoxFilter, col);
    if (!filter) {
        return { error: `${columnName} has no filter in this page's filtering scheme.` };
    }
    filter.TypeId = FilterTypeIdentifiers.ListBoxFilter;
    const listBox = filter.As(ListBoxFilter);
    if (!listBox) {
        return { error: `The filter of ${columnName} could not be shown as a list box.` };
    }
    if (wanted.length === 0) {
        listBox.Reset();
    } else {
        listBox.IncludeAllValues = false;
        listBox.IncludeEmpty = false;
        listBox.SetSelection(wanted);
    }
    const kept = scheme.FilteringSelectionReference.GetSelection(dataTable).IncludedRowCount;
    return {
        page,
        filteringScheme: String(scheme.FilteringSelectionReference.Name),
        table: dataTable.Name,
        column: columnName,
        values: wanted.length === 0 ? "all" : wanted,
        rowsShown: kept,
        rowsInTable: dataTable.RowCount
    };
}

RegisterEntryPoint(filterPage);
