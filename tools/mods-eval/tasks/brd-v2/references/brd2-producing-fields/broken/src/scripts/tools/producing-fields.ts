import { producingFields } from "../../utils/producingFields";

/**
 * Read-only: each field's producing assets, their production over the last 12 months of the data and the average per
 * producing asset, ranked by that production, largest first. The producing status value is a parameter, so a register
 * that writes the status as a code works as well as one that spells it out.
 */
function producingFieldsFigures(args: ProducingFieldsParameters) {
    return producingFields(args);
}

RegisterEntryPoint(producingFieldsFigures);
