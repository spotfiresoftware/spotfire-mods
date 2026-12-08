import { existsSync } from "fs";
import { mkdir, stat, writeFile } from "fs/promises";
import path from "path";
import {
    Manifest,
    QuietOtions,
    features,
    formatVersion,
    hasScriptOrAgentId,
    mkStdout,
    readApiVersion,
    readManifest,
    toAlphaNumWithSeparators,
    toTypeName,
    writeManifest,
} from "./utils.js";

interface AddScriptOptions {
    manifestPath: string;
    scripts: string;
    name?: string;
    readOnly?: boolean;
}

export function createScriptSkeleton({
    manifest,
    scriptId,
    entryPoint,
    readOnly,
}: {
    manifest: Manifest;
    scriptId: string;
    entryPoint: string;
    readOnly?: boolean;
}) {
    const params = toTypeName(scriptId) + "Parameters";

    // A read-only script runs on a snapshot of the analysis, without the application.
    const paramObjectFields = readOnly ? ["document"] : ["document", "application"];
    const apiVersion = readApiVersion(manifest);
    if (
        apiVersion.status === "success" &&
        apiVersion.result.supportsFeature("Resources")
    ) {
        paramObjectFields.push("resources");
    }

    if (readOnly) {
        const result = toTypeName(scriptId) + "Result";
        return `
/** What the script returns to the AI that runs it. */
interface ${result} {
    tableCount: number;
}

export function ${entryPoint}({ ${paramObjectFields.join(", ")} }: ${params}) {
    // Start writing here! Return { error: "..." } to tell the AI what to do differently.
    return { tableCount: document.Data.Tables.Count };
}

RegisterEntryPoint<${params}, ${result}>(${entryPoint});
`;
    }

    return `
export function ${entryPoint}({ ${paramObjectFields.join(", ")} }: ${params}) {
    // Start writing here!
}

RegisterEntryPoint(${entryPoint});
`;
}

export async function addScript(
    id: string,
    {
        manifestPath: _manifestPath,
        scripts: _scripts,
        name,
        readOnly,
        ...quiet
    }: AddScriptOptions & QuietOtions
) {
    const stdout = mkStdout(quiet);
    const manifestPath = path.resolve(_manifestPath);
    const scriptsFolder = path.resolve(_scripts);

    if (!existsSync(manifestPath)) {
        throw new Error(`Cannot find ${manifestPath}.`);
    }

    if (!id.match(/^[a-zA-Z0-9]+[a-zA-Z0-9-._]*(?<=[a-zA-Z0-9])$/g)) {
        throw new Error(`Invalid script id '${id}'.`);
    }

    if (!existsSync(scriptsFolder)) {
        await mkdir(scriptsFolder);
    } else {
        const scriptsStat = await stat(scriptsFolder);
        if (!scriptsStat.isDirectory()) {
            throw new Error(`${scriptsFolder} is not a directory.`);
        }
    }

    const manifest = await readManifest(manifestPath);
    const entryPoint = toAlphaNumWithSeparators(id);
    const filePath = path.join(scriptsFolder, `${id}.ts`);

    if (manifest.type !== "action") {
        throw new Error(
            `Mods of type ${
                manifest.type ?? "visualization"
            } do not support scripts.`
        );
    }

    if (hasScriptOrAgentId(manifest, id)) {
        throw new Error(`The mod already contains a script or agent with id '${id}'.`);
    }

    if (existsSync(filePath)) {
        throw new Error(
            `The mod already contains a script file at '${filePath}'.`
        );
    }

    const apiVersion = readApiVersion(manifest);
    if (
        readOnly &&
        !(
            apiVersion.status === "success" &&
            apiVersion.result.supportsFeature("ReadOnlyScripts")
        )
    ) {
        throw new Error(
            `Read-only scripts require apiVersion ${formatVersion(
                features.ReadOnlyScripts
            )} or later.`
        );
    }

    const isEsm =
        apiVersion.status === "success" &&
        apiVersion.result.supportsFeature("Esm");

    const newScript: NonNullable<Manifest["scripts"]>[number] & NonNullable<Manifest["readOnlyScripts"]>[number] = {
        id: id,
        name: name ?? id,
        file: `build/${id}.js`,
    };
    // From apiVersion 2.6 the entry point is registered solely via
    // RegisterEntryPoint, so the manifest no longer stores an 'entryPoint'.
    if (!isEsm) {
        newScript.entryPoint = entryPoint;
    }
    // A read-only script is listed under 'readOnlyScripts', and is internal unless declared public.
    if (readOnly) {
        manifest.readOnlyScripts = [...(manifest.readOnlyScripts ?? []), newScript];
    } else {
        manifest.scripts = [...(manifest.scripts ?? []), newScript];
    }

    await writeManifest(manifestPath, manifest, false);

    const scriptSrc = createScriptSkeleton({
        manifest,
        scriptId: id,
        entryPoint,
        readOnly,
    });
    await writeFile(filePath, scriptSrc.trimStart(), { encoding: "utf8" });
    stdout(`A script file has been created at: ${filePath}`);
}
