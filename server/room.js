// A room for an online game: who is in, who may do what, who fills in for whom.
// Knows neither Cloudflare nor the network nor the rules of a game. A game extends `Room` and fills in the methods at the bottom.
// `d` is plain JSON and survives every restart.

/** Milliseconds */
export const LIMIT = {
  think: 6000, // a phone may think this long for a computer opponent
  substitute: 45000, // then the computer plays for someone without a connection
  host: 90000, // then someone else becomes host of the waiting room
  check: 60000, // how often to check that everybody is still there
  remove: 24 * 3600e3,
};

const clean = (name) => (typeof name === "string" ? name.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 12).trim() : "");

export class Room {
  static minSeats = 2;
  static maxSeats = 6;
  static settings = {};
  static create(code, now) {
    return { version: 1, code, seats: [], nextId: 1, host: null, settings: { ...this.settings }, running: false, game: 0, nr: 0, S: null, ready: [], thinking: null, deadline: null, touched: now };
  }

  /** @param {{send: (id: number, m: object) => void, now?: () => number, random?: () => number}} o */
  constructor(d, { send, now = Date.now, random = Math.random }) { this.d = d; this.send = send; this.now = now; this.random = random; }

  get humans() { return this.d.seats.filter((s) => s.type === "human"); }
  get present() { return this.humans.filter((s) => s.here); }
  get full() { return this.d.seats.length >= this.constructor.maxSeats; }
  seat(id) { return this.d.seats.find((s) => s.id === id); }

  // ---------- Coming and going ----------

  /** Opening the same link in another browser means a new key. Then the name counts, but only while the seat is abandoned. */
  abandoned(name) { return this.humans.find((s) => !s.here && s.name.toLowerCase() === name.toLowerCase()); }
  /** Which id would this key and name get? That way the connection is known before the first message goes out. */
  idFor(key, name) { return (this.d.seats.find((s) => s.key === key) || this.abandoned(clean(name)))?.id ?? this.d.nextId; }
  /** @returns {{id: number} | {error: "name"|"running"|"full"}} */
  join(key, name) {
    const { d } = this;
    name = clean(name);
    let s = d.seats.find((x) => x.key === key) || this.abandoned(name);
    if (!s) {
      if (d.running) return { error: "running" };
      if (this.full) return { error: "full" };
      if (!name) return { error: "name" };
      s = { id: d.nextId++, type: "human", name: this.freeName(name) };
      d.seats.push(s);
      d.host ??= s.id;
    }
    s.key = key;
    this.arrive(s.id);
    return { id: s.id };
  }
  freeName(name, except) {
    const taken = (n) => this.d.seats.some((s) => s.id !== except && s.name.toLowerCase() === n.toLowerCase());
    if (!taken(name)) return name;
    for (let i = 2; ; i++) { const n = `${name.slice(0, 10)} ${i}`; if (!taken(n)) return n; }
  }
  arrive(id) {
    const s = this.seat(id);
    if (!s) return;
    s.here = true; s.substituted = false; s.since = this.now();
    this.tell();
    if (this.d.running) this.sendState(s);
    this.drive();
  }
  /** Connection lost or phone locked */
  leave(id) {
    const s = this.seat(id);
    if (!s || !s.here) return;
    s.here = false; s.since = this.now();
    this.tell();
    this.drive();
  }
  /** Left on purpose: make room at once */
  quit(id) {
    const { d } = this, s = this.seat(id);
    if (!s) return;
    s.here = false; s.since = this.now();
    if (d.running) s.substituted = true;
    else this.remove(s);
    this.tell();
    this.drive();
  }
  remove(s) {
    const { d } = this;
    d.seats = d.seats.filter((x) => x !== s);
    if (d.host === s.id) d.host = (this.present[0] || this.humans[0])?.id ?? null;
  }

  // ---------- Messages from phones ----------

  receive(id, m) {
    const { d } = this, s = this.seat(id);
    if (!s) return;
    const hosting = d.host === id && !d.running;
    switch (m.t) {
      case "here": this.arrive(id); return;
      case "away": this.leave(id); return;
      case "bye": this.quit(id); return;
      case "name": {
        const n = clean(m.name);
        if (d.running || !n) return;
        s.name = this.freeName(n, id);
        break;
      }
      case "computer":
        if (!hosting || this.full) return;
        d.seats.push({ id: d.nextId++, type: "computer", ...this.newComputer() });
        break;
      case "level": {
        const c = this.seat(m.id);
        if (!hosting || c?.type !== "computer" || !this.constructor.levels.includes(m.level)) return;
        c.level = m.level;
        break;
      }
      case "remove": {
        const other = this.seat(m.id);
        if (!hosting || !other || other === s) return;
        if (other.here) this.send(other.id, { t: "error", kind: "removed" });
        this.remove(other);
        break;
      }
      case "settings": if (!hosting) return; this.applySettings(m); break;
      case "start": if (hosting && d.seats.length >= this.constructor.minSeats) this.start(); return;
      case "answer":
        if (d.running && d.thinking?.nr === m.nr && d.thinking.helper === id) { this.playComputer(m.answer); this.drive(); }
        return;
      case "ready": if (d.running && this.betweenRounds && !d.ready.includes(id)) { d.ready.push(id); this.drive(); } return;
      default: if (d.running) this.play(s, m); return;
    }
    this.tell();
  }

  // ---------- Game ----------

  start() {
    const { d } = this;
    d.running = true; d.game++; d.nr++; d.ready = []; d.thinking = null;
    for (const s of d.seats) s.substituted = false;
    this.newGame();
    this.tell();
    for (const s of this.present) this.sendState(s, { fresh: true });
    this.drive();
  }
  /** Something happened on the table */
  progress() { const { d } = this; d.nr++; d.thinking = null; d.touched = this.now(); }
  finish() { this.d.running = false; this.tell(); }

  /** Moves the game on to the point where somebody is asked, and remembers when to look again */
  drive() {
    const { d } = this, now = this.now(), later = (kind, at) => { d.deadline = { kind, at }; };
    for (;;) {
      d.deadline = null;
      if (!this.present.length) { d.thinking = null; return; } // nobody is watching: pause
      if (!d.running) {
        const h = this.seat(d.host);
        if (h && !h.here) later("host", h.since + LIMIT.host);
        return;
      }
      if (this.betweenRounds) {
        const open = this.present.filter((s) => !d.ready.includes(s.id));
        if (open.length) { for (const s of this.present) this.send(s.id, { t: "waiting", for: open.map((x) => d.seats.indexOf(x)) }); later("check", now + LIMIT.check); return; }
        d.nr++; d.ready = [];
        this.nextRound();
        for (const s of this.present) this.sendState(s, { fresh: true });
        continue;
      }
      const s = d.seats[this.turn];
      if (s.type === "human" && !s.substituted) {
        if (s.here) later("check", now + LIMIT.check); else later("substitute", s.since + LIMIT.substitute);
        return;
      }
      // For people who are away the server plays itself: their cards are nobody else's business.
      if (s.type === "human") { this.playSubstitute(); continue; }
      const old = d.thinking, helper = this.present.find((x) => x.id === old?.helper) || this.present.find((x) => x.id === d.host) || this.present[0];
      if (!old || old.nr !== d.nr || old.helper !== helper.id) {
        d.thinking = { nr: d.nr, helper: helper.id, until: now + LIMIT.think };
        this.send(helper.id, { t: "think", nr: d.nr, ...this.question() });
      }
      later("think", d.thinking.until);
      return;
    }
  }
  /** A deadline has passed */
  wake() {
    const { d } = this, f = d.deadline;
    if (!f || f.at > this.now()) return;
    if (f.kind === "think") this.playSubstitute();
    if (f.kind === "substitute") { d.seats[this.turn].substituted = true; this.tell(); }
    if (f.kind === "host") { d.host = this.present[0].id; this.tell(); }
    this.drive();
  }
  get expired() { return this.now() >= this.d.touched + LIMIT.remove || !this.humans.length; }
  get wakeAt() { return Math.min(this.d.deadline?.at ?? Infinity, this.d.touched + LIMIT.remove); }

  /** Tells everybody who is in the room. Keys stay here. */
  tell() {
    const { d } = this;
    d.touched = this.now();
    const seats = d.seats.map(({ id, type, name, here, substituted, level }) => ({ id, type, name, level, here: type === "computer" || !!here, substituted: !!substituted }));
    for (const s of this.present) this.send(s.id, { t: "room", code: d.code, me: s.id, host: d.host, running: d.running, nr: d.nr, settings: d.settings, seats });
  }

  // ---------- To be filled in by the game ----------

  static levels = [];
  /** @returns {{name: string, level: string}} */
  newComputer() { throw new Error("missing"); }
  applySettings() {}
  /** Sets d.S from d.seats and d.settings */
  newGame() { throw new Error("missing"); }
  nextRound() { throw new Error("missing"); }
  /** Is the round over while the game goes on? */
  get betweenRounds() { return false; }
  /** Index of the seat that is asked */
  get turn() { throw new Error("missing"); }
  /** A message from a phone that wants to do something in the game */
  play() { throw new Error("missing"); }
  /** What a phone needs to think for the computer opponent: { ask, view } */
  question() { throw new Error("missing"); }
  playComputer() { throw new Error("missing"); }
  /** Plays for whoever is asked, quickly and without help */
  playSubstitute() { throw new Error("missing"); }
  sendState() { throw new Error("missing"); }
}
