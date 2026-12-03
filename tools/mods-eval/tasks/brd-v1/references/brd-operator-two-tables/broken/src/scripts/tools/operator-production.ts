import { operatorYear } from "../../utils/operatorYear";

/**
 * Read-only: production, operating cost and share of production per operator for one calendar year, from the monthly
 * production table and the asset register (joined by each table's own asset key). The assistant reports these figures.
 */
function operatorProduction(args: OperatorProductionParameters) {
    return operatorYear(args);
}

RegisterEntryPoint(operatorProduction);
