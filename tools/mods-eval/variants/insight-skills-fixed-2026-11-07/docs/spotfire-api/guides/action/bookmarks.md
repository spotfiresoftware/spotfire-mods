---
name: "action/bookmarks"
title: "Bookmarks"
version: "1.1.0"
---

## Bookmarks

> **Design-level pattern:** see [`brs-to-tdd/patterns/bookmark-guided-flow.md`](../../../design-patterns/bookmark-guided-flow.md) for when a mod ships bookmarks (Section 1.4 records the inventory with captured components + scope; Section 5 lists idempotent capture-setup + text-area apply buttons; Section 2 names each step / switch as a bookmark apply).

A bookmark is a named snapshot of analysis state — active page, filter values, markings, visualisation state, property values (whichever `BookmarkComponentFlags` the mod records) — that the mod can capture once and apply on demand later. Mods author bookmarks in two shapes: **seed bookmarks** the recommendation phase captures once during setup (baseline, scenario A, scenario B, …); and **decision-record bookmarks** an action script captures at the moment a card is accepted, so the state the analyst signed off against is recoverable without re-running the workflow.

### The type surface has three non-obvious edges

Confirmed against `node_modules/@spotfire/mods-api/action-mods/api.d.ts`:

- **The manager lives under `Spotfire.Dxp.Application.AnalyticItems`**, not `Spotfire.Dxp.Application`. Reach it via `application.GetService(BookmarkManager)` (action scripts receive `application` in their parameters) or, equivalently, `document.Bookmarks.BookmarkManager`.
- **Two unrelated `Bookmark` classes exist.** `Spotfire.Dxp.Application.Bookmark` is a `DocumentNode` in the `document.Bookmarks` collection (has a settable `Description`); `Spotfire.Dxp.Application.AnalyticItems.Bookmark` is a plain read-only object (`Author`, `Components`, `Id`, `IsPublic`, `Modified`, `Name` only). **Every `BookmarkManager` method takes and returns the `AnalyticItems.Bookmark` — that is the class every helper here uses.** Anything a bookmark must carry has to go in its `Name`; there is no `Description` setter on it.
- **`BookmarkManager` is the *only* surface for capture, apply, update, remove.** `BookmarkCollection` exposes no `AddNew`; the DocumentNode `Bookmark` has no `Apply()` method. `BookmarkManager` exposes `AddNew(name[, components])`, `Apply(bookmark)` / `Apply(id: Guid)` / `Apply(bookmark, components)`, `CanApply(bookmark[, components])`, `GetBookmarks(): IList<Bookmark>`, `Update(bookmark): Bookmark`, `Remove(bookmark)`. Flags combine with `System.Enum`'s `.Or(...rest)` method rather than `|` (`BookmarkComponentFlags` extends `System.Enum`).
- **`BookmarkComponentFlags` is not in AnalyticItems.** It is `Spotfire.Dxp.Application.BookmarkComponentFlags`: import it from `"spotfire/dxp/application"`, and `BookmarkManager` from `"spotfire/dxp/application/analyticitems"`.

### Idempotent seed via `ensureBookmark`

The setup script captures a bookmark only when it doesn't already exist — re-clicking the recommendation must not overwrite the user's edits to a bookmark of the same name. Iterate `manager.GetBookmarks()` to look one up (the collection is not indexed by name; every lookup is a linear scan).

```typescript
const { BookmarkManager } = Spotfire.Dxp.Application.AnalyticItems;
const { BookmarkComponentFlags } = Spotfire.Dxp.Application;

function ensureBookmark(
    application: Spotfire.Dxp.Application.AnalysisApplication,
    name: string,
    components: Spotfire.Dxp.Application.BookmarkComponentFlags,
): Spotfire.Dxp.Application.AnalyticItems.Bookmark {
    const manager = application.GetService(BookmarkManager);
    if (manager == null) {
        throw new Error("The BookmarkManager service is not available on this application.");
    }
    for (const b of manager.GetBookmarks()) {
        if (b.Name === name) return b;
    }
    return manager.AddNew(name, components);
}

// Flags combine via System.Enum's .Or() method — not with `|`.
const RESET_FLAGS = BookmarkComponentFlags.ActivePage.Or(
    BookmarkComponentFlags.FilterSettings,
    BookmarkComponentFlags.MarkedRecords,
    BookmarkComponentFlags.PageConfiguration,
    BookmarkComponentFlags.Properties,
);

const baseline = ensureBookmark(application, T("script.<id>.bookmark.baseline"), RESET_FLAGS);
```

### Apply a bookmark from an action button

The `apply-bookmark` script is what a text-area button invokes. Look the bookmark up by name and call `manager.Apply(bookmark)` — the DocumentNode `Bookmark` has no `Apply()` method of its own; every apply goes through the manager. Gate on `CanApply` when it matters (a bookmark whose captured column no longer exists on any table is not applicable):

```typescript
function apply_baseline_bookmark({ application }: Apply_baseline_bookmarkParameters) {
    const { BookmarkManager } = Spotfire.Dxp.Application.AnalyticItems;
    const manager = application.GetService(BookmarkManager);
    if (manager == null) return;    // no manager service — quietly no-op

    for (const b of manager.GetBookmarks()) {
        if (b.Name !== T("script.<id>.bookmark.baseline")) continue;
        if (manager.CanApply(b)) manager.Apply(b);
        return;
    }
    // Missing-bookmark fallback: quietly no-op is usually right; escalate
    // via notifyError only when the flow is broken without it.
}

RegisterEntryPoint(apply_baseline_bookmark);
```

`Apply` also has an id overload — `manager.Apply(bookmark.Id)` — useful when the mod stores a `Guid` from the seed step and re-applies without a name lookup. There is no partial-apply-by-name; the `Apply(bookmark, components)` overload lets a caller apply *only some* of the recorded components (e.g. filters but not the page), but the components must be a subset of what the bookmark captured — anything else is silently dropped.

### Update an existing bookmark to the current state

Overwrite an existing seed bookmark when the mod's definition of "the reference state" has evolved. **`Update` takes no components argument** — the components are locked at capture time, so a bookmark seeded with `MarkedRecords + FilterSettings` is re-captured against exactly that set. `Update` returns a fresh `Bookmark` reference (the previous one is invalidated); use the returned value if the caller kept it.

```typescript
const manager = application.GetService(BookmarkManager);
const refreshed = manager.Update(bookmark);
```

### Component-flag choice by intent

Verified enum members: `ActivePage`, `ActiveVisual`, `All`, `FilterOrganization`, `FilterSettings`, `MarkedRecords`, `None`, `PageConfiguration`, `Properties`.

- **Reset button** — `All`. Returns the analysis to a canonical state.
- **Scenario switcher** — `FilterSettings.Or(Properties)`. Keeps the user's page focus and viz layout intact; only swaps the parameter set.
- **Guided-step advance** — `ActivePage.Or(FilterSettings, MarkedRecords)`. Moves the user to the next page with the intended context; leaves properties alone.
- **Filters-only "clear all"** — `FilterSettings`. Narrow use, avoids side effects on markings.
- **Recording a marked selection (decision record — see below)** — `MarkedRecords.Or(ActivePage)`. Just enough to bring the analyst back to *"the entities I signed off on, on the page I was on"*.
- **Recording a scoped filter (decision record)** — `FilterSettings.Or(Properties, ActivePage)`. Records the parameter set that produced the decision, leaves layout / viz state alone.

Never capture bookmarks with a wider flag set thinking "more is safer" — a Reset button that also captures `PageConfiguration` will silently overwrite the analyst's viz layout on apply. `All` is right for Reset and wrong for a decision record.

### Capturing state as a bookmark (for decision recording)

When a recommendation script needs to record the state a decision was made under — a filtered / marked selection the analyst chose, the active page they were on — capture it as a named bookmark instead of writing `Data.WhereClauseExpression` across visualizations (which re-cuts charts the user owns, with no one-click reset; lint `W043`). The bookmark sits alongside the user's views rather than overwriting them.

```typescript
const { BookmarkManager } = Spotfire.Dxp.Application.AnalyticItems;
const { BookmarkComponentFlags } = Spotfire.Dxp.Application;

function captureBookmark(
    application: Spotfire.Dxp.Application.AnalysisApplication,
    name: string,
): void {
    const manager = application.GetService(BookmarkManager);
    if (manager == null) {
        throw new Error("The BookmarkManager service is not available on this application.");
    }
    manager.AddNew(
        name,
        BookmarkComponentFlags.MarkedRecords.Or(
            BookmarkComponentFlags.FilterSettings,
            BookmarkComponentFlags.Properties,
            BookmarkComponentFlags.ActivePage,
        ),
    );
}
```

Note: `AddNew` accepts a name string directly and returns a `Bookmark`; the name must be unique across `manager.GetBookmarks()`. `GetBookmarks()` returns an `IList` that `Remove()` mutates — collect into an array before removing, or (usually simpler for a decision record) make names unique per capture with a timestamp / ISO date suffix so `Remove` never has to run.

### Revealing the bookmarks panel

`page.Panels` is per-page. Look the panel up with `TryGetPanel(PanelTypeIdentifiers.BookmarkPanel2, out)`, fall back to `Panels.AddNew(...)` when absent, then **set `PanelState = Docked` before `Visible = true`** — `Visible` is documented as disregarded while the panel is a popover, so the reverse order silently does nothing.

```typescript
const { PanelTypeIdentifiers, PanelState } = Spotfire.Dxp.Application.Layout;

const out = OutParam.create(Spotfire.Dxp.Application.Panel);
const bookmarkPanel = page.Panels.TryGetPanel(PanelTypeIdentifiers.BookmarkPanel2, out.out)
    ? out.value!
    : page.Panels.AddNew(PanelTypeIdentifiers.BookmarkPanel2);

bookmarkPanel.PanelState = PanelState.Docked;   // MUST precede `.Visible = true`
bookmarkPanel.Visible = true;
```
