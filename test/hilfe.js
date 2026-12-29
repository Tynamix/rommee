import { FARBEN } from "../src/regeln/karten.js";
import { neuesSpiel } from "../src/regeln/spiel.js";

const RANG = { A: 1, B: 11, D: 12, K: 13 };
/** "H7" = Herz 7, "H7'" = dieselbe Karte aus dem zweiten Blatt, "J1".."J6" = Joker */
export function k(name) {
  if (/^J\d$/.test(name)) return 103 + Number(name[1]);
  const zweites = name.endsWith("'");
  const rein = zweites ? name.slice(0, -1) : name;
  const f = { K: 0, H: 1, P: 2, X: 3 }[rein[0]]; // Karo, Herz, Pik, Kreuz (X)
  if (f === undefined || !FARBEN[f]) throw new Error(name);
  return f * 13 + (RANG[rein.slice(1)] || Number(rein.slice(1))) - 1 + (zweites ? 52 : 0);
}
export const ks = (text) => text.split(" ").filter(Boolean).map(k);

export function zufall(start) { // kleiner Zufallsgenerator, damit Tests wiederholbar sind
  let a = start >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Spiel in einer bestimmten Lage: Spieler 0 ist dran und hat schon gezogen. */
export function lage({ modus = "normal", minimum = 30, hand, tisch = [], draussen = false, ablage = "X2", phase = "legen", ziel = 500 }) {
  const S = neuesSpiel({ modus, minimum, ziel, spieler: [{ name: "A", typ: "mensch" }, { name: "B", typ: "mensch" }] }, zufall(1));
  S.dran = 0;
  S.phase = phase;
  S.spieler[0].hand = ks(hand);
  S.spieler[0].draussen = draussen;
  S.spieler[1].hand = ks("K2 P9");
  S.tisch = tisch.map((t, i) => ({ id: i + 1, karten: ks(t) }));
  S.naechsteId = tisch.length + 1;
  S.ablage = ks(ablage);
  S.zug.alt = S.tisch.flatMap((g) => g.karten);
  return S;
}
