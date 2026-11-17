// This file is auto-generated and will be overwritten on build.
/// <reference types="@spotfire/mods-api/action-mods/api.d.ts" />

interface DescribeTableParameters {
    /** A snapshot of the loaded {@link Spotfire.Dxp.Application.Document}, which cannot be changed. */
    document: Spotfire.Dxp.Application.Document;

    /** The resources (specified in the 'files' field in the mod manifest) available to this mod. */
    resources: Spotfire.Dxp.Application.Mods.ActionModResource<
        "skills/calculated-columns/SKILL.md" | "skills/clinical-safety/SKILL.md"
    >;

    /** Utilities for invoking action mod scripts. */
    utils: Spotfire.Dxp.Application.Mods.ActionModScriptUtils<ActionModScriptDefinitions>;

    /** The data table to describe. */
    dataTable: DataTable;
}

interface AddCalculatedColumnParameters {
    /** The loaded {@link Spotfire.Dxp.Application.Document}. */
    document: Spotfire.Dxp.Application.Document;

    /** The current {@link Spotfire.Dxp.Application.AnalysisApplication}. */
    application: Spotfire.Dxp.Application.AnalysisApplication;

    /** The resources (specified in the 'files' field in the mod manifest) available to this mod. */
    resources: Spotfire.Dxp.Application.Mods.ActionModResource<
        "skills/calculated-columns/SKILL.md" | "skills/clinical-safety/SKILL.md"
    >;

    /** Utilities for invoking action mod scripts. */
    utils: Spotfire.Dxp.Application.Mods.ActionModScriptUtils<ActionModScriptDefinitions>;

    /** The data table to add the column to. */
    dataTable: DataTable;

    /** The name of the new column. */
    columnName: string;

    /** The Spotfire expression that calculates the column, with column names in brackets, e.g. [Sales] / [Quantity]. */
    expression: string;
}

interface ClinicalSafetyPageParameters {
    /** The loaded {@link Spotfire.Dxp.Application.Document}. */
    document: Spotfire.Dxp.Application.Document;

    /** The current {@link Spotfire.Dxp.Application.AnalysisApplication}. */
    application: Spotfire.Dxp.Application.AnalysisApplication;

    /** The resources (specified in the 'files' field in the mod manifest) available to this mod. */
    resources: Spotfire.Dxp.Application.Mods.ActionModResource<
        "skills/calculated-columns/SKILL.md" | "skills/clinical-safety/SKILL.md"
    >;

    /** Utilities for invoking action mod scripts. */
    utils: Spotfire.Dxp.Application.Mods.ActionModScriptUtils<ActionModScriptDefinitions>;

    /** The table containing one row per adverse event. */
    dataTable: DataTable;

    /** Name of the column containing the adverse event term. */
    termColumn: string;

    /** Name of the column containing severity or intensity. */
    severityColumn: string;
}

interface ActionModScriptDefinitions {
    "describe-table": {
        dataTable: Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Data.DataTable>;
    };
    "add-calculated-column": {
        dataTable: Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Data.DataTable>;
        columnName:
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentExpression<Spotfire.Dxp.Data.DataTable>
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentLiteral<string>;
        expression:
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentExpression<Spotfire.Dxp.Data.DataTable>
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentLiteral<string>;
    };
    "clinical-safety-page": {
        dataTable: Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Data.DataTable>;
        termColumn:
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentExpression<Spotfire.Dxp.Data.DataTable>
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentLiteral<string>;
        severityColumn:
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentExpression<Spotfire.Dxp.Data.DataTable>
            | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentLiteral<string>;
    };
}
