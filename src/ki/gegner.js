// Computer-Gegner. Sie bekommen nur, was ein Mensch am Tisch auch sieht (siehe `sicht`).
//  leicht: legt Offensichtliches, übersieht manches, wirft wenig überlegt ab
//  mittel: legt gut an, baut mit bis zu zwei Kombinationen um
//  schwer: merkt sich alle offenen Karten, rechnet den ganzen Tisch durch, geizt mit Jokern

import { farbe, handwert, istJoker, rang } from "../regeln/karten.js";
import { ergaenze, fuegeEin, pruefe, tauschbarerJoker } from "../regeln/kombination.js";
import { abwerfen, bewege, setzeTisch, ziehen, zurueck } from "../regeln/spiel.js";
import { loese } from "./loeser.js";

/** Öffentlich sichtbarer Ausschnitt des Spiels für den Spieler am Zug */
export function sicht(S) {
  const p = S.spieler[S.dran];
  return {
    modus: S.modus, minimum: S.minimum, eck: !!S.ueberEck, stufe: p.stufe || "mittel",
    hand: p.hand.slice(), draussen: p.draussen,
    tisch: S.tisch.map((g) => ({ id: g.id, karten: g.karten.slice() })),
    ablage: S.ablage.slice(), stapel: S.stapel.length, vonAblage: S.zug.vonAblage,
    andere: S.spieler.filter((x) => x !== p).map((x) => ({ karten: x.hand.length, draussen: x.draussen })),
  };
}

// ---------- Ziehen ----------

export function waehleStapel(v) {
  if (!v.ablage.length || v.stufe === "leicht" && Math.random() < 0.5) return "stapel";
  const oben = v.ablage[v.ablage.length - 1];
  const mit = { ...v, hand: [...v.hand, oben], vonAblage: oben };
  const plan = plane(mit, true);
  if (!v.draussen) return plan.draussen && !plan.hand.includes(oben) ? "ablage" : "stapel";
  if (istJoker(oben)) return "ablage";
  if (plan.hand.includes(oben)) return "stapel";
  // Lohnt nur, wenn danach weniger auf der Hand ist als ohne diese Karte
  const ohne = plane({ ...v, vonAblage: null }, true);
  const abwerfbar = plan.hand.some((k) => k !== oben);
  return abwerfbar && plan.hand.length <= ohne.hand.length ? "ablage" : "stapel";
}

/** A sensible turn without rebuilding the table. Fast enough for the server, which has little computing time. */
export const quickPlan = (v) => planeZug({ ...v, stufe: "mittel", rebuild: false });

// ---------- Legen ----------

/**
 * Plant den Rest des Zuges.
 * @returns {{aktionen: object[], abwurf: number}}
 *   Aktionen: { art: "bewege", karten, ziel } oder { art: "tisch", tisch } (Umbau)
 */
export function planeZug(v) {
  const plan = plane(v, false);
  return { aktionen: plan.aktionen, abwurf: waehleAbwurf({ ...v, hand: plan.hand, tisch: plan.tisch, draussen: plan.draussen }) };
}

function plane(v, sicher) {
  const st = { hand: v.hand.slice(), tisch: v.tisch.map((g) => ({ ...g })), draussen: v.draussen, aktionen: [] };
  const uebersieht = () => !sicher && v.stufe === "leicht" && Math.random() < 0.4;
  // Wer gerade erst vom Ablagestapel genommen hat, darf diese Karte nicht abwerfen: eine andere muss übrig bleiben
  if (!st.draussen) {
    if (uebersieht() && v.vonAblage === null) return st;
    if (!ersteAuslage(st, v)) return st;
  } else if (v.modus === "normal" || v.stufe === "leicht" || v.rebuild === false) {
    legeKombinationen(st, v);
  }
  for (let weiter = true; weiter;) {
    weiter = false;
    if (v.modus === "normal" && tauscheJoker(st, v)) weiter = true;
    if (legeAn(st, v, uebersieht)) weiter = true;
    if (weiter && legeKombinationen(st, v)) weiter = true;
  }
  if (v.modus === "raeuber" && v.stufe !== "leicht" && v.rebuild !== false) baueUm(st, v);
  // Nur noch die eben genommene Karte übrig: die dürfte nicht abgeworfen werden, also den letzten Schritt lassen
  if (v.vonAblage !== null && st.hand.length === 1 && st.hand[0] === v.vonAblage) return letztenSchrittLassen(v, st);
  return st;
}

function letztenSchrittLassen(v, st) {
  const neu = { hand: v.hand.slice(), tisch: v.tisch.map((g) => ({ ...g })), draussen: v.draussen, aktionen: [] };
  for (const a of st.aktionen.slice(0, -1)) fuehreAus(neu, a);
  return neu;
}

function fuehreAus(st, a) {
  st.aktionen.push(a);
  st.hand = a.hand;
  st.tisch = a.nachher;
  st.draussen = true;
}

/** Hält fest, was eine Aktion bewirkt. `nachher` und `hand` braucht nur die Planung selbst. */
function neueGruppe(st, karten) {
  fuehreAus(st, {
    art: "bewege", karten, ziel: { typ: "neu" },
    hand: st.hand.filter((k) => !karten.includes(k)),
    nachher: [...st.tisch, { id: null, karten }],
  });
}

function ersteAuslage(st, v) {
  const mindestens = Math.max(1, v.minimum);
  const l = loese({ frei: st.hand, ziel: "punkte", eck: v.eck });
  if (!l || l.wert < mindestens) return false;
  let gruppen = l.gruppen;
  if (v.vonAblage !== null && !gruppen.flat().includes(v.vonAblage)) {
    // Die genommene Karte muss mit hinaus. Gleiche Karte aus dem anderen Blatt zählt auch, dann wird getauscht.
    const zwilling = gruppen.flat().find((k) => k % 52 === v.vonAblage % 52 && k < 104 && v.vonAblage < 104);
    if (zwilling === undefined) {
      const mit = loese({ pflicht: [v.vonAblage], frei: st.hand.filter((k) => k !== v.vonAblage), ziel: "punkte", eck: v.eck });
      if (!mit || mit.wert < mindestens) return false;
      gruppen = mit.gruppen;
    } else gruppen = gruppen.map((g) => g.map((k) => (k === zwilling ? v.vonAblage : k)));
  }
  // Teure Kombinationen zuerst, dann ist die Hürde schnell genommen
  gruppen.sort((a, b) => pruefe(b, v.eck).punkte - pruefe(a, v.eck).punkte);
  gruppen.forEach((g) => neueGruppe(st, g));
  return true;
}

const jokerWert = (v) => (v.stufe === "schwer" && Math.min(...v.andere.map((a) => a.karten)) > 4 ? 8 : 0);

function legeKombinationen(st, v) {
  if (st.hand.length < 4) return false;
  const l = loese({ frei: st.hand, jokerWert: jokerWert(v), eck: v.eck });
  if (!l || !l.gruppen.length) return false;
  l.gruppen.forEach((g) => neueGruppe(st, g));
  return true;
}

function legeAn(st, v, uebersieht) {
  let etwas = false;
  for (const k of st.hand.slice().sort((a, b) => handwert(b) - handwert(a))) {
    if (st.hand.length < 2) break;
    if (istJoker(k) && jokerWert(v) && st.hand.length > 2) continue; // Joker aufheben
    if (uebersieht()) continue;
    for (const g of st.tisch) {
      const neu = v.modus === "normal" ? ergaenze(g.karten, [k], "rechts", v.eck) : fuegeEin(g.karten, [k], "rechts", v.eck);
      if (!neu) continue;
      fuehreAus(st, {
        art: "bewege", karten: [k], ziel: { typ: "gruppe", id: g.id, mit: g.karten[0] },
        hand: st.hand.filter((x) => x !== k),
        nachher: st.tisch.map((x) => (x === g ? { id: g.id, karten: neu } : x)),
      });
      etwas = true;
      break;
    }
  }
  return etwas;
}

function tauscheJoker(st, v) {
  for (const k of st.hand) for (const g of st.tisch) {
    const i = tauschbarerJoker(g.karten, k, null, v.eck);
    if (i < 0) continue;
    const joker = g.karten[i], neu = g.karten.slice();
    neu[i] = k;
    fuehreAus(st, {
      art: "bewege", karten: [k], ziel: { typ: "gruppe", id: g.id, mit: g.karten[0], joker },
      hand: st.hand.filter((x) => x !== k).concat(joker),
      nachher: st.tisch.map((x) => (x === g ? { id: g.id, karten: neu } : x)),
    });
    return true;
  }
  return false;
}

// ---------- Umbauen beim Räuberrommé ----------

function baueUm(st, v) {
  const jw = jokerWert(v);
  for (let runde = 0; runde < 6 && st.hand.length > 1; runde++) {
    const lage = besterTeilumbau(st, jw, v.eck) || (v.stufe === "schwer" ? ganzerUmbau(st, jw, v.eck) : null);
    if (!lage) return;
    fuehreAus(st, { art: "tisch", tisch: lage.tisch, hand: lage.hand, nachher: lage.tisch });
  }
}

const verwandt = (a, b) => a.some((x) => b.some((y) => istJoker(x) || istJoker(y) || rang(x) === rang(y) || farbe(x) === farbe(y)));

/** Umbau von höchstens zwei Kombinationen, damit der Tisch übersichtlich bleibt */
function besterTeilumbau(st, jw, eck) {
  const ohne = st.hand.length;
  let beste = null;
  const T = st.tisch;
  const versuche = (teil) => {
    const pflicht = teil.flatMap((g) => g.karten);
    const l = loese({ pflicht, frei: st.hand, jokerWert: jw, budget: 4000, eck });
    if (!l || l.rest.length >= ohne) return;
    const gewinn = ohne - l.rest.length;
    if (!beste || gewinn > beste.gewinn) beste = { gewinn, teil, l };
  };
  for (const g of T) versuche([g]);
  if (!beste) for (let a = 0; a < T.length; a++) for (let b = a + 1; b < T.length; b++) if (verwandt(T[a].karten, T[b].karten)) versuche([T[a], T[b]]);
  return beste && { hand: beste.l.rest, tisch: vergibIds(T, beste.teil, beste.l.gruppen) };
}

function ganzerUmbau(st, jw, eck) {
  const l = loese({ pflicht: st.tisch.flatMap((g) => g.karten), frei: st.hand, jokerWert: jw, budget: 60000, eck });
  if (!l || l.rest.length >= st.hand.length) return null;
  return { hand: l.rest, tisch: vergibIds(st.tisch, st.tisch, l.gruppen) };
}

/** Neue Gruppen übernehmen den Platz der alten, mit der sie am meisten gemeinsam haben. */
function vergibIds(tisch, ersetzt, gruppen) {
  const offen = gruppen.slice();
  const aus = [];
  for (const g of tisch) {
    if (!ersetzt.includes(g)) { aus.push(g); continue; }
    let beste = -1, treffer = 0;
    offen.forEach((n, i) => { const t = n.filter((k) => g.karten.includes(k)).length; if (t > treffer) { treffer = t; beste = i; } });
    if (beste >= 0) aus.push({ id: g.id, karten: offen.splice(beste, 1)[0] });
  }
  return aus.concat(offen.map((karten) => ({ id: null, karten })));
}

// ---------- Abwerfen ----------

function waehleAbwurf(v) {
  const wahl = v.hand.filter((k) => k !== v.vonAblage);
  const ohneJoker = wahl.filter((k) => !istJoker(k));
  const liste = ohneJoker.length ? ohneJoker : wahl;
  if (!liste.length) return v.hand[0];
  if (v.stufe === "leicht" && Math.random() < 0.4) return liste[Math.floor(Math.random() * liste.length)];
  const offen = new Map(); // wie viele Exemplare einer Karte sind schon zu sehen?
  const zaehle = (k) => offen.set(k % 52, (offen.get(k % 52) || 0) + 1);
  if (v.stufe === "schwer") [...v.ablage, ...v.tisch.flatMap((g) => g.karten)].forEach((k) => !istJoker(k) && zaehle(k));
  v.hand.forEach((k) => !istJoker(k) && zaehle(k));
  const nah = Math.min(...v.andere.map((a) => a.karten));
  // Je näher das Rundenende, desto schwerer wiegen die Minuspunkte
  const last = v.draussen ? (nah <= 4 ? 0.9 : 0.45) : (nah <= 4 ? 0.6 : 0.12);
  let beste = liste[0], bw = -Infinity;
  for (const k of liste) {
    let w = handwert(k) * last - nutzen(k, v.hand, offen, v.eck);
    if (v.stufe === "schwer" && v.andere.some((a) => a.draussen)) {
      // Was am Tisch passt, kommt den Gegnern gelegen
      if (v.tisch.some((g) => ergaenze(g.karten, [k], "rechts", v.eck))) w -= 5;
    }
    w += Math.random() * 0.01;
    if (w > bw) { bw = w; beste = k; }
  }
  return beste;
}

/** Wie viele noch erreichbare Karten machen aus dieser Karte und einer zweiten eine Kombination? */
function nutzen(k, hand, offen, eck) {
  const f = farbe(k), r = rang(k);
  const frei = (ff, rr) => {
    if (!eck && (rr < 1 || rr > 14)) return 0;
    return Math.max(0, 2 - (offen.get(ff * 13 + ((rr + 12) % 13)) || 0));
  };
  let summe = 0;
  const partner = new Set();
  for (const o of hand) {
    if (o === k || istJoker(o) || partner.has(o % 52)) continue;
    partner.add(o % 52);
    const g = farbe(o), q = rang(o);
    if (q === r && g !== f) {
      for (let x = 0; x < 4; x++) if (x !== f && x !== g) summe += frei(x, r) * 1.1;
    } else if (g === f && eck) { // im Kreis gezählt
      const vor = (q - r + 13) % 13, lo = vor <= 2 ? r : q, d = Math.min(vor, 13 - vor);
      if (d === 1) summe += frei(f, lo - 1) + frei(f, lo + 2);
      if (d === 2) summe += frei(f, lo + 1);
    } else if (g === f) {
      for (const [a, b] of [[r, q], [r === 1 ? 14 : r, q === 1 ? 14 : q]]) {
        const d = Math.abs(a - b), lo = Math.min(a, b);
        if (d === 1) summe += (frei(f, lo - 1) + frei(f, lo + 2)) * (r === 1 || q === 1 ? 0.6 : 1);
        if (d === 2) summe += frei(f, lo + 1);
        if (r !== 1 && q !== 1) break;
      }
    }
  }
  return summe;
}

// ---------- Ausführen ----------

/** Wendet eine geplante Aktion über die normalen Spielregeln an. */
export function wendeAn(S, a) {
  if (a.art === "tisch") {
    // Gruppen, die im selben Zug entstanden sind, kennt die Planung noch ohne Nummer
    const frei = S.tisch.filter((g) => !a.tisch.some((n) => n.id === g.id));
    const tisch = a.tisch.map((n) => {
      if (n.id !== null) return n;
      const i = frei.findIndex((g) => g.karten.some((k) => n.karten.includes(k)));
      return { id: i < 0 ? null : frei.splice(i, 1)[0].id, karten: n.karten };
    });
    return setzeTisch(S, tisch);
  }
  if (a.ziel.typ === "neu") return bewege(S, a.karten, a.ziel);
  const g = S.tisch.find((x) => x.karten.includes(a.ziel.mit));
  return bewege(S, a.karten, { typ: "gruppe", id: g && g.id, joker: a.ziel.joker });
}

/** Beendet den Zug. Geht der Plan nicht auf, wird alles zurückgenommen und schlicht abgeworfen. */
export function beendeZug(S, abwurf) {
  const e = abwerfen(S, abwurf);
  if (e.ok) return { ...e, karte: abwurf };
  while (zurueck(S).ok);
  if (S.phase === "ziehen") ziehen(S, "stapel");
  for (const k of S.spieler[S.dran].hand) {
    const n = abwerfen(S, k);
    if (n.ok) return { ...n, karte: k, notfall: e.fehler };
  }
  throw new Error("Zug lässt sich nicht beenden: " + e.fehler);
}
