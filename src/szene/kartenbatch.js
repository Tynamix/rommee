// Sammelt Karten, Schatten und Lichthöfe in Zeichenreihenfolge und schickt sie gebündelt an die Grafikkarte.
import { KARTE_FS, KARTE_VS } from "./glsl.js";
import { programm } from "./gl.js";
import { KARTENHOEHE } from "./masse.js";

export { KARTENHOEHE };
const FELDER = 16; // Zahlen je Exemplar
const MAX = 900;

/** Bildnummer im Kartenbild */
export const bildVon = (id) => (id >= 104 ? 52 + (id % 2) : id % 52);

export class Kartenbatch {
  constructor(gl) {
    this.gl = gl;
    this.prog = programm(gl, KARTE_VS, KARTE_FS);
    this.daten = new Float32Array(MAX * FELDER);
    this.n = 0;
    // Gitter, damit sich Karten wölben können
    const NX = 8, NY = 2, v = [], ix = [];
    for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) v.push(x / NX - 0.5, y / NY - 0.5);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const a = y * (NX + 1) + x; ix.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1); }
    this.anzahl = ix.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    this.puffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.daten.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FELDER * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
  }

  leere() { this.n = 0; }
  fuege(p, s, q, a, b, c, d, r, g, bl, w) {
    if (this.n >= MAX) return;
    const f = this.daten, o = this.n++ * FELDER;
    f[o] = p[0]; f[o + 1] = p[1]; f[o + 2] = p[2]; f[o + 3] = s;
    f[o + 4] = q[0]; f[o + 5] = q[1]; f[o + 6] = q[2]; f[o + 7] = q[3];
    f[o + 8] = a; f[o + 9] = b; f[o + 10] = c; f[o + 11] = d;
    f[o + 12] = r; f[o + 13] = g; f[o + 14] = bl; f[o + 15] = w;
  }
  karte(p, s, q, id, hell, deck, rand, woelbung) { this.fuege(p, s, q, 0, bildVon(id), hell, deck, rand[0], rand[1], rand[2], woelbung); }
  schatten(p, s, q, weich, stark) { this.fuege(p, s, q, 1, 0, weich, stark, 0, 0, 0, 0); }
  lichthof(p, s, q, halbeBreite, weich, stark, farbe) { this.fuege(p, s, q, 2, 0, weich, stark, farbe[0], farbe[1], farbe[2], halbeBreite); }
  punkt(p, s, q, stark, farbe) { this.fuege(p, s, q, 3, 0, 0, stark, farbe[0], farbe[1], farbe[2], 0); }

  zeichne(setzeBlick, kartenTextur) {
    if (!this.n) return;
    const { gl, prog } = this;
    gl.useProgram(prog.p);
    setzeBlick(prog.u);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, kartenTextur);
    gl.uniform1i(prog.u.uKarten, 0);
    gl.uniform1f(prog.u.uKH, KARTENHOEHE);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.daten, 0, this.n * FELDER);
    gl.drawElementsInstanced(gl.TRIANGLES, this.anzahl, gl.UNSIGNED_SHORT, 0, this.n);
  }
}
