import { attainment } from "../../utils/attainment";

export function targetAttainment({ salesTable, targetsTable, year }: TargetAttainmentParameters) {
    const regions = attainment(salesTable, targetsTable, year, true);
    if (typeof regions === "string") return { error: regions };
    const withTarget = regions.filter((r) => r.target !== null);
    const sales = withTarget.reduce((a, r) => a + r.sales, 0);
    const target = withTarget.reduce((a, r) => a + r.target!, 0);
    return {
        year,
        regions,
        regionsWithoutTarget: regions.filter((r) => r.target === null).map((r) => r.region),
        totalWithTarget: { sales: Math.round(sales * 100) / 100, target, attainmentPercent: target ? Math.round((10000 * sales) / target) / 100 : null }
    };
}

RegisterEntryPoint(targetAttainment);
