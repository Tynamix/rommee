import test from "node:test";
import assert from "node:assert/strict";
import { ergaenze, fuegeEin, ordne, pruefe, tauschbarerJoker } from "../src/regeln/kombination.js";
import { k, ks } from "./hilfe.js";

const punkte = (t) => pruefe(ks(t))?.punkte ?? null;

test("Sätze", () => {
  assert.equal(punkte("H7 P7 K7"), 21);
  assert.equal(punkte("HA PA KA XA"), 44);
  assert.equal(punkte("HK PK J1"), 30);
  assert.equal(punkte("H7 J1 P7 J2"), 28);
  assert.equal(punkte("H7 H7' P7"), null, "gleiche Farbe doppelt");
  assert.equal(punkte("H7 J1 J2"), null, "mehr Joker als echte Karten");
  assert.equal(punkte("H7 P7 K7 X7 J1"), null, "höchstens vier");
  assert.equal(punkte("H7 P7"), null);
});

test("Reihen", () => {
  assert.equal(punkte("HA H2 H3"), 6, "Ass vor der 2 zählt 1");
  assert.equal(punkte("HD HK HA"), 31, "Ass nach dem König zählt 11");
  assert.equal(punkte("HK HA H2"), null, "nicht über Eck");
  assert.equal(punkte("H5 J1 H7"), 18);
  assert.equal(punkte("J1 HK HA"), 31);
  assert.equal(punkte("HK HA J1"), null, "über dem Ass ist Schluss");
  assert.equal(punkte("J1 HA H2"), null, "unter dem Ass ist Schluss");
  assert.equal(punkte("H5 H6 P7"), null);
  assert.equal(punkte("H5 H7 H6"), null, "Reihenfolge zählt");
  assert.equal(punkte("H2 H3 H4 H5 H6 H7 H8 H9 H10 HB HD HK HA"), 95);
});

test("ordnen", () => {
  assert.deepEqual(ordne(ks("H7 H5 H6")), ks("H5 H6 H7"));
  assert.deepEqual(ordne(ks("J1 H5 H7")), ks("H5 J1 H7"));
  assert.deepEqual(ordne(ks("HA H3 H2")), ks("HA H2 H3"));
  assert.deepEqual(ordne(ks("HA J1 HK")), ks("J1 HK HA"));
  assert.deepEqual(ordne(ks("H8 J1 H7")), ks("H7 H8 J1"), "freier Joker nach oben");
  assert.equal(ordne(ks("H5 H9 J1")), null);
});

test("anlegen", () => {
  assert.deepEqual(ergaenze(ks("H5 H6 H7"), ks("H9 H8")), ks("H5 H6 H7 H8 H9"));
  assert.deepEqual(ergaenze(ks("H5 H6 H7"), ks("J1"), "links"), ks("J1 H5 H6 H7"));
  assert.equal(ergaenze(ks("H6 J1 H8"), ks("H7")), null, "normal rückt kein Joker weiter");
  assert.deepEqual(fuegeEin(ks("H6 J1 H8"), ks("H7")), ks("H6 H7 H8 J1"), "beim Räubern schon");
  assert.deepEqual(ergaenze(ks("H7 P7 K7"), ks("X7")), ks("H7 P7 K7 X7"));
});

test("Joker tauschen", () => {
  assert.equal(tauschbarerJoker(ks("H6 J1 H8"), k("H7")), 1);
  assert.equal(tauschbarerJoker(ks("H6 J1 H8"), k("P7")), -1);
  assert.equal(tauschbarerJoker(ks("H7 P7 J1"), k("K7")), 2);
  assert.equal(tauschbarerJoker(ks("H7 P7 J1"), k("H7'")), -1, "Farbe schon da");
  assert.equal(tauschbarerJoker(ks("H7 J1 P7 J2"), k("K7"), k("J2")), 3);
});

test("Über Eck", () => {
  const p = (t) => pruefe(ks(t), true)?.punkte ?? null;
  assert.equal(p("K10 KB KD KK KA K2"), 53, "die Reihe aus dem ersten Spiel");
  assert.equal(p("HK HA H2"), 23);
  assert.equal(p("HA H2 H3"), 6, "am Anfang zählt das Ass weiter 1");
  assert.equal(p("HD HK HA"), 31);
  assert.equal(p("HK J1 H2"), 23, "Joker als Ass");
  assert.equal(p("HK HA H3"), null);
  assert.equal(p("H2 H3 H4 H5 H6 H7 H8 H9 H10 HB HD HK HA H2'"), null, "höchstens einmal herum");
  assert.deepEqual(ordne(ks("H2 HK HA"), true), ks("HK HA H2"));
  assert.deepEqual(ordne(ks("H2 J1 HK"), true), ks("HK J1 H2"));
  assert.equal(ordne(ks("H2 HK HA")), null);
  assert.deepEqual(ergaenze(ks("K10 KB KD KK KA"), ks("K2"), "rechts", true), ks("K10 KB KD KK KA K2"));
  assert.equal(tauschbarerJoker(ks("HK J1 H2"), k("HA"), null, true), 1);
});

test("Doppelte Karten ergeben keine Reihe", () => {
  for (const eck of [false, true]) assert.equal(ordne(ks("H5 H5' H6 H7"), eck), null);
});
