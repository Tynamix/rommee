// Spielablauf: Zustand und alle erlaubten Züge. Kein DOM, kein Zufall außer dem übergebenen.
// Jede Aktion prüft sich selbst und liefert { ok: true, … } oder { ok: false, fehler: "Text" }.
// Der Zustand ist reines JSON und lässt sich so speichern, wie er ist.

import { handwert, istJoker, kurzname, mischen, neuesBlatt, sortiere } from "./karten.js";
import { ergaenze, fuegeEin, ordne, pruefe, tauschbarerJoker, teileAnLuecken } from "./kombination.js";

export const HANDKARTEN = 13;
export const MIN_SPIELER = 2;
export const MAX_SPIELER = 6;

const gut = (mehr) => ({ ok: true, ...mehr });
const fehler = (text) => ({ ok: false, fehler: text });
const kopie = (x) => JSON.parse(JSON.stringify(x));

/**
 * @param {{modus: "normal"|"raeuber", minimum: number, ziel: number, ueberEck?: boolean,
 *          spieler: {name: string, typ: "mensch"|"computer", stufe?: string}[]}} o
 *   ziel 0 = einzelne Runde, sonst Punktegrenze; ueberEck erlaubt Reihen wie K A 2
 */
export function neuesSpiel(o, zufall = Math.random) {
  const S = {
    version: 1,
    modus: o.modus,
    minimum: o.minimum,
    ziel: o.ziel,
    ueberEck: !!o.ueberEck,
    spieler: o.spieler.map((s) => ({ name: s.name, typ: s.typ, stufe: s.stufe || null, punkte: 0, hand: [], draussen: false, sortierung: "reihen" })),
    runden: [],
    beginner: Math.floor(zufall() * o.spieler.length),
  };
  neueRunde(S, zufall);
  return S;
}

export function neueRunde(S, zufall = Math.random) {
  if (S.runden.length) S.beginner = (S.beginner + 1) % S.spieler.length;
  const blatt = mischen(neuesBlatt(), zufall);
  for (const s of S.spieler) {
    s.hand = sortiere(blatt.splice(0, HANDKARTEN), "reihen");
    s.sortierung = "reihen";
    s.draussen = false;
  }
  S.ablage = [blatt.pop()];
  S.stapel = blatt;
  S.tisch = []; // { id, karten }
  S.naechsteId = 1;
  S.leerlauf = 0;
  S.ergebnis = null;
  S.dran = S.beginner;
  beginneZug(S);
}

function beginneZug(S) {
  S.phase = "ziehen";
  S.zug = {
    alt: S.tisch.flatMap((g) => g.karten), // liegen seit früher, müssen auf dem Tisch bleiben
    vonAblage: null,
    gezogen: null,
    fremd: false, // hat vor dem eigenen Stand fremde Karten benutzt, Erstauslage ist damit bestätigt
    verlauf: [],
  };
}

export const amZug = (S) => S.spieler[S.dran];
const istAlt = (S, k) => S.zug.alt.includes(k);
const gruppeVon = (S, k) => S.tisch.find((g) => g.karten.includes(k));
export const neuGelegt = (S) => S.tisch.flatMap((g) => g.karten).filter((k) => !istAlt(S, k));

/** Punkte der Kombinationen, die nur aus Karten dieses Zuges bestehen */
export function auslagePunkte(S) {
  let summe = 0;
  for (const g of S.tisch) {
    if (g.karten.some((k) => istAlt(S, k))) continue;
    const p = pruefe(g.karten, S.ueberEck);
    if (p) summe += p.punkte;
  }
  return summe;
}
const auslageReicht = (S) => auslagePunkte(S) >= Math.max(1, S.minimum);
/** Darf der aktuelle Spieler fremde Kombinationen benutzen? */
export const darfAnlegen = (S) => amZug(S).draussen || S.zug.fremd || auslageReicht(S);

// ---------- Ziehen ----------

/** Füllt den Stapel aus der Ablage auf. Die oberste Ablagekarte bleibt liegen. */
function fuelleStapel(S, zufall) {
  if (S.stapel.length || S.ablage.length < 2) return false;
  const oben = S.ablage.pop();
  S.stapel = mischen(S.ablage, zufall);
  S.ablage = [oben];
  return true;
}

export const kannZiehen = (S) => S.stapel.length > 0 || S.ablage.length > 1;

export function ziehen(S, woher, zufall = Math.random) {
  if (S.phase !== "ziehen") return fehler("Du hast schon gezogen.");
  const p = amZug(S);
  if (woher === "ablage") {
    if (!S.ablage.length) return fehler("Der Ablagestapel ist leer.");
    merke(S);
    const k = S.ablage.pop();
    S.zug.vonAblage = k;
    nimmAuf(S, p, k);
    S.phase = "legen";
    return gut({ karte: k });
  }
  let gemischt = fuelleStapel(S, zufall);
  if (!S.stapel.length) { // alles ist auf Händen und Tisch verteilt
    S.phase = "legen";
    S.leerlauf++;
    return gut({ karte: null });
  }
  const k = S.stapel.pop();
  gemischt = fuelleStapel(S, zufall) || gemischt;
  nimmAuf(S, p, k);
  S.phase = "legen";
  S.zug.verlauf = []; // eine verdeckt gezogene Karte lässt sich nicht zurückgeben
  return gut({ karte: k, gemischt });
}

function nimmAuf(S, p, k) {
  S.zug.gezogen = k;
  p.hand.push(k);
  if (p.sortierung !== "frei") p.hand = sortiere(p.hand, p.sortierung);
}

// ---------- Rückgängig ----------

function merke(S) {
  const { verlauf, ...zug } = S.zug;
  verlauf.push(kopie({ tisch: S.tisch, hand: amZug(S).hand, ablage: S.ablage, phase: S.phase, zug }));
}
export const kannZurueck = (S) => S.zug.verlauf.length > 0;
export function zurueck(S) {
  const v = S.zug.verlauf.pop();
  if (!v) return fehler("Es gibt nichts zurückzunehmen.");
  S.tisch = v.tisch;
  S.ablage = v.ablage;
  S.phase = v.phase;
  amZug(S).hand = v.hand;
  S.zug = { ...v.zug, verlauf: S.zug.verlauf };
  return gut();
}

// ---------- Legen und Umbauen ----------

/**
 * Bewegt Karten von der Hand oder vom Tisch.
 * @param {number[]} karten
 * @param {{typ: "neu"} | {typ: "hand", index?: number} |
 *         {typ: "gruppe", id: number, seite?: "links"|"rechts", joker?: number}} ziel
 */
export function bewege(S, karten, ziel) {
  if (S.phase !== "legen") return fehler("Zieh zuerst eine Karte.");
  if (!karten.length) return fehler("Wähle zuerst Karten aus.");
  const hand = amZug(S).hand;
  const vomTisch = karten.filter((k) => !hand.includes(k));
  if (vomTisch.some((k) => !gruppeVon(S, k))) return fehler("Diese Karte gehört nicht dir.");
  if (ziel.typ === "hand") return nimmZurueck(S, karten, vomTisch, ziel);

  const alte = vomTisch.filter((k) => istAlt(S, k));
  if (alte.length && S.modus === "normal") return fehler("Ausgelegte Karten bleiben beim normalen Rommé liegen.");
  const zielGruppe = ziel.typ === "gruppe" ? S.tisch.find((g) => g.id === ziel.id) : null;
  if (ziel.typ === "gruppe" && !zielGruppe) return fehler("Diese Kombination gibt es nicht mehr.");
  if (zielGruppe) {
    if (karten.every((k) => zielGruppe.karten.includes(k))) return ordneUm(S, zielGruppe, karten, ziel);
    karten = karten.filter((k) => !zielGruppe.karten.includes(k));
  }

  const benutztFremdes = alte.length > 0 || (zielGruppe && zielGruppe.karten.some((k) => istAlt(S, k)));
  if (benutztFremdes && !darfAnlegen(S)) return fehler(fehlendeAuslage(S));
  // Die gezählte Erstauslage darf danach nicht wieder schrumpfen
  if (S.modus === "normal" && !amZug(S).draussen && vomTisch.length && (benutztFremdes || S.zug.fremd)) return fehler("Deine erste Auslage bleibt so liegen.");
  return zielGruppe ? legeAn(S, zielGruppe, karten, ziel, benutztFremdes) : legeNeu(S, karten, benutztFremdes);
}

const behaeltKeine = (S, karten) => amZug(S).hand.every((k) => karten.includes(k));
const KEINE_UEBRIG = "Behalte eine Karte zum Abwerfen.";

/** Beim Räubern dürfen Kombinationen im laufenden Zug unfertig sein, sobald man draußen ist. */
const darfUnfertig = (S, benutztFremdes) => S.modus === "raeuber" && (amZug(S).draussen || S.zug.fremd || benutztFremdes);
/** Ab hier zählt die Erstauslage als bestätigt: Es wurden fremde Karten benutzt. */
function bestaetigeAuslage(S, benutztFremdes) {
  if (benutztFremdes && !amZug(S).draussen) S.zug.fremd = true;
}

function fehlendeAuslage(S) {
  return S.minimum > 0
    ? `Leg zuerst eigene Kombinationen mit zusammen mindestens ${S.minimum} Punkten aus.`
    : "Leg zuerst eine eigene Kombination aus.";
}

function legeNeu(S, karten, benutztFremdes) {
  if (behaeltKeine(S, karten)) return fehler(KEINE_UEBRIG);
  const geordnet = ordne(karten, S.ueberEck);
  if (!geordnet && !darfUnfertig(S, benutztFremdes)) return fehler(warumUngueltig(karten, S.ueberEck));
  merke(S);
  bestaetigeAuslage(S, benutztFremdes);
  entferne(S, karten);
  const id = S.naechsteId++;
  S.tisch.push({ id, karten: geordnet || karten.slice() });
  return fertigGelegt(S, { gruppe: id });
}

function legeAn(S, g, karten, ziel, benutztFremdes) {
  const seite = ziel.seite || "rechts";
  // Joker tauschen: direkt auf den Joker gelegt oder anders nicht anlegbar
  if (S.modus === "normal" && karten.length === 1) {
    const direkt = ziel.joker != null;
    const passt = ergaenze(g.karten, karten, seite, S.ueberEck);
    const i = direkt || !passt ? tauschbarerJoker(g.karten, karten[0], ziel.joker, S.ueberEck) : -1;
    if (i >= 0) return tausche(S, g, i, karten[0], benutztFremdes);
  }
  if (behaeltKeine(S, karten)) return fehler(KEINE_UEBRIG); // nach dem Tausch, denn der bringt einen Joker auf die Hand
  let neu = S.modus === "normal" ? ergaenze(g.karten, karten, seite, S.ueberEck) : fuegeEin(g.karten, karten, seite, S.ueberEck);
  if (!neu && darfUnfertig(S, benutztFremdes)) neu = seite === "links" ? [...karten, ...g.karten] : [...g.karten, ...karten];
  if (!neu && !g.karten.some((k) => istAlt(S, k))) neu = ordne([...g.karten, ...karten], S.ueberEck); // eigene frische Gruppe
  if (!neu) return fehler(karten.length === 1 ? `${kurzname(karten[0])} passt hier nicht.` : "Diese Karten passen hier nicht.");
  merke(S);
  bestaetigeAuslage(S, benutztFremdes);
  entferne(S, karten);
  g.karten = neu;
  return fertigGelegt(S, { gruppe: g.id });
}

function tausche(S, g, i, karte, benutztFremdes) {
  merke(S);
  bestaetigeAuslage(S, benutztFremdes);
  entferne(S, [karte]);
  const joker = g.karten[i];
  g.karten[i] = karte;
  if (istAlt(S, joker)) S.zug.alt = S.zug.alt.filter((k) => k !== joker).concat(karte);
  amZug(S).hand.push(joker);
  return fertigGelegt(S, { gruppe: g.id, joker });
}

/** Karten innerhalb ihrer eigenen Kombination an ein Ende schieben (z. B. einen Joker nach unten) */
function ordneUm(S, g, karten, ziel) {
  if (S.modus === "normal" && g.karten.some((k) => istAlt(S, k))) return fehler("Ausgelegte Karten bleiben beim normalen Rommé liegen.");
  const rest = g.karten.filter((k) => !karten.includes(k));
  const neu = ziel.seite === "links" ? [...karten, ...rest] : [...rest, ...karten];
  if (!rest.length || !pruefe(neu, S.ueberEck)) return fehler("So ergibt das keine Kombination.");
  if (neu.every((k, i) => k === g.karten[i])) return fehler("");
  const fremd = g.karten.some((k) => istAlt(S, k));
  if (fremd && !darfAnlegen(S)) return fehler(fehlendeAuslage(S));
  merke(S);
  bestaetigeAuslage(S, fremd);
  g.karten = neu;
  return gut({ gruppe: g.id });
}

function nimmZurueck(S, karten, vomTisch, ziel) {
  const p = amZug(S);
  if (vomTisch.length) {
    if (vomTisch.some((k) => istAlt(S, k))) return fehler("Karten vom Tisch darfst du nicht auf die Hand nehmen.");
    if (S.zug.fremd) return fehler("Nimm deine Züge mit „Zurück“ der Reihe nach zurück.");
    // Zerfällt dabei eine eigene Kombination, kommt sie ganz zurück
    const alle = new Set(vomTisch);
    if (!darfUnfertig(S)) {
      for (const g of S.tisch) {
        const rest = g.karten.filter((k) => !alle.has(k));
        if (rest.length === g.karten.length || pruefe(rest, S.ueberEck) || !rest.length) continue;
        if (g.karten.some((k) => istAlt(S, k))) return fehler("Nimm zuerst die äußeren Karten zurück.");
        g.karten.forEach((k) => alle.add(k));
      }
    }
    merke(S);
    const liste = [...alle];
    entferne(S, liste);
    p.hand.push(...liste);
    if (p.sortierung !== "frei") p.hand = sortiere(p.hand, p.sortierung);
    return gut();
  }
  // Nur die eigene Hand umstecken
  steckeUm(p, karten, ziel.index);
  return gut();
}

/** Hand umsortieren geht jederzeit, auch wenn man nicht dran ist. */
export function steckeUm(p, karten, index = p.hand.length) {
  const davor = p.hand.slice(0, index).filter((k) => !karten.includes(k)).length;
  const rest = p.hand.filter((k) => !karten.includes(k));
  rest.splice(davor, 0, ...karten.filter((k) => p.hand.includes(k)));
  p.hand = rest;
  p.sortierung = "frei";
}
export function sortiereHand(p, art) {
  p.sortierung = art;
  p.hand = sortiere(p.hand, art);
}

function entferne(S, karten) {
  const weg = new Set(karten);
  const p = amZug(S);
  p.hand = p.hand.filter((k) => !weg.has(k));
  const tisch = [];
  for (const g of S.tisch) {
    if (!g.karten.some((k) => weg.has(k))) { tisch.push(g); continue; }
    const rest = g.karten.filter((k) => !weg.has(k));
    const teile = pruefe(rest, S.ueberEck) ? [rest] : teileAnLuecken(g.karten, weg);
    teile.forEach((t, i) => {
      if (i === 0) { g.karten = t; tisch.push(g); } else tisch.push({ id: S.naechsteId++, karten: t });
    });
    if (!teile.length) g.karten = [];
  }
  S.tisch = tisch;
}

function fertigGelegt(S, mehr) {
  S.leerlauf = 0;
  return gut(mehr);
}

export const NUR_UEBER_ECK = "Über Eck (K-A-2) ist in diesem Spiel ausgeschaltet.";
export function warumUngueltig(karten, eck) {
  const joker = karten.filter(istJoker).length;
  if (karten.length < 3) return "Eine Kombination braucht mindestens drei Karten.";
  if (joker > karten.length - joker) return "Es dürfen nicht mehr Joker als echte Karten sein.";
  if (!eck && ordne(karten, true)) return NUR_UEBER_ECK;
  return "Das ist weder ein Satz noch eine Reihe.";
}

/**
 * Übernimmt einen fertig umgebauten Tisch (für Computer-Gegner). Es gelten dieselben Regeln.
 * @param {{id: number|null, karten: number[]}[]} tisch
 */
export function setzeTisch(S, tisch) {
  if (S.modus !== "raeuber") return fehler("Umbauen gibt es nur beim Räuberrommé.");
  if (S.phase !== "legen") return fehler("Noch nicht gezogen.");
  const p = amZug(S);
  const neu = tisch.flatMap((g) => g.karten);
  const menge = new Set(neu);
  if (menge.size !== neu.length) return fehler("Karte doppelt.");
  if (tisch.some((g) => !pruefe(g.karten, S.ueberEck))) return fehler("Ungültige Kombination.");
  const vorher = S.tisch.flatMap((g) => g.karten);
  if (vorher.some((k) => !menge.has(k))) return fehler("Es fehlen Karten vom Tisch.");
  const ausHand = neu.filter((k) => !vorher.includes(k));
  if (ausHand.some((k) => !p.hand.includes(k))) return fehler("Fremde Karte.");
  if (p.hand.length - ausHand.length < 1) return fehler("Keine Karte zum Abwerfen.");
  const gleich = (g) => S.tisch.find((a) => a.id === g.id);
  const veraendert = tisch.filter((g) => { const a = gleich(g); return a && a.karten.join() !== g.karten.join(); });
  const beruehrtAlt = veraendert.length > 0 || S.tisch.some((a) => !tisch.some((g) => g.id === a.id));
  if (beruehrtAlt && !darfAnlegen(S)) return fehler(fehlendeAuslage(S));
  merke(S);
  bestaetigeAuslage(S, beruehrtAlt);
  p.hand = p.hand.filter((k) => !menge.has(k));
  S.tisch = tisch.map((g) => ({ id: g.id || S.naechsteId++, karten: g.karten.slice() }));
  return fertigGelegt(S);
}

// ---------- Abwerfen und Rundenende ----------

/** Warum der Zug noch nicht beendet werden kann, oder null */
export function hindernis(S) {
  const p = amZug(S);
  if (S.phase !== "legen") return "Zieh zuerst eine Karte.";
  if (S.tisch.some((g) => !pruefe(g.karten, S.ueberEck))) return "Auf dem Tisch ist noch eine Kombination unvollständig.";
  if (!p.draussen) {
    if (neuGelegt(S).length && !S.zug.fremd && !auslageReicht(S)) return `Du hast erst ${auslagePunkte(S)} von ${S.minimum} Punkten ausgelegt.`;
    if (S.zug.vonAblage !== null && p.hand.includes(S.zug.vonAblage)) return `Du musst ${kurzname(S.zug.vonAblage)} vom Ablagestapel jetzt auslegen oder mit „Zurück“ zurückgeben.`;
  }
  return null;
}

export function abwerfen(S, karte) {
  const p = amZug(S);
  const h = hindernis(S);
  if (h) return fehler(h);
  if (!p.hand.includes(karte)) return fehler("Diese Karte ist nicht auf deiner Hand.");
  if (karte === S.zug.vonAblage) return fehler("Diese Karte hast du gerade vom Ablagestapel genommen. Wirf eine andere ab.");
  const warDraussen = p.draussen;
  if (neuGelegt(S).length || S.zug.fremd) p.draussen = true;
  p.hand = p.hand.filter((k) => k !== karte);
  S.ablage.push(karte);
  if (!p.hand.length) return gut({ ende: beendeRunde(S, S.dran, !warDraussen) });
  if (S.leerlauf >= S.spieler.length * 2) return gut({ ende: beendeRunde(S, null, false) });
  S.dran = (S.dran + 1) % S.spieler.length;
  beginneZug(S);
  return gut();
}

/** sieger null = niemand kommt weiter (keine Karten mehr zum Ziehen) */
function beendeRunde(S, sieger, handrommee) {
  const punkte = S.spieler.map((s) => s.hand.reduce((a, k) => a + handwert(k), 0) * (handrommee ? 2 : 1));
  S.spieler.forEach((s, i) => { s.punkte += punkte[i]; });
  const vorbei = S.ziel === 0 || S.spieler.some((s) => s.punkte >= S.ziel);
  const wenigste = Math.min(...S.spieler.map((s) => s.punkte));
  S.phase = "ende";
  S.ergebnis = {
    sieger, handrommee, punkte, vorbei,
    gewinner: vorbei ? S.spieler.flatMap((s, i) => (s.punkte === wenigste ? [i] : [])) : [],
  };
  S.runden.push({ sieger, handrommee, punkte });
  return S.ergebnis;
}
