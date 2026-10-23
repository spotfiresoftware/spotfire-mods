import * as chokidar from "chokidar";
import esbuild from "esbuild";
import { existsSync } from "fs";
import { readFile, writeFile } from "fs/promises";
import path from "path";
import {
    JsonSchema,
    Manifest,
    ManifestParameter,
    ModType,
    ParameterType,
    QuietOtions,
    Result,
    debounce,
    features,
    formatIfPossible,
    formatVersion,
    getDirname,
    isParameterType,
    mkStdout,
    readApiVersion,
    readManifest,
    toTypeName,
    typeFeature,
} from "./utils.js";

/**
 * Bare module specifiers provided by the Spotfire runtime. Everything declared
 * by the action mods API lives under these namespaces (e.g.
 * "spotfire/dxp/application", "system/collections/generic").
 */
export const RUNTIME_EXTERNALS = [
    "spotfire",
    "spotfire/*",
    "system",
    "system/*",
];

function isValidEntryPoint(entryPoint: string) {
    const entryPointRegex = /^[$A-Z_][0-9A-Z_$]*$/i;
    return entryPointRegex.test(entryPoint);
}

/**
 * Options used when generating the environment file.
 */
interface CreateEnvOptions {
    /**
     * The path to the mod manifest.
     */
    manifestPath: string;

    /**
     * The output path where the environment file should be written.
     */
    envPath: string;
}

function toCsType(type: ParameterType) {
    switch (type) {
        case "Boolean":
            return "boolean";
        case "String":
            return "string";
        case "Date":
            return "System.DateTime";
        case "DataViewDefinition":
            return "ActionDataViewDefinition";
        default:
            return type;
    }
}

function toArgumentLiteralType(type: ParameterType): string {
    switch (type) {
        case "Boolean":
            return "boolean";
        case "String":
            return "string";
        case "Currency":
        case "Integer":
        case "Real":
        case "SingleReal":
            return "number";
        case "LongInteger":
            return "BigInt";
        case "Date":
        case "DateTime":
        case "Time":
            return "System.DateTime";
        case "TimeSpan":
            return "System.TimeSpan";
        default:
            return type;
    }
}

function toArgumentType(param: ManifestParameter): string {
    if (!param.type) {
        return "unknown";
    }

    // For an optional parameter, "no value" is expressed by wrapping null in the argument, e.g.
    // `new ActionModScriptArgumentNode(null)`. Every argument type is generic, and null construction
    // has type `...<null>`, so the null is added inside the generic (`...Node<DataColumn | null>`,
    // `...DataView<DataTable | null>`, ...). This keeps a null argument assignable to an optional slot
    // only: a required slot stays `...<X>` and rejects it. DataView/Expression are parameterized by
    // their data table (null data table = "no value").
    const orNull = param.optional ? " | null" : "";
    const dataView = `Spotfire.Dxp.Application.Mods.ActionModScriptArgumentDataView<Spotfire.Dxp.Data.DataTable${orNull}>`;
    const expression = `Spotfire.Dxp.Application.Mods.ActionModScriptArgumentExpression<Spotfire.Dxp.Data.DataTable${orNull}>`;

    switch (param.type) {
        case "DataTable":
            return `Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Data.DataTable${orNull}>`;
        case "Page":
            return `Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Application.Page${orNull}>`;
        case "Visualization":
            return `Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Visuals.Visual${orNull}>`;

        case "DataColumn":
            if (param.array) {
                return dataView;
            }
            return `Spotfire.Dxp.Application.Mods.ActionModScriptArgumentNode<Spotfire.Dxp.Data.DataColumn${orNull}>`;

        case "DataViewDefinition":
            return dataView;

        default: {
            // Scalar types: Expression | Literal<T>
            if (param.enum) {
                const enumUnion = param.enum.map((x) => `"${x}"`).join(" | ");
                return `${expression} | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentLiteral<${enumUnion}${orNull}>`;
            }
            const literalType = toArgumentLiteralType(param.type);
            return `${expression} | Spotfire.Dxp.Application.Mods.ActionModScriptArgumentLiteral<${literalType}${orNull}>`;
        }
    }
}

/**
 * Converts a JSON Schema to a TypeScript type. Constructs without a TypeScript
 * counterpart, such as '$ref' or 'not', become 'unknown'.
 */
function toSchemaType(schema: JsonSchema, indent = ""): string {
    if (schema.const !== undefined) {
        return JSON.stringify(schema.const);
    }

    if (schema.enum) {
        return schema.enum.map((x) => JSON.stringify(x)).join(" | ");
    }

    const union = schema.anyOf ?? schema.oneOf;
    if (union) {
        return union.map((s) => `(${toSchemaType(s, indent)})`).join(" | ");
    }

    if (schema.allOf) {
        return schema.allOf
            .map((s) => `(${toSchemaType(s, indent)})`)
            .join(" & ");
    }

    if (Array.isArray(schema.type)) {
        return schema.type
            .map((type) => toSchemaType({ ...schema, type }, indent))
            .join(" | ");
    }

    switch (schema.type) {
        case "string":
            return "string";
        case "number":
        case "integer":
            return "number";
        case "boolean":
            return "boolean";
        case "null":
            return "null";
        case "array":
            return `Array<${schema.items ? toSchemaType(schema.items, indent) : "unknown"}>`;
        case "object":
            return toObjectType(schema, indent);
        default:
            return schema.properties ? toObjectType(schema, indent) : "unknown";
    }
}

function toObjectType(schema: JsonSchema, indent: string): string {
    const inner = indent + "    ";
    let tsType = "{\n";
    for (const [name, property] of Object.entries(schema.properties ?? {})) {
        if (property.description) {
            tsType += `${inner}/** ${property.description} */\n`;
        }
        const key = /^[$A-Z_][0-9A-Z_$]*$/i.test(name)
            ? name
            : JSON.stringify(name);
        const optional = schema.required?.includes(name) ? "" : "?";
        tsType += `${inner}${key}${optional}: ${toSchemaType(property, inner)};\n`;
    }
    // Declared properties would have to match an index signature, so an object
    // with properties gets none.
    const additional = schema.additionalProperties;
    if (!schema.properties && additional !== false) {
        const valueType =
            typeof additional === "object"
                ? `${toSchemaType(additional, inner)} | undefined`
                : "unknown";
        tsType += `${inner}[key: string]: ${valueType};\n`;
    }
    return tsType + indent + "}";
}

export type GenerateEnvFileResult = Result<string, string[]>;

export async function generateEnvFile({
    manifest,
    envPath,
    ...quiet
}: {
    manifest: Manifest;
    envPath?: string;
} & QuietOtions): Promise<GenerateEnvFileResult> {
    const stdout = mkStdout(quiet);

    let envFileContent = "";
    envFileContent +=
        "// This file is auto-generated and will be overwritten on build.\n";
    envFileContent +=
        '/// <reference types="@spotfire/mods-api/action-mods/api.d.ts" />\n';

    if (!manifest.scripts && !manifest.agents && !manifest.tools) {
        return {
            status: "success",
            result: envFileContent,
        };
    }

    let hasFailed = false;
    const errors: string[] = [];

    const apiVersionResult = readApiVersion(manifest);
    if (apiVersionResult.status === "error") {
        error(
            `Failed to read apiVersion from manifest, ${envPath} could not be generated.`
        );
        error(apiVersionResult.error);
    }

    const isEsm =
        apiVersionResult.status === "success" &&
        apiVersionResult.result.supportsFeature("Esm");

    for (const script of manifest.scripts ?? []) {
        if (!script.name) {
            error("Script has no name.");
        }

        let interfaceName: string | undefined;
        if (isEsm) {
            // From apiVersion 2.6 the manifest no longer declares an
            // 'entryPoint'; the parameters interface is derived from the
            // script id instead.
            if (!script.id) {
                error(`Missing id for script '${script.name}'`);
            } else {
                interfaceName = toTypeName(script.id) + "Parameters";
            }
        } else if (!script.entryPoint) {
            error(`Missing entry point for script '${script.name}'`);
        } else if (!isValidEntryPoint(script.entryPoint)) {
            error(`Invalid entry point name: '${script.entryPoint}'.`);
        } else {
            interfaceName = toTypeName(script.entryPoint) + "Parameters";
        }

        let tsType = "";

        if (interfaceName) {
            tsType += `\ninterface ${interfaceName} {`;
        }

        tsType += `
    /** The loaded {@link Spotfire.Dxp.Application.Document}. */
    document: Spotfire.Dxp.Application.Document;

    /** The current {@link Spotfire.Dxp.Application.AnalysisApplication}. */
    application: Spotfire.Dxp.Application.AnalysisApplication;

`;

        if (apiVersionResult.status === "success") {
            const apiVersion = apiVersionResult.result;
            if (apiVersion.supportsFeature("Resources")) {
                const resourcesType =
                    manifest.files != null
                        ? `<${manifest.files.map((f) => `"${f}"`).join(" | ")}>`
                        : "";
                tsType += `
    /** The resources (specified in the 'files' field in the mod manifest) available to this mod. */
    resources: Spotfire.Dxp.Application.Mods.ActionModResource${resourcesType};
`;
            } else if (manifest.files) {
                stdout(
                    `Warning: The mod manifest contains resource files (specified under 'files' in the manifest) but targets an apiVersion earlier than ${formatVersion(
                        features.Resources
                    )}. These files will not be reachable from within the scripts in this action mod unless you increase your apiVersion.`
                );
            }

            if (apiVersion.supportsFeature("ScriptInvocations")) {
                tsType += `
    /** Utilities for invoking action mod scripts. */
    utils: Spotfire.Dxp.Application.Mods.ActionModScriptUtils<ActionModScriptDefinitions>;
`;
            }
        }

        for (const param of script.parameters ?? []) {
            if (!param.name) {
                error("Parameter has no name.");
            }

            if (param.description) {
                tsType += `\n    /** ${param.description} */\n`;
            }

            tsType += `    ${param.name}`;

            if (param.optional) {
                if (
                    apiVersionResult.status === "success" &&
                    !apiVersionResult.result.supportsFeature(
                        "OptionalParameter"
                    )
                ) {
                    error(
                        `Parameter '${param.name
                        }' is declared optional but the mod targets an apiVersion earlier than ${formatVersion(
                            features.OptionalParameter
                        )}. Consider targeting a later version to enable this feature.`
                    );
                }

                tsType += `?`;
            }

            tsType += `: `;

            if (!param.type) {
                error(`Parameter '${param.name}' has no type`);
            } else if (isParameterType(param.type)) {
                const feature = typeFeature(param.type);
                if (
                    feature != null &&
                    apiVersionResult.status === "success" &&
                    !apiVersionResult.result.supportsFeature(feature)
                ) {
                    error(
                        `Parameter '${param.name}' is type '${param.type
                        }' but the mod targets an apiVersion earlier than ${formatVersion(
                            features[feature]
                        )}. Consider targeting a later version to use this type.`
                    );
                }

                if (param.enum) {
                    if (
                        apiVersionResult.status === "success" &&
                        !apiVersionResult.result.supportsFeature(
                            "EnumParameter"
                        )
                    ) {
                        error(
                            `Parameter '${param.name
                            }' declares an enum but the mod targets an apiVersion earlier than ${formatVersion(
                                features.EnumParameter
                            )}. Consider targeting a later version to enable this feature.`
                        );
                    }

                    tsType += param.enum.map((x) => `"${x}"`).join(" | ");
                } else if (param.array) {
                    if (
                        apiVersionResult.status === "success" &&
                        !apiVersionResult.result.supportsFeature("DataViews")
                    ) {
                        error(
                            `Parameter '${param.name
                            }' declares array but the mod targets an apiVersion earlier than ${formatVersion(
                                features.DataViews
                            )}. Consider targeting a later version to enable this feature.`
                        );
                    }

                    tsType += `Iterable<${toCsType(param.type)}>`;
                } else {
                    tsType += toCsType(param.type);
                }
            } else {
                error(
                    `Parameter '${param.name}' has an invalid type: '${param.type}'`
                );
            }

            tsType += `;\n`;
        }

        tsType = tsType.trimEnd();
        tsType += "\n}\n";
        envFileContent += tsType;
    }

    if (
        apiVersionResult.status === "success" &&
        apiVersionResult.result.supportsFeature("ScriptInvocations")
    ) {
        let defsType = "\ninterface ActionModScriptDefinitions {\n";
        for (const script of manifest.scripts ?? []) {
            if (!script.id) {
                continue;
            }
            defsType += `    "${script.id}": {\n`;
            for (const param of script.parameters ?? []) {
                if (!param.name || !param.type || !isParameterType(param.type)) {
                    continue;
                }
                // Optional parameters use an optional key so they can be omitted. For the generic
                // argument types, null is also accepted inside the generic (see toArgumentType), so
                // `new ActionModScriptArgumentNode(null)` type-checks for optional params only.
                const argType = toArgumentType(param);
                const optionalMarker = param.optional ? "?" : "";
                defsType += `        ${param.name}${optionalMarker}: ${argType};\n`;
            }
            defsType += `    };\n`;
        }
        defsType += "}\n";
        envFileContent += defsType;
    }

    const supportsAgents =
        apiVersionResult.status === "success" &&
        apiVersionResult.result.supportsFeature("Agents");

    if (supportsAgents && manifest.agents) {
        const resourcesType =
            manifest.files != null
                ? `<${manifest.files.map((f) => `"${f}"`).join(" | ")}>`
                : "";

        const agentContextTypes: Record<string, { contextName: string; apiType: string }> = {
            marking: { contextName: "MarkingContext", apiType: "MarkingInsightAgentContext" },
            visual: { contextName: "VisualContext", apiType: "VisualInsightAgentContext" },
        };

        const presentTypes = new Set(manifest.agents.map((i) => i.type));
        for (const type of presentTypes) {
            const mapping = type != null ? agentContextTypes[type] : undefined;
            if (mapping == null) {
                continue;
            }

            let contextInterface = `\ninterface ${mapping.contextName} {\n`;
            contextInterface += `    context: Spotfire.Dxp.Application.Insights.${mapping.apiType};\n`;
            contextInterface += `    utils: Spotfire.Dxp.Application.Mods.ActionModScriptUtils<ActionModScriptDefinitions>;\n`;
            contextInterface += `    resources: Spotfire.Dxp.Application.Mods.ActionModResource${resourcesType};\n`;
            contextInterface += "}\n";
            envFileContent += contextInterface;
        }
    }

    if (manifest.tools) {
        if (
            apiVersionResult.status === "success" &&
            !apiVersionResult.result.supportsFeature("Tools")
        ) {
            error(
                `The manifest declares tools but the mod targets an apiVersion earlier than ${formatVersion(
                    features.Tools
                )}. Consider targeting a later version to enable this feature.`
            );
        }

        const scriptIds = new Set(manifest.scripts?.map((s) => s.id));
        for (const tool of manifest.tools) {
            if (!tool.id) {
                error(`Missing id for tool '${tool.name}'`);
                continue;
            }

            if (scriptIds.has(tool.id)) {
                // The tool's types would merge with the script's parameters interface.
                error(
                    `Tool '${tool.id}' has the same id as a script. Give the tool a different id.`
                );
                continue;
            }

            const typeName = toTypeName(tool.id);
            envFileContent += `
interface ${typeName}Parameters {
    /** The loaded {@link Spotfire.Dxp.Application.Document}, a snapshot of the analysis. */
    document: Spotfire.Dxp.Application.Document;

    /** The input from the AI, as declared by the tool's inputSchema. */
    input: ${tool.inputSchema ? toSchemaType(tool.inputSchema, "    ") : "unknown"};
}

/**
 * The result of the tool, as declared by its outputSchema, or '{ error: string }', which the tool can always
 * return to tell the AI what to do differently.
 */
type ${typeName}Result = ${tool.outputSchema ? `${toSchemaType(tool.outputSchema)} | { error: string }` : "unknown"};
`;
        }
    }

    if (!hasFailed) {
        if (envPath) {
            envFileContent = await formatIfPossible(
                envPath,
                envFileContent,
                true
            );
        }

        return {
            status: "success",
            result: envFileContent,
        };
    }

    return {
        status: "error",
        error: errors,
    };

    /**
     * Reports an error without exiting the function.
     */
    function error(msg: string) {
        errors.push(msg);
        hasFailed = true;
    }
}

/**
 * Generates an environment file from the specified action mods manifest at the specified location.
 * The environment file references the action mods API and makes these types available globally.
 * The file also contains the input parameters for each script as defined in the manifest.
 */
async function createEnvFile({
    manifestPath,
    envPath,
    ...quiet
}: CreateEnvOptions & QuietOtions) {
    const stdout = mkStdout(quiet);

    if (!existsSync(manifestPath)) {
        throw `Cannot find ${manifestPath}`;
    }

    const manifestJson = await readFile(manifestPath, { encoding: "utf8" });
    const manifest: Manifest = JSON.parse(manifestJson);
    const envFileContent = await generateEnvFile({
        manifest,
        envPath,
        ...quiet,
    });

    if (envFileContent.status === "success") {
        await writeFile(envPath, envFileContent.result, "utf-8");
        stdout(`Environment file finished writing to '${envPath}'`);
    } else {
        throw new Error(envFileContent.error.join("\n"));
    }
}

let ctx: esbuild.BuildContext | null;
async function restartEsbuildImpl({
    defaultConfig,
    esbuildConfigPath,
    outdir,
    debug,
    enforce,
    quiet,
}: {
    defaultConfig: esbuild.BuildOptions;
    esbuildConfigPath: string;
    outdir: string;
    debug: boolean;
    enforce?: (options: esbuild.BuildOptions) => esbuild.BuildOptions;
} & QuietOtions) {
    try {
        if (ctx) {
            await ctx.dispose();
        }

        let esbuildOptions = await getEsbuildOptions({
            esbuildConfigPath,
            defaultConfig,
            outdir,
            debug,
            quiet: ctx != null || quiet,
        });
        if (enforce) {
            esbuildOptions = enforce(esbuildOptions);
        }
        ctx = await esbuild.context(esbuildOptions);
        await ctx.rebuild();
        await ctx.watch();
    } catch (e) {
        console.error("Failed to bundle mod.");
    }
}

/**
 * Build options for Action Mods.
 */
interface BuildOptions extends CreateEnvOptions {
    /**
     * Path to the directory containing the source files.
     */
    src: string;

    /**
     * Path to the output directory where the bundled source files should be located.
     */
    outdir: string;

    /**
     * Path to a module which exports an esbuild config.
     */
    esbuildConfig: string;

    /**
     * If a watcher should be started which re-bundles and re-creates the environment file on file
     * changes.
     */
    watch: boolean;

    /**
     * If source maps should be generated and minification turned off.
     */
    debug: boolean;
}

function isAllowedEndpointPath(fileName: string) {
    const endpointSuffix = /\.(ts|js)x?$/;
    return endpointSuffix.test(fileName);
}

/**
 * Builds an action mods project by creating an environment file and bundling the script code using
 * esbuild.
 */
export async function build({
    outdir: outDir,
    src: srcDir,
    watch,
    debug,
    manifestPath,
    envPath,
    esbuildConfig,
    ...quiet
}: BuildOptions & QuietOtions) {
    /** Absolute path to directory containing the src files to be bundled. */
    const absSrcDir = path.resolve(srcDir);

    /** Absolute path to the output directory. */
    const absOutDir = path.resolve(outDir);

    if (!existsSync(absSrcDir)) {
        throw new Error(`Cannot find source folder: '${absSrcDir}'`);
    }

    const manifestExists = existsSync(manifestPath);

    if (!manifestExists) {
        throw new Error(`Cannot find manifest at: '${manifestPath}'`);
    }

    const modType = await getTypeFromManifest(manifestPath);
    if (!modType) {
        return;
    } else if (modType === ModType.Action) {
        await buildActionMod({
            absOutDir,
            srcDir,
            manifestPath,
            envPath,
            debug,
            watch,
            esbuildConfig,
            ...quiet,
        });
    } else if (modType === ModType.Visualization) {
        await buildVisualizationMod({
            absOutDir,
            srcDir,
            esbuildConfig,
            debug,
            watch,
            ...quiet,
        });
    }
}

async function getTypeFromManifest(manifestPath: string) {
    const manifestJson = await readFile(manifestPath, "utf-8");
    try {
        const manifest = JSON.parse(manifestJson);
        const apiVersion = Number.parseFloat(manifest["apiVersion"]);

        if (!apiVersion) {
            console.error(`Invalid 'apiVersion' in mod manifest.`);
            return null;
        }

        if (apiVersion < 2) {
            console.info(
                `'apiVersion' is less than 2.0, assuming visualization mod.`
            );
            return ModType.Visualization;
        }

        const type = manifest["type"];
        if (type === "action") {
            return ModType.Action;
        } else if (type === "visualization") {
            return ModType.Visualization;
        } else {
            console.error(
                `Unknown mod type: ${type}. Valid types are: 'action' and 'visualization'.`
            );
        }
    } catch (e) {
        console.error(
            `Failed to parse '${manifestPath}' as JSON. Exception: ${e}`
        );
    }

    return null;
}

/**
 * Loads the user's esbuild config module (which default exports a config
 * object). Returns null if the file does not exist or cannot be loaded.
 */
export async function loadUserEsbuildConfig(
    esbuildConfigPath: string
): Promise<esbuild.BuildOptions | null> {
    if (!existsSync(esbuildConfigPath)) {
        return null;
    }

    try {
        const dirname = await getDirname();
        let importPath = path
            .relative(dirname, path.resolve(esbuildConfigPath))
            .replace(/\\/g, "/");
        if (!importPath.startsWith("..") && !importPath.startsWith(".")) {
            importPath = "./" + importPath;
        }

        const userConfig = (await import(importPath)).default;
        if (typeof userConfig === "object" && userConfig != null) {
            return userConfig as esbuild.BuildOptions;
        }
    } catch {
        // An invalid config is ignored; callers fall back to the defaults.
    }

    return null;
}

/**
 * Enforces the invariants required for ESM action mods (apiVersion >= 2.6): the
 * output must be an ES module and the Spotfire API must stay external. Applied
 * after the user esbuild config is merged so a user config cannot accidentally
 * clobber them.
 */
function enforceEsmOptions(
    options: esbuild.BuildOptions
): esbuild.BuildOptions {
    const userExternal = (options.external ?? []).filter(
        (e) => !RUNTIME_EXTERNALS.includes(e)
    );
    return {
        ...options,
        format: "esm",
        external: [...RUNTIME_EXTERNALS, ...userExternal],
    };
}

async function getEsbuildOptions({
    defaultConfig,
    esbuildConfigPath,
    outdir,
    debug,
    ...quiet
}: {
    defaultConfig: esbuild.BuildOptions;
    esbuildConfigPath: string;
    outdir: string;
    debug: boolean;
} & QuietOtions) {
    const stdout = mkStdout(quiet);

    const userConfig = await loadUserEsbuildConfig(esbuildConfigPath);
    if (userConfig) {
        stdout(`Found esbuild config at '${esbuildConfigPath}'.`);
        const defaultRecord = defaultConfig as Record<string, unknown>;
        const userRecord = userConfig as Record<string, unknown>;
        const overrides: {
            [option: string]: { oldVal: unknown; newVal: unknown };
        } = {};
        for (const defaultConfigKey of Object.keys(defaultConfig)) {
            if (!(defaultConfigKey in userConfig)) {
                continue;
            }

            const oldVal = defaultRecord[defaultConfigKey];
            const newVal = userRecord[defaultConfigKey];
            if (oldVal !== newVal) {
                overrides[defaultConfigKey] = { oldVal, newVal };
            }
        }

        if (Object.keys(overrides).length > 0) {
            stdout("Overriding esbuild config with:");
            for (const [key, { oldVal, newVal }] of Object.entries(
                overrides
            )) {
                stdout(`  ${key}: ${oldVal} -> ${newVal}`);
            }
        }

        return { ...defaultConfig, ...userConfig };
    }

    return defaultConfig;
}

async function buildActionMod({
    absOutDir,
    srcDir,
    manifestPath,
    esbuildConfig: esbuildConfigPath,
    envPath,
    debug,
    watch,
    ...quiet
}: {
    absOutDir: string;
    srcDir: string;
    manifestPath: string;
    esbuildConfig: string;
    envPath: string;
    debug: boolean;
    watch: boolean;
} & QuietOtions) {
    const stdout = mkStdout(quiet);
    const scriptsDir = path.join(srcDir, "scripts");
    if (!existsSync(scriptsDir)) {
        throw new Error(
            `Cannot find 'scripts' folder in source directory, looked at '${scriptsDir}'.`
        );
    }

    // From apiVersion 2.6 the Spotfire API is consumed through ESM imports
    // (e.g. `import { Document } from "spotfire/dxp/application"`). These bare
    // imports are provided by the Spotfire runtime, so they are marked as
    // external and the scripts are emitted as ES modules instead of IIFEs.
    const manifest = await readManifest(manifestPath);
    const apiVersionResult = readApiVersion(manifest);
    const isEsm =
        apiVersionResult.status === "success" &&
        apiVersionResult.result.supportsFeature("Esm");

    const defaultConfig: esbuild.BuildOptions = {
        outdir: absOutDir,
        bundle: true,
        format: isEsm ? "esm" : "iife",
        minify: !debug,
        sourcemap: debug,
        // Folders under 'scripts' are kept in the output, e.g.
        // 'scripts/agents/my-agent.ts' becomes 'build/agents/my-agent.js'.
        outbase: scriptsDir,
        entryNames: "[dir]/[name]",
        entryPoints: [".js", ".ts"].map((extension) =>
            path.join(scriptsDir, `**/*${extension}`)
        ),
        logOverride: { "empty-glob": "silent" },

        /**
         * Action mods have no access to Web APIs.
         */
        platform: "neutral",
    };

    if (watch) {
        stdout("Watching for file changes");

        const manifestWatcher = chokidar.watch([manifestPath], {
            persistent: true,
            awaitWriteFinish: true,
        });

        manifestWatcher.on("change", async (path) => onChange());
        manifestWatcher.on("ready", onChange);

        restartEsbuildImpl({
            defaultConfig,
            esbuildConfigPath,
            outdir: absOutDir,
            debug,
            enforce: isEsm ? enforceEsmOptions : undefined,
            ...quiet,
        });

        async function onChange() {
            console.clear();
            stdout("Manifest change detected, generating new env file.");
            try {
                await createEnvFile({ manifestPath, envPath, ...quiet });
            } catch (e) {
                console.error("Failed to create env file.");
                console.error(`Error: ${e}`);
            }
            stdout("Watching for file changes.");
        }
    } else {
        stdout(`Looking for script files in '${scriptsDir}'`);
        let esbuildOptions = await getEsbuildOptions({
            esbuildConfigPath,
            defaultConfig,
            outdir: absOutDir,
            debug,
            ...quiet,
        });
        if (isEsm) {
            esbuildOptions = enforceEsmOptions(esbuildOptions);
        }
        const ctx = await esbuild.context({
            ...esbuildOptions,
        });
        stdout("Building Action Mod");
        await ctx.rebuild();
        try {
            await createEnvFile({ manifestPath, envPath, ...quiet });
            stdout("Build succeeded!");
        } catch (e) {
            console.error("Could not create env file.");
            console.error(`${e}`);
        }
        await ctx.dispose();
    }
}

async function buildVisualizationMod({
    absOutDir,
    srcDir,
    esbuildConfig: esbuildConfigPath,
    debug,
    watch,
    ...quiet
}: {
    absOutDir: string;
    srcDir: string;
    esbuildConfig: string;
    debug: boolean;
    watch: boolean;
} & QuietOtions) {
    const stdout = mkStdout(quiet);
    const entryPointCandidates = [
        "main.ts",
        "Main.ts",
        "main.tsx",
        "Main.tsx",
        "main.js",
        "Main.js",
        "main.jsx",
        "Main.jsx",
    ];
    let entryPoint = path.join(srcDir, entryPointCandidates[0]);

    for (const candidate of entryPointCandidates) {
        const entryPointPath = path.join(srcDir, candidate);
        if (existsSync(entryPointPath)) {
            stdout(`Found possible entry point '${entryPointPath}'.`);
            entryPoint = entryPointPath;
            break;
        }
    }

    const defaultConfig: esbuild.BuildOptions = {
        outdir: absOutDir,
        bundle: true,
        format: "iife",
        platform: "browser",
        minify: !debug,
        sourcemap: debug,
        entryPoints: [entryPoint],
    };

    if (watch) {
        stdout("Watching for file changes");
        restartEsbuildImpl({
            defaultConfig,
            esbuildConfigPath,
            outdir: absOutDir,
            debug,
            ...quiet,
        });
    } else {
        const esbuildOptions = await getEsbuildOptions({
            esbuildConfigPath,
            defaultConfig,
            outdir: absOutDir,
            debug,
            ...quiet,
        });
        const ctx = await esbuild.context(esbuildOptions);
        stdout("Building Visualization Mod");
        await ctx.rebuild();
        await ctx.dispose();
    }
}
