/**
 * @spec-id utilities.services
 *
 * Document/application service-resolution helpers. Centralises the small but
 * commonly forgotten incantations for pulling services out of the runtime
 * containers in action scripts (which receive `document` + `application`
 * directly rather than a `context`).
 */

/**
 * Resolve `ImportContext` from the document's service container.
 *
 * Action scripts (Live Preview + Recommendation phases) do not receive a
 * `context` parameter, so `context.ImportContext` is unavailable. Use this
 * helper whenever an action script needs to build a `DataFlowBuilder`, call
 * `DataSource.Connect()`, or invoke a data function — i.e. whenever code
 * reused from a read-only script expects an `ImportContext`.
 *
 * See `snippets/action.md` § "Obtaining ImportContext in Action Scripts".
 */
export function getImportContext(
    document: Spotfire.Dxp.Application.Document
): Spotfire.Dxp.Data.Import.ImportContext {
    const ctx = document.Context.GetService(Spotfire.Dxp.Data.Import.ImportContext);
    if (ctx == null) {
        throw new Error("ImportContext service is not available on this document.");
    }
    return ctx;
}
