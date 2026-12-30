// Starts the server for online games right here, in the real Cloudflare runtime.
// Needs wrangler in a folder outside of the project: WORKBENCH=<folder with node_modules>
const path = require("path"), { createRequire } = require("module");
exports.startServer = async (allowed = "https://allowed.test") => {
  const load = createRequire(path.resolve(process.env.WORKBENCH || path.join(__dirname, "../../.werkbank"), "x.js"));
  const { Miniflare, convertV4MiniflareOptions } = load("miniflare");
  const bundle = await load("esbuild").build({ entryPoints: [path.join(__dirname, "../server/index.js")], bundle: true, format: "esm", write: false, external: ["cloudflare:workers"] });
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: "2026-12-01", host: "127.0.0.1", port: 0,
    durableObjects: { ROOM: { className: "GameRoom", useSQLite: true } }, bindings: { ALLOWED: allowed },
  }));
  const url = await mf.ready;
  return { address: url.origin, stop: () => mf.dispose() };
};
