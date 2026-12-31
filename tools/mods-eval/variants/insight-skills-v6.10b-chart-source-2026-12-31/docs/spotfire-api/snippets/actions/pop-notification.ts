import { NotificationService } from "spotfire/dxp/framework/applicationmodel";

export function popNotification({ document, application, resources }: PopNotificationParameters) {
    const notificationService = application.GetService(NotificationService);
    notificationService?.AddInformationNotification(
        "Script info",
        "I have performed some action.",
        "You can now continue analyzing your data."
    );
}

RegisterEntryPoint(popNotification);
