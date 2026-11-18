/**
 * @spec-id utilities.notifications
 *
 * NotificationService helpers. Centralise the `Spotfire.Dxp.Framework.ApplicationModel`
 * namespace (the wrong-namespace pitfall documented in `snippets/general.md` § Common
 * Pitfalls) and standardise the title-prefix convention so script-emitted notifications
 * share a consistent shape.
 *
 * Both helpers swallow the case where `NotificationService` is unavailable (returns
 * null) — they log to console instead, so a missing service never raises an error in
 * an action script.
 */

const { NotificationService } = Spotfire.Dxp.Framework.ApplicationModel;

/**
 * Extract a human-readable message from a thrown value.
 *
 * Host (.NET) exceptions reach script code as objects that satisfy
 * `instanceof Error` but expose the CLR `Message` property (capital M)
 * instead of the JS `message` one, so a bare `error.message` read yields
 * `undefined` and the diagnostic is lost — an agent that then interpolates
 * `${message}` into a text-bundle entry reports `⟦message⟧` as its summary
 * body (the loader's missing-param marker), and the real exception text
 * never reaches the user or the Spotfire diagnostics log.
 *
 * Always use this instead of `error instanceof Error ? error.message : String(error)`.
 * Lint rule `W027` flags the bare-ternary shape and points here.
 */
export function describeError(error: unknown): string {
    if (error == null) return "Unknown error";
    if (typeof error === "string") return error || "Unknown error";
    const candidate = error as { message?: unknown; Message?: unknown };
    if (typeof candidate.message === "string" && candidate.message) return candidate.message;
    if (typeof candidate.Message === "string" && candidate.Message) return candidate.Message;
    return String(error) || "Unknown error";
}

/**
 * Stack trace for a thrown value, or `""` when none is available.
 *
 * Action scripts have no console channel — their `console.log` output is
 * silently discarded in every Spotfire deployment. Only insight-agent
 * output is captured, under logger
 * `Spotfire.Dxp.Application.Mods.ActionModInsightAgent` (with each line
 * prefixed by the agent's display name). Passing this as the `details`
 * argument of `notifyError` is the ONLY way to get a stack out of an
 * action script — if the field is left empty, the stack is lost.
 *
 * Reads the JS `.stack`; a script error that reaches the script is a JS
 * `Error`, and the API declares no CLR `StackTrace` member.
 * Lint rule `W028` flags a `notifyError(...)` inside a catch block that
 * omits the details argument or passes an empty literal there.
 *
 * A production `mods-sdk build` minifies to a single line with mangled
 * identifiers, so `error.stack` yields `at le (build/<script>.js:1:2345)`.
 * That still identifies the script; a readable stack needs
 * `mods-sdk build --debug` — see `init-project` step 3 for the build modes.
 */
export function describeErrorDetail(error: unknown): string {
    if (error == null || typeof error !== "object") return "";
    const candidate = error as { stack?: unknown };
    if (typeof candidate.stack === "string" && candidate.stack) return candidate.stack;
    return "";
}

/**
 * Show an informational notification to the user.
 *
 * `title` is what the user sees as the source/header; `message` is the body. The
 * optional `details` string is shown when the user expands the notification.
 */
export function notifyInfo(
    document: Spotfire.Dxp.Application.Document,
    title: string,
    message: string,
    details: string = ""
): void {
    const svc = document.Context.GetService(NotificationService);
    if (svc == null) {
        console.log(`[notifyInfo] NotificationService unavailable — ${title}: ${message}`);
        return;
    }
    svc.AddInformationNotification(title, message, details);
}

/**
 * Show an error notification to the user.
 *
 * `title` is the source/header (typically the script name); `message` is the body.
 * Pass `describeError(error)` as `message` and `describeErrorDetail(error)` as
 * `details`. A notification never replaces returning `{ error }` (or rethrowing): on its own it makes a failed script look successful to `run_verification` and to Spotfire's AI. For a user watching the analysis, it is the only channel
 * that exists — `console.log` from an action script is discarded by every
 * Spotfire deployment (installed client, Server, WebPlayer, container), so a
 * stack omitted here is lost. See `snippets/general/diagnostic-logging.md`
 * § "Where console.log goes" for the agent-vs-action-script log-capture split
 * (and the environment-invariant logger name to filter on), and lint rule
 * `W028` for the catch-block enforcement.
 */
export function notifyError(
    document: Spotfire.Dxp.Application.Document,
    title: string,
    message: string,
    details: string = ""
): void {
    const svc = document.Context.GetService(NotificationService);
    if (svc == null) {
        console.log(`[notifyError] NotificationService unavailable — ${title}: ${message}${details ? " | " + details : ""}`);
        return;
    }
    svc.AddErrorNotification(title, message, details);
}
