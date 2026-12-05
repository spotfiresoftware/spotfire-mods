import { fieldMargin } from "../../utils/fieldMargin";

/**
 * Read-only: each field's revenue at the realised price (oil price less differential), operating cost and margin (revenue − operating cost, as a
 * percentage of revenue) over the last 12 months of the data, ranked by margin, best first.
 */
function fieldMarginFigures(args: FieldMarginParameters) {
    return fieldMargin(args);
}

RegisterEntryPoint(fieldMarginFigures);
