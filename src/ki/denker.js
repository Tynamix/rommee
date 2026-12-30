// Stellt Fragen an die Computer-Gegner. Geht der eigene Thread nicht, wird direkt gerechnet.
import { planeZug, sicht, waehleStapel } from "./gegner.js";

export class Denker {
  constructor() {
    this.offen = new Map();
    this.nr = 0;
    try {
      this.arbeiter = new Worker(new URL("./arbeiter.js", import.meta.url), { type: "module" });
      this.arbeiter.onmessage = ({ data }) => { const o = this.offen.get(data.nr); this.offen.delete(data.nr); if (o) o.fertig(data.antwort); };
      this.arbeiter.onerror = () => { this.arbeiter = null; for (const o of this.offen.values()) o.fertig(rechne(o.frage, o.v)); this.offen.clear(); };
    } catch { this.arbeiter = null; }
  }
  frage(frage, S) { return this.compute(frage, sicht(S)); }
  /** Same question, but for a view that comes from the server */
  compute(frage, v) {
    if (!this.arbeiter) return Promise.resolve(rechne(frage, v));
    return new Promise((fertig) => {
      const nr = ++this.nr;
      this.offen.set(nr, { fertig, frage, v });
      this.arbeiter.postMessage({ nr, frage, sicht: v });
    });
  }
}
const rechne = (frage, v) => (frage === "stapel" ? waehleStapel(v) : planeZug(v));
