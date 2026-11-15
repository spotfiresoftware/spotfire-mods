---
name: "action/document-properties/reading"
title: "Document properties: reading the live value in a read-only script"
version: "1.0.0"
---

## Rules

- A read-only script reads with `document.Properties.Get(name)`, falling back to the default when the property is not registered yet.
- It cannot register one: the snapshot throws `The node is in state 'Snapshot' that does not allow manipulation.`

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
