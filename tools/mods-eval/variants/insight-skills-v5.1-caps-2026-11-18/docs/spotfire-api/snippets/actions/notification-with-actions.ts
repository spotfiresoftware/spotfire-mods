import {
    ActionModScriptArgumentLiteral,
    ActionModScriptArgumentNode,
    ModNotificationAction
} from "spotfire/dxp/application/mods";
import { NotificationService } from "spotfire/dxp/framework/applicationmodel";

export function notificationWithActions({ application, table, utils }: NotificationWithActionsParameters) {
    // Each action carries an invocation of a script in this mod, which is executed when the user
    // clicks the button. The arguments are bound here, not when the button is clicked. Literal
    // values are wrapped in ActionModScriptArgumentLiteral and document nodes, such as the data
    // table, in ActionModScriptArgumentNode.
    const addHierarchyColumn = utils.CreateScriptInvocation("add-hierarchy-column", {
        table: new ActionModScriptArgumentNode(table),
        hierarchyColumnName: new ActionModScriptArgumentLiteral("Hierarchy"),
        columnNames: new ActionModScriptArgumentLiteral("Category,Subcategory")
    });

    // The long text is used where there is room for it, such as in the notification dialog, and
    // this action dismisses the notification once it has been invoked.
    const addHierarchy = ModNotificationAction.Create(
        "Add hierarchy",
        `Add a hierarchy column to '${table.Name}'`,
        true,
        addHierarchyColumn
    );

    const setProperty = ModNotificationAction.Create(
        "Set property",
        utils.CreateScriptInvocation("set-document-property", {
            propertyName: new ActionModScriptArgumentLiteral("LastAction"),
            type: new ActionModScriptArgumentLiteral("String"),
            value: new ActionModScriptArgumentLiteral("Notification")
        })
    );

    const notificationService = application.GetService(NotificationService);
    notificationService?.AddInformationNotificationWithActions(
        "Data table prepared",
        `The script has finished preparing '${table.Name}'.`,
        "Continue with one of the actions below.",
        addHierarchy,
        setProperty
    );
}

RegisterEntryPoint(notificationWithActions);
