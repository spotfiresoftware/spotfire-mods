/**
 * @type {import('esbuild').BuildOptions}
 */
export default {
    entryPoints: ["src/scripts/**/*.ts"],
    outbase: "src/scripts",
    entryNames: "[dir]/[name]",
    target: "es2022",
    mainFields: ["main"]
};
