// Rommé in a room: which moves are allowed and who may see which cards. The rules themselves are the ones from src/regeln.
import * as R from "../src/regeln/spiel.js";
import { pruefe } from "../src/regeln/kombination.js";
import { ANZAHL } from "../src/regeln/karten.js";
import { beendeZug, quickPlan, sicht, wendeAn } from "../src/ki/gegner.js";
import { COMPUTER_NAMES, LEVELS } from "../src/ki/names.js";
import { Room } from "./room.js";

const MAX_STEPS = 150; // that many steps back are kept within one turn
const CHOICES = { modus: ["normal", "raeuber"], minimum: [0, 30, 40], ziel: [0, 250, 500], ueberEck: [true, false] };

/** The game as seat `me` may see it: other hands and the stack only as a number of cards */
export function viewFor(S, me) {
  const zug = S.dran === me ? S.zug : { ...S.zug, gezogen: null, verlauf: [] };
  return { ...S, zug, stapel: S.stapel.map(() => null), spieler: S.spieler.map((s, i) => (i === me ? s : { ...s, hand: s.hand.map(() => null) })) };
}

// ---------- Input from phones: only well-formed things get through ----------

const isCard = (k) => Number.isInteger(k) && k >= 0 && k < ANZAHL;
const cardList = (l) => (Array.isArray(l) && l.length > 0 && l.length <= ANZAHL && l.every(isCard) && new Set(l).size === l.length ? l.slice() : null);
function target(z) {
  if (z?.typ === "neu" || z?.typ === "hand") return { typ: z.typ };
  if (z?.typ !== "gruppe") return null;
  return { typ: "gruppe", id: Number.isInteger(z.id) ? z.id : null, mit: isCard(z.mit) ? z.mit : null, seite: z.seite === "links" ? "links" : "rechts", joker: isCard(z.joker) ? z.joker : undefined };
}
function plannedAction(a) {
  if (a?.art === "bewege") {
    const karten = cardList(a.karten), ziel = target(a.ziel);
    return karten && ziel && ziel.typ !== "hand" ? { art: "bewege", karten, ziel } : null;
  }
  if (a?.art !== "tisch" || !Array.isArray(a.tisch) || a.tisch.length > ANZAHL) return null;
  const tisch = a.tisch.map((g) => ({ id: Number.isInteger(g?.id) ? g.id : null, karten: cardList(g?.karten) }));
  return tisch.every((g) => g.karten) ? { art: "tisch", tisch } : null;
}

export class RommeeRoom extends Room {
  static minSeats = R.MIN_SPIELER;
  static maxSeats = R.MAX_SPIELER;
  static settings = { modus: "normal", minimum: 30, ziel: 500, ueberEck: true };
  static levels = LEVELS.map(([l]) => l);

  newComputer() { return { name: COMPUTER_NAMES.find((n) => this.freeName(n) === n), level: "mittel" }; }
  applySettings(m) { for (const [k, values] of Object.entries(CHOICES)) if (values.includes(m[k])) this.d.settings[k] = m[k]; }
  newGame() {
    const { d } = this;
    d.S = R.neuesSpiel({ ...d.settings, spieler: d.seats.map((s) => ({ name: s.name, typ: s.type === "human" ? "mensch" : "computer", stufe: s.level })) }, this.random);
  }
  nextRound() { R.neueRunde(this.d.S, this.random); }
  get betweenRounds() { return this.d.S.phase === "ende"; } // after the last round the game is no longer running
  get turn() { return this.d.S.dran; }

  // ---------- Moves by people ----------

  play(s, m) {
    const { d } = this, me = d.seats.indexOf(s);
    if (m.t === "order") return this.order(d.S.spieler[me], m);
    if (m.t !== "move") return;
    const allowed = d.S.phase !== "ende" && d.S.dran === me && m.nr === d.nr + 1;
    const event = allowed && this.perform(m);
    // Too late, twice or forbidden: the phone gets the real state and recovers
    if (!event) { this.sendState(s, { forced: true }); return; }
    this.publish({ who: me, ...event }, s);
    this.drive();
  }
  /** Arranging your own hand is always possible and nobody else's business */
  order(p, m) {
    const hand = cardList(m.hand);
    if (!hand || hand.length !== p.hand.length || hand.some((k) => !p.hand.includes(k)) || !["reihen", "saetze", "frei"].includes(m.sort)) return;
    p.hand = hand; p.sortierung = m.sort;
  }
  /** @returns {object|null} what the others get to know about it, or null if it was not allowed */
  perform(m) {
    const { S } = this.d;
    if (m.do === "draw") return this.draw(m.from === "ablage" ? "ablage" : "stapel");
    if (m.do === "undo") return R.zurueck(S).ok ? { kind: "undo" } : null;
    if (m.do === "discard") return isCard(m.card) && R.abwerfen(S, m.card).ok ? { kind: "discard", card: m.card } : null;
    if (m.do !== "lay" || S.zug.verlauf.length >= MAX_STEPS) return null;
    const karten = cardList(m.cards), ziel = target(m.to);
    if (!karten || !ziel) return null;
    if (ziel.typ === "hand" && karten.every((k) => R.amZug(S).hand.includes(k))) return null; // that is `order`
    const fromTable = karten.some((k) => !R.amZug(S).hand.includes(k));
    const e = R.bewege(S, karten, ziel);
    return e.ok ? { kind: ziel.typ === "hand" ? "back" : fromTable ? "rebuild" : e.joker !== undefined ? "swap" : ziel.typ === "neu" ? "lay" : "add" } : null;
  }
  draw(from) {
    const e = R.ziehen(this.d.S, from, this.random);
    if (!e.ok) return null;
    return { kind: "draw", from, card: from === "ablage" ? e.karte : null, empty: e.karte === null, shuffled: !!e.gemischt };
  }

  // ---------- Moves by the computer ----------

  question() {
    const { S } = this.d;
    return { ask: S.phase === "ziehen" ? "stapel" : "plan", view: sicht(S) };
  }
  playComputer(answer) {
    const { S } = this.d;
    if (S.phase === "ziehen") this.publish({ who: S.dran, ...(this.draw(answer === "ablage" ? "ablage" : "stapel") || this.draw("stapel")) });
    else if (answer && Array.isArray(answer.aktionen)) this.playPlan(answer);
    else this.playSubstitute();
  }
  playSubstitute() {
    const { S } = this.d;
    if (S.phase === "ziehen") { this.publish({ who: S.dran, ...this.draw("stapel") }); return; }
    // Left in the middle of rebuilding: start the turn over
    if (S.tisch.some((g) => !pruefe(g.karten, S.ueberEck))) {
      while (R.zurueck(S).ok);
      this.publish({ who: S.dran, kind: "undo" });
      return;
    }
    this.playPlan(quickPlan(sicht(S)));
  }
  playPlan({ aktionen, abwurf }) {
    const { S } = this.d, who = S.dran;
    for (const raw of aktionen.slice(0, ANZAHL)) {
      const a = plannedAction(raw);
      if (!a || !wendeAn(S, a).ok) break;
      this.publish({ who, kind: a.art === "tisch" ? "rebuild" : a.ziel.typ === "neu" ? "lay" : a.ziel.joker !== undefined ? "swap" : "add" });
    }
    const { karte } = beendeZug(S, isCard(abwurf) ? abwurf : -1);
    this.publish({ who, kind: "discard", card: karte });
  }

  // ---------- Information ----------

  /** After every step: everybody gets the new state. `actor` already played the step on their own phone. */
  publish(event, actor = null) {
    const { d } = this, over = d.S.phase === "ende";
    this.progress();
    for (const s of this.present) {
      if (s !== actor) this.sendState(s, { event });
      else if (over) this.sendState(s, { forced: true }); // only the server can count the points
      else if (event.kind === "draw" && event.from === "stapel") this.sendState(s, { event }); // only the server knows the card
    }
    if (over && d.S.ergebnis.vorbei) this.finish();
  }
  sendState(s, { event = null, fresh = false, forced = false } = {}) {
    const { d } = this, me = d.seats.indexOf(s);
    this.send(s.id, { t: "state", game: d.game, nr: d.nr, me, fresh, forced, event, S: viewFor(d.S, me), ready: d.ready.includes(s.id) });
  }
}
