/**
 * @spec-id utilities.documentProperties
 *
 * Document property helpers. Centralises the four ClearScript gotchas the
 * Spotfire `DataProperty` registration API hides — the idempotent
 * `TryGetProperty` probe, the typed-default boxing through the
 * `DataType.Formatter.TryParse(String(value), out)` dance, the 3-arg
 * `CreateCustomPrototype` overload selection (the 5-arg overload mis-marshals
 * whole-valued JS numbers as `System.Int32` through its `any`-typed
 * `defaultValue` parameter and Spotfire rejects with "Invalid default value
 * for property"), and the pass-the-wrapper-not-`.value` rule on the typed
 * `Value` setter (reading `.value` auto-unwraps `System.Object` back to a JS
 * number, defeating the boxing).
 *
 * Plus the symmetric reader that probes the registry and reads the live
 * value from `document.Properties`, falling back to a caller-supplied
 * default when the property has not yet been registered (i.e. the user has
 * not run the action script that registers it yet).
 *
 * PHASE RULE: `ensureDocumentProperty` WRITES to the document and is legal
 * ONLY in the Live Preview / Recommendation phases (action scripts). The
 * Insight phase holds a read-only snapshot; calling it from an insight
 * agent throws `The node is in state 'Snapshot' that does not allow
 * manipulation.` Insight agents must use the `readDocumentProperty*`
 * readers below, which already fall back to the seed default when the
 * property is unregistered — so an agent that has never had its action
 * script accepted still gets the right value.
 *
 * See `snippets/action.md` § "Document Properties".
 */

const { DataProperty, DataPropertyClass } = Spotfire.Dxp.Data;

/**
 * Register a custom document property with a typed default value.
 *
 * ACTION SCRIPTS ONLY — this is a document write. See the PHASE RULE in the
 * module docstring; calling it from an insight agent throws
 * `The node is in state 'Snapshot' that does not allow manipulation.`
 *
 * Idempotent — leaves the engineer's edited value intact on subsequent
 * runs via a `TryGetProperty` probe. Works for any `DataType.*` whose
 * `Formatter` exposes `TryParse` (Real, SingleReal, LongInteger, Integer,
 * Currency, Date, DateTime, etc.).
 *
 * The caller passes a JS number or string; the helper stringifies and
 * parses through the target type's locale-invariant formatter, then
 * assigns through `DataProperty.Value` — passing the `OutParam` wrapper
 * itself, NOT its `.value`, so ClearScript unwraps to the underlying
 * `System.Object` rather than auto-unwrapping to a JS number that would
 * re-marshal as `Int32` on the next `any`-typed boundary.
 *
 * Returns true when a new property was registered, false when an existing
 * property was reused (the live value is left untouched in that case).
 *
 * **Registering is not assigning.** This helper seeds a default the first
 * time and then leaves the live value alone — which is what you want for a
 * value the user owns between runs (a threshold they tune). For a value the
 * agent resolved *for this run* (a `PromptUser` answer, a computed default
 * the card reports), follow it with `document.Properties.Set(name, value)`.
 * Without that, every re-run recomputes against the first run's value: the
 * prompt is accepted, the agent's card shows the new number, and nothing in
 * the document moves, because the calculated columns read
 * `DocumentProperty(...)`. Lint W038 prompts for this when an action script
 * registers several properties and never assigns any.
 *
 *     ensureDocumentProperty(document, RATE_PROPERTY, DataType.Real, discountRate);
 *     document.Properties.Set(RATE_PROPERTY, discountRate);   // this run's prompted answer
 */
export function ensureDocumentProperty(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    dataType: Spotfire.Dxp.Data.DataType,
    defaultValue: number | string
): boolean {
    const properties = document.Data.Properties;
    // 1. Probe — if already registered, leave the live value alone.
    const probe = OutParam.create(DataProperty);
    if (properties.TryGetProperty(DataPropertyClass.Document, name, probe.out)) {
        return false;
    }
    // 2. Box the JS value as the target .NET type via the formatter.
    //    Stringify first; the formatter parses from its locale-invariant
    //    text form. NEVER read typedValue.value below — that auto-unwraps
    //    back to a JS number and defeats the boxing.
    const typedValue = OutParam.create(System.Object);
    if (!dataType.Formatter.TryParse(String(defaultValue), typedValue.out)) {
        throw new Error(
            `ensureDocumentProperty: could not parse '${defaultValue}' as ${dataType.Name}`
        );
    }
    // 3. Create the prototype with the 3-arg overload. The 5-arg
    //    `(name, description, defaultValue, dataType, attributes)` overload
    //    mis-marshals whole-valued JS numbers as System.Int32 through its
    //    `any`-typed `defaultValue` parameter and Spotfire rejects with
    //    "Invalid default value for property."
    const created = OutParam.create(DataProperty);
    created.value = DataProperty.CreateCustomPrototype(
        name, dataType, DataProperty.DefaultAttributes
    );
    properties.AddProperty(DataPropertyClass.Document, created);
    // 4. Assign through the typed Value setter — pass the OutParam WRAPPER
    //    (NOT .value) so ClearScript unwraps to the underlying System.Object
    //    holding the typed value (e.g. System.Double for DataType.Real).
    created.Value = typedValue;
    return true;
}

/**
 * Read the current numeric value of a document property from `document`,
 * falling back to `defaultValue` when the property has not yet been
 * registered (i.e. the user has not run the action script that registers
 * it yet).
 *
 * The fallback is correct, not a workaround — an insight that fires
 * before any action script has registered the property still needs to
 * render its headline number, and the seed default IS the right answer in
 * that case.
 *
 * Two `Properties` collections hang off the document and the names
 * overlap: `document.Data.Properties` is the schema registry (probed
 * here via `TryGetProperty`); `document.Properties` is the live value
 * bag (read here via `Get`). Visualization expressions that reference
 * the property via `DocumentProperty("name")` read from the value bag too.
 */
export function readDocumentPropertyNumber(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    defaultValue: number
): number {
    const probe = OutParam.create(DataProperty);
    if (!document.Data.Properties.TryGetProperty(
        DataPropertyClass.Document, name, probe.out
    )) {
        return defaultValue;
    }
    const raw = document.Properties.Get(name);
    const value = Number(raw);
    return Number.isFinite(value) ? value : defaultValue;
}

/**
 * Read the current string value of a document property from `document`,
 * falling back to `defaultValue` when the property has not yet been
 * registered or has been set to null. Symmetric to
 * `readDocumentPropertyNumber` — use for `DataType.String` properties.
 *
 * See the docstring on `readDocumentPropertyNumber` for the
 * registry-vs-value-bag distinction; the same probe + fallback chain
 * applies here.
 */
export function readDocumentPropertyString(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    defaultValue: string
): string {
    const probe = OutParam.create(DataProperty);
    if (!document.Data.Properties.TryGetProperty(
        DataPropertyClass.Document, name, probe.out
    )) {
        return defaultValue;
    }
    const raw = document.Properties.Get(name);
    return raw == null ? defaultValue : String(raw);
}

/**
 * Read the current boolean value of a document property from `document`,
 * falling back to `defaultValue` when the property has not yet been
 * registered or holds a non-boolean value. Symmetric to
 * `readDocumentPropertyNumber` — use for `DataType.Boolean` properties.
 *
 * The `typeof raw === "boolean"` guard avoids the JS truthiness trap
 * where any non-empty string (e.g. "false" stored as text) would coerce
 * to `true` under `Boolean(raw)`; for a correctly registered
 * `DataType.Boolean` property `raw` is always a `System.Boolean` that
 * ClearScript surfaces as a JS boolean, so the guard is satisfied on the
 * happy path.
 */
export function readDocumentPropertyBoolean(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    defaultValue: boolean
): boolean {
    const probe = OutParam.create(DataProperty);
    if (!document.Data.Properties.TryGetProperty(
        DataPropertyClass.Document, name, probe.out
    )) {
        return defaultValue;
    }
    const raw = document.Properties.Get(name);
    return typeof raw === "boolean" ? raw : defaultValue;
}

/**
 * Read the current date value of a document property from `document` as
 * a JS `Date`, falling back to `defaultValue` when the property has not
 * yet been registered or holds an unparseable value. Use for
 * `DataType.Date`, `DataType.DateTime`, and `DataType.Time` properties.
 *
 * `document.Properties.Get` returns the raw value as a
 * `System.DateTime` for these types, which ClearScript exposes with a
 * `.toString()` whose output is ISO-parseable by `Date`. The
 * `Number.isNaN(date.getTime())` guard rejects unparseable input (e.g.
 * a property registered as `DataType.Date` but later written a
 * non-temporal value through some other path).
 */
export function readDocumentPropertyDate(
    document: Spotfire.Dxp.Application.Document,
    name: string,
    defaultValue: Date
): Date {
    const probe = OutParam.create(DataProperty);
    if (!document.Data.Properties.TryGetProperty(
        DataPropertyClass.Document, name, probe.out
    )) {
        return defaultValue;
    }
    const raw = document.Properties.Get(name);
    if (raw == null) {
        return defaultValue;
    }
    const date = new Date(String(raw));
    return Number.isNaN(date.getTime()) ? defaultValue : date;
}
