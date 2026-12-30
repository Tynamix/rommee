import test from "node:test";
import assert from "node:assert/strict";
import { LIMIT } from "../server/room.js";
import { RommeeRoom, viewFor } from "../server/rommee-room.js";
import { NetGame } from "../src/net/net-game.js";
import { planeZug, sicht, waehleStapel } from "../src/ki/gegner.js";
import * as R from "../src/regeln/spiel.js";
import { zufall } from "./hilfe.js";

Math.random = zufall(77); // the computer opponents roll dice too
globalThis.setTimeout = (f) => setImmediate(f); // pauses between moves are for people
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((f) => setImmediate(f)); };

/** A room with real phone logic, only without a picture */
function table({ seed = 1 } = {}) {
  let clock = 1e6;
  const post = [], log = [], phones = {}, random = zufall(seed);
  const options = { send: (id, m) => post.push([id, JSON.stringify(m)]), now: () => clock, random };
  let room = new RommeeRoom(RommeeRoom.create("TESTE", clock), options);
  const t = {
    phones, log, random, get room() { return room; }, get S() { return room.d.S; },
    wait(ms) { clock += ms; room.wake(); },
    restart() { room = new RommeeRoom(JSON.parse(JSON.stringify(room.d)), options); },
    say(id, m) { room.receive(id, JSON.parse(JSON.stringify(m))); },
    join(name) { const r = room.join("key-of-" + name, name); if (r.id) phones[r.id] ??= phone(t, r.id, name); return r; },
    async flush() {
      for (let quiet = 0; quiet < 3;) {
        if (post.length) { quiet = 0; const [id, text] = post.shift(), m = JSON.parse(text); log.push([id, m]); phones[id]?.receive(m); } else { quiet = Object.values(phones).some((p) => p.game?.working) ? 0 : quiet + 1; await settle(2); }
      }
    },
  };
  return t;
}
function phone(t, id, name) {
  const view = {
    wahl: new Set(), results: 0, messages: [], szene: { swap(a, b) { assert.notEqual(a, b); } }, klang() {}, melde(x) { this.messages.push(x); }, zeigeMeldung() {}, async gibKarten() {}, ergebnis() { this.results++; },
    dialoge: { schliesseErgebnis() {}, zeigeWarten() {} },
    zeige() { const { S } = p.game, all = [...S.stapel, ...S.ablage, ...S.tisch.flatMap((g) => g.karten), ...S.spieler.flatMap((s) => s.hand)]; assert.equal(new Set(all).size, 110, "every card exactly once"); assert.equal(all.length, 110); },
  };
  const p = {
    id, name, view, online: true, lazy: false, forced: 0,
    receive(m) {
      if (m.t === "room") { p.room = m; p.game?.setSeats(m.seats); }
      if (m.t === "error") p.error = m.kind;
      if (m.t === "waiting") p.game.setWaiting(m.for);
      if (m.t === "think" && !p.lazy) t.say(id, { t: "answer", nr: m.nr, answer: m.ask === "stapel" ? waehleStapel(m.view) : planeZug(m.view) });
      if (m.t !== "state") return;
      if (m.forced && m.S.phase !== "ende") p.forced++;
      p.game ??= new NetGame(view, { send: (x) => { if (p.online) t.say(id, x); return p.online; }, toRoom() {} });
      p.game.connected = () => p.online;
      p.game.seats = p.room.seats;
      p.game.receive(m);
    },
  };
  return p;
}
/** Every phone shows the same as the server, apart from hidden cards and the order of one's own hand */
function same(t) {
  const plain = (S, me) => { const v = viewFor(S, me); return { ...v, spieler: v.spieler.map((s, i) => ({ ...s, sortierung: null, hand: i === me ? s.hand.slice().sort() : s.hand.length })), stapel: v.stapel.length, zug: { ...v.zug, verlauf: v.zug.verlauf.length } }; };
  for (const p of Object.values(t.phones)) if (t.room.seat(p.id)?.here && p.game) assert.deepEqual(plain(p.game.S, p.game.blick), plain(t.S, p.game.blick), p.name);
}
const pick = (t, l) => l[Math.floor(t.random() * l.length)];
/** Plays a turn on the phone, with what this phone knows, and with some detours */
async function turn(t, p, detours = true) {
  const g = p.game;
  assert.ok(g.amZug, `${p.name} may play`);
  if (g.S.phase === "ziehen") {
    const from = waehleStapel(sicht(g.S));
    if (detours && g.S.ablage.length && t.random() < 0.2) { assert.ok(g.ziehen("ablage").ok); assert.ok(g.zurueck().ok); }
    assert.ok(g.ziehen(from).ok);
    await t.flush();
    same(t);
  }
  const mine = () => g.S.spieler[g.blick].hand;
  const plan = planeZug(sicht(g.S));
  for (const a of plan.aktionen) {
    if (a.art === "tisch") break; // people move cards one by one
    const group = a.ziel.typ === "gruppe" && g.S.tisch.find((x) => x.karten.includes(a.ziel.mit));
    const to = a.ziel.typ === "neu" ? a.ziel : { typ: "gruppe", id: group.id, seite: "rechts", joker: a.ziel.joker };
    assert.ok(g.bewege(a.karten, to).ok);
    if (detours && t.random() < 0.4) { await t.flush(); same(t); assert.ok(g.zurueck().ok); await t.flush(); same(t); assert.ok(g.bewege(a.karten, to).ok); }
  }
  // Robbing: take something apart and put everything back
  if (detours && g.S.modus === "raeuber" && R.darfAnlegen(g.S) && g.S.tisch.length && t.random() < 0.5) {
    let n = 0;
    while (n < 3 && g.bewege([pick(t, pick(t, g.S.tisch).karten)], pick(t, [{ typ: "neu" }, { typ: "gruppe", id: pick(t, g.S.tisch).id, seite: "links" }])).ok) n++;
    await t.flush(); same(t);
    while (n--) assert.ok(g.zurueck().ok);
  }
  if (t.random() < 0.3) g.ordneHand((x) => R.steckeUm(x, [pick(t, x.hand)], 0));
  const discard = [plan.abwurf, ...mine()].find((k) => mine().includes(k) && k !== g.S.zug.vonAblage);
  const before = mine().length;
  if (!g.abwerfen(discard).ok) { while (R.kannZurueck(g.S)) g.zurueck(); if (g.S.phase === "ziehen") { g.ziehen("stapel"); await t.flush(); } assert.ok(mine().some((k) => g.abwerfen(k).ok), `can finish the turn with ${before} cards`); }
}
async function playUntil(t, done, each = () => {}) {
  for (let i = 0; i < 4000; i++) {
    await t.flush();
    if (done()) return;
    await each(i);
    await t.flush();
    if (done()) return;
    if (t.S.phase === "ende") { for (const p of t.room.present) t.phones[p.id].game.neueRunde(); continue; }
    const s = t.room.d.seats[t.S.dran];
    if (s.type === "human" && s.here) await turn(t, t.phones[s.id]); else t.wait(LIMIT.substitute);
  }
  assert.fail("does not end");
}
const begin = async (t, humans, computers, settings) => {
  for (const n of ["Kim", "Alex", "Toni", "Robin"].slice(0, humans)) assert.ok(t.join(n).id);
  for (let i = 0; i < computers; i++) t.say(1, { t: "computer" });
  t.say(1, { t: "settings", ...settings });
  t.say(1, { t: "start" });
  await t.flush();
  assert.ok(t.room.d.running);
};

test("Whole games online: every phone shows the same as the server", async () => {
  for (const [humans, computers, seed, settings] of [[2, 0, 1, { modus: "normal" }], [3, 1, 2, { modus: "raeuber", ueberEck: true }], [2, 2, 3, { modus: "raeuber", minimum: 0, ueberEck: false }], [1, 3, 4, { modus: "normal", minimum: 40 }], [4, 2, 5, { modus: "raeuber" }]]) {
    const t = table({ seed });
    await begin(t, humans, computers, { ziel: 250, ...settings });
    await playUntil(t, () => !t.room.d.running || (t.S.runden.length === 4 && t.S.phase === "ende"), (i) => { if (i % 5 === 0) t.restart(); same(t); });
    same(t);
    assert.ok(t.S.runden.length > 1);
    for (const p of Object.values(t.phones)) { assert.equal(p.view.results, t.S.runden.length, "every result shown once"); assert.equal(p.forced, 0, "never corrected"); }
  }
});

test("No phone gets to see other hands or the stack", async () => {
  const t = table({ seed: 9 });
  await begin(t, 3, 1, { modus: "raeuber", ziel: 0 });
  await playUntil(t, () => !t.room.d.running);
  let states = 0;
  for (const [id, m] of t.log) {
    if (m.t === "think") { const c = m.view.hand; assert.ok(c.length); assert.equal(m.view.andere.length, 3); assert.equal(typeof m.view.stapel, "number"); continue; }
    assert.ok(!JSON.stringify(m).includes("key-of"), "no keys");
    if (m.t !== "state") { assert.ok(!JSON.stringify(m).includes("hand")); continue; }
    states++;
    assert.ok(m.S.stapel.every((k) => k === null));
    m.S.spieler.forEach((s, i) => assert.ok(s.hand.every((k) => (k === null) === (i !== id - 1))));
    if (m.S.dran !== m.me) { assert.equal(m.S.zug.gezogen, null); assert.deepEqual(m.S.zug.verlauf, []); }
    if (m.event?.kind === "draw" && m.event.from === "stapel") assert.equal(m.event.card, null);
  }
  assert.ok(states > 50);
});

test("Forbidden, repeated and malformed messages change nothing", async () => {
  const t = table({ seed: 2 });
  await begin(t, 3, 0, {});
  const { d } = t.room, turnId = d.seats[d.S.dran].id, other = (turnId % 3) + 1, nr = d.nr + 1, before = JSON.stringify([d.S, d.seats.length, d.nr]);
  const hand = d.S.spieler[d.S.dran].hand;
  t.say(other, { t: "move", nr, do: "draw", from: "stapel" });
  for (const m of [{ do: "draw", nr: nr - 1 }, { do: "discard", card: hand[0], nr }, { do: "undo", nr }, { do: "lay", cards: hand.slice(0, 3), to: { typ: "neu" }, nr }, { nr }, { do: "__proto__", nr }]) t.say(turnId, { t: "move", ...m });
  for (const id of [2, 3]) for (const x of ["start", "computer", "settings", "remove", "level", "ready", "answer", "nonsense"]) t.say(id, { t: x, id: 1, modus: "raeuber", nr: d.nr });
  t.say(turnId, { t: "order", hand: hand.map(() => hand[0]), sort: "frei" });
  assert.equal(JSON.stringify([d.S, d.seats.length, d.nr]), before);
  t.say(turnId, { t: "move", nr, do: "draw", from: "stapel" });
  assert.equal(d.nr, nr);
  const drawn = JSON.stringify(d.S), all = Array.from({ length: 110 }, (_, k) => k), foreign = all.find((k) => !d.S.spieler[d.S.dran].hand.includes(k));
  for (const m of [{ do: "lay", cards: [hand[0], hand[0], hand[0]], to: { typ: "neu" } }, { do: "lay", cards: [foreign], to: { typ: "neu" } }, { do: "lay", cards: "abc", to: { typ: "neu" } }, { do: "lay", cards: [hand[0]], to: null }, { do: "lay", cards: [hand[0]], to: { typ: "gruppe", id: { a: 1 } } }, { do: "lay", cards: [hand[0]], to: { typ: "hand" } }, { do: "lay", cards: [1.5], to: { typ: "neu" } }, { do: "discard", card: foreign }, { do: "discard", card: "0" }, { do: "draw", from: "stapel" }]) t.say(turnId, { t: "move", nr: nr + 1, ...m });
  assert.equal(JSON.stringify(d.S), drawn);
});

test("A computer's answer full of nonsense does no harm", async () => {
  for (const answer of [null, 7, {}, { aktionen: "x" }, { aktionen: [null, 1, { art: "tisch" }], abwurf: "x" }, { aktionen: [{ art: "tisch", tisch: [{ id: "x", karten: [1, 1, 1] }] }], abwurf: 500 }, { aktionen: [{ art: "bewege", karten: [0], ziel: { typ: "gruppe", mit: 5 } }], abwurf: -3 }]) {
    const t = table({ seed: 6 });
    await begin(t, 1, 1, {});
    t.phones[1].lazy = true;
    if (t.S.dran === 0) await turn(t, t.phones[1], false);
    for (let i = 0; i < 2 && t.S.dran === 1; i++) t.say(1, { t: "answer", nr: t.room.d.nr, answer });
    assert.equal(t.S.dran, 0, JSON.stringify(answer));
    await t.flush();
    same(t);
  }
});

test("Without a connection the computer takes over, afterwards you go on yourself", async () => {
  for (const seed of [8, 11, 12]) {
    const t = table({ seed });
    await begin(t, 3, 0, { modus: "raeuber", minimum: 0, ziel: 500 });
    await playUntil(t, () => t.S.dran === 1);
    // Alex disappears in the middle of a turn
    t.phones[2].game.ziehen("stapel");
    await t.flush();
    t.room.leave(2);
    const { nr } = t.room.d;
    t.wait(1000);
    assert.equal(t.room.d.nr, nr, "waits for a moment");
    let turns = 0;
    await playUntil(t, () => t.S.runden.length === 1, () => { turns++; });
    assert.ok(turns > 1 && t.room.seat(2).substituted);
    assert.equal(t.join("Alex").id, 2);
    await t.flush();
    same(t);
    assert.ok(!t.room.seat(2).substituted);
    // Different browser, same name: only while the seat is abandoned
    assert.deepEqual(t.room.join("strange-key", "Alex"), { error: "running" });
    t.room.leave(2);
    assert.equal(t.room.join("new-key", "alex").id, 2);
    await t.flush();
    await playUntil(t, () => t.S.runden.length === 2);
    same(t);
  }
});

test("A move lost on the way is taken back on the phone", async () => {
  const t = table({ seed: 21 });
  await begin(t, 2, 0, {});
  const p = t.phones[t.room.d.seats[t.S.dran].id], g = p.game;
  g.ziehen("stapel");
  await t.flush();
  const real = g.send;
  g.send = () => true; // the line is dead, but nobody has noticed yet
  assert.ok(g.abwerfen(g.S.spieler[g.blick].hand.find((k) => k !== g.S.zug.vonAblage)).ok);
  assert.ok(!g.amZug);
  g.send = real;
  t.room.leave(p.id); t.room.arrive(p.id);
  await t.flush();
  assert.ok(g.amZug); same(t);
  // Nothing can be played without a connection
  p.online = false;
  const hand = g.S.spieler[g.blick].hand.length;
  assert.equal(g.abwerfen(g.S.spieler[g.blick].hand[0]).ok, false);
  assert.equal(g.S.spieler[g.blick].hand.length, hand);
  p.online = true;
  await turn(t, p, false); await t.flush(); same(t);
  // The request for a card is lost: after reconnecting you can ask again
  const q = t.phones[t.room.d.seats[t.S.dran].id];
  const send = q.game.send; q.game.send = () => true; q.game.ziehen("stapel"); q.game.send = send;
  assert.ok(!q.game.amZug);
  t.room.leave(q.id); t.room.arrive(q.id); await t.flush();
  assert.ok(q.game.amZug); await turn(t, q, false); await t.flush(); same(t);
});

test("If everybody is gone, the game waits", async () => {
  const t = table({ seed: 5 });
  await begin(t, 2, 1, {});
  t.room.leave(1); t.room.leave(2);
  const { nr } = t.room.d;
  t.wait(3600e3); t.wait(3600e3);
  assert.equal(t.room.d.nr, nr);
  assert.equal(t.room.d.deadline, null);
  assert.ok(!t.room.expired);
  t.join("Kim"); await t.flush(); same(t);
  t.room.leave(1); t.wait(LIMIT.remove);
  assert.ok(t.room.expired);
});

test("If the phone does not think, the server steps in", async () => {
  const t = table({ seed: 7 });
  await begin(t, 1, 2, { modus: "raeuber", ziel: 0 });
  t.phones[1].lazy = true;
  for (let i = 0; i < 3000 && t.room.d.running; i++) {
    await t.flush();
    if (!t.room.d.running) break;
    if (t.S.dran === 0) await turn(t, t.phones[1], false); else t.wait(LIMIT.think);
  }
  await t.flush();
  assert.ok(!t.room.d.running); same(t);
});

test("Waiting room: names, seats, host, computers", () => {
  const t = table();
  t.join("Kim");
  assert.equal(t.room.join("key-2", "  kim ").id, 2);
  assert.equal(t.room.seat(2).name, "kim 2");
  assert.deepEqual(t.room.join("key-3", " \n "), { error: "name" });
  assert.ok(t.room.seat(t.room.join("key-4", "Ein viel zu langer Name").id).name.length <= 12);
  t.say(1, { t: "start", running: true });
  assert.ok(t.room.d.running); t.room.finish();
  for (let i = 0; i < 5; i++) t.say(1, { t: "computer" });
  assert.equal(t.room.d.seats.length, 6);
  assert.deepEqual(t.room.join("key-5", "Toni"), { error: "full" });
  const c = t.room.d.seats.find((s) => s.type === "computer");
  t.say(1, { t: "level", id: c.id, level: "schwer" }); assert.equal(c.level, "schwer");
  t.say(1, { t: "level", id: c.id, level: "__proto__" }); assert.equal(c.level, "schwer");
  t.say(1, { t: "settings", modus: "raeuber", minimum: 7, ziel: 250, ueberEck: "ja" });
  assert.deepEqual(t.room.d.settings, { modus: "raeuber", minimum: 30, ziel: 250, ueberEck: true });
  t.say(1, { t: "remove", id: 3 }); assert.equal(t.room.d.seats.length, 5);
  t.say(1, { t: "remove", id: 1 }); assert.ok(t.room.seat(1));
  t.room.leave(1);
  assert.equal(t.room.d.host, 1, "only gone briefly, for example to send the link");
  t.wait(LIMIT.host); assert.equal(t.room.d.host, 2);
  t.say(2, { t: "bye" }); assert.equal(t.room.d.host, 1);
  t.room.quit(1); assert.ok(t.room.expired);
  const alone = table(); alone.join("Kim"); alone.say(1, { t: "start" }); assert.ok(!alone.room.d.running, "nobody plays alone");
});
