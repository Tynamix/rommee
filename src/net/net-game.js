// Leads through an online game on this phone. The server decides. Your own steps show at once and are checked there.
// Counterpart to partie.js, the view hardly notices the difference.
import * as R from "../regeln/spiel.js";
import { langname, sortiere } from "../regeln/karten.js";
import { fill } from "./mirror.js";

const wait = (s) => new Promise((f) => setTimeout(f, s * 1000));
const PAUSE = { draw: 0.45, discard: 0.65 }, PAUSE_LAY = 0.75; // the computer takes its time so that everybody can follow
const NO_LINE = { ok: false, fehler: "Keine Verbindung. Gleich geht es weiter." };

export class NetGame {
  online = true; verdeckt = false; mehrereMenschen = false;
  S = null; nr = 0; game = 0; blick = 0; run = 0;
  frisch = new Set();
  queue = []; // states from the server that have not been shown yet
  pending = false; // asked for a card from the stack
  ready = false; waitingFor = []; seats = [];

  /** @param {{send: (m: object) => boolean, toRoom: () => void}} o */
  constructor(ansicht, { send, toRoom }) { this.ansicht = ansicht; this.send = send; this.toRoom = toRoom; }

  get spieler() { return R.amZug(this.S); }
  get amZug() { return this.S.phase !== "ende" && this.S.dran === this.blick && !this.pending && !this.queue.length; }
  /** Does the state here match what the server played last? */
  isAt(nr) { return !!this.S && nr === this.nr + this.queue.length; }
  away(i) { const s = this.seats[i]; return !!s && !s.here; }
  /** What to say while someone else is playing */
  get waitText() {
    const { S } = this, { name, typ } = this.spieler;
    if (this.pending || S.dran === this.blick) return "";
    return typ === "computer" ? `${name} überlegt …` : this.away(S.dran) ? `${name} ist gerade offline.` : `${name} ist dran.`;
  }
  setSeats(seats) { this.seats = seats; if (this.S) this.ansicht.zeigeMeldung(); }

  // ---------- From the server ----------

  receive(m) {
    if (!this.S || m.fresh || m.forced || m.game !== this.game) return this.jump(m);
    if (m.event) {
      if (m.nr <= this.nr) return;
      if (m.nr !== this.nr + this.queue.length + 1) return this.jump(m); // missed something, but every state is complete
      this.queue.push(m);
      return void this.work();
    }
    // After reconnecting: nothing happened in the meantime, or straight to the current state
    if (!this.isAt(m.nr) || this.queue.length > 3) return this.jump(m);
    if (this.pending) { this.pending = false; this.ansicht.zeige(); }
  }
  /** Straight to a state without showing the steps in between */
  jump(m) {
    const first = !this.S, fresh = m.fresh || m.game !== this.game, run = ++this.run;
    this.queue = []; this.working = false; this.pending = false; this.waitingFor = [];
    if (fresh || first) this.frisch = new Set();
    if (fresh || first || m.S.phase !== "ende") this.ansicht.dialoge.schliesseErgebnis();
    this.game = m.game;
    this.take(m, fresh ? null : this.S);
    this.ready = m.ready;
    this.ansicht.wahl.clear();
    if (!m.fresh) { this.ansicht.zeige({ sofort: first }); return this.settle(run, first ? 0 : 1.1); }
    this.ansicht.klang("mischen");
    this.working = true; // whatever arrives while dealing waits
    this.ansicht.gibKarten().then(() => { if (run !== this.run) return; this.working = false; this.settle(run); this.work(); });
  }
  take(m, old) {
    this.blick = m.me; this.nr = m.nr;
    const S = fill(m.S, m.me, old, m.event, (a, b) => this.ansicht.szene.swap(a, b));
    if (old) {
      const before = new Set(old.tisch.flatMap((g) => g.karten));
      if (m.event && m.event.who !== m.me) S.tisch.flatMap((g) => g.karten).forEach((k) => { if (!before.has(k)) this.frisch.add(k); });
      this.keepOrder(old.spieler[m.me], S.spieler[m.me]);
    }
    this.S = S;
  }
  /** My hand stays the way I arranged it */
  keepOrder(old, mine) {
    const kept = old.hand.filter((k) => mine.hand.includes(k)), added = mine.hand.filter((k) => !old.hand.includes(k));
    mine.sortierung = old.sortierung;
    mine.hand = added.length && old.sortierung !== "frei" ? sortiere([...kept, ...added], old.sortierung) : [...kept, ...added];
  }

  /** Shows what others do, one step after the other */
  async work() {
    if (this.working) return;
    this.working = true;
    const run = this.run;
    while (this.queue.length) {
      const m = this.queue[0], { who, kind } = m.event;
      if (who !== this.blick && (this.S.spieler[who].typ === "computer" || this.away(who))) await wait(PAUSE[kind] ?? PAUSE_LAY);
      if (run !== this.run) return;
      this.queue.shift();
      this.pending = false;
      this.take(m, this.S);
      this.announce(m.event);
      this.ansicht.zeige();
    }
    this.working = false;
    this.settle(run, 1.1);
  }
  announce({ who, kind, from, card, empty, shuffled }) {
    const { ansicht } = this, { name } = this.S.spieler[who];
    ansicht.klang(shuffled ? "mischen" : kind === "draw" || kind === "undo" || kind === "back" ? "gleiten" : "legen");
    if (who === this.blick) { if (empty) ansicht.melde("Es sind keine Karten mehr zum Ziehen da."); return; }
    ansicht.melde({
      draw: from === "ablage" ? `${name} nimmt ${langname(card ?? 0)}.` : `${name} zieht.`,
      lay: `${name} legt aus.`, add: `${name} legt an.`, swap: `${name} tauscht einen Joker.`, rebuild: `${name} baut um.`,
      back: `${name} nimmt zurück.`, undo: `${name} nimmt zurück.`, discard: `${name} wirft ${langname(card ?? 0)} ab.`,
    }[kind]);
  }
  /** Everything shown: is it my turn, or is the round over? */
  async settle(run, delay = 0) {
    const { S, ansicht } = this;
    if (S.phase === "ende") {
      if (!S.ergebnis || this.shownResult === this.nr) return;
      await wait(delay);
      if (run !== this.run || this.S !== S) return;
      this.shownResult = this.nr;
      ansicht.ergebnis(S.ergebnis);
      return;
    }
    const turn = this.amZug && S.phase === "ziehen" ? this.nr : null;
    if (turn === null || turn === this.turn) return;
    this.turn = turn;
    ansicht.klang("dran");
    navigator.vibrate?.(40);
  }
  setWaiting(list) { this.waitingFor = list; this.ansicht.dialoge.zeigeWarten(this.waitNames); }
  get waitNames() { return this.waitingFor.filter((i) => i !== this.blick).map((i) => this.S.spieler[i].name); }

  // ---------- My own moves ----------

  act(action, move, sound) {
    const { ansicht } = this;
    if (!this.amZug) return { ok: false, fehler: "Du bist gerade nicht dran." };
    // Ask first, then play: without a connection nothing changes here
    const e = this.connected() ? action(this.S) : NO_LINE;
    if (e.ok) {
      this.send({ t: "move", nr: ++this.nr, ...move });
      ansicht.klang(sound);
      ansicht.zeige();
    } else if (e.fehler) { ansicht.klang("fehler"); ansicht.melde(e.fehler, "fehler"); }
    return e;
  }
  connected = () => true;
  ziehen(from) {
    if (from === "ablage") return this.act((S) => R.ziehen(S, from), { do: "draw", from }, "gleiten");
    if (!this.amZug || this.S.phase !== "ziehen") return { ok: false };
    if (!this.send({ t: "move", nr: this.nr + 1, do: "draw", from })) { this.ansicht.klang("fehler"); this.ansicht.melde(NO_LINE.fehler, "fehler"); return NO_LINE; }
    this.pending = true; // only the server knows the card
    this.ansicht.zeige();
    return { ok: true };
  }
  bewege(cards, to) {
    const e = this.act((S) => R.bewege(S, cards, to), { do: "lay", cards, to }, to.typ === "hand" ? "gleiten" : "legen");
    if (e.ok && e.joker !== undefined) { this.ansicht.klang("auslegen"); this.ansicht.melde("Joker getauscht, er ist jetzt auf deiner Hand."); }
    return e;
  }
  zurueck() { return this.act(R.zurueck, { do: "undo" }, "gleiten"); }
  abwerfen(card) {
    return this.act((S) => {
      const points = S.spieler.map((s) => s.punkte), e = R.abwerfen(S, card);
      if (!e.ok) return e;
      this.frisch = new Set();
      if (e.ende) { S.spieler.forEach((s, i) => { s.punkte = points[i]; }); S.runden.pop(); S.ergebnis = null; } // only the server can count the points
      return e;
    }, { do: "discard", card }, "legen");
  }
  /** Arranging your own hand is always possible, even while others are playing. */
  ordneHand(action) {
    const p = this.S.spieler[this.blick];
    action(p);
    this.send({ t: "order", hand: p.hand, sort: p.sortierung });
    this.ansicht.zeige();
  }
  /** Seen the result */
  neueRunde() { this.ready = true; this.send({ t: "ready" }); }
  verlasse() { this.run++; this.queue = []; }
}
