/**
 * @spec-id utilities.notifications
 *
 * NotificationService helpers (`Spotfire.Dxp.Framework.ApplicationModel`), for telling
 * the user something in Spotfire's notification area.
 *
 * **Not for errors.** A script returns what the caller can fix as `{ error }` and
 * throws for bugs; both reach Spotfire's AI, which tells the user. Catching an error to
 * show it as a notification hides it from the AI, and in an action script keeps the
 * changes made before it (only an uncaught error undoes the transaction).
 *
 * Both helpers swallow the case where `NotificationService` is unavailable (returns
 * null) — they log to console instead, so a missing service never raises an error in
 * an action script.
 */

const { NotificationService } = Spotfire.Dxp.Framework.ApplicationModel;

/**
 * Extract a human-readable message from a thrown value.
 *
 * Handles JavaScript errors, .NET exceptions (whose `message` holds the .NET
 * message, e.g. "Could not find column 'T.X'."), and thrown non-errors.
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
 * Show an error notification to the user, for an error the script has handled and
 * the user should still hear about. Not a way to report a failure: return
 * `{ error }` or throw (see the top of this file).
 *
 * `title` is the source/header (typically the script name); `message` is the body.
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
