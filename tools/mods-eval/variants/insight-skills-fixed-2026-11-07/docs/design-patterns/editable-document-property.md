---
name: editable-document-property
title: Editable Document Property Driving a Visualization
kind: architecture
version: 1.0.0
brs_triggers:
- a numeric assumption the user should be able to edit at runtime without re-running scripts
- the same value appearing in two or more ui surfaces
tdd_sections_affected:
- '1.4'
- '5'
- '8'
implements:
- snippet: action/document-properties.md
related_patterns:
- kpi-card
- time-series
- read-only-analysis
industries: []
---
# Pattern: Editable Document Property Driving a Visualization

## When to use

Apply this pattern when the BRS describes:

- A numeric assumption the user should be able to **edit at runtime** without re-running scripts (commodity price, exchange rate, target threshold, scaling factor, baseline value).
- The same value appearing in two or more UI surfaces — typically a KPI tile expression, an insight-card headline summary sentence, and an insight-card preview-thumbnail SVG.
- Phrases like "the engineer should be able to re-price / re-target / re-scale without …", "the value can be adjusted from the document properties", "operator-tuneable", "editable", "live".

Combine with [`kpi-card.md`](kpi-card.md) when the property drives a KPI tile headline value, or [`time-series.md`](time-series.md) when it drives a reference line on a chart, etc. The mechanism is the same across all such visualizations.

Skip when the value is a one-time agent default that the BRS does not expect the user to ever change — those stay as constants in the symbol catalog, not as document properties. Exposing every internal constant as an editable property bloats the *Edit → Document Properties* dialog with internal plumbing the user does not understand. (See `property-controls` for the taxonomy of in-analysis widgets — drop-down, list-box, slider, input-field — that can be embedded in a text area as an alternative to the *Edit → Document Properties* dialog when the property is one users edit frequently.)

The symptom that should make you reach for this pattern: re-editing the value in *Edit → Document Properties* recomputes the live visualization but leaves the insight card's headline summary sentence and preview-thumbnail SVG showing the old number — a silent desync the user catches before the agent does.

## TDD decisions forced by this pattern

| TDD section | What this pattern locks in |
|---|---|
| Section 1.4 (Assumptions) | Add a dedicated **editable document property** assumption row, separate from the underlying value assumption. The row must state: (1) the property name in **identifier-style** (`camelCase`, letters + digits only — Spotfire rejects underscores at registration), (2) the data type (`Real`, `LongInteger`, etc.), (3) the seed default value, (4) the user-facing contract ("the engineer owns the value; the agent only seeds it on first registration; subsequent runs leave the edited value intact"), (5) the user edit path (*Edit → Document Properties → Properties*), and (6) whether the property is **seeded** (registered once, user-owned thereafter) or **assigned** (re-set by the action script on every run because the agent resolved it for this run — a `PromptUser` answer, a computed default the card reports) — and why. A property nobody assigns is effectively first-run-only: a re-run with a different prompted answer changes the card and moves nothing in the document. |
| Section 5 (Recommendation phase) | The registration step must be **idempotent** via a `TryGetProperty` probe — the action script seeds the default only on first run and never overwrites the engineer's edited value. The visualization expression that references the property must use the canonical `DocumentProperty("name")` form. The action script must NOT receive the property's literal numeric value as a parameter and pass it through to the registration — that would make a second run overwrite the user's edit. **Name which action script owns the `ensureDocumentProperty(...)` call.** The registration is a document write and is legal ONLY in the recommendation phase; calling it from an insight agent throws `The node is in state 'Snapshot' that does not allow manipulation.` The TDD must therefore identify a specific `scripts[]` entry (usually the same action script the insight card invokes) that performs the registration — a bare "seed defaults when absent" instruction is under-specified and reads to an implementer as "call `ensureDocumentProperty` wherever you need the value", which mis-homes the write in the agent. |
| Section 5 (Insight phase) | Every insight-phase code path that consumes the value (headline summary sentence, preview-thumbnail SVG, LLM prompt context, scalar arguments passed to the action script) MUST read the live value via the registry-probe reader helper, falling back to the default constant only when the property has not yet been registered. Using the default constant directly in the insight phase produces a silent desync after the user re-edits — the live tile recomputes but the card prose / thumbnail stays stale. |
| Section 8 / 10 (Domain utilities / Symbol catalog) | The symbol catalog must list **three** related symbols, not one: (1) the default-value constant (`DEFAULT_<NAME>`), (2) the property-name constant in identifier-style (`<NAME>_DOCUMENT_PROPERTY = "<camelCaseName>"`), and (3) the reader helper (`read<Name>FromDocument(document): <T>`). Listing only the default constant hides the architectural decision and lets the implementation skill reach for the constant directly. |
| Manifest (`mod-manifest.json`) | The recommendation script that registers the property must expose the seed default as a typed scalar parameter (e.g. `oilPriceUsdPerBbl: Real`). The insight phase passes the live value (read via the helper) so the action script's idempotency check sees the same number on first registration. |

## API touch-points

- Property name constraint — identifier-style, no underscores; verbatim Spotfire error at `CreateCustomPrototype` time → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)
- Idempotent registration — register-then-assign dance with `TryGetProperty` probe, 3-arg `CreateCustomPrototype` overload, and formatter-boxed typed default assigned through the `Value` setter → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)
- Visualization expression that references the property — `DocumentProperty("name")` (preferred in TypeScript template literals — no `${...}` escaping) or bare `${name}` substitution; NEVER mash them as `${DocumentProperty("name")}` → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)
- Reading the live value in the insight phase — `readDocumentPropertyNumber(document, name, default)` registry-probe + value-bag-read helper with fallback to the seed default → [snippets/action.md § Document Properties](../spotfire-api/guides/action/document-properties.md)

## Key considerations

- **The default constant and the property name are two distinct symbols, and the property name MUST be identifier-style.** The BRS may name the value in snake_case (`oil_price_usd_per_bbl`) but Spotfire rejects underscores at `CreateCustomPrototype`. The TDD must transcribe the BRS name to identifier-style and record the mapping in §1.4 so the implementation skill does not regress to the snake_case form.
- **Re-editing must round-trip to every UI surface.** The recommendation-phase tile auto-recomputes because the expression string references the live property. The insight-phase prose and preview-thumbnail SVG do NOT auto-recompute — they are computed by TypeScript at insight time and need the reader helper to mirror the live value on the next agent invocation. List every UI surface that consumes the value in §5 so the implementation skill wires the helper into all of them.
- **The idempotent registration check is non-negotiable.** Without the `TryGetProperty` guard, a second run of the action script overwrites the user's edited value with the seed default. The pattern's contract is "the agent owns the schema, the user owns the value"; violating it loses user edits silently.
- **Fallback to the default constant is correct, not a workaround.** The reader helper must fall back to the default when the property is not yet registered. An insight that fires before the user has ever run the registering action script still needs to render the headline number — the seed default IS the right answer in that case.
- **Seeded vs assigned is a per-property decision, and the TDD must make it.** The idempotency contract above is for values the user owns. When the same mechanism carries a value the agent resolved for this run (for example a value the skill asked the user for, which the action script receives as a parameter and assigns), the action script must follow `ensureDocumentProperty` with `document.Properties.Set(name, value)`, or the second run's answer never reaches the calculated columns. Say which each property is in the Section 1.4 row.
- **Do NOT model the property value as a script parameter that carries the literal number through the recommendation invocation.** The whole point of the property is that the user owns the value and the agent reads it; passing the value as a literal argument makes the action script ignore subsequent edits when the registration is re-run.
- **Avoid exposing every internal constant as a document property.** The pattern applies only to values the BRS calls out as user-editable. Exposing all defaults as editable properties bloats the *Edit → Document Properties* dialog with internal plumbing the user does not understand.

## Related patterns

- [`kpi-card.md`](kpi-card.md) — the visualization that typically consumes the property value; combine when the property drives a KPI tile headline.
- [`read-only-analysis.md`](read-only-analysis.md) — sibling principle (single source of truth across insight and recommendation phases) but for data-flow aggregates rather than document-property scalars.
