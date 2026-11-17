# Clinical safety overview

Use this skill when the user asks to visualize adverse events by term and severity.

1. Find the adverse event table and describe its columns. Identify the event term and severity or intensity columns. Ask the user if the table or either column is ambiguous, or if it is unclear whether each row represents an event.
2. Explain that **Create adverse event charts** adds an Adverse Event Overview page with counts of event records by term and by severity. These are not distinct-patient counts. If the user has not already requested these charts, ask before changing the analysis.
3. If changes are allowed, run **Create adverse event charts** with `dataTable`, `termColumn` and `severityColumn`. Report an error if it returns one. An existing page of the same name is never overwritten.
4. Describe the charts as exploratory summaries of the filtered data, not incidence rates, patient counts, or clinical conclusions. Do not infer causality or make treatment recommendations.
