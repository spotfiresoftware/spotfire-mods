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

`ActivePageReference` is nullable — always null-check before use.

### Handling Missing ActivePageReference

```typescript
const page = document.ActivePageReference;

// Strategy 1: Throw error (most common for required operations)
if (page == null) {
    throw new Error("No active page. Cannot create visualization.");
}

// Strategy 2: Create a new page (when you always need a fresh page)
const targetPage = document.ActivePageReference ?? document.Pages.AddNew();
targetPage.Title = "Generated Dashboard";

// Strategy 3: Skip operation (for optional visualizations)
if (page == null) {
    console.log("No active page — skipping visualization.");
    return;
}
```

**Recommendation phase guarantee:** In the recommendation phase, `ActivePageReference` is almost always non-null (the user triggered an action from a page). However, scripts triggered programmatically or from non-page contexts may still have a null page — always check.

```typescript
import { addOrFindPage, findPage, clearPageVisuals } from "../../utils/page";

// A script that OWNS the page — creates it if absent, rebuilds it every run.
const page = addOrFindPage(document, "Overview");
clearPageVisuals(page);
// … Visuals.AddNew on `page` …

// A script that only wants to TOUCH a page another script owns — no-ops on null
// rather than pre-creating an empty tab the user never asked for. addOrFindPage
// also assigns ActivePageReference, so pre-creation navigates the user to the
// empty tab; findPage does not.
const memoPage = findPage(document, "Memo");
if (memoPage == null) return;   // the other script has not run yet
// … augment `memoPage` …

// Get active page (NULLABLE — always check)
const activePage = document.ActivePageReference; // Page | null
if (!activePage) return;
```
