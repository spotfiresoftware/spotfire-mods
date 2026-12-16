import http = require('http');

export interface ServerSettings {
    /** Server root folder. Defaults to the current working directory. */
    root?: string;

    /** Url path to open up. Defaults to /mod-manifest.json */
    path?: string;

    /** Server port. */
    port?: number;

    /** Host/interface to bind to. Defaults to 127.0.0.1. */
    host?: string;

    /** Whether or not to open a browser. Defaults to true. */
    open?: boolean;

    /** If the server should expose the spotfire/modProjectRoot endpoint. */
    allowProjectRoot?: boolean;

    /** Diagnostic output. Defaults to console. */
    logger?: Pick<Console, "log" | "error">;

    /** Whether a busy port should be replaced with a random port. Defaults to true. */
    retryPort?: boolean;

    /** Advertise the MCP relay adapter. Set by the MCP entry point, not the normal CLI. */
    mcpRelay?: boolean;

    /** Exclude dependencies from the development file watcher. */
    ignoreNodeModules?: boolean;
}

export declare function start(settings: ServerSettings) : http.Server;
export const settings: ServerSettings;

/** The folders, as URL paths such as /mods/a/, that hold a mod-manifest.json below a directory, up to `depth` folders down. */
export declare function findModFolders(directory: string, depth: number, folder?: string): string[];
