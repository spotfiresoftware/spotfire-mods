---
name: "action/page-management"
title: "Page Management"
version: "1.0.0"
---

## Page Management

### Rules

- Find a page by title: `Array.from(document.Pages).find((p) => p.Title === title)`; `document.Pages.Remove(page)`, `document.Pages.AddNew(title)`.
- A script that owns a page rebuilds it on every run (`addOrFindPage` + `clearPageVisuals` in `utils/page.ts`), so a rerun adds nothing.
- `document.ActivePageReference` can be null: check it.


Create, navigate, and find pages in the document.

A script that builds charts builds them on a page it owns, found by its title (`addOrFindPage`), not on whatever page
is active: the active page is the user's, and a rerun would add a second set of charts to it. When a script does work on
the active page, check it: `ActivePageReference` is nullable, and when it is null the script returns `{ error }`.

```typescript
const active = document.ActivePageReference; // Page | null
if (active == null) {
    return { error: "No page is active. Open the page to work on, then run this again." };
}
```

```typescript
import { addOrFindPage, findPage, clearPageVisuals } from "../../utils/page";

// A script that OWNS the page — creates it if absent, rebuilds it every run.
const page = addOrFindPage(document, "Overview");
clearPageVisuals(page);
// … Visuals.AddNew on `page` …

// A script that only adds to a page another script fills — returns { error }
// rather than pre-creating an empty page the user never asked for. addOrFindPage
// also makes the page active, so pre-creating it would move the user to an
// empty page; findPage does not.
const memoPage = findPage(document, "Memo");
if (memoPage == null) {
    return { error: "There is no Memo page yet: build it first." };
}
// … add to `memoPage` …
```
