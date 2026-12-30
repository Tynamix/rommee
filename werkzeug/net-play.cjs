// Several phones play online in the browser, with real taps:
//   pw werkzeug/net-play.cjs rounds|single [picture folder]
// rounds: one round of Räuberrommé, then the next one, with reload, dead zone and leaving. single: one round of Rommé, then back to the room.
const { chromium, devices } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), assert = require("node:assert/strict");
const { startServer } = require("./server.cjs");
const [mode = "rounds", folder] = process.argv.slice(2), root = path.resolve(__dirname, "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".woff2": "font/woff2" };

(async () => {
  const web = http.createServer((q, s) => { let f = path.join(root, new URL(q.url, "http://x").pathname); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, b) => { s.writeHead(e ? 404 : 200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); s.end(b || ""); }); });
  await new Promise((f) => web.listen(0, "127.0.0.1", f));
  const origin = `http://127.0.0.1:${web.address().port}`, server = await startServer(origin), errors = [];
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  let picture = 0;
  const open = async (hash = "", size = { width: 360, height: 673 }) => {
    const c = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, viewport: size }), p = await c.newPage();
    p.setDefaultTimeout(9000);
    p.on("pageerror", (e) => { errors.push(e.stack); console.log("ERROR", e.stack); });
    p.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) { errors.push(m.text()); console.log("ERROR", m.text()); } });
    await p.addInitScript((address) => {
      window.ROMMEE_SERVER = address;
      const real = window.setTimeout; window.setTimeout = (f, ms = 0, ...a) => real(f, ms < 5000 ? ms / 8 : ms, ...a); // nobody is watching
      // Without a graphics card drawing is slow: only draw for pictures
      let R; Object.defineProperty(window, "Rommee", { get: () => R, set(v) { R = v; v.szene.verloren = true; } });
    }, server.address);
    await p.goto(`${origin}/${hash}`);
    await ready(p);
    return p;
  };
  const ready = (p) => p.waitForFunction(() => window.Rommee && document.body.dataset.schirm !== "laden");
  const shoot = async (p, name) => {
    if (!folder) return;
    await p.evaluate(() => { const { szene } = Rommee; for (let i = 0; i < 90; i++) szene.schritt(1 / 30); szene.verloren = false; szene.zeichne(); szene.verloren = true; });
    await p.waitForTimeout(420); // CSS transitions
    const wrong = await p.evaluate(() => {
      const { szene, ansicht } = Rommee; for (let i = 0; i < 90; i++) szene.schritt(1 / 30); szene.zeichne();
      if (!ansicht.partie?.S || document.querySelector("dialog")) return [];
      // Does the picture match the state? Cards on the discard pile and the table face up, other hands and the stack face down
      const { S, blick } = ansicht.partie;
      const up = (id) => { const [x, y, z, w] = szene.karten[id].q; return 2 * (y * z - w * x); }; // height of the direction the picture side faces
      const bad = [];
      for (const k of [...S.ablage, ...S.tisch.flatMap((g) => g.karten)]) if (!(up(k) > 0.5)) bad.push(["face down", k]);
      for (const k of [...S.stapel, ...S.spieler.flatMap((s, i) => (i === blick ? [] : s.hand))]) if (!(up(k) < -0.5)) bad.push(["face up", k]);
      const top = S.ablage.at(-1); if (S.ablage.some((k) => k !== top && szene.karten[k].ebene > szene.karten[top].ebene)) bad.push(["not on top", top]);
      return bad;
    });
    assert.deepEqual(wrong, [], name);
    await p.screenshot({ path: path.join(folder, `${mode}-${String(++picture).padStart(2, "0")}-${name}.png`) });
  };
  const myTurn = (p) => p.evaluate(() => !!Rommee.net.game?.S && !document.querySelector("dialog") && !Rommee.net.game.working && Rommee.net.game.amZug);
  const tapCard = async (p, id) => {
    const at = await p.evaluate((id) => { const { treffer } = Rommee.ansicht, i = treffer.findLastIndex((t) => t.id === id), t = treffer[i]; // a spot that no other card covers
      for (const u of [0, -0.3, -0.42, 0.3, 0.42]) for (const v of [0, -0.3, 0.3, -0.42, 0.42]) { const x = t.x + u * t.w, y = t.y + v * t.h; if (Rommee.ansicht.finde(x, y) === t) return { x, y }; } return null; }, id);
    assert.ok(at, "card can be tapped"); await p.touchscreen.tap(at.x, at.y);
  };
  /** One turn with taps, as the computer would suggest it */
  const play = async (p) => {
    await p.tap("#haupt"); // Karte ziehen
    await p.waitForFunction(() => Rommee.partie.S.phase === "legen" && Rommee.partie.amZug);
    const plan = await p.evaluate(async () => { const { planeZug, sicht } = await import("/src/ki/gegner.js"); const p = planeZug({ ...sicht(Rommee.partie.S), rebuild: false }); return { discard: p.abwurf, steps: p.aktionen.map(({ karten, ziel }) => ({ karten, ziel })) }; });
    for (const { karten, ziel } of plan.steps) {
      for (const k of karten) await tapCard(p, k);
      if (ziel.typ === "neu") await p.tap("#haupt"); else {
        await tapCard(p, ziel.joker ?? ziel.mit); // at the left end
        if (ziel.joker === undefined && !(await p.evaluate((k) => Rommee.partie.S.tisch.some((g) => g.karten.includes(k)), karten[0]))) await tapCard(p, await p.evaluate((k) => Rommee.partie.S.tisch.find((g) => g.karten.includes(k)).karten.at(-1), ziel.mit));
      }
      assert.ok(await p.evaluate((k) => Rommee.partie.S.tisch.some((g) => g.karten.includes(k)), karten[0]), "card lies on the table: " + await p.textContent("#meldung"));
    }
    await tapCard(p, plan.discard);
    assert.equal(await p.textContent("#haupt"), "Abwerfen");
    await p.tap("#haupt");
    return plan.steps.length;
  };
  const compare = async (all) => {
    const state = (p) => p.evaluate(() => { const g = Rommee.net.game, { S } = g; return { nr: g.nr + g.queue.length, busy: g.working || g.pending || (S.phase === "ende" && !S.ergebnis), text: JSON.stringify([S.tisch, S.ablage, S.stapel.length, S.dran, S.phase, S.spieler.map((s) => [s.hand.length, s.punkte, s.draussen])]) }; });
    const [a, ...rest] = await Promise.all(all.map(state));
    for (const b of rest) if (!a.busy && !b.busy && a.nr === b.nr) { assert.equal(b.text, a.text); return 1; }
    return 0;
  };
  try {
    const kim = await open();
    await kim.tap("label:has([name=where][value=online])");
    assert.ok(await kim.isDisabled("#los"));
    await kim.fill("#online .field input", "Kim"); await kim.keyboard.press("Enter");
    await shoot(kim, "entry");
    await kim.tap("#los"); await kim.waitForSelector(".invite");
    const code = await kim.textContent(".invite b");
    if (mode === "rounds") await kim.tap("label:has([name=modus][value=raeuber])");
    const minimum = mode === "rounds" ? 40 : 0; // a high hurdle makes for a long round
    await kim.tap(`label:has([name=minimum][value='${minimum}'])`); await kim.tap(`label:has([name=ziel][value='${mode === "single" ? 0 : 250}'])`);
    assert.ok(await kim.isDisabled("#los"));
    const alex = await open("#raum=" + code, mode === "single" ? { width: 844, height: 390 } : undefined);
    await alex.fill("#online .field input", "Alex"); await shoot(alex, "invited");
    await alex.tap("#los"); await alex.waitForSelector(".invite");
    await kim.tap(".platz.frei button"); await kim.waitForSelector(".platz.computer"); await kim.tap(".platz.computer .stufe");
    if (mode === "rounds") { await kim.waitForFunction(() => document.querySelector(".platz.computer").textContent.includes("Schwer")); await kim.tap(".platz.computer .stufe"); }
    await alex.waitForFunction((l) => document.querySelector(".platz.computer")?.textContent.includes(l), mode === "rounds" ? "Leicht" : "Schwer");
    assert.equal(await alex.isChecked(`[name=minimum][value='${minimum}']`), true); assert.ok(await alex.isDisabled("[name=modus][value=raeuber]"));
    await shoot(kim, "room-host"); await shoot(alex, "room-guest");
    await kim.tap("#los");
    const all = [kim, alex], done = new Set(), result = (p) => p.locator("dialog.ergebnis").count();
    let turns = 0, steps = 0, compared = 0;
    for (let i = 0; i < 6000 && done.size < 2; i++) for (const p of all) {
      if (done.has(p)) continue;
      if (await result(p)) { done.add(p); continue; }
      if (!(await myTurn(p))) { await p.waitForTimeout(8); continue; }
      const other = p === kim ? alex : kim;
      steps += await play(p); turns++; compared += await compare(all);
      if (mode === "rounds" && turns === 2) { await p.reload(); await ready(p); await p.waitForFunction(() => Rommee.net.game?.S); console.log("reloaded, back in the game"); }
      if (mode === "rounds" && turns === 3) {
        await p.evaluate(() => { const c = Rommee.net.connection; c.ws.close(); c.broken(); });
        assert.ok(await p.isVisible("#offline")); await shoot(p, "offline"); await p.waitForFunction(() => Rommee.net.connected && !document.body.classList.contains("offline")); console.log("dead zone survived");
      }
      if (mode === "rounds" && turns === 4) {
        const hide = (v) => p.evaluate((v) => { Object.defineProperty(document, "hidden", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
        await hide(true); await other.waitForFunction(() => Rommee.net.game.seats.some((s) => !s.here)); await hide(false); await other.waitForFunction(() => Rommee.net.game.seats.every((s) => s.here)); console.log("lock screen survived");
      }
      if (turns === 5 || turns === 9) { await shoot(p, "game"); await shoot(other, "game"); }
    }
    assert.equal(done.size, 2, "round ends"); if (mode === "rounds") assert.ok(turns >= 4, "round too short for all checks, please run again"); assert.ok(compared > 0);
    await compare(all);
    await shoot(kim, "result");
    if (mode === "rounds") {
      await kim.tap("dialog .haupt"); await kim.waitForFunction(() => /Warte auf Alex/.test(document.querySelector("dialog").textContent)); await shoot(kim, "waiting");
      await alex.tap("dialog .haupt"); await Promise.all(all.map((p) => p.waitForFunction(() => !document.querySelector("dialog") && Rommee.net.game.S.runden.length === 1 && Rommee.net.game.S.phase !== "ende")));
      await alex.tap("#menue"); await shoot(alex, "menu"); await alex.tap("dialog .leise"); await alex.waitForFunction(() => document.body.dataset.schirm === "start" && !document.getElementById("rejoin").hidden); await shoot(alex, "left");
      await kim.waitForFunction(() => Rommee.net.game.seats[1].substituted);
      await alex.tap("#rejoin"); await alex.waitForFunction(() => Rommee.net.game?.S?.runden.length === 1); await kim.waitForFunction(() => Rommee.net.game.seats[1].here); console.log("left and came back");
    } else {
      for (const p of all) { await p.tap("dialog .haupt"); await p.waitForSelector(".invite"); }
      await shoot(kim, "room-again");
      await kim.tap("#los"); await alex.waitForFunction(() => Rommee.net.game?.S?.phase !== undefined); await alex.waitForFunction(() => Rommee.net.game.game === 2); console.log("second game started");
    }
    console.log({ turns, steps, compared, errors: errors.length });
  } finally { await browser.close(); await server.stop(); web.close(); }
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
