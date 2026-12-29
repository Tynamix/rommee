import test from "node:test";
import assert from "node:assert/strict";
import { neuesSpiel, neueRunde, ziehen } from "../src/regeln/spiel.js";
import { ordne, pruefe } from "../src/regeln/kombination.js";
import { beendeZug, planeZug, sicht, waehleStapel, wendeAn } from "../src/ki/gegner.js";
import { loese } from "../src/ki/loeser.js";
import { ks, lage, zufall } from "./hilfe.js";

test("Löser: bestmögliche Punkte", () => {
  const l = loese({ frei: ks("H7 P7 K7 H8 H9 P2"), ziel: "punkte" });
  assert.equal(l.wert, 24, "7-8-9 schlägt den Siebenersatz");
  assert.equal(loese({ frei: ks("HK HA J1 P2"), ziel: "punkte" }).wert, 31);
  assert.equal(loese({ frei: ks("HA H2 H3 P9"), ziel: "punkte" }).wert, 6);
  assert.equal(loese({ frei: ks("HA PA KA P9"), ziel: "punkte" }).wert, 33);
});

test("Löser: Pflichtkarten bleiben auf dem Tisch", () => {
  const pflicht = ks("H5 H6 H7 H8 H9");
  const l = loese({ pflicht, frei: ks("H7' P2") });
  assert.deepEqual(l.rest, ks("P2"));
  assert.ok(pflicht.every((k) => l.gruppen.flat().includes(k)));
  assert.ok(l.gruppen.every((g) => pruefe(g)));
  assert.equal(loese({ pflicht: ks("H5 P9"), frei: ks("K2") }), null);
});

test("Löser: behält eine Karte zum Abwerfen", () => {
  assert.equal(loese({ frei: ks("H7 P7 K7 X7") }).rest.length, 1);
});

test("Schwerer Gegner findet einen Umbau", () => {
  const S = lage({ modus: "raeuber", draussen: true, hand: "H7' P2", tisch: ["H5 H6 H7 H8 H9"] });
  S.spieler[0].stufe = "schwer";
  const plan = planeZug(sicht(S));
  plan.aktionen.forEach((a) => assert.ok(wendeAn(S, a).ok));
  assert.equal(beendeZug(S, plan.abwurf).ende.sieger, 0);
});

/** Spielt ganze Partien und prüft nach jedem Zug, dass keine Karte verloren geht. */
function partie(modus, stufen, saat, minimum = 30, ueberEck = false) {
  const echt = Math.random;
  Math.random = zufall(saat);
  try {
    const S = neuesSpiel({ modus, minimum, ueberEck, ziel: 0, spieler: stufen.map((stufe, i) => ({ name: "C" + i, typ: "computer", stufe })) });
    let zuege = 0, langsam = 0, notfall = 0;
    while (S.phase !== "ende") {
      if (++zuege > 1500) throw new Error("kein Ende");
      const t = performance.now();
      ziehen(S, waehleStapel(sicht(S)));
      const plan = planeZug(sicht(S));
      langsam = Math.max(langsam, performance.now() - t);
      for (const a of plan.aktionen) { const e = wendeAn(S, a); if (!e.ok) throw new Error(`${modus}/${saat}: ${e.fehler} ${JSON.stringify(a)}`); }
      const e = beendeZug(S, plan.abwurf);
      if (e.notfall) { notfall++; if (process.env.LAUT) console.log("Notfall:", e.notfall); }
      const alle = [...S.stapel, ...S.ablage, ...S.tisch.flatMap((g) => g.karten), ...S.spieler.flatMap((s) => s.hand)];
      assert.equal(new Set(alle).size, 110);
      assert.equal(alle.length, 110);
      assert.ok(S.tisch.every((g) => pruefe(g.karten, ueberEck)));
    }
    return { S, zuege, langsam, notfall };
  } finally { Math.random = echt; }
}

const N = Number(process.env.PARTIEN || 12);
for (const modus of ["normal", "raeuber"]) for (const eck of [false, true]) {
  test(`Ganze Partien ohne Regelverstoß: ${modus}${eck ? ", über Eck" : ""}`, () => {
    let zuege = 0, langsam = 0, notfall = 0, patt = 0, ecken = 0;
    for (let i = 0; i < N; i++) {
      const stufen = [["leicht", "mittel", "schwer"], ["schwer", "schwer"], ["mittel", "schwer", "leicht", "mittel", "schwer", "mittel"]][i % 3];
      const e = partie(modus, stufen, 100 + i, [0, 30, 40][i % 3], eck);
      zuege += e.zuege; langsam = Math.max(langsam, e.langsam); notfall += e.notfall; patt += e.S.ergebnis.sieger === null;
      ecken += e.S.tisch.filter((g) => !pruefe(g.karten)).length;
    }
    console.log(`${modus}: ${N} Partien, Ø ${(zuege / N).toFixed(0)} Züge, längste Planung ${langsam.toFixed(0)} ms, Notfälle ${notfall}, ohne Sieger ${patt}, Reihen über Eck ${ecken}`);
    assert.equal(notfall, 0);
    if (!eck) assert.equal(ecken, 0);
  });
}

test("Mehrere Runden: Punkte sammeln sich, der Beginn wandert", () => {
  const S = partie("normal", ["mittel", "mittel"], 7).S;
  const b = S.beginner;
  neueRunde(S);
  assert.equal(S.beginner, (b + 1) % 2);
  assert.equal(S.runden.length, 1);
  assert.equal(S.phase, "ziehen");
});

if (process.env.TURNIER) test("Turnier der Stufen", () => {
  for (const modus of ["normal", "raeuber"]) for (const paar of [["leicht", "mittel"], ["mittel", "schwer"]]) {
    const siege = [0, 0];
    for (let i = 0; i < 200; i++) { const s = partie(modus, i % 2 ? paar : [paar[1], paar[0]], 5000 + i).S.ergebnis.sieger; if (s !== null) siege[i % 2 ? s : 1 - s]++; }
    console.log(modus, paar.join(":"), siege.join(":"));
  }
});

test("Löser gegen vollständiges Ausprobieren", () => {
  // Alle Aufteilungen kleiner Hände durchprobieren und vergleichen
  const z = zufall(42);
  const beste = (hand, eck) => {
    const gut = [];
    for (let m = 1; m < 1 << hand.length; m++) {
      const g = ordne(hand.filter((_, i) => m & (1 << i)), eck);
      if (g) gut.push([m, pruefe(g, eck).punkte]);
    }
    const merk = new Map();
    const f = (frei) => {
      if (merk.has(frei)) return merk.get(frei);
      let b = 0;
      for (const [m, p] of gut) if ((m & frei) === m && frei !== m) b = Math.max(b, p + f2(frei & ~m));
      merk.set(frei, b);
      return b;
    };
    const f2 = (frei) => (frei ? f(frei) : -1e9); // eine Karte muss übrig bleiben
    return f((1 << hand.length) - 1);
  };
  for (let i = 0; i < 240; i++) {
    // Wenige Farben und Ränge rund um das Ass, dazu manchmal Joker: So entstehen viele Kombinationen
    const vorrat = [];
    for (const f of i % 4 ? [1, 2] : [0, 1, 2, 3]) for (const r of [[1, 2, 3, 4, 11, 12, 13], [5, 6, 7, 8, 9]][i % 5 ? 0 : 1]) for (const d of [0, 1]) vorrat.push(d * 52 + f * 13 + r - 1);
    const hand = [];
    while (hand.length < 9) hand.push(vorrat.splice(Math.floor(z() * vorrat.length), 1)[0]);
    if (i % 3) hand[0] = 104;
    if (i % 3 === 2) hand[1] = 105;
    for (const eck of [false, true]) {
      const soll = beste(hand, eck), ist = loese({ frei: hand, ziel: "punkte", eck });
      const punkte = ist.gruppen.reduce((a, g) => a + pruefe(g, eck).punkte, 0);
      assert.ok(punkte >= soll, `${hand} eck=${eck}: ${punkte} statt ${soll}`);
      assert.ok(ist.rest.length >= 1);
    }
  }
});
