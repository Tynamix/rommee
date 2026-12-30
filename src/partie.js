// Führt durch ein Spiel: wer ist dran, wann zieht der Computer, wann wird das Handy weitergereicht, was wird gespeichert.
// Regeln stehen in regeln/, Darstellung in ui/. Hier werden beide verbunden.
import * as R from "./regeln/spiel.js";
import { langname } from "./regeln/karten.js";
import { beendeZug, wendeAn } from "./ki/gegner.js";
import { merkeSpiel } from "./speicher.js";

const warte = (s) => new Promise((f) => setTimeout(f, s * 1000));

export class Partie {
  /**
   * @param {{zeige: Function, melde: Function, klang: Function, sichtschutz: Function, ergebnis: Function}} ansicht
   * @param {import("./ki/denker.js").Denker} denker
   */
  constructor(ansicht, denker) {
    this.ansicht = ansicht;
    this.denker = denker;
    this.lauf = 0; // jede neue Partie bekommt eine Nummer, alte Abläufe erkennen daran, dass sie vorbei sind
    this.step = 0; // only the latest call of weiter() leads on, otherwise a computer could play the same turn twice
    this.S = null;
  }

  beginne(optionen) {
    this.S = R.neuesSpiel(optionen);
    this.blick = this.S.spieler.findIndex((s) => s.typ === "mensch");
    return this.neueRunde(true);
  }
  setzeFort({ S, blick, frisch }) {
    this.S = S;
    this.blick = blick;
    this.frisch = new Set(frisch);
    this.verdeckt = this.mehrereMenschen;
    this.lauf++;
    this.ansicht.zeige({ sofort: true });
    return this.weiter();
  }
  async neueRunde(erste = false) {
    const lauf = ++this.lauf;
    if (!erste) R.neueRunde(this.S);
    this.frisch = new Set();
    this.verdeckt = this.mehrereMenschen;
    this.merke();
    this.ansicht.klang("mischen");
    await this.ansicht.gibKarten();
    if (lauf === this.lauf) this.weiter();
  }
  verlasse() { this.lauf++; }

  get mehrereMenschen() { return this.S.spieler.filter((s) => s.typ === "mensch").length > 1; }
  get spieler() { return R.amZug(this.S); }
  /** Darf der Mensch vor dem Bildschirm jetzt handeln? */
  get amZug() { return this.S.phase !== "ende" && this.S.dran === this.blick && !this.verdeckt; }
  merke() { merkeSpiel({ S: this.S, blick: this.blick, frisch: [...this.frisch] }); }

  /** Nächster Schritt im Ablauf, je nachdem, wer dran ist */
  async weiter() {
    const { S, ansicht } = this;
    this.step++;
    if (S.phase === "ende") return ansicht.ergebnis(S.ergebnis);
    if (this.spieler.typ === "computer") return this.computerZug();
    if (this.verdeckt || this.blick !== S.dran) {
      const lauf = this.lauf;
      this.verdeckt = true;
      if (this.blick !== S.dran) { this.blick = S.dran; this.frisch = new Set(); }
      ansicht.zeige();
      await ansicht.sichtschutz(this.spieler.name);
      if (lauf !== this.lauf) return;
      this.verdeckt = false;
    }
    ansicht.klang("dran");
    ansicht.zeige();
  }

  // ---------- Züge des Menschen ----------

  tue(aktion, klang) {
    if (!this.amZug) return { ok: false, fehler: "Du bist gerade nicht dran." };
    const e = aktion(this.S);
    if (e.ok) {
      if (klang) this.ansicht.klang(klang);
      this.merke();
      this.ansicht.zeige();
    } else if (e.fehler) {
      this.ansicht.klang("fehler");
      this.ansicht.melde(e.fehler, "fehler");
    }
    return e;
  }
  ziehen(woher) {
    const e = this.tue((S) => R.ziehen(S, woher), "gleiten");
    if (e.ok && e.gemischt) this.ansicht.klang("mischen");
    if (e.ok && e.karte === null) this.ansicht.melde("Es sind keine Karten mehr zum Ziehen da.");
    return e;
  }
  bewege(karten, ziel) {
    const e = this.tue((S) => R.bewege(S, karten, ziel), ziel.typ === "hand" ? "gleiten" : "legen");
    if (e.ok && e.joker !== undefined) { this.ansicht.klang("auslegen"); this.ansicht.melde("Joker getauscht, er ist jetzt auf deiner Hand."); }
    return e;
  }
  zurueck() { return this.tue(R.zurueck, "gleiten"); }
  abwerfen(karte) {
    const e = this.tue((S) => R.abwerfen(S, karte), "legen");
    if (e.ok) this.nachZug();
    return e;
  }
  /** Die eigene Hand ordnen geht immer, auch während andere spielen. */
  ordneHand(aktion) {
    if (this.verdeckt) return;
    aktion(this.S.spieler[this.blick]);
    this.merke();
    this.ansicht.zeige();
  }

  async nachZug() {
    const lauf = this.lauf;
    this.frisch = new Set();
    if (this.mehrereMenschen && this.S.phase !== "ende") this.verdeckt = true;
    this.merke();
    this.ansicht.zeige();
    await warte(this.S.phase === "ende" ? 1.1 : 0.6);
    if (lauf === this.lauf) this.weiter();
  }

  // ---------- Züge des Computers ----------

  async computerZug() {
    const { S, ansicht, denker } = this;
    const { lauf, step } = this, name = this.spieler.name;
    const vorbei = () => lauf !== this.lauf || step !== this.step;
    const pause = async (s) => { await warte(s); return vorbei(); };
    ansicht.zeige();

    if (S.phase === "ziehen") {
      const woher = await denker.frage("stapel", S);
      if (await pause(0.45)) return;
      const e = R.ziehen(S, woher);
      if (!e.ok) R.ziehen(S, "stapel");
      ansicht.klang(e.gemischt ? "mischen" : "gleiten");
      ansicht.melde(woher === "ablage" ? `${name} nimmt ${langname(e.karte)}.` : `${name} zieht.`);
      ansicht.zeige();
    }
    const plan = await denker.frage("plan", S);
    if (await pause(0.6)) return;
    for (const a of plan.aktionen) {
      const vorher = new Set(S.tisch.flatMap((g) => g.karten));
      if (!wendeAn(S, a).ok) break;
      S.tisch.flatMap((g) => g.karten).forEach((k) => { if (!vorher.has(k)) this.frisch.add(k); });
      ansicht.klang("legen");
      ansicht.melde(a.art === "tisch" ? `${name} baut um.` : a.ziel.typ === "neu" ? `${name} legt aus.` : a.ziel.joker != null ? `${name} tauscht einen Joker.` : `${name} legt an.`);
      ansicht.zeige();
      if (await pause(0.75)) return;
    }
    const e = beendeZug(S, plan.abwurf);
    this.merke();
    ansicht.klang("legen");
    ansicht.melde(`${name} wirft ${langname(e.karte)} ab.`);
    ansicht.zeige();
    if (await pause(S.phase === "ende" ? 1.1 : 0.55)) return;
    this.weiter();
  }
}
