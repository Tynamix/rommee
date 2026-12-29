// Findet die beste Aufteilung von Karten in gültige Kombinationen.
// Pflichtkarten (vom Tisch) müssen alle untergebracht werden, freie Karten (Hand) dürfen übrig bleiben.
//
// Die Suche geht die Ränge von unten nach oben durch. Die jeweils niedrigste noch offene Karte bleibt entweder
// liegen, kommt in einen Satz oder beginnt eine Reihe. Weil lange Reihen aus Stücken von 3 bis 5 Karten bestehen,
// hängt der Rest der Suche nur von wenigen Zählerständen ab und lässt sich zwischenspeichern.

import { farbe, handwert, istJoker, rang, stellenwert } from "../regeln/karten.js";
import { pruefe } from "../regeln/kombination.js";

// Stücke, die über das Ass hinausgehen: [erster Rang oben, letzter Rang unten]. Längere Reihen lassen sich daraus
// und aus gewöhnlichen Stücken zusammensetzen.
const ECKEN = [[13, 2], [13, 3], [13, 4], [12, 2], [12, 3], [11, 2]];
// Beim Punktezählen lohnen auch diese, weil das Ass darin 11 statt 1 zählt
const ECKEN_PUNKTE = [...ECKEN, [12, 4], [11, 3], [11, 4]];

const F = 15; // Felder je Farbe, Rang 1..14 (14 = hohes Ass)
const UNMOEGLICH = -1e9;

/**
 * @param {{pflicht?: number[], frei: number[], minRest?: number,
 *          ziel?: "rest"|"punkte", jokerWert?: number, budget?: number, eck?: boolean}} o
 *   ziel "rest": möglichst wenig übrig lassen; "punkte": möglichst viele Kombinationspunkte
 *   jokerWert: so viel ist es wert, einen freien Joker zu behalten (nur bei "rest")
 * @returns {null | {gruppen: number[][], rest: number[], wert: number}}
 */
export function loese({ pflicht = [], frei, minRest = 1, ziel = "rest", jokerWert = 0, budget = 60000, eck = false }) {
  const zahl = new Int8Array(4 * F), darfUebrig = new Int8Array(4 * F);
  const lager = Array.from({ length: 4 * F }, () => []);
  const jokerLager = [];
  let j = 0, jFrei = 0;
  for (const [liste, istFrei] of [[pflicht, false], [frei, true]]) {
    for (const k of liste) {
      if (istJoker(k)) { jokerLager.push(k); j++; if (istFrei) jFrei++; continue; }
      const t = farbe(k) * F + rang(k);
      zahl[t]++; lager[t].push(k);
      if (istFrei) darfUebrig[t]++;
    }
  }
  for (let s = 0; s < 4; s++) darfUebrig[s * F + 14] = darfUebrig[s * F + 1];

  const zaehlt = ziel === "punkte";
  const kosten = (r) => (zaehlt ? 0 : -(6 + (r === 14 || r === 1 ? 11 : Math.min(r, 10))));
  const jokerRest = zaehlt ? 0 : jokerWert - 26;
  const merker = new Map();
  let knoten = 0;

  // Niedrigster Rang mit offenen Karten; Asse wandern nach oben, wenn sie nicht vor eine 2 gehören
  function suche(ab, joker, uebrig, uebrigHier) {
    let t = ab;
    while (t < 14 * 4 && !zahl[feld(t)]) { t++; uebrigHier = 0; }
    if (t >= 14 * 4) {
      if (joker > jFrei || uebrig + joker < minRest) return { wert: UNMOEGLICH };
      return { wert: joker * jokerRest };
    }
    const key = zahl.join("") + "|" + t + "|" + joker + "|" + Math.min(uebrig, minRest) + "|" + uebrigHier;
    const alt = merker.get(key);
    if (alt) return alt;
    if (++knoten > budget) return { wert: UNMOEGLICH };

    const f = feld(t), r = Math.floor(t / 4) + 1, s = t % 4;
    let beste = { wert: UNMOEGLICH };
    const nimm = (wert, zug, weiter) => {
      if (weiter.wert === UNMOEGLICH) return;
      if (wert + weiter.wert > beste.wert) beste = { wert: wert + weiter.wert, zug, weiter };
    };

    // Reihen, in denen diese Karte die niedrigste echte ist
    const lege = (von, bis) => belege(s, von, bis, r, joker, (karten, hilfe, wert) => {
      nimm(zaehlt ? wert : 0, { karten }, suche(t, joker - hilfe, uebrig, uebrigHier));
    });
    // Joker darunter sind nur bei König-Ass nötig, wo oben kein Platz mehr ist. Sonst bringen sie höchstens mehr Punkte.
    const tief = zaehlt || r === 13 ? Math.max(1, r - 2) : r;
    for (let von = r; von >= tief; von--) for (let bis = Math.max(r, von + 2); bis <= Math.min(14, r + 4); bis++) lege(von, bis);
    if (eck && r > 1 && r <= 4) for (const [von, bis] of zaehlt ? ECKEN_PUNKTE : ECKEN) if (bis >= r) lege(von, bis + 13);

    if (r === 1) {
      // Nicht als niedriges Ass gebraucht: alle nach oben schieben
      const n = zahl[f];
      zahl[f] = 0; zahl[s * F + 14] += n;
      nimm(0, null, suche(t + 1, joker, uebrig, 0));
      zahl[f] = n; zahl[s * F + 14] -= n;
    } else {
      // Sätze mit den Farben, die auf diesem Rang noch offen sind
      const andere = [];
      for (let q = s + 1; q < 4; q++) if (zahl[q * F + r]) andere.push(q * F + r);
      zahl[f]--;
      for (let m = 0; m < 1 << andere.length; m++) {
        const satz = [f, ...andere.filter((_, i) => m & (1 << i))];
        if (satz.length < 2) continue;
        for (const g of satz) if (g !== f) zahl[g]--;
        for (let q = Math.max(0, 3 - satz.length); q <= Math.min(joker, satz.length, 4 - satz.length); q++) {
          nimm(zaehlt ? stellenwert(r) * (satz.length + q) : 0, { karten: [...satz, ...Array(q).fill(-1)] }, suche(t, joker - q, uebrig, uebrigHier));
        }
        for (const g of satz) if (g !== f) zahl[g]++;
      }
      zahl[f]++;
      // Auf der Hand behalten
      if (uebrigHier < darfUebrig[f]) {
        zahl[f]--;
        nimm(kosten(r), null, suche(t, joker, uebrig + 1, uebrigHier + 1));
        zahl[f]++;
      }
    }
    if (knoten <= budget) merker.set(key, beste);
    return beste;
  }
  /**
   * Besetzt die Ränge `von` bis `bis` mit echten Karten und Jokern. Über 14 geht es mit der 2 weiter.
   * `muss` ist der Rang, der echt sein muss. Beim Punktezählen darf ein Joker auch statt einer vorhandenen Karte
   * stehen, wenn die echte woanders mehr bringt.
   */
  function belege(s, von, bis, muss, joker, fertig) {
    const karten = [];
    let hilfe = 0, wert = 0;
    (function weiter(p) {
      if (p > bis) { if (hilfe * 2 <= karten.length) fertig(karten.slice(), hilfe, wert); return; }
      const q = p > 14 ? p - 13 : p, g = s * F + q, w = stellenwert(q);
      const da = zahl[g] > 0;
      wert += w;
      if (da) { zahl[g]--; karten.push(g); weiter(p + 1); karten.pop(); zahl[g]++; }
      if (q !== muss && (!da || zaehlt) && hilfe < joker) { hilfe++; karten.push(-1); weiter(p + 1); karten.pop(); hilfe--; }
      wert -= w;
    })(von);
  }
  const feld = (t) => (t % 4) * F + Math.floor(t / 4) + 1;

  const loesung = suche(0, j, 0, 0);
  if (loesung.wert === UNMOEGLICH) return null;

  // Zähler wieder in echte Karten übersetzen. Pflichtkarten liegen vorn im Lager und werden zuerst verbraucht.
  const gruppen = [];
  for (let x = loesung; x; x = x.weiter) {
    if (!x.zug) continue;
    gruppen.push(x.zug.karten.map((g) => (g < 0 ? jokerLager.shift() : lager[g % F === 14 ? g - 13 : g].shift())));
  }
  return { gruppen: verbinde(gruppen, eck), rest: lager.flat().concat(jokerLager), wert: loesung.wert };
}

/** Hängt Reihenstücke, die aneinander passen, wieder zusammen. */
function verbinde(gruppen, eck) {
  const aus = gruppen.slice();
  for (let i = 0; i < aus.length; i++) {
    for (let k = 0; k < aus.length; k++) {
      if (i === k) continue;
      const zusammen = [...aus[i], ...aus[k]];
      const a = pruefe(aus[i], eck), p = a && a.typ === "reihe" && pruefe(zusammen, eck);
      if (p && p.typ === "reihe") { aus[i] = zusammen; aus.splice(k, 1); i = -1; break; }
    }
  }
  return aus;
}

export const restwert = (karten) => karten.reduce((a, k) => a + 6 + handwert(k), 0);
