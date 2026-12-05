# Design patterns

How to design whole features with Action Mods: skills that drive scripts and Spotfire's built-in capabilities, coordinated views and drill-downs, editable parameters, bookmarks, filtering scenarios, multi-page analyses, and the right visualization for a question. Each pattern links to the [guides](../spotfire-api/guides/README.md) with the API code.

## Start here

Read these before designing a skill, or any feature with more than one script. They decide which part does what.

| Pattern | Use it for |
| --- | --- |
| [Script First; Built-In Capability Only When No Script Can](builtin-or-script.md) | every step of a skill and every script: action scripts for every change, read-only scripts for every figure and every read, built-ins only for what no script can do |
| [Skill Runbook Driving Scripts and Built-In Capabilities](skill-runbook.md) | a workflow the user starts with one request; questions, branches and confirmations; writing `SKILL.md` without tool names |
| [Roles, Not Names: a Mod That Works on Anyone's Data](roles-not-names.md) | every script that reads the user's data: the table and each column as parameters, a find-columns script, the skill asks when ambiguous |
| [Read-Only Analysis Script with a Shared Builder](read-only-analysis.md) | a computed figure the skill reports or branches on, and the same computation materialised as a table by an action script |
| [Spotfire's AI's Built-In Capabilities, and the Script That Does It Instead](builtin-capabilities.md) | each built-in capability, the script that replaces it, the few that only a built-in can do, and what remains when the AI may not edit |

## The other patterns

Most of the other patterns come from an insight-agent toolkit. Read their terms as follows:

- **BRD, TDD:** BRD.md (the business requirements) and TDD.md (the technical design), the two short documents written in the user's project.
- **Insight phase, insight agent:** a read-only script that the skill runs; see [read-only-analysis.md](read-only-analysis.md).
- **Card, accepting a card, recommendation phase:** an action script that the skill runs, after confirming when the change is a decision. Card text is the skill's reply, built from the scripts' results.
- **When to use** names the requests that call for the pattern.
- **Key considerations** are the rules to follow; they apply directly.

| Pattern | Use it for |
| --- | --- |
| [Bar Chart as Histogram](histogram.md) | show the distribution of [column]; distribution analysis, frequency distribution, or histograms; binned data visualization |
| [Scatter Plot with Trellis](scatter-plot.md) | correlation, relationship, or pattern between two numeric variables; plot X versus Y; compare X and Y across [dimension] |
| [Time Series Line Chart](time-series.md) | trend over time, time series, temporal evolution; show [metric] over time", "production decline", "rolling average; forecast or projection overlay on historical data |
| [Marking-Linked Dashboard](marking-dashboard.md) | coordinated views / linked visualizations; selecting data in one chart filters/highlights another; analytical dashboards with drill-down |
| [KPI Summary Insight Card](kpi-card.md) | Summary number, headline metric, KPI, "at-a-glance" value; "Show the user that X of Y items are in state Z" |
| [Detail Table (TablePlot)](detail-table.md) | show the rows behind the insight" / "list the records that …" / "drill into the underlying data; a detail pane that lists the offending wells / orders / events / batches a kpi card flagged; a marking-linked grid that updates as the user selects rows in another chart |
| [Map Chart with Explicit Layers](map-chart.md) | geographical visualization, "show on a map", "by region / country / well location; points plotted by longitude/latitude, or polygons/lines from a geometry column; spatial overlays, "heatmap of incidents", "flow lines between sites |
| [Reference Overlay (Line, Curve, Band, Box)](reference-overlay.md) | reference line; reference curve; reference band |
| [Distribution Comparison Across Groups](distribution-comparison.md) | "Compare the distribution of X across categories" — one distribution; "Quartile analysis" / "IQR" / "spread by group" |
| [Dual-Axis Comparison (Combination Chart)](dual-axis-comparison.md) | "Volume and rate on the same chart" (bars for count, line for rate); "Actual with a target / forecast line" where the target is a series |
| [Portfolio Composition (Treemap / Pie / Stacked-Bar Choice)](portfolio-composition.md) | "Portfolio composition" / "how is the total split"; "Market share by segment / product / region" |
| [Heat Map for Two-Dimensional Pattern Discovery](heatmap-pattern-discovery.md) | "Correlation matrix" (columns vs columns, cell = correlation); "Activity / occupancy heat map" (row = entity, column = time slot, |
| [Waterfall Bridge Chart for Contribution Analysis](waterfall-bridge.md) | "P & L walk" / "revenue walk" / "cost walk"; "Variance bridge" / "budget-to-actual bridge" |
| [Derived Display Table from an Existing DataTable](derived-display-table.md) | an action script needs a small derived or aggregated table to bind a visualization to; the **per-row source data already exists; the visualization's axes will aggregate numerically |
| [Join Per-Entity Flags on Source](join-flags-on-source.md) | the recommendation phase materialises a per-entity supporting table; at least one visualization in scope binds to the source entity table; read-only-analysis.md covers production of the per-entity supporting table |
| [Editable Document Property Driving a Visualization](editable-document-property.md) | a numeric assumption the user should be able to edit at runtime without re-running scripts; the same value appearing in two or more ui surfaces |
| [Multi-Page Analysis Structure](multi-page-analysis.md) | "Summary page + detail page" / "overview + drill-down"; "Scenario A and Scenario B on separate pages" |
| [Bookmark-Driven Guided Flow](bookmark-guided-flow.md) | "Reset to defaults" button that clears filters and returns to a; "Guided flow" — each named step advances the user with a |
| [Multi-Scheme Filtering for Scenario / Comparison Views](filtering-scheme-scenarios.md) | "Compare filtered vs unfiltered on the same page"; "Scenario A vs scenario B side by side" |
| [Drill-Down Choice — Details Panel vs Details Visualization vs On-Demand Table](details-on-demand-choice.md) | "Drill into the rows behind the insight" (any drill-down request); "Click a summary to see the detail rows" |
| [Marking Roles and the Re-mark Control](marking-roles-and-re-marking.md) | "highlight the rows that failed a check" / "the outliers" / "the shortlist"; "the analyst reviews a cohort and drills into it" |
| [Visualization Number Formatting](visualization-number-formatting.md) | Apply this pattern to every TDD that emits at least one chart whose Y axis (or sector size, or color/size axis on a map) is a numeric measure that benefits from explicit formatting — counts (whole numbers, no decimals),  |
| [Bundled Numerical Utility](bundled-numerical-utility.md) | "The agent fits an Arps decline curve to spot underperforming wells; the; "The agent scores a chamber-drift change-point at the decision level; |
