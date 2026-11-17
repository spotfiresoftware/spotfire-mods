# Spotfire.Dxp.Application

Part of the Spotfire Action Mods API index (API 2.8). Generated, do not edit. See [README.md](README.md) for how to use it.

**Import from:** `spotfire/dxp/application`, `spotfire/dxp/application/analyticitems`, `spotfire/dxp/application/actions`, `spotfire/dxp/application/export`, `spotfire/dxp/application/extension`, `spotfire/dxp/application/userpreferences`, e.g. `import { AnalysisApplication } from "spotfire/dxp/application";`

**Exact signatures:** grep `node_modules/@spotfire/mods-api/action-mods/api.d.ts` for `class <Name> ` or `interface <Name> `, and read only those lines.

## Spotfire.Dxp.Application

- **AnalysisApplication** (class): Represents the currently running Spotfire instance.
  - import: `spotfire/dxp/application`
  - DocumentMetadata, ImportContext
  - CreateDataWriter(), GetService(), Open() [LibraryRead], Save(), SaveAs() [LibraryWrite], SaveCopy() [LibraryWrite]
- **Bookmark** (class; extends DocumentNode; implements ITransactions): Represents a captured bookmark state.
  - import: `spotfire/dxp/application/analyticitems`
  - CreatedBy, CreatedDate, Description, DisplayName, Id, ModifiedDate
- **BookmarkCollection** (class; extends DocumentNodeListBase; implements ITransactions): A collection container for bookmarks.
  - import: `spotfire/dxp/application`
  - Item
  - [Symbol.iterator]()
- **BookmarkComponentFlags** (class; extends Enum): Specifies the components to use when capturing a bookmark.
  - import: `spotfire/dxp/application`
  - static: ActivePage, ActiveVisual, All, FilterOrganization, FilterSettings, MarkedRecords, None, PageConfiguration, Properties
- **CustomNodes** (class; extends DocumentNode; implements ITransactions): Represents a collection of custom nodes.
  - import: `spotfire/dxp/application`
  - Add(), AddNewIfNeeded(), Contains(), Remove(), TryGetNode()
- **DetailsOnDemandPanel** (class; extends Panel; implements ITransactions): Represents the panel where the details-on-demand table is displayed.
  - import: `spotfire/dxp/application`
- **Document** (class; extends DocumentNode; implements ITransactions): A document opened in a running instance of Spotfire is referred to as an Analysis Document.
  - import: `spotfire/dxp/application`
  - ActiveDataTableReference, ActiveFilteringSelectionReference, ActiveMarkingSelectionReference, ActivePageReference, ActiveVisualReference, Bookmarks, Calculations, ColoringTemplates, Compatibility, CustomNodes, Data, FilteringSchemes, MarkerShapeDefinitions, ModManager, Pages, Properties, UseLightTooltips
  - ApplyUserPreferences(), AutoConfigure(), GetReports(), GetStyle(), TryGetReport()
- **DocumentCompatibility** (class; extends DocumentNode; implements ITransactions): Represents settings for compatibility with older versions.
  - import: `spotfire/dxp/application`
  - UseLegacyLimitByMarkingBehavior, UseLegacySerialDataLoading
- **DocumentMetadata** (class): Provides access to metadata for the currently opened Document.
  - import: `spotfire/dxp/application`
  - FileNameUsedBySave, IsDirty, LibraryItemUsedBySave [LibraryRead], LoadedFromFileName, LoadedFromLibraryItem [LibraryRead], LoadedFromLibraryPath
- **DocumentOpenSettings** (class): Provides settings and information used while a document is opened.
  - import: `spotfire/dxp/application`
- **DocumentProperties** (class; extends DocumentNode; implements ITransactions): Provides access to the document properties in the document.
  - import: `spotfire/dxp/application`
  - AllowWebPlayerResume, Description, Keywords
  - [Symbol.iterator](), Get(), GetEnumerator(), Set()
- **DocumentSaveSettings** (class): The DocumentSaveSettings class provides settings and information used when a document is saved.
  - import: `spotfire/dxp/application`
- **ImageCollection** (class; extends DocumentNode; implements ITransactions): Represents a collection of images stored in the document.
  - import: `spotfire/dxp/application`
  - Add(), Contains(), Remove(), TryGetImage()
- **Page** (class; extends DocumentNode; implements ITransactions): A page contains | visuals and | panels.
  - import: `spotfire/dxp/application`
  - ActiveDataTableReference, ActiveFilteringSelectionReference, ActiveMarkingSelectionReference, ActiveVisualReference, CustomNodes, DetailsOnDemandPanel, FilterPanel, HasMinimumHeight, HasMinimumWidth, Id, MinimumHeight, MinimumWidth, Panels, ShowActiveVisualMaximized, Title, Visible, Visuals
  - ApplyLayout(), AutoConfigure(), GetVisualBounds(), GetVisualizationAreaSize()
- **PageCollection** (class; extends DocumentNodeListBase; implements ITransactions): A collection of | visual pages in an analysis document.
  - import: `spotfire/dxp/application`
  - NavigationMode, VisualizationAreaSize, Item
  - [Symbol.iterator](), AddDuplicate(), AddNew(), Clear(), Move(), MoveVisualTo(), Remove(), RemoveAt(), TryGetPage()
- **PageNavigationMode** (class; extends Enum): Used to specify the current navigation mode.
  - import: `spotfire/dxp/application`
  - static: Links, None, Off, Tabs
- **Panel** (class; extends DocumentNode; implements ITransactions): Base class for panels placed at the sides or at the bottom of the application.
  - import: `spotfire/dxp/application`
  - DockingPlacement, PanelState, Title, TypeId, Visible
- **PanelCollection** (class; extends DocumentNode; implements ITransactions): A collection of Panels.
  - import: `spotfire/dxp/application`
  - Count
  - [Symbol.iterator](), AddNew(), AutoConfigure(), Contains(), GetEnumerator(), TryGetPanel()
- **PanelTypeIdentifiers** (class): Defines the type identifiers for built-in panels.
  - import: `spotfire/dxp/application`
  - static: BookmarkPanel2, CollaborationPanel, DetailsOnDemandPanel, FilterPanel, ListsPanel, TagPanel
- **StyleElement** (class): Represents a stylable element in the user interface.
  - import: `spotfire/dxp/application`
  - static: Panel, PanelContent, PanelHeader, Visual, VisualContent, VisualTitle
- **Visual** (class; extends DocumentNode; implements ITransactions): This class represents either a visualization or a text area.
  - import: `spotfire/dxp/application`
  - ActionTriggers, CustomNodes, Id, ShowTitle, Title, TypeId
  - ApplyUserPreferences(), As(), AutoConfigure()
- **VisualCollection** (class; extends DocumentNode; implements ITransactions): A collection of Visual objects.
  - import: `spotfire/dxp/application`
  - Count
  - [Symbol.iterator](), AddDuplicate(), AddNew(), Contains(), Remove(), TryGetVisual()

## Spotfire.Dxp.Application.Actions

- **ActionTrigger** (class; extends DocumentNode; implements ITransactions) [since 2.6]: Represents a trigger for an action in, for example, a Visualization.
  - import: `spotfire/dxp/application/actions`
  - AccessPoint, ActionModScript, DisplayName, HasAction
- **ActionTriggerAccessPointDisplay** (class; extends Enum) [since 2.6]: Describes where an ActionTrigger is displayed on a visualization.
  - import: `spotfire/dxp/application/actions`
  - static: ContextMenuItem, FloatingButton, TitleBarButton
- **ActionTriggerCollection** (class; extends DocumentNode; implements ITransactions) [since 2.6]: A collection of ActionTrigger instances.
  - import: `spotfire/dxp/application/actions`
  - Count
  - [Symbol.iterator](), Add(), Insert(), Remove()

## Spotfire.Dxp.Application.DocumentProperties

- **DefaultProperties** (class): Contains predefined name constants for the default document properties.
  - static: AllowWebPlayerResume, Description, Keywords

## Spotfire.Dxp.Application.Export

- **Report** (class): Represents a prepared report used for exporting the analysis to PDF.
  - import: `spotfire/dxp/application/export`
  - Description, Name
  - ExportToPdf()

## Spotfire.Dxp.Application.Extension

- **CustomNode** (class; extends DocumentNode; implements ITransactions): Base class for custom nodes.
  - import: `spotfire/dxp/application/extension`

## Spotfire.Dxp.Application.UserPreferences

- **VisualizationPreferences** (class; extends PreferenceBase): General user preferences for visualizations.
  - import: `spotfire/dxp/application/userpreferences`
  - AxisTitleFontMetadata, Category, LegendFontMetadata, LimitingMarkingsEmptyBehavior, LimitingMarkingsEmptyMessage, LinesAndCurvesFontMetadata, OtherLabelFontMetadata, PreferredAggregationMethodForNumericColumns, ScaleLabelFontMetadata, SubCategory, TrellisLabelFontMetadata
