// Switchboard for online games on Cloudflare. Every room is a small program of its own (Durable Object)
// that sleeps while nobody does anything. room.js knows about seats and connections, rommee-room.js about the game.
import { DurableObject } from "cloudflare:workers";
import { RommeeRoom } from "./rommee-room.js";

const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ", CODE = /^[A-Z]{5}$/; // no I, O and Q: too easy to mix up
const SILENCE = 50000; // without a sign of life for this long, a connection counts as dead. Phones report every 15 seconds.
const MAX_MESSAGE = 16000; // a computer's plan for rebuilding a full table takes several thousand characters
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const newCode = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join("");
const error = (kind) => JSON.stringify({ t: "error", kind });

export default {
  /** /new opens a room, /room/ABCDE enters it. Both directly as a WebSocket. */
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response(path === "/" ? "Rommé: Der Server läuft." : "Nicht gefunden", { status: path === "/" ? 200 : 404 });
    if (!env.ALLOWED.split(" ").includes(request.headers.get("Origin"))) return new Response("Diese Seite darf den Server nicht benutzen.", { status: 403 });
    const room = (code) => env.ROOM.get(env.ROOM.idFromName(code), { locationHint: "weur" });
    if (path === "/new") {
      for (let i = 0; i < 5; i++) { const code = newCode(), r = room(code); if (await r.open(code)) return r.fetch(request); }
      return new Response("Kein freier Raum", { status: 503 });
    }
    const code = path.match(/^\/room\/([A-Za-z]{5})$/)?.[1].toUpperCase();
    return code && CODE.test(code) ? room(code).fetch(request) : new Response("Nicht gefunden", { status: 404 });
  },
};

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // does not wake the room
    const d = ctx.storage.kv.get("room");
    this.room = d ? this.revive(d) : null;
  }
  revive(d) {
    return new RommeeRoom(d, { random, send: (id, m) => { const text = JSON.stringify(m); for (const ws of this.sockets(id)) this.push(ws, text); } });
  }
  sockets(id) { return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && ws.deserializeAttachment()?.id === id); }
  push(ws, text) { try { ws.send(text); } catch { /* just closed, webSocketClose reports it */ } }
  close(ws, code, reason) { ws.serializeAttachment(null); try { ws.close(code, reason); } catch { /* already closed */ } }

  open(code) {
    if (this.room) return false;
    this.room = this.revive(RommeeRoom.create(code, Date.now()));
    return true;
  }
  fetch() {
    const { 0: phone, 1: here } = new WebSocketPair();
    this.ctx.acceptWebSocket(here);
    if (!this.room) { this.push(here, error("unknown")); this.close(here, 4004, "unknown"); }
    return new Response(null, { status: 101, webSocket: phone });
  }

  async webSocketMessage(ws, text) {
    let m;
    try { m = typeof text === "string" && text.length < MAX_MESSAGE ? JSON.parse(text) : null; } catch { m = null; }
    if (!m || typeof m !== "object") return;
    if (!this.room) { this.push(ws, error("unknown")); this.close(ws, 4004, "unknown"); return; }
    const id = ws.deserializeAttachment()?.id;
    if (m.t === "hello") {
      if (id || typeof m.key !== "string" || m.key.length < 16 || m.key.length > 64) return;
      const { room } = this, seat = room.idFor(m.key, m.name);
      for (const old of this.sockets(seat)) { this.push(old, error("elsewhere")); this.close(old, 4001, "elsewhere"); }
      ws.serializeAttachment({ id: seat, since: Date.now() });
      const result = room.join(m.key, m.name);
      if (result.error) { this.push(ws, error(result.error)); this.close(ws, 4003, result.error); }
    } else if (id) {
      this.room.receive(id, m);
      if (m.t === "bye") this.close(ws, 1000, "bye");
    }
    await this.save();
  }
  async webSocketClose(ws) { await this.disconnected(ws); }
  async webSocketError(ws) { await this.disconnected(ws); }
  async disconnected(ws) {
    const id = ws.deserializeAttachment()?.id;
    if (!id || !this.room) return;
    ws.serializeAttachment(null);
    if (this.sockets(id).length) return; // has reconnected in the meantime
    this.room.leave(id);
    await this.save();
  }

  async alarm() {
    if (!this.room) return;
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a?.id) continue;
      const last = Math.max(a.since, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (now - last > SILENCE && this.room.seat(a.id)?.here) { this.close(ws, 4008, "silent"); if (!this.sockets(a.id).length) this.room.leave(a.id); }
    }
    this.room.wake();
    await this.save();
  }
  /** After every change: write everything down and set the alarm. Abandoned rooms vanish completely. */
  async save() {
    if (this.room.expired) {
      for (const ws of this.ctx.getWebSockets()) this.close(ws, 4004, "unknown");
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    this.ctx.storage.kv.put("room", this.room.d);
    await this.ctx.storage.setAlarm(this.room.wakeAt);
  }
}
