import { fieldDecline } from "../../utils/fieldDecline";

/**
 * Read-only: each field's production in the last 12 months of the data and the 12 months before, and its decline in
 * percent, ranked steepest first. The month may be a date or a month number.
 */
function fieldDeclineFigures(args: FieldDeclineParameters) {
    return fieldDecline(args);
}

RegisterEntryPoint(fieldDeclineFigures);
