---
name: "action/document-properties/registry-and-values"
title: "Document properties: the schema registry and the live values"
version: "1.0.0"
---

## Rules

- `document.Data.Properties` is the registry (which properties exist, their type); `document.Properties.Get(name)` / `.Set(name, value)` are the live values.
- Registering is not assigning: set the value after registering, and only when the property is new.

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

The failure is invisible to every automated gate because it only appears on the **second** run: the smoke step that catches it is *run the agent, change every prompted answer, run it again, confirm the document moved*.
