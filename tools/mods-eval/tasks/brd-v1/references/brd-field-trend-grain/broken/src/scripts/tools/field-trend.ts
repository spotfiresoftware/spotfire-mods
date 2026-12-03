import { fieldTrend } from "../../utils/fieldTrend";

/**
 * Read-only: a field's total production and its change from the first 12 months of the data to the last 12, from the
 * monthly production table and the asset register. The month may be a date or a month number.
 */
function fieldTrendFigures(args: FieldTrendParameters) {
    return fieldTrend(args);
}

RegisterEntryPoint(fieldTrendFigures);
