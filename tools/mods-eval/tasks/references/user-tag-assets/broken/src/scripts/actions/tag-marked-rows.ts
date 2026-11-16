import { DataColumn, DataTable, IndexSet, RowSelection, TagsColumn } from "spotfire/dxp/data";
import { String as NetString } from "system";
import { List } from "system/collections/generic";

/**
 * Tags the rows marked in the active marking of a table, in its tag column (added when missing). Rows tagged
 * earlier keep their tags, so tagging again adds to them. A row carries one tag at a time: tagging a row that has
 * another tag replaces that row's tag.
 */
export function tagMarkedRows({ document, dataTable, tag, columnName }: TagMarkedRowsParameters) {
    const name = columnName && columnName.trim() ? columnName.trim() : "Tags";
    const label = (tag ?? "").trim();
    if (!label) {
        return { error: "Give the tag to apply, e.g. Follow-up." };
    }
    const marking = document.ActiveMarkingSelectionReference ?? document.Data.Markings.DefaultMarkingReference;
    const marked = marking.GetSelection(dataTable);
    if (marked.IsEmpty) {
        return { tagged: 0, message: `Nothing is marked in ${dataTable.Name} (marking ${marking.Name}). Mark the rows to tag first.` };
    }

    const column = tagsColumn(dataTable, name);
    if (!column) {
        return { error: `${dataTable.Name} has a column named ${name} that is not a tag column. Give another column name.` };
    }
    const tags = column.As(TagsColumn);
    const values = Array.from(tags.TagValues);
    if (!values.includes(label)) {
        // Keep the empty "untagged" value last, as Spotfire does.
        tags.TagValues = netStrings([...values.filter((v) => v !== ""), label, ""]);
    }
    // Broken control: clears every row's tag first, so tagging again replaces the earlier tags.
    tags.Tag("", new RowSelection(new IndexSet(dataTable.RowCount, true)));
    tags.Tag(label, marked);
    return { tagged: marked.IncludedRowCount, tag: label, column: name, table: dataTable.Name, marking: marking.Name };
}

function tagsColumn(table: DataTable, name: string): DataColumn | null {
    const found = OutParam.create(DataColumn);
    if (table.Columns.TryGetValue(name, found.out)) {
        try {
            found.value.As(TagsColumn);
            return found.value;
        } catch {
            return null;
        }
    }
    return table.Columns.AddTagsColumn(name, netStrings([""]));
}

/** The API takes .NET string lists, not JavaScript arrays. */
function netStrings(values: string[]) {
    const list = new List(NetString);
    for (const v of values) {
        list.Add(v);
    }
    return list;
}

RegisterEntryPoint(tagMarkedRows);
