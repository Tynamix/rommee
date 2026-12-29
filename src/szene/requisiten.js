// Kerzen, Teelicht und Becher. Jedes Ding hat einen Ort auf dem Tisch und eine Größe.
import { FLAMME_FS, FLAMME_VS, KOERPER_FS, KOERPER_VS } from "./glsl.js";
import { drehkoerper, programm } from "./gl.js";

const STOFF = { wachs: 0, metall: 1, glas: 2, keramik: 3, tee: 4 };
const P = (...x) => x;

function stumpen(h, r = 0.62) {
  return [P(r, 0), P(r, h - 0.1), P(r - 0.03, h - 0.02), P(r - 0.1, h), P(r - 0.16, h - 0.03), P(r - 0.26, h - 0.13), P(0.0, h - 0.17)];
}
const TELLER = [P(0.55, 0.02), P(0.95, 0.03), P(1.12, 0.14), P(1.17, 0.16), P(1.2, 0.13), P(1.15, 0.05), P(1.0, 0)];

export class Requisiten {
  constructor(gl) {
    this.gl = gl;
    this.koerper = programm(gl, KOERPER_VS, KOERPER_FS);
    this.flamme = programm(gl, FLAMME_VS, FLAMME_FS);
    this.leer = gl.createVertexArray();
    const d = (p) => drehkoerper(gl, p);
    const kerze = (h) => ({
      licht: h + 0.35, fuss: 1.15, flamme: [0.62, 1.05, h - 0.16],
      teile: [{ m: d(TELLER), stoff: "metall", farbe: [0.84, 0.62, 0.3] }, { m: d(stumpen(h)), stoff: "wachs", farbe: [0.97, 0.9, 0.76] }],
    });
    this.arten = {
      kerzeHoch: kerze(3.1), kerzeMittel: kerze(2.0), kerzeKlein: kerze(1.15),
      teelicht: {
        licht: 1.0, fuss: 0.92, flamme: [0.5, 0.86, 0.36],
        teile: [
          { m: d([P(0.0, 0.05), P(0.6, 0.05), P(0.6, 0.4), P(0.56, 0.43), P(0.5, 0.4), P(0, 0.38)]), stoff: "wachs", farbe: [0.98, 0.9, 0.74] },
          { m: d([P(0.5, 0), P(0.68, 0.04), P(0.78, 0.2), P(0.82, 0.5), P(0.8, 0.8), P(0.74, 1.02), P(0.72, 1.06), P(0.69, 1.04), P(0.75, 0.78), P(0.76, 0.5), P(0.7, 0.2)]), stoff: "glas", farbe: [1.0, 0.52, 0.16] },
        ],
      },
      becher: {
        licht: 0, fuss: 0.95, dampf: true, flamme: null,
        teile: [
          { m: d([P(0.55, 0), P(0.66, 0.02), P(0.8, 0.25), P(0.86, 0.7), P(0.86, 1.18), P(0.85, 1.23), P(0.81, 1.24), P(0.78, 1.2), P(0.78, 0.7)]), stoff: "keramik", farbe: [0.13, 0.33, 0.4] },
          { m: d([P(0.785, 0.98), P(0, 0.98)]), stoff: "tee", farbe: [0.42, 0.17, 0.05] },
        ],
      },
    };
    this.dinge = []; // { art, x, z, s, saat }
  }

  /** Lichtquellen für die Beleuchtung: [x, y, z, Stärke] */
  lichter(zeit, stark) {
    return this.dinge.filter((d) => this.arten[d.art].licht).map((d) => {
      const f = 1 + 0.07 * Math.sin(zeit * 7.3 + d.saat * 9) + 0.05 * Math.sin(zeit * 13.1 + d.saat * 5) + 0.05 * Math.sin(zeit * 3.1 + d.saat);
      d.helle = f;
      const w = 0.06 * d.s;
      return [d.x + Math.sin(zeit * 5.1 + d.saat) * w, (this.arten[d.art].licht + 0.5) * d.s, d.z + Math.cos(zeit * 4.3 + d.saat) * w, f * stark * (d.stark || 1)];
    });
  }
  fuesse() { return this.dinge.map((d) => [d.x, 0, d.z, this.arten[d.art].fuss * d.s]); }

  zeichne(setzeBlick, zeit) {
    const { gl } = this;
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const d of this.dinge) {
      const a = this.arten[d.art];
      gl.useProgram(this.koerper.p);
      const u = this.koerper.u;
      setzeBlick(u);
      gl.uniform4f(u.uOrtS, d.x, 0, d.z, d.s);
      const fl = a.flamme;
      gl.uniform4f(u.uFlamme, d.x, (fl ? fl[2] + 0.25 : 0) * d.s, d.z, fl ? d.helle || 1 : 0);
      for (const t of a.teile) {
        gl.uniform1i(u.uStoff, STOFF[t.stoff]);
        gl.uniform3fv(u.uFarbe, t.farbe);
        gl.uniform1f(u.uHoehe, t.m.hoehe);
        gl.bindVertexArray(t.m.vao);
        gl.depthMask(t.stoff !== "glas");
        gl.drawElements(gl.TRIANGLES, t.m.anzahl, gl.UNSIGNED_SHORT, 0);
      }
      gl.depthMask(false);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.flamme.p);
      const f = this.flamme.u;
      setzeBlick(f);
      gl.bindVertexArray(this.leer);
      gl.uniform1f(f.uZeit, zeit); gl.uniform1f(f.uSaat, d.saat * 7.7); gl.uniform1f(f.uStark, d.helle || 1);
      const bild = (art, y, b, h) => {
        gl.uniform1i(f.uArt, art); gl.uniform4f(f.uOrtS, d.x, y * d.s, d.z, d.s); gl.uniform2f(f.uForm, b, h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      if (fl) { bild(1, fl[2] + 0.35 - 3.4, 6.8, 6.8); bild(0, fl[2], fl[0], fl[1]); }
      if (a.dampf) bild(2, 1.0, 1.8, 3.4);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
    }
    gl.disable(gl.DEPTH_TEST);
  }
}
