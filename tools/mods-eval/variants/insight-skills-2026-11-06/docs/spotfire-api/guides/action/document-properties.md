---
name: "action/document-properties"
title: "Document Properties"
version: "1.0.0"
---

## Document Properties

> **Phase:** `ensureDocumentProperty` is a document write — action scripts only. Insight agents read with `readDocumentProperty*`, which seeds the default when the property is not yet registered. Registering from an agent throws `The node is in state 'Snapshot' that does not allow manipulation.`

> **Design-level pattern:** see [`brs-to-tdd/patterns/editable-document-property.md`](../../../design-patterns/editable-document-property.md) for when to apply this pattern in a TDD and which TDD sections it forces (Section 1.4 records the editable-property contract, Section 5 lists the idempotent registration in the recommendation phase + the registry-probe read in the insight phase, Section 7 / 9 list the default constant + property-name constant + reader helper as three related symbols).

A custom document property is the right shape for any numeric assumption the user should be able to **edit at runtime** without re-running scripts (commodity price, exchange rate, target threshold, scaling factor). Once registered, the value flows into visualization expressions via `DocumentProperty("name")` and is recomputed live on every edit; the insight phase reads the same live value through a registry-probe helper so headline summary sentences and preview-thumbnail SVGs mirror the recomputed tile.

> **NEVER declare document properties in `mod-manifest.json` — register them at runtime via `ensureDocumentProperty()`.** The Action Mods manifest schema sets `additionalProperties: false` at the top level. Adding a top-level `"properties"` array (or any other field outside the allowed set) causes the runtime loader to reject the mod with the verbatim error:
>
> > Could not read mod (2) — Top level property 'properties' is not supported.
>
> The only valid top-level keys in `mod-manifest.json` are: `version`, `apiVersion`, `type`, `name`, `id`, `description`, `icon`, `capabilities`, `files`, `classification`, `scripts`, `agents`. Document properties (preset labels, filter state, numeric assumptions, target thresholds) belong **in the action script's recommendation phase** as `ensureDocumentProperty(document, name, dataType, defaultValue)` calls — the four-step register-then-assign dance below is what makes that work without hitting the ClearScript boxing trap. The same rule applies to anything that looks manifest-shaped: `parameters` at top level, `presets`, `tables`, `dataFunctions`, `bookmarks`, etc. — none of these are valid manifest fields. The `manifest-schema` probe in `implement-insight-agent/scripts/probe_project.py` catches this on the orchestrator side; on the snippet side, this section is the canonical "where do document properties live?" answer.

Four sub-topics in order: the **name constraint** Spotfire enforces at registration, the **register-then-assign dance** that is the only working way to set a typed default value, the **schema registry vs live value bag** distinction (two `Properties` collections hang off the document), the **two equivalent expression-reference forms** that are NOT composable, and the **insight-phase reader** that mirrors live edits.

### 1. Identifier-style name constraint

Custom document property names MUST be identifier-style: each name segment may contain only letters and digits, and must start with a letter. Underscores, dashes, spaces, dots are rejected at `DataProperty.CreateCustomPrototype` with the verbatim error:

> The name segments of a custom property name must be identifier-style names, starting with a letter and containing only letters and digits.
> Parameter name: propertyName

Use `camelCase` or `PascalCase` (e.g., `oilPriceUsdPerBbl`, NOT `oil_price_usd_per_bbl`). When the BRS prose names the value in snake_case, the TDD must transcribe it to an identifier-style name and record the mapping in §1.4.

### 2. Registration — the register-then-assign idempotent dance

The 5-arg `CreateCustomPrototype(name, description, defaultValue, dataType, attributes)` overload is a trap: its `defaultValue: any` parameter triggers a ClearScript mis-marshal in which whole-valued JS numbers arrive as `System.Int32`, and `DataType.Real.IsValueOfType(value)` requires `System.Double`. Spotfire then rejects the registration with:

> Invalid default value for property.

The working pattern is a four-step **register-then-assign dance**: probe the registry, box the default through the type's formatter, create the prototype with the 3-arg overload, then assign the typed value through the `Value` setter. This is encapsulated in the `ensureDocumentProperty` helper in [`utils/documentProperties.ts`](../utils/documentProperties.ts) — import it rather than re-deriving the four steps:

```typescript
import { ensureDocumentProperty } from "../../utils/documentProperties";

const { DataType } = Spotfire.Dxp.Data;

// Idempotent register-then-assign. Bails out on subsequent runs so the
// engineer's edited value is never overwritten by a later script invocation.
// Returns true on first registration, false on every subsequent call.
ensureDocumentProperty(document, "oilPriceUsdPerBbl", DataType.Real, 70);
```

The helper's four internal steps each work around one ClearScript gotcha and are documented in the source comments — read [`utils/documentProperties.ts`](../utils/documentProperties.ts) before reaching for the raw API. The four gotchas, in summary:

1. **Probe** via `TryGetProperty(DataPropertyClass.Document, name, probe.out)` so a second run leaves the live value alone.
2. **Box** the JS value as the target .NET type via `dataType.Formatter.TryParse(String(value), typedValue.out)` — the OutParam wrapper holds the boxed `System.Object`. Never read `typedValue.value`; that auto-unwraps back to a JS number, defeating the boxing the next time the value crosses an `any`-typed boundary.
3. **Create** the prototype with the 3-arg overload `CreateCustomPrototype(name, dataType, DataProperty.DefaultAttributes)`. The 5-arg overload mis-marshals JS numbers as Int32 through its `defaultValue: any` parameter (see the trap above).
4. **Assign** through `prototype.Value = typedValue` passing the OutParam **wrapper itself**, NOT `.value`. ClearScript unwraps the wrapper to the underlying `System.Object` holding the typed value; reading `.value` defeats the boxing.

`DataProperty.DefaultAttributes` is the SDK-recommended flag combo and covers `IsEditable | IsPersistent | IsVisible | IsSearchable`. For non-`Real` types use the matching formatter — `DataType.LongInteger.Formatter`, `DataType.SingleReal.Formatter`, `DataType.Currency.Formatter`, etc. The helper accepts any `DataType` whose `Formatter` exposes `TryParse`.

### 3. Schema registry vs live value bag

Two distinct `Properties` collections hang off the document. The names overlap and are easy to confuse:

| Path | Class | Purpose | Methods |
|---|---|---|---|
| `document.Data.Properties` | `DataPropertyRegistry` | Prototype schema | `AddProperty(class, p)`, `TryGetProperty(class, name, out)`, `ContainsProperty(class, name)` |
| `document.Properties` | `DocumentProperties` | Live value bag | `Get(name)`, `Set(name, value)` |

Register through the registry; read/write the live value through the value bag. `DocumentProperty(name)` expressions in visualizations read from the value bag. During initial registration, `DataProperty.Value =` is the canonical write path (it routes through the registry to seed the default); subsequent live edits — from the user via *Edit → Document Properties* or from code — flow through `document.Properties.Set(name, value)`.

#### Registering is not assigning — the fork at the call site

`ensureDocumentProperty` seeds a default once and then leaves the live value alone. That is right for a value the user owns between runs and **wrong for a value the agent just resolved for this run**: the second run prompts, the analyst answers differently, the agent's card reports the new number — and every chart, tile and classification stays where the first run left it, because the calculated columns read `DocumentProperty(...)` and nothing re-assigned it. The decision is made where the property is registered:

| The value is… | Do |
|---|---|
| owned by the user between runs (a threshold they tune in *Edit → Document Properties*) | `ensureDocumentProperty` only |
| this run's answer (prompted for via `PromptUser`, or chosen by the agent and reported on the card) | `ensureDocumentProperty` **then** `document.Properties.Set(name, value)` |
| a decision being recorded (a disposition, a status) | `document.Properties.Set` inside the accepted action, gated by the runbook's confirmation |

```typescript
// Register the steering properties, then assign the ones the agent prompted
// for. Registration seeds a default once; assignment is what makes THIS run's
// answers take effect. The threshold is seeded only — the analyst owns it.
ensureDocumentProperty(document, MODE_PROPERTY, DataType.String, screenMode);
document.Properties.Set(MODE_PROPERTY, screenMode);
ensureDocumentProperty(document, RATE_PROPERTY, DataType.Real, discountRate);
document.Properties.Set(RATE_PROPERTY, discountRate);
ensureDocumentProperty(document, THRESHOLD_PROPERTY, DataType.Real, threshold);   // seed only
```

Lint `W038` fires once on an action script that registers three or more properties and never calls `Properties.Set` — confirm none of them carries a per-run answer, then opt out with `// lint:seed-only-properties`. The failure is invisible to every automated gate because it only appears on the **second** run: the smoke step that catches it is *run the agent, change every prompted answer, run it again, confirm the document moved*.

### 4. Expression-reference forms — `DocumentProperty(...)` vs `${name}`

Spotfire has two equivalent ways to reference a document property's value inside a column expression (`YAxis.Expression`, `XAxis.Expression`, calculated columns, `CustomExpression`). They are NOT composable.

- **`DocumentProperty("name")`** — expression function. Use directly inside any expression:

  ```
  Sum([daily_gap_bopd]) * DocumentProperty("oilPriceUsdPerBbl") as [Daily Revenue at Risk]
  ```

- **`${name}`** — expression-string substitution (just the bare property name, NOT wrapped in `DocumentProperty(...)`). Resolved at parse time. Equivalent to the function form, just terser:

  ```
  Sum([daily_gap_bopd]) * ${oilPriceUsdPerBbl} as [Daily Revenue at Risk]
  ```

The function form is preferred when authoring the expression inside a TypeScript template literal, because `${...}` collides with JS interpolation and would have to be escaped as `\${...}`. Pick one form per call site; never combine them. The malformed mash-up `${DocumentProperty("name")}` produces a parse error at chart-render time:

> DocumentProperty("name") is undefined in ${DocumentProperty("name")}

### 5. Reading the live value in the insight phase

Once a value is exposed as a live document property, every **insight-phase** code path that previously used a default constant (headline summary sentence, preview-thumbnail SVG, LLM prompt context, scalar arguments passed to the action script) must switch to a registry-probe reader. Without it, re-editing the live property recomputes the visualization expression but leaves the insight card's headline saying the old number — a silent desync that the user catches before the agent does.

The symmetric `readDocumentPropertyNumber` helper in [`utils/documentProperties.ts`](../utils/documentProperties.ts) encapsulates the registry-probe + value-bag-read + fallback-to-default chain. Import it rather than re-deriving the chain:

```typescript
import { readDocumentPropertyNumber } from "../../utils/documentProperties";

import { DEFAULT_OIL_PRICE_USD_PER_BBL, OIL_PRICE_DOCUMENT_PROPERTY } from "../../utils/wellOutlier";

// Mirror the live KPI tile expression so re-editing the document property
// flows through to the headline summary and preview SVG. Falls back to the
// seed default when the property has not yet been registered — correct,
// not a workaround: an insight that fires before any action script has
// registered the property still needs to render its headline number.
const oilPriceUsdPerBbl = readDocumentPropertyNumber(
    document, OIL_PRICE_DOCUMENT_PROPERTY, DEFAULT_OIL_PRICE_USD_PER_BBL,
);
```

The fallback path matters precisely because the insight phase may fire before any action script has registered the property; the seed default IS the right answer in that case. Without this reader, re-editing the live property leaves the insight card's headline summary saying the old number while the KPI tile recomputes — a silent desync the user catches before the agent does.

**Pitfalls:**

- **DO NOT use the 5-arg `CreateCustomPrototype(name, desc, defaultValue, type, attrs)` overload.** Its `defaultValue: any` parameter mis-marshals whole-valued JS numbers as `System.Int32`, and Spotfire's validator rejects them with "Invalid default value for property." Use the 3-arg overload and assign via the typed `Value` setter.
- **DO NOT read `.value` on the OutParam holding the boxed default.** ClearScript auto-unwraps `OutParam<System.Object>.value` back to a JS number when the `System.Object` is a primitive box, defeating the boxing the next time the value crosses the `any`-typed setter. Pass the OutParam **wrapper itself** to `prototype.Value = typedValue`.
- **DO NOT use `DataType.X.TryConvertFromNumeric(value, out)` as a workaround.** Same root cause as above — the conversion succeeds and `out.value` holds a typed `System.Double`, but the moment you read `.value` ClearScript unwraps it back to a JS number, which re-marshals as Int32 on the next `any`-typed boundary.
- **DO NOT compose `${name}` with `DocumentProperty(...)`.** `${DocumentProperty("name")}` parses as a substitution whose bare-name token is `DocumentProperty("name")`, which is not a property name, and Spotfire raises "DocumentProperty(\"name\") is undefined in ${DocumentProperty(\"name\")}" at chart-render time.
- **DO NOT use snake_case (or any character outside `[A-Za-z0-9]` after the first letter) for the property name.** `CreateCustomPrototype` rejects it at registration with "The name segments of a custom property name must be identifier-style names, starting with a letter and containing only letters and digits."
- **DO NOT skip the `TryGetProperty` probe.** Without it, the second run of the action script overwrites the user's edited value with the seed default — the agent owns the schema, the user owns the value; violating that loses user edits silently.
- **DO NOT stop at registration for a prompted value.** The probe that protects the user's edits also pins a `PromptUser` answer to whatever the first run registered. Follow `ensureDocumentProperty` with `document.Properties.Set(name, value)` for every value the agent resolved for this run — see the fork table in § 3.
