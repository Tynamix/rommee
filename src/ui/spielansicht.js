// Der Spieltisch: setzt den Spielstand in Kartenplätze um und nimmt Tippen und Ziehen entgegen.
import { istJoker, langname } from "../regeln/karten.js";
import { ordne, pruefe } from "../regeln/kombination.js";
import * as R from "../regeln/spiel.js";
import { DREH } from "../szene/szene.js";
import { Kamera, OEFFNUNG } from "../szene/kamera.js";
import { NEIGUNG, anordne, handStelle, trifft } from "./anordnung.js";
import { Eingabe } from "./eingabe.js";
import { spiele } from "../klang.js";
import { el } from "./dom.js";

const GOLD = [1, 0.6, 0.14], FRISCH = [0.04, 0.42, 0.5], GEZOGEN = [0.5, 0.3, 0.06], ROT = [1, 0.12, 0.05];
const ZIEH_HOEHE = 44; // so weit schwebt die gezogene Karte über dem Finger

export class Spielansicht {
  constructor(szene, dialoge) {
    this.szene = szene;
    this.dialoge = dialoge;
    this.kamera = new Kamera();
    this.wahl = new Set();
    this.treffer = [];
    this.partie = null;
    this.zug = null; // gerade gezogene Karten
    this.$gegner = document.getElementById("gegner");
    this.$meldung = document.getElementById("meldung");
    this.$leiste = document.getElementById("leiste");
    this.$haupt = document.getElementById("haupt");
    this.$zurueck = document.getElementById("zurueck");
    this.$sortieren = document.getElementById("sortieren");
    this.$stapelzahl = document.getElementById("stapelzahl");
    this.$haupt.onclick = () => this.hauptaktion();
    this.$zurueck.onclick = () => { this.wahl.clear(); this.partie.zurueck(); };
    this.$sortieren.onclick = () => this.sortiere();
    new Eingabe(document.getElementById("spielflaeche"), this);
    szene.proBild = (dt) => this.fuehre(dt);
  }

  get S() { return this.partie.S; }
  get ich() { return this.S.spieler[this.partie.blick]; }

  // ---------- Rückrufe der Partie ----------

  klang(name) { spiele(name); }
  melde(text, art = "") {
    clearTimeout(this.meldeUhr);
    this.kurz = { text, art };
    this.meldeUhr = setTimeout(() => { this.kurz = null; this.zeigeMeldung(); }, art === "fehler" ? 3600 : 2000);
    this.zeigeMeldung();
  }
  sichtschutz(name) { return this.dialoge.sichtschutz(name); }
  ergebnis(e) {
    const { S } = this;
    const { partie } = this;
    const menschGewinnt = (e.vorbei ? e.gewinner : [e.sieger]).some((i) => i !== null && (partie.online ? i === partie.blick : S.spieler[i].typ === "mensch"));
    spiele(menschGewinnt ? "sieg" : "verloren");
    if (menschGewinnt) {
      const a = this.plan.ablage, p = this.kamera.zuTisch(a.x, a.y, 0.3);
      this.szene.spruehe(p, [1, 0.65, 0.2], 40, 5);
      if (e.vorbei) this.szene.wirbel();
    }
    this.dialoge.ergebnis(S, e, {
      weiter: () => partie.neueRunde(),
      neu: () => (partie.online ? partie.toRoom() : this.beenden()),
      online: partie.online && { me: partie.blick, ready: partie.ready, names: partie.waitNames },
    }, menschGewinnt && e.vorbei ? 1500 : 500);
  }

  // ---------- Darstellung ----------

  passeAn() {
    this.szene.passeAn();
    if (!this.partie) return;
    this.zeige({ sofort: true });
    this.szene.fahreKamera(this.kamera, 0);
  }

  rechnePlan() {
    const { S, partie } = this;
    const stil = getComputedStyle(document.documentElement);
    this.andere = S.spieler.map((_, i) => i).filter((i) => i !== partie.blick);
    // Gegner in Sitzreihenfolge nach mir
    this.andere.sort((a, b) => ((a - partie.blick + S.spieler.length) % S.spieler.length) - ((b - partie.blick + S.spieler.length) % S.spieler.length));
    this.plan = anordne({
      breite: innerWidth, hoehe: innerHeight,
      oben: parseFloat(stil.getPropertyValue("--oben")) || 0, unten: parseFloat(stil.getPropertyValue("--unten")) || 0,
      gegner: this.andere.map((i) => S.spieler[i].hand.length),
      gruppen: S.tisch.map((g) => g.karten.length),
      hand: this.ich.hand.length,
    });
    const k = this.kamera;
    k.breite = innerWidth; k.hoehe = innerHeight;
    k.stelle([0, 0, 0], NEIGUNG, this.plan.kw * 0.8);
  }

  /** Platz auf dem Tisch; `hoch` hebt die Karte in Kartendicken an */
  aufTisch(x, y, w, hoch = 0) {
    const p = this.kamera.zuTisch(x, y);
    const s = w / this.kamera.zuPixel(p)[2];
    p[1] = hoch * s;
    return { p, s };
  }
  inHand(x, y, w, i, naeher = 0.9) {
    const z = this.kamera.tiefe(this.kamera.zuTisch(innerWidth / 2, innerHeight * 0.8)) * naeher - i * 0.012;
    return { p: this.kamera.zuTiefe(x, y, z), s: (w * 2 * OEFFNUNG * z) / innerHeight };
  }

  zeige({ sofort = false, geben = false } = {}) {
    if (!this.partie || !this.S) return;
    const { S, szene, partie } = this;
    this.rechnePlan();
    const P = this.plan;
    const wer = this.ich;
    // Auswahl nur behalten, solange die Karten noch bewegt werden dürfen
    for (const k of this.wahl) if (!wer.hand.includes(k) && !(partie.amZug && S.tisch.some((g) => g.karten.includes(k)))) this.wahl.delete(k);
    if (partie.verdeckt) this.wahl.clear();
    this.treffer = [];
    const wege = [];
    const setze = (id, z) => wege.push([id, z]);

    S.stapel.forEach((id, i) => {
      const { p, s } = this.aufTisch(P.stapel.x, P.stapel.y, P.stapel.w, i * 0.0075);
      setze(id, { p, s, q: DREH.tisch(((id * 7) % 5 - 2) * 0.006, true), ebene: 10 + i * 0.1 });
    });
    this.treffer.push({ art: "stapel", ...rechteck(P.stapel, 10) });
    S.ablage.forEach((id, i) => {
      const { p, s } = this.aufTisch(P.ablage.x + ((id * 13) % 7 - 3) * 0.7, P.ablage.y + ((id * 5) % 5 - 2) * 0.6, P.ablage.w, i * 0.005);
      setze(id, { p, s, q: DREH.tisch(((id * 11) % 9 - 4) * 0.035), ebene: 100 + i });
    });
    this.treffer.push({ art: "ablage", ...rechteck(P.ablage, 10) });

    let n = 300;
    P.gruppen.forEach((pg, gi) => {
      const g = S.tisch[gi];
      pg.karten.forEach((k, i) => {
        const id = g.karten[i], an = this.wahl.has(id);
        const { p, s } = this.aufTisch(k.x, k.y - (an ? 7 : 0), k.w, an ? 0.12 : 0.006 * i);
        setze(id, {
          p, s, q: DREH.tisch(((id * 7) % 9 - 4) * 0.006), ebene: n++, schwebt: an ? 0.25 : 0,
          rand: an ? GOLD : partie.frisch.has(id) ? FRISCH : null,
        });
        this.treffer.push({ art: "tisch", id, gruppe: g, index: i, x: k.x, y: k.y, w: k.w, h: k.h, roll: 0 });
      });
    });

    this.andere.forEach((wo, gi) => {
      const pg = P.gegner[gi];
      S.spieler[wo].hand.forEach((id, i) => {
        const k = pg.karten[i], { p, s } = this.aufTisch(k.x, k.y, k.w, i * 0.01);
        setze(id, { p, s, q: DREH.tisch(k.roll, true), ebene: 500 + n++ * 0.1 });
      });
    });

    wer.hand.forEach((id, i) => {
      const k = P.hand[i], an = this.wahl.has(id);
      const y = k.y - (an ? k.h * 0.15 : 0);
      const { p, s } = this.inHand(k.x, y, k.w, i);
      setze(id, {
        p, s, q: DREH.zurKamera(NEIGUNG, k.roll, partie.verdeckt), ebene: 2000 + i, schwebt: an ? 0.2 : 0.07, woelbung: -0.12,
        rand: an ? GOLD : partie.amZug && S.zug.gezogen === id ? GEZOGEN : null,
      });
      this.treffer.push({ art: "hand", id, index: i, x: k.x, y, w: k.w, h: k.h, roll: k.roll });
    });

    let nr = 0;
    for (const [id, z] of wege) {
      if (this.zug && this.zug.ids.includes(id)) { this.zug.ziele.set(id, z); continue; }
      const k = szene.karten[id];
      const neu = !k.sichtbar || Math.hypot(k.p[0] - z.p[0], k.p[2] - z.p[2]) > 2.5;
      szene.bewege(id, z, geben ? this.gebeWeg(id) : { sofort, verzug: neu && !sofort ? Math.min(nr++, 12) * 0.035 : 0 });
    }
    // Requisiten an die Bildschirmgröße anpassen
    if (this.imSpiel) this.stelleRequisiten();
    this.zeigeHoefe();
    this.zeigeGegner();
    this.zeigeLeiste();
    this.zeigeMeldung();
  }

  stelleRequisiten() {
    const { p, s } = this.aufTisch(this.plan.kerze.x, this.plan.kerze.y, this.plan.kerze.w);
    const [ox, , oz] = this.kamera.zuTisch(innerWidth * 0.12, -innerHeight * 0.08);
    const spiel = [
      { art: "teelicht", x: p[0], z: p[2], s: s * 0.72, saat: 1.3, ort: "spiel" },
      { art: "kerzeMittel", x: ox, z: oz, s: 1.1, saat: 2.1, stark: 1.3, ort: "spiel" },
    ];
    this.szene.requisiten.dinge = this.szene.requisiten.dinge.filter((d) => d.ort !== "spiel").concat(spiel);
  }

  zeigeHoefe() {
    const { S, plan } = this;
    const hof = (r, w, farbe, stark) => {
      const { p, s } = this.aufTisch(r.x, r.y, w);
      return { p, s, q: DREH.tisch(), halb: r.b / w / 2, farbe, stark };
    };
    const alt = new Map((this.szene.hoefe || []).map((h) => [h.name, h.jetzt]));
    const aus = [];
    plan.gruppen.forEach((pg, i) => {
      const g = S.tisch[i], b = pg.kasten;
      const ziel = this.abwurf && this.abwurf.typ === "gruppe" && this.abwurf.id === g.id;
      if (!ziel && pruefe(g.karten, S.ueberEck)) return;
      aus.push({ name: g.id + (ziel ? "z" : "r"), ...hof({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, b: b.x1 - b.x0 }, pg.w, ziel ? GOLD : ROT, 0.95) });
    });
    const ziehen = this.partie.amZug && S.phase === "ziehen";
    if (ziehen || (this.abwurf && this.abwurf.typ === "ablage")) aus.push({ name: "ablage", ...hof({ ...plan.ablage, b: plan.ablage.w }, plan.ablage.w, GOLD, ziehen ? 0.4 : 0.95) });
    if (ziehen) aus.push({ name: "stapel", ...hof({ ...plan.stapel, b: plan.stapel.w }, plan.stapel.w, GOLD, 0.8) });
    aus.forEach((h) => { h.jetzt = alt.get(h.name) || 0; });
    this.szene.hoefe = aus;
  }

  zeigeGegner() {
    const { S, plan } = this;
    this.$gegner.replaceChildren(...this.andere.map((i, n) => {
      const s = S.spieler[i], g = plan.gegner[n];
      const eng = g.b < 92, karten = s.hand.length === 1 ? "Karte" : "Karten";
      const d = el("div", { class: "gegner" + (S.dran === i && S.phase !== "ende" ? " dran" : "") + (eng ? " eng" : "") },
        el("b", {}, s.name),
        el("span", {}, eng && S.ziel ? `${s.hand.length} · ${s.punkte} P.` : `${s.hand.length} ${karten}`, !eng && S.ziel ? ` · ${s.punkte} P.` : ""));
      d.style.cssText = `left:${g.x}px;top:${g.y}px;max-width:${g.b}px`;
      return d;
    }));
    const st = plan.stapel;
    this.$stapelzahl.textContent = S.stapel.length;
    // Hochkant links neben dem Stapel, quer darüber
    this.$stapelzahl.style.cssText = plan.quer ? `left:${st.x}px;top:${st.y - st.h / 2 - 16}px;translate:50% 0` : `left:${st.x - st.w / 2 - 6}px;top:${st.y}px`;
  }

  zeigeLeiste() {
    const { S, partie, plan } = this;
    this.$leiste.style.height = `${plan.leiste.h}px`;
    this.$leiste.style.top = `${plan.leiste.y}px`;
    this.$zurueck.disabled = !partie.amZug || !R.kannZurueck(S);
    this.$sortieren.disabled = partie.verdeckt;
    const b = this.$haupt;
    let text = "Warten …", an = false;
    if (partie.amZug && S.phase === "ziehen") { text = "Karte ziehen"; an = true; }
    else if (partie.amZug) {
      const w = [...this.wahl];
      if (!w.length) text = "Karte wählen";
      else if (w.length === 1 && this.ich.hand.includes(w[0])) { text = "Abwerfen"; an = true; }
      else {
        const o = ordne(w, S.ueberEck), p = o && pruefe(o, S.ueberEck);
        text = p ? `Auslegen · ${p.punkte} P.` : "Auslegen";
        an = w.length > 1 || S.modus === "raeuber";
      }
    }
    b.textContent = text;
    b.disabled = !an;
  }

  zeigeMeldung() {
    if (!this.plan || !this.partie?.S) return;
    const m = this.kurz || { text: this.dauerText(), art: "" };
    this.$meldung.textContent = m.text;
    this.$meldung.className = m.art;
    this.$meldung.style.top = `${this.plan.meldung.y}px`;
    this.$meldung.hidden = !m.text;
  }
  dauerText() {
    const { S, partie } = this;
    if (S.phase === "ende") return "";
    if (this.zug) return this.zug.text || "";
    if (partie.online && !partie.amZug) return partie.waitText;
    if (!partie.amZug) return partie.spieler.typ === "computer" ? `${partie.spieler.name} überlegt …` : "";
    const du = partie.mehrereMenschen ? this.ich.name + ", du" : "Du";
    if (S.phase === "ziehen") return `${du} bist dran. Zieh eine Karte.`;
    const offen = S.tisch.filter((g) => !pruefe(g.karten, S.ueberEck));
    if (offen.some((g) => pruefe(g.karten, true))) return R.NUR_UEBER_ECK;
    if (offen.length) return "Mach die rot leuchtenden Kombinationen fertig.";
    if (!this.ich.draussen && !S.zug.fremd && R.neuGelegt(S).length && S.minimum) {
      const p = R.auslagePunkte(S);
      return p >= S.minimum ? `${p} Punkte ausgelegt. Du bist draußen!` : `${p} von ${S.minimum} Punkten ausgelegt.`;
    }
    if (this.wahl.size === 1) return "Abwerfen, anlegen oder weitere Karten wählen.";
    if (this.wahl.size > 1) return "Auf den Tisch tippen legt sie aus.";
    return this.ich.draussen ? "Auslegen, anlegen, dann eine Karte abwerfen." : "Auslegen oder eine Karte abwerfen.";
  }

  // ---------- Geben ----------

  async gibKarten() {
    const { S, szene } = this;
    szene.beendeWirbel();
    this.wahl.clear();
    this.kurz = null;
    this.rechnePlan();
    // Erst liegt alles auf dem Stapel, dann fliegen die Karten reihum
    const alle = [...S.stapel, ...S.ablage, ...S.spieler.flatMap((s) => s.hand)];
    alle.forEach((id, i) => {
      const { p, s } = this.aufTisch(this.plan.stapel.x, this.plan.stapel.y, this.plan.stapel.w, i * 0.0075);
      szene.bewege(id, { p, s, q: DREH.tisch(0, true), ebene: 10 + i * 0.1 }, { sofort: true });
    });
    this.zeige({ geben: true });
    await new Promise((f) => setTimeout(f, szene.ruhig ? 100 : 700 + S.spieler.length * 13 * 32 + 350));
  }
  gebeWeg(id) {
    const { S } = this, n = S.spieler.length;
    const wer = S.spieler.findIndex((s) => s.hand.includes(id));
    if (wer < 0) return { verzug: S.ablage.includes(id) ? 0.6 + n * 13 * 0.032 : 0 };
    const i = S.spieler[wer].hand.indexOf(id) * n + ((wer - S.beginner + n) % n);
    return { verzug: 0.6 + i * 0.032, dauer: 0.4, beiStart: () => i % 2 || spiele("geben") };
  }

  // ---------- Tippen ----------

  finde(x, y) {
    for (let i = this.treffer.length - 1; i >= 0; i--) if (trifft(this.treffer[i], x, y)) return this.treffer[i];
    return null;
  }

  tippe(ding, x, y) {
    if (!this.partie || this.S.phase === "ende") return;
    const { S, partie } = this;
    if (ding && ding.art === "hand") return this.waehle(ding.id);
    if (!partie.amZug) return;
    if (ding && (ding.art === "stapel" || ding.art === "ablage")) {
      if (S.phase === "ziehen") return void partie.ziehen(ding.art);
      if (ding.art === "ablage" && this.wahl.size === 1) return this.wirfAb();
      return this.melde(ding.art === "stapel" ? "Du hast schon gezogen." : "Wähle eine Karte und tippe dann auf den Ablagestapel.");
    }
    if (S.phase === "ziehen") { if (ding) this.melde("Zieh zuerst eine Karte."); return; }
    if (ding && ding.art === "tisch") {
      const eigene = this.wahl.size && [...this.wahl].every((k) => ding.gruppe.karten.includes(k));
      if (this.wahl.size && !eigene) return this.lege(this.zielAn(ding, x));
      if (!this.beweglich(ding.id)) return this.melde(S.modus === "normal" ? "Wähle erst Handkarten, dann tippe zum Anlegen hierher." : "Umbauen darfst du nach deiner ersten Auslage.");
      return this.waehle(ding.id);
    }
    const f = this.plan.flaeche;
    if (this.wahl.size && y > f.y0 - 10 && y < f.y1 + 14) this.lege({ typ: "neu" });
    else if (this.wahl.size) { this.wahl.clear(); this.zeige(); }
  }
  waehle(id) {
    if (this.partie.verdeckt) return;
    if (this.wahl.has(id)) this.wahl.delete(id); else this.wahl.add(id);
    spiele("tippen");
    this.kurz = null;
    this.zeige();
  }
  /** Darf diese Tischkarte in diesem Zug bewegt werden? */
  beweglich(id) {
    const { S } = this;
    if (!this.partie.amZug || S.phase !== "legen") return false;
    return !S.zug.alt.includes(id) || (S.modus === "raeuber" && R.darfAnlegen(S));
  }
  zielAn(ding, x) {
    const g = ding.gruppe, erste = this.treffer.find((t) => t.gruppe === g && t.index === 0), letzte = this.treffer.findLast((t) => t.gruppe === g);
    return { typ: "gruppe", id: g.id, seite: x < (erste.x + letzte.x) / 2 ? "links" : "rechts", joker: istJoker(ding.id) ? ding.id : undefined };
  }
  /** Karten in der Reihenfolge, in der man sie sieht */
  geordneteWahl() {
    const ort = [...this.ich.hand, ...this.S.tisch.flatMap((g) => g.karten)];
    return [...this.wahl].sort((a, b) => ort.indexOf(a) - ort.indexOf(b));
  }
  lege(ziel, karten = this.geordneteWahl()) {
    const e = this.partie.bewege(karten, ziel);
    if (!e.ok) return e;
    this.wahl.clear();
    const g = this.S.tisch.find((x) => x.id === e.gruppe);
    if (g && ziel.typ === "neu" && pruefe(g.karten, this.S.ueberEck)) {
      const b = this.plan.gruppen[this.S.tisch.indexOf(g)];
      if (b) this.szene.spruehe(this.kamera.zuTisch((b.kasten.x0 + b.kasten.x1) / 2, b.kasten.y1, 0.2), [1, 0.65, 0.25], 12, 2.4);
      spiele("auslegen");
    }
    this.zeige();
    return e;
  }
  wirfAb(id = [...this.wahl][0]) {
    if (!this.ich.hand.includes(id)) return this.melde("Abwerfen kannst du nur Karten von deiner Hand.", "fehler");
    const e = this.partie.abwerfen(id);
    if (e.ok) { this.wahl.clear(); this.kurz = null; this.zeige(); }
  }
  hauptaktion() {
    const { S } = this;
    if (S.phase === "ziehen") return void this.partie.ziehen("stapel");
    if (this.wahl.size === 1 && this.ich.hand.includes([...this.wahl][0])) return this.wirfAb();
    if (this.wahl.size) this.lege({ typ: "neu" });
  }
  sortiere() {
    const art = this.ich.sortierung === "reihen" ? "saetze" : "reihen";
    spiele("gleiten");
    this.partie.ordneHand((p) => R.sortiereHand(p, art));
    this.melde(art === "reihen" ? "Nach Farben sortiert." : "Nach Werten sortiert.");
  }

  // ---------- Ziehen ----------

  darfZiehen(ding) {
    if (!ding || !this.partie || this.partie.verdeckt || this.S.phase === "ende") return false;
    if (ding.art === "hand") return true;
    return ding.art === "tisch" && this.beweglich(ding.id);
  }
  ziehStart(ding, x, y) {
    const ids = this.wahl.has(ding.id) ? this.geordneteWahl() : [ding.id];
    this.zug = { ids, x, y, ziele: new Map(), griff: ids.indexOf(ding.id) };
    this.szene.haltAktiv = true;
    spiele("tippen");
  }
  ziehe(x, y) {
    const z = this.zug;
    z.x = x; z.y = y;
    const ziel = this.findeAbwurf(x, y);
    const name = z.ids.length === 1 ? langname(z.ids[0]) : `${z.ids.length} Karten`;
    z.text = !ziel ? name : { ablage: `${name} abwerfen`, gruppe: `${name} hier anlegen`, neu: `${name} auslegen`, hand: `${name} in die Hand` }[ziel.typ];
    const kenn = ziel && ziel.typ + (ziel.id || "");
    if (kenn !== this.abwurfKenn) { this.abwurf = ziel; this.abwurfKenn = kenn; this.zeigeHoefe(); }
    this.kurz = null;
    this.zeigeMeldung();
  }
  findeAbwurf(x, y) {
    const { plan: P, zug } = this;
    if (y > P.handZone.y0 && x > P.handZone.x0 - 20 && x < P.handZone.x1 + 20) return { typ: "hand", index: handStelle(P.hand, x, y) };
    if (!this.partie.amZug || this.S.phase !== "legen") return null;
    const oben = y - ZIEH_HOEHE * 0.5; // gemeint ist die Karte, nicht der Finger darunter
    const drin = (k, l) => Math.abs(x - k.x) < k.w / 2 + l && Math.abs(oben - k.y) < k.h / 2 + l;
    if (zug.ids.length === 1 && this.ich.hand.includes(zug.ids[0]) && drin(P.ablage, 26)) return { typ: "ablage" };
    let beste = null, weit = 16;
    P.gruppen.forEach((pg, i) => {
      const b = pg.kasten;
      const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - oben, 0, oben - b.y1));
      if (d < weit) { weit = d; beste = i; }
    });
    if (beste !== null) {
      const g = this.S.tisch[beste], ding = this.treffer.findLast((t) => t.gruppe === g && x > t.x - t.w / 2) || this.treffer.find((t) => t.gruppe === g);
      return this.zielAn(ding, x);
    }
    return oben > P.flaeche.y0 - 20 && oben < P.flaeche.y1 + 20 ? { typ: "neu" } : null;
  }
  ziehEnde(x, y, abbruch) {
    const { ids } = this.zug;
    const ziel = abbruch ? null : this.findeAbwurf(x, y);
    this.zug = null; this.abwurf = null; this.abwurfKenn = null;
    this.szene.haltAktiv = false;
    if (ziel) {
      if (ziel.typ === "ablage") this.wirfAb(ids[0]);
      else if (ziel.typ === "hand" && ids.every((k) => this.ich.hand.includes(k))) { spiele("gleiten"); this.partie.ordneHand((p) => R.steckeUm(p, ids, ziel.index)); }
      else if (this.lege(ziel, ids).ok) this.wahl.clear();
    }
    this.zeige();
  }
  /** Vor jedem Bild: gezogene Karten folgen dem Finger */
  fuehre(dt) {
    const z = this.zug;
    if (!z) return;
    const w = this.plan.kw * 0.94;
    z.ids.forEach((id, i) => {
      const { p, s } = this.inHand(z.x + (i - z.griff) * w * 0.42, z.y - ZIEH_HOEHE, w, i, 0.84);
      this.szene.halte(id, p, DREH.zurKamera(NEIGUNG, 0), s, 4000 + i, dt);
      this.szene.karten[id].randZiel = GOLD;
    });
  }

  beenden() { this.beimBeenden(); }
}

const rechteck = (r, rand) => ({ x: r.x, y: r.y, w: r.w + rand * 2, h: r.h + rand * 2, roll: 0 });
