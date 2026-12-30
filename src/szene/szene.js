// Die 3D-Bühne: Tisch, Requisiten und 110 bewegliche Karten.
// Sie kennt keine Spielregeln. Von außen bekommt jede Karte nur ein Ziel, den Weg dorthin rechnet die Szene.
import { HOLZ_FS, KERZEN, TISCH_FS, VOLLBILD_VS } from "./glsl.js";
import { programm, textur } from "./gl.js";
import { KARTENHOEHE, Kartenbatch } from "./kartenbatch.js";
import { Requisiten } from "./requisiten.js";
import { Kamera, OEFFNUNG } from "./kamera.js";
import { aus, klemme, misch, misch3, qachse, qmal, qmisch, sanft } from "./mathe.js";

export { KARTENHOEHE };
export const TITEL_ORT = [0, 0, -46]; // hier steht das Titelbild, das Spiel findet um den Nullpunkt statt
const KANTE = -52; // hintere Tischkante
const KEIN = [0, 0, 0];

export const DREH = {
  /** flach auf dem Tisch */
  tisch: (gier = 0, verdeckt = false) => wende(qmal(qachse(1, 0, 0, -Math.PI / 2), qachse(0, 0, 1, gier)), verdeckt),
  /** dem Betrachter zugewandt */
  zurKamera: (neigung, roll = 0, verdeckt = false) => wende(qmal(qachse(1, 0, 0, neigung - Math.PI / 2), qachse(0, 0, 1, roll)), verdeckt),
};
const wende = (q, ja) => (ja ? qmal(q, qachse(0, 1, 0, Math.PI)) : q);

export class Szene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.kamera = new Kamera();
    this.zeit = 0;
    this.guete = 1;
    this.karten = Array.from({ length: 110 }, (_, id) => ({
      id, p: [0, -5, 0], q: DREH.tisch(0, true), s: 1, ebene: 0, sichtbar: false,
      rand: KEIN, randZiel: KEIN, hell: 1, hellZiel: 1, woelbung: 0, weg: null, schwebt: 0, schwebZiel: 0,
    }));
    this.hoefe = []; // Lichthöfe unter Kombinationen: { p, q, s, halb, farbe, stark }
    this.funken = [];
    this.staub = Array.from({ length: 16 }, (_, i) => ({ i, x: Math.random(), y: Math.random(), z: Math.random() }));
    this.proBild = null; // Rückruf vor jedem Bild (z. B. zum Ziehen von Karten)
    this.kamerafahrt = null;
    this.starteGL();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.verloren = true; });
    canvas.addEventListener("webglcontextrestored", () => { this.verloren = false; const d = this.requisiten.dinge; this.starteGL(); this.requisiten.dinge = d; if (this.kartenBild) this.ladeAufGrafikkarte(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.starte(); });
  }

  starteGL() {
    const gl = this.canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 fehlt");
    this.gl = gl;
    this.tisch = programm(gl, VOLLBILD_VS, TISCH_FS);
    this.unten = new Kartenbatch(gl);
    this.oben = new Kartenbatch(gl);
    this.requisiten = new Requisiten(gl);
    this.leer = gl.createVertexArray();
    this.backeHolz();
    this.kartenTextur = textur(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([250, 243, 226, 255]));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  backeHolz() {
    const { gl } = this, B = 1024, H = 2048;
    const prog = programm(gl, VOLLBILD_VS, HOLZ_FS);
    this.holz = textur(gl, { wrapS: gl.REPEAT, wrapT: gl.MIRRORED_REPEAT });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, B, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.holz, 0);
    gl.viewport(0, 0, B, H);
    gl.disable(gl.BLEND);
    gl.useProgram(prog.p);
    gl.bindVertexArray(this.leer);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteProgram(prog.p);
    gl.bindTexture(gl.TEXTURE_2D, this.holz);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  async ladeKarten(url) {
    const bild = new Image();
    bild.src = url;
    await bild.decode();
    this.kartenBild = bild;
    this.ladeAufGrafikkarte();
  }
  ladeAufGrafikkarte() {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.kartenTextur);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.kartenBild);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  passeAn() {
    const b = window.innerWidth, h = window.innerHeight;
    this.kamera.breite = b; this.kamera.hoehe = h;
    const d = Math.min(window.devicePixelRatio || 1, 2) * this.guete;
    const x = Math.round(b * d), y = Math.round(h * d);
    if (this.canvas.width !== x || this.canvas.height !== y) { this.canvas.width = x; this.canvas.height = y; }
  }

  // ---------- Bewegung ----------

  /**
   * Gibt einer Karte ein neues Ziel.
   * @param {{p, q, s, ebene, rand?, hell?, woelbung?, schwebt?}} z
   * @param {{dauer?: number, verzug?: number, bogen?: number, sofort?: boolean, beiAnkunft?: Function, beiStart?: Function}} o
   */
  bewege(id, z, o = {}) {
    const k = this.karten[id];
    k.randZiel = z.rand || KEIN;
    k.hellZiel = z.hell ?? 1;
    k.schwebZiel = z.schwebt || 0;
    if (!k.sichtbar || o.sofort || this.ruhig) {
      k.sichtbar = true; k.weg = null;
      k.p = z.p.slice(); k.q = z.q; k.s = z.s; k.ebene = z.ebene; k.woelbung = z.woelbung || 0; k.schwebt = k.schwebZiel;
      if (o.beiAnkunft) o.beiAnkunft();
      return;
    }
    const ziel = k.weg ? k.weg.z : k;
    const weit = Math.hypot(ziel.p[0] - z.p[0], ziel.p[1] - z.p[1], ziel.p[2] - z.p[2]);
    const gedreht = 1 - Math.abs(ziel.q.reduce((a, x, i) => a + x * z.q[i], 0));
    if (weit < 1e-3 && gedreht < 1e-5 && Math.abs(ziel.s - z.s) < 1e-3) {
      if (k.weg) { k.weg.z = z; } else { k.ebene = z.ebene; k.woelbung = z.woelbung || 0; }
      return;
    }
    const strecke = Math.hypot(k.p[0] - z.p[0], k.p[2] - z.p[2]);
    k.weg = {
      z, t: -(o.verzug || 0), dauer: o.dauer || klemme(0.22 + strecke * 0.035, 0.24, 0.6),
      von: null, bogen: o.bogen ?? klemme(strecke * 0.12, 0, 1.6), beiAnkunft: o.beiAnkunft, beiStart: o.beiStart,
    };
  }
  /** Two cards trade places at once. Nobody notices as long as both show their backs. */
  swap(a, b) {
    const x = this.karten[a], y = this.karten[b], old = { ...x };
    Object.assign(x, y, { id: a });
    Object.assign(y, old, { id: b });
  }
  /** Karte ohne Bahn direkt führen (beim Ziehen mit dem Finger) */
  halte(id, p, q, s, ebene, dt) {
    const k = this.karten[id];
    k.weg = null; k.schwebZiel = 1.2;
    const f = 1 - Math.exp(-dt * 22);
    k.p = misch3(k.p, p, f); k.q = qmisch(k.q, q, f); k.s = misch(k.s, s, f); k.ebene = ebene;
  }
  verstecke(id) { const k = this.karten[id]; k.sichtbar = false; k.weg = null; }
  get bewegt() { return this.karten.some((k) => k.weg); }

  fahreKamera(ziel, dauer = 1.4) {
    if (!dauer || this.ruhig) { this.kamera.kopiere(ziel); this.kamerafahrt = null; return; }
    const von = new Kamera();
    von.kopiere(this.kamera);
    this.kamerafahrt = { von, ziel, t: 0, dauer };
  }

  spruehe(p, farbe, n = 14, kraft = 3) {
    if (this.ruhig) return;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * Math.PI * 2, v = kraft * (0.3 + Math.random());
      this.funken.push({ p: p.slice(), v: [Math.cos(w) * v, kraft * (0.5 + Math.random()), Math.sin(w) * v], t: 0, l: 0.6 + Math.random() * 0.7, s: 0.12 + Math.random() * 0.16, farbe });
    }
  }

  /** Alle sichtbaren Karten wirbeln hoch (Rundengewinn) */
  wirbel() {
    if (this.ruhig) return;
    for (const k of this.karten) if (k.sichtbar) {
      k.flug = { v: [(Math.random() - 0.5) * 9, 9 + Math.random() * 12, (Math.random() - 0.5) * 9 - 2], a: [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], w: 5 + Math.random() * 8, t: -Math.random() * 0.5 };
      k.weg = null; k.ebene = 5000 + Math.random() * 100;
    }
  }
  beendeWirbel() { for (const k of this.karten) if (k.flug) { k.flug = null; k.sichtbar = false; } }

  schritt(dt) {
    this.zeit += dt;
    if (this.kamerafahrt) {
      const f = this.kamerafahrt;
      f.t += dt / f.dauer;
      this.kamera.setzeMisch(f.von, f.ziel, sanft(Math.min(1, f.t)));
      if (f.t >= 1) this.kamerafahrt = null;
    }
    const weich = 1 - Math.exp(-dt * 12);
    for (const k of this.karten) {
      if (!k.sichtbar) continue;
      k.rand = misch3(k.rand, k.randZiel, weich);
      k.hell = misch(k.hell, k.hellZiel, weich);
      if (k.flug) {
        k.flug.t += dt;
        if (k.flug.t < 0) continue;
        k.flug.v[1] -= 15 * dt;
        k.p = k.p.map((x, i) => x + k.flug.v[i] * dt);
        const l = Math.hypot(...k.flug.a);
        k.q = qmal(qachse(k.flug.a[0] / l, k.flug.a[1] / l, k.flug.a[2] / l, k.flug.w * dt), k.q);
        k.schwebt = 3;
        if (k.p[1] < -1) { k.sichtbar = false; k.flug = null; }
        continue;
      }
      if (!k.weg) { k.schwebt = misch(k.schwebt, k.schwebZiel, weich); continue; }
      const w = k.weg;
      w.t += dt;
      if (w.t < 0) continue;
      if (!w.von) { w.von = { p: k.p.slice(), q: k.q, s: k.s, w: k.woelbung, sch: k.schwebt }; if (w.beiStart) w.beiStart(); }
      const u = Math.min(1, w.t / w.dauer), e = misch(sanft(u), aus(u), 0.45), h = 4 * u * (1 - u);
      k.p = misch3(w.von.p, w.z.p, e);
      k.p[1] += h * w.bogen;
      k.q = qmisch(w.von.q, w.z.q, e);
      k.s = misch(w.von.s, w.z.s, e);
      k.woelbung = misch(w.von.w, w.z.woelbung || 0, e) + h * 0.12;
      k.schwebt = misch(w.von.sch, w.z.schwebt || 0, e) + h * w.bogen;
      k.ebene = u > 0.72 ? w.z.ebene : Math.max(1000 + w.z.ebene * 0.01, w.z.ebene);
      if (u >= 1) { k.weg = null; if (w.beiAnkunft) w.beiAnkunft(); }
    }
    this.funken = this.funken.filter((f) => {
      f.t += dt; f.v[1] -= 7 * dt;
      f.p = f.p.map((x, i) => x + f.v[i] * dt);
      return f.t < f.l;
    });
  }

  // ---------- Zeichnen ----------

  zeichne() {
    const { gl, kamera: k } = this;
    const fx = OEFFNUNG * (k.breite / k.hoehe), blick = [1, 0, 0, ...k.hoch, ...k.vor];
    const lichter = this.requisiten.lichter(this.zeit, 1.5);
    const L = new Float32Array(KERZEN * 4), F = new Float32Array(KERZEN * 4);
    const nah = (a) => Math.hypot(a[0] - k.ort[0], a[2] - k.ort[2]);
    lichter.sort((a, b) => nah(a) - nah(b)).slice(0, KERZEN).forEach((l, i) => L.set(l, i * 4));
    this.requisiten.fuesse().sort((a, b) => nah(a) - nah(b)).slice(0, KERZEN).forEach((l, i) => F.set(l, i * 4));
    const setzeBlick = (u) => {
      gl.uniformMatrix3fv(u.uBlick, false, blick);
      gl.uniform3fv(u.uKam, k.ort);
      gl.uniform2f(u.uFov, fx, OEFFNUNG);
      if (u.uOrt) gl.uniform3fv(u.uOrt, k.ort);
      if (u.uKerze) gl.uniform4fv(u.uKerze, L);
      if (u.uZeit) gl.uniform1f(u.uZeit, this.zeit);
    };
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.tisch.p);
    setzeBlick(this.tisch.u);
    gl.uniform4fv(this.tisch.u.uFuss, F);
    gl.uniform1f(this.tisch.u.uKante, KANTE);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.holz);
    gl.uniform1i(this.tisch.u.uHolz, 0);
    gl.bindVertexArray(this.leer);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);

    this.sammle(lichter);
    this.unten.zeichne(setzeBlick, this.kartenTextur);
    this.requisiten.zeichne(setzeBlick, this.zeit);
    this.oben.zeichne(setzeBlick, this.kartenTextur);
  }

  sammle(lichter) {
    const { unten, oben, kamera } = this;
    unten.leere(); oben.leere();
    for (const h of this.hoefe) {
      h.jetzt = misch(h.jetzt || 0, h.stark, 0.12);
      unten.lichthof(h.p, h.s, h.q, h.halb, 0.16, h.jetzt, h.farbe);
    }
    const liste = this.karten.filter((k) => k.sichtbar).sort((a, b) => a.ebene - b.ebene);
    const licht = lichter[0] || [0, 5, 0, 1];
    for (const k of liste) {
      const batch = k.ebene >= 1000 ? oben : unten;
      const h = Math.max(0.03, k.schwebt);
      // Schatten: von der nächsten Kerze weg, je höher die Karte, desto weiter und weicher
      const dx = k.p[0] - licht[0], dz = k.p[2] - licht[2], l = Math.hypot(dx, dz) || 1;
      const weg = Math.min(h * (0.35 + Math.min(l, 9) * 0.09), 2.2);
      const p = [k.p[0] + (dx / l) * weg, k.p[1] - k.schwebt * 0.9, k.p[2] + (dz / l) * weg * 0.8 + 0.02];
      batch.schatten(p, k.s, k.q, Math.min(0.05 + h * 0.22, 0.5), klemme(0.62 - h * 0.16, 0.16, 0.6));
      batch.karte(k.p, k.s, k.q, k.id, k.hell, 1, k.rand, k.woelbung);
    }
    const q = DREH.zurKamera(kamera.neigung);
    for (const f of this.funken) oben.punkt(f.p, f.s, q, (1 - f.t / f.l) * 0.9, f.farbe);
    if (!this.ruhig) for (const s of this.staub) {
      const t = this.zeit * 0.05 + s.i, y = (s.y + t * 0.3) % 1;
      const a = Math.sin(y * Math.PI);
      const o = [licht[0] + (s.x - 0.5) * 9 + Math.sin(t * 3 + s.i) * 0.6, y * 4, licht[2] + (s.z - 0.5) * 8 + Math.cos(t * 2.3) * 0.5];
      oben.punkt(o, 0.05 + 0.05 * s.z, q, a * 0.28, [1, 0.72, 0.4]);
    }
  }

  // ---------- Bildschleife ----------

  starte() {
    if (this.laeuft) return;
    this.laeuft = true;
    let vorher = 0, bild = 0, langsam = 0;
    const runde = (jetzt) => {
      if (document.hidden) { this.laeuft = false; return; }
      requestAnimationFrame(runde);
      if (this.verloren) return;
      const roh = vorher ? (jetzt - vorher) / 1000 : 0.016;
      // Flackert nur die Kerze, reicht jedes zweite Bild. Das schont den Akku.
      const still = !this.bewegt && !this.kamerafahrt && !this.funken.length && !this.haltAktiv;
      if (still && ++bild % 2) return;
      vorher = jetzt;
      const dt = Math.min(roh, 0.1);
      if (this.proBild) this.proBild(dt);
      this.schritt(dt);
      this.zeichne();
      // Zu langsam? Dann Auflösung schrittweise senken.
      if (!still && roh > 0.026) langsam++; else langsam = Math.max(0, langsam - 0.5);
      if (langsam > 45 && this.guete > 0.6) { this.guete -= 0.15; langsam = 0; this.passeAn(); }
    };
    requestAnimationFrame(runde);
  }
}
