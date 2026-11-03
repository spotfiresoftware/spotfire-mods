/**
 * @type {import('esbuild').BuildOptions}
 */
export default {
    entryPoints: ["src/scripts/**/*.ts"],
    outbase: "src/scripts",
    entryNames: "[dir]/[name]",
    sourcemap: true,
    target: "es2022",
    mainFields: ["main"]
};
