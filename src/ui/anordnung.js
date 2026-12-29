// Wo liegt was? Reine Rechnung in Bildschirmpunkten, ohne DOM und ohne 3D.
// Die Ansicht übersetzt die Plätze danach in die Szene.
import { KARTENHOEHE } from "../szene/masse.js";

export const NEIGUNG = 0.5;
const FLACH = Math.cos(NEIGUNG); // so stark verkürzt die Schräge liegende Karten
const STUFE = 0.4; // sichtbarer Anteil einer überlappten Karte, gerade so breit wie ihre Ecke

/**
 * @param {{breite: number, hoehe: number, oben?: number, unten?: number,
 *          gegner: number[], gruppen: number[], hand: number}} e
 *   gegner: Kartenzahl je Gegner, gruppen: Kartenzahl je Kombination
 */
export function anordne(e) {
  const { breite: W, hoehe: H, oben = 0, unten = 0 } = e;
  const quer = W > H * 1.1;
  const flachDruck = H < 520;
  const leiste = { h: flachDruck ? 46 : 54, y: 0 };
  leiste.y = H - unten - 10 - leiste.h;

  const kw = quer ? grenze(H / 7.4, 50, 104) : grenze(Math.min(W / 6.3, H / 11.5), 46, 92);
  const kh = kw * KARTENHOEHE;
  const stapelW = kw * 0.92, stapelH = stapelW * KARTENHOEHE * FLACH;

  // Gegner oben
  const g = { y: oben + 6, h: flachDruck ? 50 : 84 };
  const rechtsFrei = 52; // Platz für das Menü
  const gb = (W - rechtsFrei - 8) / Math.max(1, e.gegner.length);
  const gegner = e.gegner.map((n, i) => {
    const w = Math.min(28, gb * 0.34), mitte = 8 + gb * (i + 0.5);
    const faecher = Math.min(gb - w - 14, (n - 1) * 6, 74);
    const y = g.y + (flachDruck ? 42 : 62);
    return { x: mitte, y: g.y, b: gb - 6, karten: reihe(n, mitte, y, w, n > 1 ? faecher / (n - 1) : 0, 0.05) };
  });

  // Hand unten: hochkant bis zu zwei Reihen
  const seite = quer ? stapelW * 2 + 72 : 0;
  const hx0 = 12 + seite, hx1 = W - 12 - seite;
  const handB = hx1 - hx0;
  const reihen = !quer && e.hand > 8 ? 2 : 1;
  const versatz = kh * 0.62;
  const handUnten = leiste.y - 10;
  const handOben = handUnten - kh - (reihen - 1) * versatz;
  const hand = [];
  for (let r = 0, i = 0; r < reihen; r++) {
    const n = reihen === 1 ? e.hand : r === 0 ? Math.floor(e.hand / 2) : Math.ceil(e.hand / 2);
    const schritt = n > 1 ? Math.min(kw * (quer ? 0.8 : 0.9), (handB - kw) / (n - 1)) : 0;
    for (let k = 0; k < n; k++, i++) {
      const u = n > 1 ? (k / (n - 1)) * 2 - 1 : 0;
      hand.push({
        x: (hx0 + hx1) / 2 + (k - (n - 1) / 2) * schritt,
        y: handOben + kh / 2 + r * versatz + u * u * Math.min(7, n), w: kw, h: kh,
        roll: -u * Math.min(0.055, n * 0.007), reihe: r,
      });
    }
  }

  // Stapel, Ablage und Kerze: hochkant in einer Zeile über der Hand, quer daneben
  const meldung = { y: handOben - 40, h: 30 };
  let stapel, ablage, kerze, tischUnten;
  if (quer) {
    const y = handUnten - stapelH / 2 - 4;
    stapel = { x: 32 + stapelW / 2, y, w: stapelW, h: stapelH };
    ablage = { x: 46 + stapelW * 1.5, y, w: stapelW, h: stapelH };
    kerze = { x: W - 30 - stapelW * 0.8, y: y + 6, w: stapelW };
    tischUnten = meldung.y - 8;
  } else {
    const y = meldung.y - 10 - stapelH / 2;
    stapel = { x: W * 0.29, y, w: stapelW, h: stapelH };
    ablage = { x: W * 0.29 + stapelW * 1.45, y, w: stapelW, h: stapelH };
    kerze = { x: W * 0.835, y: y + 8, w: stapelW };
    tischUnten = y - stapelH / 2 - 16;
  }

  const flaeche = { x0: 10, x1: W - 10, y0: g.y + g.h + 8, y1: tischUnten };
  const gruppen = legeGruppen(e.gruppen, flaeche, kw * (quer ? 0.86 : 0.8));
  return { quer, leiste, meldung, gegner, hand, handZone: { x0: hx0, x1: hx1, y0: handOben - 6, y1: handUnten }, stapel, ablage, kerze, flaeche, gruppen, kw, kh };
}

const grenze = (v, a, b) => Math.max(a, Math.min(b, v));

function reihe(n, mitte, y, w, schritt, roll) {
  return Array.from({ length: n }, (_, k) => {
    const u = n > 1 ? (k / (n - 1)) * 2 - 1 : 0;
    return { x: mitte + (k - (n - 1) / 2) * schritt, y: y + u * u * 3, w, roll: -u * roll * Math.min(n, 6) };
  });
}

/** Sucht die größte Kartenbreite, mit der alle Kombinationen auf den Tisch passen. */
function legeGruppen(laengen, f, wunsch) {
  for (let w = wunsch; ; w -= 1) {
    const zeilen = umbruch(laengen, f.x1 - f.x0, w);
    const h = w * KARTENHOEHE * FLACH, abstand = Math.max(8, w * 0.22);
    const hoehe = zeilen.length * (h + abstand) - abstand;
    if (hoehe > f.y1 - f.y0 && w > 20) continue;
    const luft = Math.min(14, Math.max(0, (f.y1 - f.y0 - hoehe) / (zeilen.length + 1)));
    return zeilen.flatMap((z, r) => {
      let x = (f.x0 + f.x1) / 2 - z.breite / 2;
      const y = f.y0 + luft + r * (h + abstand + luft) + h / 2;
      return z.stuecke.map((n) => {
        const b = breiteVon(n, w);
        const karten = Array.from({ length: n }, (_, k) => ({ x: x + w / 2 + k * w * STUFE, y, w, h, roll: 0 }));
        const kasten = { x0: x, x1: x + b, y0: y - h / 2, y1: y + h / 2 };
        x += b + lueckeVon(w);
        return { karten, kasten, w };
      });
    });
  }
}
const breiteVon = (n, w) => w + (n - 1) * w * STUFE;
const lueckeVon = (w) => Math.max(9, w * 0.3);

function umbruch(laengen, platz, w) {
  const zeilen = [];
  let z = null;
  for (const n of laengen) {
    const b = breiteVon(n, w);
    if (!z || z.breite + lueckeVon(w) + b > platz) zeilen.push((z = { breite: b, stuecke: [n] }));
    else { z.breite += lueckeVon(w) + b; z.stuecke.push(n); }
  }
  return zeilen;
}

/** Liegt der Punkt auf der (leicht gedrehten) Karte? */
export function trifft(k, x, y) {
  const c = Math.cos(k.roll || 0), s = Math.sin(k.roll || 0), dx = x - k.x, dy = y - k.y;
  return Math.abs(dx * c - dy * s) <= k.w / 2 && Math.abs(dx * s + dy * c) <= k.h / 2;
}

/** Stelle in der Hand, an der eine hier losgelassene Karte landen soll */
export function handStelle(hand, x, y) {
  if (!hand.length) return 0;
  const reihen = [...new Set(hand.map((k) => k.reihe))];
  const mitte = (r) => hand.find((k) => k.reihe === r).y;
  const r = reihen.reduce((a, b) => (Math.abs(mitte(b) - y) < Math.abs(mitte(a) - y) ? b : a));
  let i = hand.findIndex((k) => k.reihe === r && x < k.x);
  if (i < 0) i = hand.length - 1 - [...hand].reverse().findIndex((k) => k.reihe === r) + 1;
  return i;
}
