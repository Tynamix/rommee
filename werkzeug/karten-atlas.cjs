// Erzeugt assets/karten.webp neu. Aufruf im Projektordner: pw werkzeug/karten-atlas.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "..");
const typ = { ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const srv = http.createServer((q, s) => fs.readFile(path.join(root, new URL(q.url, "http://x").pathname), (e, b) => { s.writeHead(e ? 404 : 200, { "content-type": typ[path.extname(q.url)] || "application/octet-stream" }); s.end(b || ""); }));
srv.listen(0, "127.0.0.1", async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    p.on("pageerror", (e) => console.log("FEHLER", e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/werkzeug/karten-atlas.html`);
    await p.waitForFunction(() => window.fertig, null, { timeout: 80000 });
    const d = Buffer.from((await p.evaluate(() => window.fertig)).split(",")[1], "base64");
    fs.writeFileSync(path.join(root, "assets/karten.webp"), d);
    console.log("karten.webp", Math.round(d.length / 1024), "KB");
    if (process.argv[2]) await (await p.$("#c")).screenshot({ path: process.argv[2] });
  } finally { await b.close(); srv.close(); }
});
