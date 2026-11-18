# Production over time

Use this skill when the user asks for production over time: *"show me monthly production"*, *"a production chart I
can drill by year and quarter"*.

## Instructions

1. Use the table with one row per asset and month (e.g. `production_cost`), its date column (`month`) and its volume
   column (`volume_boe`). Run **Describe table** if you are not sure of the columns, and ask if the table has none of
   that kind.
2. Unless the user asked for exactly this, say what will be added: a *Production over time* page with one line chart
   of the total production, whose time axis can be drilled from year to quarter to month with the slider on the axis,
   and which opens on months. Asking again rebuilds the chart rather than adding another.
3. Run **Add production over time** with the table, and the date and volume columns.
4. If the result has an `error`, tell the user what it says. Otherwise tell them the page, and that dragging the
   slider on the time axis moves between years, quarters and months.
5. If changes to the analysis are not allowed, say that the chart needs the assistant to be allowed to edit.
