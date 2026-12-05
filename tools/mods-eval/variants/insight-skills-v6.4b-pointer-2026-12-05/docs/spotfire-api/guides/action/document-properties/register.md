---
name: "action/document-properties/register"
title: "Document properties: naming and registering one"
version: "1.0.0"
---

## Rules

- Names are identifier-style: letters, digits, underscore; no spaces.
- Register once with the register-then-assign steps below (`DataProperty.CreateCustomPrototype`, `AddProperty`), only when absent, so a rerun keeps the user's value.
- Never declare document properties in `mod-manifest.json`: the mod fails to load.
- Registering is a document write: action scripts only.

### 1. Identifier-style name constraint

Custom document property names MUST be identifier-style: each name segment may contain only letters and digits, and must start with a letter. Underscores, dashes, spaces, dots are rejected at `DataProperty.CreateCustomPrototype` with the verbatim error:

> The name segments of a custom property name must be identifier-style names, starting with a letter and containing only letters and digits.
> Parameter name: propertyName

Use `camelCase` or `PascalCase` (e.g., `oilPriceUsdPerBbl`, NOT `oil_price_usd_per_bbl`). When the BRD names the value in snake_case, the TDD must transcribe it to an identifier-style name and record the mapping under Parts (document properties).

### 2. Registration — the register-then-assign idempotent dance

The 5-arg `CreateCustomPrototype(name, description, defaultValue, dataType, attributes)` overload is a trap: its `defaultValue: any` parameter triggers a ClearScript mis-marshal in which whole-valued JS numbers arrive as `System.Int32`, and `DataType.Real.IsValueOfType(value)` requires `System.Double`. Spotfire then rejects the registration with:

> Invalid default value for property.

The working pattern is a four-step **register-then-assign dance**: probe the registry, box the default through the type's formatter, create the prototype with the 3-arg overload, then assign the typed value through the `Value` setter. This is encapsulated in the `ensureDocumentProperty` helper in [`utils/documentProperties.ts`](../../utils/documentProperties.ts) — import it rather than re-deriving the four steps:

```typescript
import { ensureDocumentProperty } from "../../utils/documentProperties";

const { DataType } = Spotfire.Dxp.Data;

// Idempotent register-then-assign. Bails out on subsequent runs so the
// engineer's edited value is never overwritten by a later script invocation.
// Returns true on first registration, false on every subsequent call.
ensureDocumentProperty(document, "oilPriceUsdPerBbl", DataType.Real, 70);
```

The helper's four internal steps each work around one ClearScript gotcha and are documented in the source comments — read [`utils/documentProperties.ts`](../../utils/documentProperties.ts) before reaching for the raw API. The four gotchas, in summary:

1. **Probe** via `TryGetProperty(DataPropertyClass.Document, name, probe.out)` so a second run leaves the live value alone.
2. **Box** the JS value as the target .NET type via `dataType.Formatter.TryParse(String(value), typedValue.out)` — the OutParam wrapper holds the boxed `System.Object`. Never read `typedValue.value`; that auto-unwraps back to a JS number, defeating the boxing the next time the value crosses an `any`-typed boundary.
3. **Create** the prototype with the 3-arg overload `CreateCustomPrototype(name, dataType, DataProperty.DefaultAttributes)`. The 5-arg overload mis-marshals JS numbers as Int32 through its `defaultValue: any` parameter (see the trap above).
4. **Assign** through `prototype.Value = typedValue` passing the OutParam **wrapper itself**, NOT `.value`. ClearScript unwraps the wrapper to the underlying `System.Object` holding the typed value; reading `.value` defeats the boxing.

`DataProperty.DefaultAttributes` is the SDK-recommended flag combo and covers `IsEditable | IsPersistent | IsVisible | IsSearchable`. For non-`Real` types use the matching formatter — `DataType.LongInteger.Formatter`, `DataType.SingleReal.Formatter`, `DataType.Currency.Formatter`, etc. The helper accepts any `DataType` whose `Formatter` exposes `TryParse`.
