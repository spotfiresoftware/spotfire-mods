import { Axis, ExpressionColumn, Visualization, VisualizationData } from "spotfire/dxp/application/visuals";
import { Action } from "system";

export function modifyAllVisualizedExpressions({
    document,
    match,
    replaceWith
}: ModifyAllVisualizedExpressionsParameters) {
    // The function which performs the replacement.
    const replacer = (expr: string | null) => expr?.replaceAll(match, replaceWith) ?? "";

    // Strongly typed .NET actions which modify the document node.
    const modifyAxisExpression = new Action(Axis, (a: Axis) => (a.Expression = replacer(a.Expression)));
    const modifyExpressionColumn = new Action(
        ExpressionColumn,
        (a: ExpressionColumn) => (a.Expression = replacer(a.Expression))
    );
    const modifyVisualizationDataExpression = new Action(
        VisualizationData,
        (d: VisualizationData) => (d.WhereClauseExpression = replacer(d.WhereClauseExpression))
    );

    // Perform the change on all visualizations.
    document.ForEachNodeInSubTree(
        Visualization,
        new Action(Visualization, visualization => {
            visualization.ForEachNodeInSubTree(Axis, modifyAxisExpression);
            visualization.ForEachNodeInSubTree(ExpressionColumn, modifyExpressionColumn);
            visualization.ForEachNodeInSubTree(VisualizationData, modifyVisualizationDataExpression);
        })
    );
}

RegisterEntryPoint(modifyAllVisualizedExpressions);
