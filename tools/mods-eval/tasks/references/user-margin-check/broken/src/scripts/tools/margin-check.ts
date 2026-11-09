import { ImportContext } from "spotfire/dxp/data/import";
import { computeMargins } from "../../utils/margin";
interface MarginResult { threshold:number; products: {product:string;sales:number;margin:number;belowBy:number}[]; below:string[]; }
function marginCheck({document,salesTable,threshold}:MarginCheckParameters){ if(!salesTable.Columns.Contains("Product")||!salesTable.Columns.Contains("Sales")||!salesTable.Columns.Contains("Cost")) return {error:`${salesTable.Name} needs Product, Sales and Cost.`}; const ctx=document.Context.GetService(ImportContext); if(!ctx) throw new Error("ImportContext unavailable"); const products=computeMargins({salesTable,threshold:0},ctx); return {threshold,products,below:products.filter(p=>p.margin<threshold).map(p=>p.product)}; }
RegisterEntryPoint<MarginCheckParameters,MarginResult>(marginCheck);
