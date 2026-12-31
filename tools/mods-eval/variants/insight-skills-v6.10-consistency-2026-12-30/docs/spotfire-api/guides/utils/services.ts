/**
 * @spec-id utilities.services
 *
 * Service-resolution helpers. Centralises the small but commonly forgotten
 * incantations for getting services in scripts, which receive `document`
 * (and, in an action script, `application`) rather than a `context`.
 */

/**
 * Resolve `ImportContext` from the document's service container.
 *
 * Use this helper whenever a script needs to build a `DataFlowBuilder`, call
 * `DataSource.Connect()`, or invoke a data function.
 *
 * See `action/obtaining-importcontext-in-action-scripts.md`.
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

/**
 * A service from the document's `ImportContext`, such as `LibraryManager` or
 * `DataFunctionExecutorService`. Throws when it is missing: that is a problem
 * with the script's setup, not something the caller can fix.
 *
 *     const libraryManager = getService(document, Spotfire.Dxp.Framework.Library.LibraryManager);
 */
export function getService<T>(
    document: Spotfire.Dxp.Application.Document,
    type: TypeRefParam<T>
): JsType<T> {
    const service = getImportContext(document).GetService(type);
    if (service == null) {
        throw new Error(`The service ${String(type)} is not available on this document.`);
    }
    return service;
}
