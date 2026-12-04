---
name: editable-document-property
title: Editable Document Property Driving a Visualization
---
# Pattern: Editable Document Property Driving a Visualization

## Rules

The key considerations of this pattern; the sections below explain them.

- **The default constant and the property name are two distinct symbols, and the property name MUST be identifier-style.** The BRD may name the value in snake_case (`oil_price_usd_per_bbl`) but Spotfire rejects underscores at `CreateCustomPrototype`. The TDD must transcribe the BRD's name to identifier-style and record the mapping under Parts (document properties) so the code does not regress to the snake_case form.
- **Re-editing must round-trip to every UI surface.** A tile auto-recomputes because the expression string references the live property. The figures a read-only script reports, and the skill's reply built from them, do NOT auto-recompute — they are computed by TypeScript when the script runs and need the reader helper to read the live value on the next run. List every surface that consumes the value in the TDD's Parts so the code wires the helper into all of them.
- **The idempotent registration check is non-negotiable.** Without the `TryGetProperty` guard, a second run of the action script overwrites the user's edited value with the seed default. The pattern's contract is "the agent owns the schema, the user owns the value"; violating it loses user edits silently.
- **Fallback to the default constant is correct, not a workaround.** The reader helper must fall back to the default when the property is not yet registered. An insight that fires before the user has ever run the registering action script still needs to render the headline number — the seed default IS the right answer in that case.
- **Seeded vs assigned is a per-property decision, and the TDD must make it.** The idempotency contract above is for values the user owns. When the same mechanism carries a value the agent resolved for this run (for example a value the skill asked the user for, which the action script receives as a parameter and assigns), the action script must follow `ensureDocumentProperty` with `document.Properties.Set(name, value)`, or the second run's answer never reaches the calculated columns. Say which each property is in the TDD's Parts.
- **Do NOT model the property value as a script parameter that carries the literal number through the recommendation invocation.** The whole point of the property is that the user owns the value and the agent reads it; passing the value as a literal argument makes the action script ignore subsequent edits when the registration is re-run.
- **Avoid exposing every internal constant as a document property.** The pattern applies only to values the BRD calls out as user-editable. Exposing all defaults as editable properties bloats the *Edit → Document Properties* dialog with internal plumbing the user does not understand.

## When to use

Apply this pattern when the request describes:

- A numeric assumption the user should be able to **edit at runtime** without re-running scripts (commodity price, exchange rate, target threshold, scaling factor, baseline value).
- The same value appearing in two or more UI surfaces — typically a KPI tile expression, an insight-card headline summary sentence, and an insight-card preview-thumbnail SVG.
- Phrases like "the engineer should be able to re-price / re-target / re-scale without …", "the value can be adjusted from the document properties", "operator-tuneable", "editable", "live".

Combine with [`kpi-card.md`](kpi-card.md) when the property drives a KPI tile headline value, or [`time-series.md`](time-series.md) when it drives a reference line on a chart, etc. The mechanism is the same across all such visualizations.

Skip when the value is a one-time default that the BRD does not expect the user to ever change — those stay as constants in the code, not as document properties. Exposing every internal constant as an editable property bloats the *Edit → Document Properties* dialog with internal plumbing the user does not understand. (Property controls in a text area — drop-down, list-box, slider, input-field — are an alternative to the *Edit → Document Properties* dialog when the property is one users edit frequently; see [Text Areas for Document Properties](../spotfire-api/guides/action/text-area-property-controls.md) for what a script can and cannot add.)

The symptom that should make you reach for this pattern: re-editing the value in *Edit → Document Properties* recomputes the live visualization but leaves the insight card's headline summary sentence and preview-thumbnail SVG showing the old number — a silent desync the user catches before the agent does.

## API touch-points

- Property name constraint — identifier-style, no underscores; verbatim Spotfire error at `CreateCustomPrototype` time → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)
- Idempotent registration — register-then-assign dance with `TryGetProperty` probe, 3-arg `CreateCustomPrototype` overload, and formatter-boxed typed default assigned through the `Value` setter → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)
- Visualization expression that references the property — `DocumentProperty("name")` (preferred in TypeScript template literals — no `${...}` escaping) or bare `${name}` substitution; NEVER mash them as `${DocumentProperty("name")}` → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)
- Reading the live value in a read-only script — `readDocumentPropertyNumber(document, name, default)` registry-probe + value-bag-read helper with fallback to the seed default → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)

## Related patterns

- [`kpi-card.md`](kpi-card.md) — the visualization that typically consumes the property value; combine when the property drives a KPI tile headline.
- [`read-only-analysis.md`](read-only-analysis.md) — sibling principle (single source of truth across insight and recommendation phases) but for data-flow aggregates rather than document-property scalars.
