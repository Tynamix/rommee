// Lochkamera mit Blick auf die Tischebene y = 0. `neigung` ist der Winkel aus der Senkrechten.
import { misch, misch3 } from "./mathe.js";

export const OEFFNUNG = Math.tan(0.24); // halber Bildwinkel, klein = wenig Verzerrung bei den Karten

export class Kamera {
  constructor() {
    this.ort = [0, 20, 10];
    this.neigung = 0.5;
    this.breite = 1;
    this.hoehe = 1;
  }
  /** Kamera so stellen, dass `mitte` in der Bildmitte liegt und dort eine Einheit `pxProEinheit` groß ist */
  stelle(mitte, neigung, pxProEinheit) {
    const d = this.hoehe / (2 * OEFFNUNG * pxProEinheit);
    this.neigung = neigung;
    this.ort = [mitte[0], mitte[1] + d * Math.cos(neigung), mitte[2] + d * Math.sin(neigung)];
    return this;
  }
  setzeMisch(a, b, t) {
    this.ort = misch3(a.ort, b.ort, t);
    this.neigung = misch(a.neigung, b.neigung, t);
  }
  kopiere(k) { this.ort = k.ort.slice(); this.neigung = k.neigung; }
  get vor() { return [0, -Math.cos(this.neigung), -Math.sin(this.neigung)]; }
  get hoch() { return [0, Math.sin(this.neigung), -Math.cos(this.neigung)]; }

  tiefe(p) {
    const v = this.vor;
    return (p[1] - this.ort[1]) * v[1] + (p[2] - this.ort[2]) * v[2];
  }
  /** Welt nach Bildschirm: [x, y, Pixel je Einheit] */
  zuPixel(p) {
    const h = this.hoch, z = this.tiefe(p);
    const f = this.hoehe / (2 * OEFFNUNG * z);
    const y = (p[1] - this.ort[1]) * h[1] + (p[2] - this.ort[2]) * h[2];
    return [this.breite / 2 + (p[0] - this.ort[0]) * f, this.hoehe / 2 - y * f, f];
  }
  strahl(px, py) {
    const k = (2 * OEFFNUNG) / this.hoehe;
    const a = (px - this.breite / 2) * k, b = (this.hoehe / 2 - py) * k, v = this.vor, h = this.hoch;
    return [a, v[1] + h[1] * b, v[2] + h[2] * b]; // Länge 1 in Blickrichtung
  }
  /** Bildschirm auf die Ebene in Höhe y */
  zuTisch(px, py, y = 0) {
    const r = this.strahl(px, py), t = (y - this.ort[1]) / r[1];
    return [this.ort[0] + r[0] * t, y, this.ort[2] + r[2] * t];
  }
  /** Bildschirm auf eine Ebene parallel zum Bild im Abstand z */
  zuTiefe(px, py, z) {
    const r = this.strahl(px, py);
    return this.ort.map((o, i) => o + r[i] * z);
  }
}
