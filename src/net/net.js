// Online game on this phone: enters a room, remembers it and passes on what the server sends.
import { ladeEinstellungen, loadRoom, merkeEinstellungen, rememberRoom } from "../speicher.js";
import { NetGame } from "./net-game.js";
import { Connection } from "./connection.js";

const ERRORS = {
  unknown: "Diesen Raum gibt es nicht mehr.", running: "Dort wird gerade gespielt. Danach kannst du dazukommen.", full: "Der Raum ist voll.",
  name: "Bitte gib deinen Namen ein.", removed: "Du bist nicht mehr in diesem Raum.", elsewhere: "Du spielst in einem anderen Fenster weiter.",
};
const codeFromLink = () => location.hash.match(/^#raum=([a-z]{5})$/i)?.[1].toUpperCase() ?? null;
export const linkTo = (code) => `${location.origin}${location.pathname}#raum=${code}`;

export class Net {
  room = null; connection = null; game = null; connected = false; error = "";

  /** @param {{ansicht, denker, showStart: () => void, showGame: () => void, redraw: () => void}} o */
  constructor(o) {
    Object.assign(this, o);
    const e = ladeEinstellungen();
    this.name = e.name || (e.plaetze?.find?.((p) => p.typ === "mensch")?.name ?? "");
    this.key = e.device || Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
    if (!e.device) merkeEinstellungen({ device: this.key });
    this.invitation = codeFromLink();
    addEventListener("hashchange", () => {
      const c = codeFromLink();
      if (!c || c === this.code) return;
      if (this.active) this.leave();
      this.invitation = c;
      this.showStart();
    });
    // The phone may only go to sleep once nobody has tapped here for a while
    addEventListener("pointerdown", () => this.stayAwake(), { capture: true });
  }
  get active() { return !!this.connection; }
  /** The room this phone was in last */
  get remembered() { return loadRoom(); }
  get hosting() { return !!this.room && this.room.host === this.room.me; }
  setName(n) { this.name = n; merkeEinstellungen({ name: n }); }

  /** @param {object} settings what the new room starts with */
  open(settings) { this.initial = settings; this.connect(null); }
  join(code) { this.initial = null; this.connect(code); }
  connect(code) {
    this.connection?.end();
    this.code = code; this.room = null; this.error = ""; this.connected = false;
    this.connection = new Connection({
      path: () => (this.code ? `/room/${this.code}` : "/new"),
      hello: () => ({ t: "hello", key: this.key, name: this.name.trim() }),
      onMessage: (m) => this.receive(m),
      onStatus: (up) => { this.connected = up; document.body.classList.toggle("offline", !up && !!this.room); if (!this.game) this.redraw(); },
    });
    this.redraw();
  }
  send(m) { return !!this.connection?.send(m); }

  receive(m) {
    if (m.t === "room") {
      this.room = m; this.code = m.code; this.invitation = null;
      rememberRoom({ code: m.code, time: Date.now() });
      if (codeFromLink() !== m.code) history.replaceState(null, "", linkTo(m.code));
      if (this.initial) { this.send({ t: "settings", ...this.initial }); this.initial = null; }
      if (!this.game) this.redraw();
      else if (m.running) this.game.setSeats(m.seats);
      else if (!this.game.isAt(m.nr)) this.toRoom(); // the game ended while this phone had no connection
    }
    if (m.t === "state") {
      if (!this.game) {
        this.game = new NetGame(this.ansicht, { send: (x) => this.send(x), toRoom: () => this.toRoom() });
        this.game.connected = () => !!this.connection?.open;
        this.showGame();
        this.stayAwake();
      }
      this.game.seats = this.room.seats;
      this.game.receive(m);
    }
    if (m.t === "waiting") this.game?.setWaiting(m.for);
    if (m.t === "think") this.think(m);
    if (m.t === "error") this.end(ERRORS[m.kind] || "Das hat nicht geklappt.", m.kind === "elsewhere" || m.kind === "running");
  }
  /** This phone thinks for a computer opponent */
  async think({ nr, ask, view }) {
    let answer = await this.denker.compute(ask, view);
    // The plan also contains intermediate states that nobody needs over there
    if (ask === "plan") answer = { abwurf: answer.abwurf, aktionen: answer.aktionen.map(({ art, karten, ziel, tisch }) => (art === "tisch" ? { art, tisch } : { art, karten, ziel })) };
    this.send({ t: "answer", nr, answer });
  }
  /** Game over, the room stays */
  toRoom() { this.game?.verlasse(); this.game = null; this.showStart(); }
  /** Leave on purpose. In a running game the computer takes over, and you can come back at any time. */
  leave() { this.send({ t: "bye" }); this.end("", !!this.room?.running); }
  end(error, remember) {
    this.connection?.end();
    this.connection = null; this.room = null; this.error = error; this.invitation = null; this.code = null;
    document.body.classList.remove("offline");
    if (!remember) rememberRoom(null);
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    this.toRoom();
    this.release();
  }

  async stayAwake() {
    if (!this.game || !navigator.wakeLock || document.hidden) return;
    clearTimeout(this.awakeTimer);
    this.awakeTimer = setTimeout(() => this.release(), 5 * 60e3);
    if (this.lock && !this.lock.released) return;
    try { this.lock = await navigator.wakeLock.request("screen"); } catch { this.lock = null; }
  }
  release() { this.lock?.release().catch(() => {}); this.lock = null; }
}
