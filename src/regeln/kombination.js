// Sätze und Reihen: prüfen, ordnen, ergänzen. Eine Kombination ist eine geordnete Liste von Karten.
//  Satz:  3 oder 4 Karten gleichen Rangs in verschiedenen Farben
//  Reihe: mindestens 3 aufeinanderfolgende Karten einer Farbe, Ass vor der 2 oder nach dem König.
//         Mit der Hausregel „über Eck“ (Parameter `eck`) geht es nach dem Ass mit der 2 weiter: K A 2
//  Joker: vertreten jede Karte, aber höchstens so viele Joker wie echte Karten

import { farbe, istJoker, rang, stellenwert } from "./karten.js";

/**
 * Prüft eine geordnete Kombination.
 * @returns {null | {typ: "satz"|"reihe", punkte: number, stellen: {farbe: number, rang: number}[]}}
 *   `stellen` sagt, wofür jede Karte steht (bei Jokern im Satz ist die Farbe -1).
 */
export function pruefe(karten, eck = false) {
  const n = karten.length;
  const echte = karten.filter((k) => !istJoker(k));
  if (n < 3 || n - echte.length > echte.length) return null;
  return pruefeSatz(karten, echte) || pruefeReihe(karten, echte, eck);
}

function pruefeSatz(karten, echte) {
  if (karten.length > 4) return null;
  const r = rang(echte[0]);
  if (echte.some((k) => rang(k) !== r)) return null;
  if (new Set(echte.map(farbe)).size !== echte.length) return null;
  const wert = r === 1 ? 14 : r;
  return {
    typ: "satz",
    punkte: karten.length * stellenwert(wert),
    stellen: karten.map((k) => ({ farbe: farbe(k), rang: r })),
  };
}

function pruefeReihe(karten, echte, eck) {
  const n = karten.length;
  const f = farbe(echte[0]);
  if (n > 13 || echte.some((k) => farbe(k) !== f)) return null;
  // Mindestens eine Karte ist kein Ass (zwei Asse passen nicht in eine Reihe), sie legt den Anfang fest
  const anker = karten.findIndex((k) => !istJoker(k) && rang(k) !== 1);
  if (anker < 0) return null;
  let start = rang(karten[anker]) - anker;
  if (eck) start = ((start + 12) % 13) + 1;
  else if (start < 1 || start + n - 1 > 14) return null;
  let punkte = 0;
  const stellen = [];
  for (let i = 0; i < n; i++) {
    let r = start + i;
    if (r > 14) r -= 13; // über Eck: nach dem Ass (14) kommt die 2
    if (!istJoker(karten[i]) && rang(karten[i]) !== (r === 14 ? 1 : r)) return null;
    punkte += stellenwert(r);
    stellen.push({ farbe: f, rang: r });
  }
  return { typ: "reihe", punkte, stellen };
}

/**
 * Bringt lose Karten in die gültige Reihenfolge mit den meisten Punkten oder liefert null.
 * Eine gültige Vorgabe bleibt, wie sie ist.
 */
export function ordne(karten, eck = false) {
  if (pruefe(karten, eck)) return karten.slice();
  const joker = karten.filter(istJoker);
  const echte = karten.filter((k) => !istJoker(k));
  if (karten.length < 3 || joker.length > echte.length) return null;
  let beste = null;
  for (const erste of echte) {
    const kern = fuelleLuecken(echte, joker, erste);
    if (!kern) continue;
    // Übrige Joker möglichst oben anhängen, sonst unten
    const uebrig = joker.slice(kern.length - echte.length);
    for (let vorn = 0; vorn <= uebrig.length; vorn++) {
      const plan = [...uebrig.slice(0, vorn), ...kern, ...uebrig.slice(vorn)];
      const p = pruefe(plan, eck);
      if (p && (!beste || p.punkte > beste.punkte)) beste = { punkte: p.punkte, plan };
    }
  }
  return beste && beste.plan;
}

/** Reihe ab `erste`, im Kreis gezählt; Joker schließen die Lücken. Ob das Ergebnis gilt, entscheidet `pruefe`. */
function fuelleLuecken(echte, joker, erste) {
  const platz = (k) => (rang(k) - rang(erste) + 13) % 13;
  const aus = [];
  let j = 0;
  for (const k of echte.slice().sort((a, b) => platz(a) - platz(b))) {
    if (platz(k) < aus.length) { if (k !== erste) return null; }
    while (aus.length < platz(k)) {
      if (j >= joker.length) return null;
      aus.push(joker[j++]);
    }
    aus.push(k);
  }
  return aus;
}

/**
 * Legt Karten an, ohne die vorhandenen zu bewegen (normales Rommé).
 * @param {"links"|"rechts"} seite bevorzugtes Ende, wichtig für Joker
 */
export function ergaenze(gruppe, neue, seite = "rechts", eck = false) {
  let aus = gruppe.slice();
  const rest = neue.slice();
  while (rest.length) {
    const i = rest.findIndex((k) => pruefe(anEnde(aus, k, seite), eck) || pruefe(anEnde(aus, k, gegen(seite)), eck));
    if (i < 0) return null;
    const [k] = rest.splice(i, 1);
    const erst = anEnde(aus, k, seite);
    aus = pruefe(erst, eck) ? erst : anEnde(aus, k, gegen(seite));
  }
  return aus;
}
const gegen = (s) => (s === "links" ? "rechts" : "links");
const anEnde = (g, k, s) => (s === "links" ? [k, ...g] : [...g, k]);

/** Legt Karten an und darf dabei umsortieren, sodass etwa ein Joker weiterrückt (Räuberrommé). */
export function fuegeEin(gruppe, neue, seite = "rechts", eck = false) {
  return ergaenze(gruppe, neue, seite, eck) || ordne([...gruppe, ...neue], eck);
}

/** Stelle des Jokers, den `karte` ersetzen kann, sonst -1. `wunsch` ist ein bevorzugter Joker. */
export function tauschbarerJoker(gruppe, karte, wunsch = null, eck = false) {
  const p = pruefe(gruppe, eck);
  if (istJoker(karte) || !p) return -1;
  const orte = gruppe.map((k, i) => (istJoker(k) ? i : -1)).filter((i) => i >= 0);
  orte.sort((a, b) => (gruppe[b] === wunsch) - (gruppe[a] === wunsch));
  for (const i of orte) {
    const neu = gruppe.slice();
    neu[i] = karte;
    const q = pruefe(neu, eck);
    if (q && q.typ === p.typ && q.stellen[0].rang === p.stellen[0].rang) return i;
  }
  return -1;
}

/** Zerlegt Reste einer Reihe an ihren Lücken, z. B. 4 5 6 _ 8 9 10 in zwei Teile. */
export function teileAnLuecken(vorher, genommen) {
  const teile = [[]];
  for (const k of vorher) {
    if (genommen.has(k)) teile.push([]);
    else teile[teile.length - 1].push(k);
  }
  return teile.filter((t) => t.length);
}
