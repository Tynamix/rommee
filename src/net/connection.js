// Line to the server. If it breaks, it reconnects by itself until you leave the game.
import { server } from "./address.js";

const PULSE = 15000, PATIENCE = 5000; // sign of life, and how long to wait for the reply

export class Connection {
  /** @param {{path: () => string, hello: () => object, onMessage: (m: object) => void, onStatus: (up: boolean) => void}} o */
  constructor(o) {
    Object.assign(this, o);
    this.attempt = 0;
    this.ended = false;
    this.onVisibility = () => {
      if (document.hidden) this.send({ t: "away" });
      else if (this.open) { this.send({ t: "here" }); this.pulse(); } else this.connect();
    };
    this.onOnline = () => { if (!this.open) this.connect(); };
    this.onPagehide = () => this.send({ t: "away" });
    document.addEventListener("visibilitychange", this.onVisibility);
    addEventListener("online", this.onOnline);
    addEventListener("pagehide", this.onPagehide);
    this.connect();
  }
  get open() { return this.ws?.readyState === WebSocket.OPEN; }
  connect() {
    if (this.ended) return;
    this.detach();
    clearTimeout(this.timer);
    const ws = this.ws = new WebSocket(server().replace(/^http/, "ws") + this.path());
    this.timer = setTimeout(() => this.broken(), 10000);
    ws.onopen = () => {
      clearTimeout(this.timer);
      this.send(this.hello());
      if (document.hidden) this.send({ t: "away" });
      this.timer = setTimeout(() => this.pulse(), PULSE);
    };
    ws.onmessage = ({ data }) => {
      if (data === "pong") { clearTimeout(this.timer); this.timer = setTimeout(() => this.pulse(), PULSE); return; }
      if (!this.up) { this.attempt = 0; this.up = true; this.onStatus(true); }
      this.onMessage(JSON.parse(data));
    };
    ws.onclose = ({ code }) => { if (code >= 4001 && code <= 4004) this.end(); else this.broken(); };
  }
  pulse() {
    clearTimeout(this.timer);
    if (!this.open) return;
    this.ws.send("ping");
    this.timer = setTimeout(() => this.broken(), PATIENCE);
  }
  broken() {
    if (this.ended) return;
    this.detach();
    clearTimeout(this.timer);
    this.up = false;
    this.timer = setTimeout(() => this.connect(), Math.min(8000, 500 * 2 ** this.attempt++));
    this.onStatus(false);
  }
  /** Stop listening to an old line. A dead one would otherwise report its end minutes later. */
  detach() {
    const w = this.ws;
    this.ws = null;
    if (!w) return;
    w.onopen = w.onmessage = w.onclose = null;
    try { w.close(); } catch { /* was never open */ }
  }
  send(m) { if (!this.open) return false; this.ws.send(JSON.stringify(m)); return true; }
  end() {
    this.ended = true;
    clearTimeout(this.timer);
    this.detach();
    document.removeEventListener("visibilitychange", this.onVisibility);
    removeEventListener("online", this.onOnline);
    removeEventListener("pagehide", this.onPagehide);
  }
}
