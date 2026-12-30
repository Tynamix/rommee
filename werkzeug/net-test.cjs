// Plays over the network against the real server, without a picture: node werkzeug/net-test.cjs
// Against the server on the internet: ADDRESS=https://… NODE_USE_ENV_PROXY=1 node werkzeug/net-test.cjs
const assert = require("node:assert/strict"), path = require("path"), { pathToFileURL } = require("url");
const { startServer } = require("./server.cjs"), load = (f) => import(pathToFileURL(path.join(__dirname, "..", f)).href);
const ORIGIN = process.env.ADDRESS ? "https://rommee.gh.implement.software" : "https://allowed.test", wait = (ms) => new Promise((f) => setTimeout(f, ms));
(async () => {
  const { fill } = await load("src/net/mirror.js"), { planeZug, sicht, waehleStapel } = await load("src/ki/gegner.js");
  const s = process.env.ADDRESS ? { address: process.env.ADDRESS, stop() {} } : await startServer(), ws = s.address.replace("http", "ws");
  const dial = (p, headers = { Origin: ORIGIN }) => new Promise((f) => { const w = new WebSocket(ws + p, { headers }); w.onopen = () => f(w); w.onerror = () => f(null); });
  class Phone {
    constructor(name) { this.name = name; this.key = "secret-key-of-" + name; this.errors = []; this.bytes = 0; }
    async connect(p) {
      const w = this.w = await dial(p); assert.ok(w, "connection");
      w.onmessage = ({ data }) => { this.bytes += data.length; if (data !== "pong") this.receive(JSON.parse(data)); else this.pong = true; };
      w.onclose = (e) => { if (this.w === w) this.closed = e.code; };
      this.say({ t: "hello", key: this.key, name: this.name });
      return this;
    }
    say(m) { this.w?.send(JSON.stringify(m)); }
    receive(m) {
      if (m.t === "room") this.room = m;
      if (m.t === "error") this.errors.push(m.kind);
      if (m.t === "think") { const p = m.ask === "stapel" ? waehleStapel(m.view) : planeZug(m.view); this.say({ t: "answer", nr: m.nr, answer: p }); }
      if (m.t !== "state") return;
      this.S = fill(m.S, m.me, this.S && !m.fresh ? this.S : null, m.event); this.me = m.me;
      if (this.mute) return;
      if (this.S.phase === "ende") return void this.say({ t: "ready" });
      if (this.S.dran !== this.me) return;
      if (this.S.phase === "ziehen") return void this.say({ t: "move", nr: m.nr + 1, do: "draw", from: "stapel" });
      const hand = this.S.spieler[this.me].hand, { abwurf } = planeZug({ ...sicht(this.S), stufe: "mittel" });
      this.say({ t: "move", nr: m.nr + 1, do: "discard", card: hand.includes(abwurf) ? abwurf : hand[0] });
    }
  }
  const until = async (f, what) => { for (let i = 0; i < 1600; i++) { if (f()) return; await wait(25); } throw new Error("Takes too long: " + what); };
  try {
    assert.equal(await dial("/new", { Origin: "https://strange.test" }), null, "strange page turned away"); assert.equal(await dial("/new", {}), null);
    assert.equal(await (await fetch(s.address)).text(), "Rommé: Der Server läuft.");
    const wrong = await new Phone("Kim").connect("/room/ZZZZZ"); await until(() => wrong.closed, "unknown room"); assert.deepEqual([wrong.errors, wrong.closed], [["unknown"], 4004]);
    const kim = await new Phone("Kim").connect("/new"); await until(() => kim.room, "room"); const { code } = kim.room; assert.match(code, /^[A-Z]{5}$/);
    const alex = await new Phone("Alex").connect("/room/" + code.toLowerCase()), toni = await new Phone("Toni").connect("/room/" + code);
    await until(() => kim.room.seats.length === 3, "everybody in"); for (let i = 0; i < 2; i++) kim.say({ t: "computer" });
    await until(() => alex.room.seats.length === 5, "computers"); for (const c of kim.room.seats.slice(3)) kim.say({ t: "level", id: c.id, level: "schwer" });
    kim.say({ t: "settings", modus: "raeuber", minimum: 0, ziel: 250 }); await until(() => toni.room.settings.modus === "raeuber" && toni.room.seats[4].level === "schwer", "settings");
    kim.w.send("ping"); await until(() => kim.pong, "sign of life"); kim.w.send("no json"); kim.w.send("x".repeat(50000));
    const began = Date.now(); kim.say({ t: "start" });
    await until(() => kim.S?.tisch.length, "first cards on the table"); toni.mute = true; toni.w.close();
    await until(() => kim.room.seats[2].here === false, "absence"); toni.mute = false;
    const late = await new Phone("Neu").connect("/room/" + code); await until(() => late.errors.length, "too late"); assert.deepEqual(late.errors, ["running"]);
    await toni.connect("/room/" + code); await until(() => kim.S.runden.length >= 1, "goes on");
    const old = alex.w, second = new Phone("Alex"); alex.w = null; await second.connect("/room/" + code); await until(() => old.readyState === 3, "old window closed"); assert.ok(alex.errors.includes("elsewhere"));
    await until(() => [kim, second, toni].every((p) => p.S?.ergebnis?.vorbei), "end");
    assert.deepEqual(kim.S.spieler.map((x) => x.punkte), toni.S.spieler.map((x) => x.punkte));
    console.log(`${kim.S.runden.length} rounds in ${Date.now() - began} ms, ${Math.round(kim.bytes / 1024)} KB per phone`);
    await until(() => !kim.room.running, "waiting room"); for (const p of [kim, second, toni]) p.say({ t: "bye" }); await until(() => kim.closed && second.closed && toni.closed, "goodbye");
    const gone = await new Phone("Kim").connect("/room/" + code); await until(() => gone.closed, "room deleted"); assert.deepEqual(gone.errors, ["unknown"]);
    console.log("All good");
  } finally { await s.stop(); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
