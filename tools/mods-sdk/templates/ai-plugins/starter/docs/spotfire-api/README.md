# The Spotfire Action Mods API

Read this before writing script code. The API is declared in
`node_modules/@spotfire/mods-api/action-mods/api.d.ts`: about 62,000 lines, mostly
documentation. **Never read it in full.** Use the material in this folder to find what you need,
then read only the declarations you use.

| File | What it is | When to read it |
| --- | --- | --- |
| `overview.md` | The object model: how to get from `document` to tables, columns, markings, pages and visuals, and which module each area is imported from | Before your first script in this project |

## What the API is

- The Action Mods API is the Spotfire .NET API exposed to TypeScript. It has the same types,
  members and navigation paths as the Spotfire IronPython API, so IronPython knowledge carries
  over. Only members approved for action mods exist: there is no file I/O, no HTTP, no threads,
  no UI dialogs and no browser APIs.
- Scripts run in a sandboxed JavaScript engine inside Spotfire, synchronously and with a time
  limit. They see the analysis through the `document` parameter, and the running application
  through `application` (action scripts only).
- Every type has a `@since x.y` tag. A member is only available when it is not newer than the
  manifest `apiVersion`.
- Members tagged with a capability, such as `LibraryRead`, `LibraryWrite` or `AI`, need that
  value in the manifest `capabilities` array.

## How to find an API

1. **Map the request to Spotfire terms.** Selected rows → marking. Reshape or transpose → pivot,
   unpivot. Sheet or tab → page. Chart → visual, visualization. Computed column → calculated
   column. Variable → document property.
2. **Start from `overview.md`** to find the area and the module to import from.
3. **Find the type.** Grep `api.d.ts` for the class: `class PivotTransformation `. The match
   gives the namespace, the members and their documentation. Read only those lines.
4. **Write the code, then run `npx tsc`.** The compiler knows the full API. Its errors name the
   members that exist and the types they expect, so treat them as documentation.
