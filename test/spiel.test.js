import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/regeln/spiel.js";
import { k, ks, lage, zufall } from "./hilfe.js";

const ok = (e) => { assert.ok(e.ok, e.fehler); return e; };
const nein = (e, muster) => { assert.equal(e.ok, false); if (muster) assert.match(e.fehler, muster); };

test("Austeilen", () => {
  const S = R.neuesSpiel({ modus: "normal", minimum: 30, ziel: 500, spieler: Array.from({ length: 6 }, (_, i) => ({ name: "S" + i, typ: "mensch" })) }, zufall(3));
  const alle = [...S.stapel, ...S.ablage, ...S.spieler.flatMap((s) => s.hand)];
  assert.equal(new Set(alle).size, 110);
  assert.ok(S.spieler.every((s) => s.hand.length === 13));
});

test("Erstauslage braucht die eingestellten Punkte", () => {
  const S = lage({ hand: "H2 H3 H4 PK KK XK P5" });
  ok(R.bewege(S, ks("H2 H3 H4"), { typ: "neu" }));
  nein(R.abwerfen(S, k("P5")), /9 von 30/);
  ok(R.bewege(S, ks("PK KK XK"), { typ: "neu" }));
  const e = ok(R.abwerfen(S, k("P5")));
  assert.equal(e.ende.sieger, 0);
  assert.equal(e.ende.handrommee, true);
  assert.deepEqual(S.spieler.map((s) => s.punkte), [0, 22], "Handrommé zählt doppelt");
});

test("Ohne Mindestpunkte reicht jede Kombination", () => {
  const S = lage({ minimum: 0, hand: "H2 H3 H4 P5 P9", tisch: ["K5 H5 X5"] });
  nein(R.bewege(S, ks("P5"), { typ: "gruppe", id: 1 }), /zuerst/);
  ok(R.bewege(S, ks("H2 H3 H4"), { typ: "neu" }));
  ok(R.bewege(S, ks("P5"), { typ: "gruppe", id: 1 }));
});

test("Anlegen erst nach der Erstauslage, danach im selben Zug erlaubt", () => {
  const S = lage({ hand: "HK PK KK H8 P2 P3", tisch: ["H5 H6 H7"] });
  nein(R.bewege(S, ks("H8"), { typ: "gruppe", id: 1 }), /30 Punkten/);
  ok(R.bewege(S, ks("HK PK KK"), { typ: "neu" }));
  ok(R.bewege(S, ks("H8"), { typ: "gruppe", id: 1 }));
  nein(R.bewege(S, ks("HK"), { typ: "hand" }), /Zurück/);
  ok(R.zurueck(S));
  assert.deepEqual(S.tisch[0].karten, ks("H5 H6 H7"));
  ok(R.zurueck(S));
  assert.equal(S.spieler[0].hand.length, 6);
  assert.equal(R.kannZurueck(S), false);
});

test("Eine Karte bleibt zum Abwerfen", () => {
  const S = lage({ draussen: true, hand: "H7 P7 K7" });
  nein(R.bewege(S, ks("H7 P7 K7"), { typ: "neu" }), /Abwerfen/);
});

test("Normales Rommé: Tisch bleibt liegen, Joker wird getauscht", () => {
  const S = lage({ draussen: true, hand: "H7 P2 P3", tisch: ["H6 J1 H8", "K5 X5 P5"] });
  nein(R.bewege(S, ks("K5"), { typ: "neu" }), /bleiben/);
  const e = ok(R.bewege(S, ks("H7"), { typ: "gruppe", id: 1 }));
  assert.equal(e.joker, k("J1"));
  assert.deepEqual(S.tisch[0].karten, ks("H6 H7 H8"));
  assert.ok(S.spieler[0].hand.includes(k("J1")));
  nein(R.bewege(S, ks("H7"), { typ: "hand" }), /Tisch/);
  ok(R.abwerfen(S, k("P2")));
});

test("Joker im Satz: auf den Joker = tauschen, daneben = anlegen", () => {
  const S = lage({ draussen: true, hand: "K7 P2 P3", tisch: ["H7 P7 J1"] });
  ok(R.bewege(S, ks("K7"), { typ: "gruppe", id: 1 }));
  assert.equal(S.tisch[0].karten.length, 4);
  ok(R.zurueck(S));
  assert.equal(ok(R.bewege(S, ks("K7"), { typ: "gruppe", id: 1, joker: k("J1") })).joker, k("J1"));
});

test("Räuberrommé: umbauen, unfertig bleibt nur während des Zuges", () => {
  const S = lage({ modus: "raeuber", draussen: true, hand: "H7' P2", tisch: ["H5 H6 H7 H8 H9", "K7 X7 P7"] });
  // 7 zu 5-9 gelegt: zwei Reihen wären 5 6 7 / 7 8 9
  ok(R.bewege(S, ks("H7"), { typ: "neu" }));
  assert.equal(S.tisch.length, 4, "Rest teilt sich an der Lücke");
  nein(R.abwerfen(S, k("P2")), /unvollständig/);
  const links = S.tisch.find((g) => g.karten.includes(k("H5"))).id;
  ok(R.bewege(S, ks("H7"), { typ: "gruppe", id: links }));
  const rechts = S.tisch.find((g) => g.karten.includes(k("H9"))).id;
  ok(R.bewege(S, ks("H7'"), { typ: "gruppe", id: rechts, seite: "links" }));
  assert.equal(R.hindernis(S), null);
  nein(R.bewege(S, ks("K7"), { typ: "hand" }), /Tisch/);
  assert.equal(ok(R.abwerfen(S, k("P2"))).ende.sieger, 0);
});

test("Räuberrommé: vor der Erstauslage kein Umbauen", () => {
  const S = lage({ modus: "raeuber", hand: "HK PK KK P2", tisch: ["H5 H6 H7 H8"] });
  nein(R.bewege(S, ks("H8"), { typ: "neu" }), /30/);
  ok(R.bewege(S, ks("HK PK KK"), { typ: "neu" }));
  ok(R.bewege(S, ks("H8"), { typ: "neu" }));
  nein(R.abwerfen(S, k("P2")), /unvollständig/);
});

test("Ablagestapel: vor der Erstauslage nur zum sofortigen Auslegen", () => {
  const S = lage({ phase: "ziehen", hand: "HK PK P2 P3", ablage: "X2 KK" });
  ok(R.ziehen(S, "ablage"));
  nein(R.abwerfen(S, k("P2")), /jetzt auslegen/);
  ok(R.bewege(S, ks("HK PK KK"), { typ: "neu" }));
  ok(R.abwerfen(S, k("P2")));
  assert.equal(S.spieler[0].draussen, true);
  assert.equal(S.dran, 1);
});

test("Ablagestapel: genommene Karte nicht gleich wieder abwerfen, aber zurückgeben", () => {
  const S = lage({ phase: "ziehen", draussen: true, hand: "HK P2" });
  ok(R.ziehen(S, "ablage"));
  nein(R.abwerfen(S, k("X2")), /andere/);
  ok(R.zurueck(S));
  assert.equal(S.phase, "ziehen");
  assert.deepEqual(S.ablage, ks("X2"));
  ok(R.ziehen(S, "stapel"));
  assert.equal(R.kannZurueck(S), false, "verdeckt gezogen bleibt gezogen");
});

test("Leerer Stapel wird aus der Ablage gemischt", () => {
  const S = lage({ phase: "ziehen", hand: "HK P2", ablage: "X2 X3 X4" });
  S.stapel = [];
  const e = ok(R.ziehen(S, "stapel", zufall(5)));
  assert.notEqual(e.karte, null);
  assert.equal(S.ablage.length, 1);
  assert.equal(S.ablage[0], k("X4"));
});

test("Eigene frische Kombination kommt ganz zurück, wenn sie zerfällt", () => {
  const S = lage({ hand: "H2 H3 H4 P9 P2" });
  ok(R.bewege(S, ks("H2 H3 H4"), { typ: "neu" }));
  ok(R.bewege(S, ks("H3"), { typ: "hand" }));
  assert.equal(S.tisch.length, 0);
  assert.equal(S.spieler[0].hand.length, 5);
});

test("Spielende bei Punktegrenze und bei einzelner Runde", () => {
  for (const [ziel, vorbei] of [[0, true], [500, false], [11, true]]) {
    const S = lage({ ziel, draussen: true, hand: "P5" });
    const { ende } = ok(R.abwerfen(S, k("P5")));
    assert.equal(ende.vorbei, vorbei);
    assert.equal(ende.punkte[1], 11);
    if (vorbei) assert.deepEqual(ende.gewinner, [0]);
  }
});

test("Hand umstecken", () => {
  const p = { hand: ks("H2 H3 H4 H5") };
  R.steckeUm(p, ks("H2"), 3);
  assert.deepEqual(p.hand, ks("H3 H4 H2 H5"));
  R.steckeUm(p, ks("H5 H2"), 0);
  assert.deepEqual(p.hand, ks("H5 H2 H3 H4"));
});

test("Jokertausch geht auch mit der letzten Karte", () => {
  const S = lage({ draussen: true, hand: "H7", tisch: ["H6 J1 H8"] });
  ok(R.bewege(S, ks("H7"), { typ: "gruppe", id: 1 }));
  assert.equal(ok(R.abwerfen(S, k("J1"))).ende.sieger, 0);
});

test("Über Eck gilt nur, wenn es eingestellt ist", () => {
  for (const eck of [false, true]) {
    const S = lage({ modus: "raeuber", draussen: true, hand: "K2 P9", tisch: ["K10 KB KD KK KA"] });
    S.ueberEck = eck;
    ok(R.bewege(S, ks("K2"), { typ: "gruppe", id: 1 }));
    assert.equal(R.hindernis(S) === null, eck);
  }
  nein(R.bewege(lage({ draussen: true, hand: "HK HA H2 P9" }), ks("HK HA H2"), { typ: "neu" }), /ausgeschaltet/);
});
