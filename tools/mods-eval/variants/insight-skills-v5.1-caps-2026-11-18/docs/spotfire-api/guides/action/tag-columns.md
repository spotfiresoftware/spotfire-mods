---
name: "action/tag-columns"
title: "Tag columns: labels the user puts on rows"
version: "1.0.0"
---

## Tag columns

## Rules

- A label the user puts on rows (follow-up, reviewed, a status they set by hand) goes in a **tag column** of the
  table: the user can then filter, color and mark by it like any column. Not in a document property, a marking, or a
  calculated column that parses a list.
- A tag column is added once, with `table.Columns.AddTagsColumn(name, tagValues)`, and reused on every run: look it up
  by name first, and check that it really is a tag column (`column.As(TagsColumn)` throws otherwise).
- `TagValues` lists every tag the column may hold, plus the empty value `""` for "untagged" (Spotfire keeps it last).
  Add a new tag to `TagValues` before you tag rows with it.
- `tags.Tag(value, rows)` sets the tag of the rows in `rows` (a `RowSelection`) and leaves every other row as it was.
  Tagging again adds to the earlier tags. A row has one tag at a time: tagging it again replaces its tag.
- The API takes .NET lists, not JavaScript arrays: build `TagValues` with `new List(NetString)` (`List` from
  `system/collections/generic`, `String as NetString` from `system`).
- The rows usually come from a marking: `marking.GetSelection(table)` returns the `RowSelection` of the marked rows
  (see [marking-rows-from-a-script](marking-rows-from-a-script.md)). Check `IsEmpty` and say so when nothing is marked.

## Code (verified in Spotfire 74.0)

```typescript
import { DataColumn, DataTable, TagsColumn } from "spotfire/dxp/data";
import { String as NetString } from "system";
import { List } from "system/collections/generic";

/** Tags the rows marked in the active marking of a table, in its tag column (added when missing). */
export function tagMarkedRows({ document, dataTable, tag, columnName }: TagMarkedRowsParameters) {
    const name = columnName && columnName.trim() ? columnName.trim() : "Tags";
    const label = (tag ?? "").trim();
    if (!label) {
        return { error: "Give the tag to apply, e.g. Follow-up." };
    }
    const marking = document.ActiveMarkingSelectionReference ?? document.Data.Markings.DefaultMarkingReference;
    const marked = marking.GetSelection(dataTable);
    if (marked.IsEmpty) {
        return { tagged: 0, markingName: marking.Name };
    }
    const column = tagsColumn(dataTable, name);
    if (!column) {
        return { error: `${dataTable.Name} has a column named ${name} that is not a tag column. Give another name.` };
    }
    const tags = column.As(TagsColumn);
    const values = Array.from(tags.TagValues);
    if (!values.includes(label)) {
        tags.TagValues = netStrings([...values.filter((v) => v !== ""), label, ""]);
    }
    tags.Tag(label, marked);
    return { tagged: marked.IncludedRowCount, tag: label, column: name };
}

/** The tag column of that name, added when missing; null when a column of that name is not a tag column. */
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

function netStrings(values: string[]) {
    const list = new List(NetString);
    for (const v of values) {
        list.Add(v);
    }
    return list;
}

RegisterEntryPoint(tagMarkedRows);
```

The skill reports `tagged` and the tag in its own words, and says so when nothing was marked.
