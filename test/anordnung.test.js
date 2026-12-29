import test from "node:test";
import assert from "node:assert/strict";
import { anordne, handStelle, trifft } from "../src/ui/anordnung.js";

const SCHIRME = [[360, 640], [390, 844], [412, 839], [768, 1024], [844, 390], [1280, 760]];

test("Alles bleibt auf dem Bildschirm und überlappt sich nicht", () => {
  for (const [breite, hoehe] of SCHIRME) for (const hand of [1, 8, 14, 26]) for (const gruppen of [[], [3, 4], Array(22).fill(4)]) {
    const P = anordne({ breite, hoehe, gegner: [13, 5, 1, 13, 9], gruppen, hand });
    const wo = `${breite}x${hoehe}, Hand ${hand}, Gruppen ${gruppen.length}`;
    assert.equal(P.hand.length, hand);
    for (const k of P.hand) assert.ok(k.x - k.w / 2 >= 0 && k.x + k.w / 2 <= breite && k.y + k.h / 2 < P.leiste.y + 8, wo);
    for (const g of P.gruppen) {
      assert.ok(g.kasten.x0 >= 0 && g.kasten.x1 <= breite, wo);
      assert.ok(g.kasten.y1 <= P.flaeche.y1 + 1, `${wo}: Kombination ragt in den Stapel`);
      assert.ok(g.w >= 20, wo);
    }
    P.gruppen.forEach((a, i) => P.gruppen.slice(i + 1).forEach((b) => {
      const A = a.kasten, B = b.kasten;
      assert.ok(A.x1 <= B.x0 || B.x1 <= A.x0 || A.y1 <= B.y0 || B.y1 <= A.y0, wo);
    }));
  }
});

test("Jede Handkarte ist an ihrer Ecke antippbar", () => {
  const { hand } = anordne({ breite: 412, hoehe: 839, gegner: [13], gruppen: [], hand: 14 });
  hand.forEach((k, i) => assert.equal(hand.findLastIndex((h) => trifft(h, k.x - k.w * 0.42, k.y - k.h * 0.42)), i));
});

test("Einfügestelle in der Hand", () => {
  const { hand } = anordne({ breite: 412, hoehe: 839, gegner: [13], gruppen: [], hand: 14 });
  assert.equal(handStelle(hand, 0, hand[0].y), 0);
  assert.equal(handStelle(hand, 412, hand[0].y), 7);
  assert.equal(handStelle(hand, 0, hand[13].y), 7);
  assert.equal(handStelle(hand, 412, hand[13].y), 14);
});
