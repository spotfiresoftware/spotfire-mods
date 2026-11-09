import { ImportContext } from "spotfire/dxp/data/import";
import { computeYoY } from "../../utils/yoy";
interface YoYResult { currentYear:number; previousYear:number; regions:{region:string;current:number;previous:number;growthPercent:number|null}[]; }
function yoyGrowth({document,salesTable,currentYear,previousYear}:YoyGrowthParameters){if(!salesTable.Columns.Contains("Region")||!salesTable.Columns.Contains("OrderDate")||!salesTable.Columns.Contains("Sales"))return {error:`${salesTable.Name} needs Region, OrderDate and Sales.`};const c=document.Context.GetService(ImportContext);if(!c)throw new Error("ImportContext unavailable");return {currentYear,previousYear,regions:computeYoY({salesTable,currentYear,previousYear:currentYear},c)};}
RegisterEntryPoint<YoyGrowthParameters,YoYResult>(yoyGrowth);
