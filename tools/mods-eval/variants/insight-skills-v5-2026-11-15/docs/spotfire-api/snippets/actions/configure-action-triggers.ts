import { ActionTriggerAccessPointDisplay } from "spotfire/dxp/application/actions";
import { ActionModScriptArgumentLiteral } from "spotfire/dxp/application/mods";

export function configureActionTriggers({ visualization, utils }: ConfigureActionTriggersParameters) {
    // One script can back several triggers, each with its own access point and arguments. The
    // arguments are bound here, not when the user activates the trigger.
    const setReviewState = (value: string) =>
        utils.CreateScriptInvocation("set-document-property", {
            propertyName: new ActionModScriptArgumentLiteral("ReviewState"),
            type: new ActionModScriptArgumentLiteral("String"),
            value: new ActionModScriptArgumentLiteral(value)
        });

    const triggers = visualization.ActionTriggers;
    triggers.Add(ActionTriggerAccessPointDisplay.ContextMenuItem, setReviewState("Reviewed"));
    triggers.Add(ActionTriggerAccessPointDisplay.FloatingButton, setReviewState("Rejected"));
}

RegisterEntryPoint(configureActionTriggers);
