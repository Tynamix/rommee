// Karten sind reine Nummern: 0..103 zwei Blätter zu 52, 104..109 sechs Joker.
// Alles andere (Farbe, Rang, Wert, Name) wird daraus berechnet.

export const ANZAHL = 110;
export const FARBEN = ["Karo", "Herz", "Pik", "Kreuz"];
export const ZEICHEN = ["♦", "♥", "♠", "♣"];
const RANG_KURZ = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "B", "D", "K", "A"];
const RANG_LANG = ["", "Ass", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Bube", "Dame", "König", "Ass"];

export const istJoker = (id) => id >= 104;
/** 0..3, bei Jokern -1 */
export const farbe = (id) => (istJoker(id) ? -1 : Math.floor((id % 52) / 13));
/** 1 (Ass) bis 13 (König), bei Jokern 0 */
export const rang = (id) => (istJoker(id) ? 0 : (id % 13) + 1);

/** Punkte einer Stelle in einer Kombination. Rang 14 ist das hohe Ass. */
export const stellenwert = (r) => (r === 1 ? 1 : r === 14 ? 11 : Math.min(r, 10));
/** Minuspunkte für eine Karte, die am Rundenende noch auf der Hand ist. */
export const handwert = (id) => (istJoker(id) ? 20 : rang(id) === 1 ? 11 : Math.min(rang(id), 10));

export const kurzname = (id) => (istJoker(id) ? "Joker" : `${RANG_KURZ[rang(id)]}${ZEICHEN[farbe(id)]}`);
export const langname = (id) => (istJoker(id) ? "Joker" : `${FARBEN[farbe(id)]} ${RANG_LANG[rang(id)]}`);

/** Mischt eine Kopie. `zufall` liefert Werte in [0,1) und ist für Tests austauschbar. */
export function mischen(liste, zufall = Math.random) {
  const a = liste.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const neuesBlatt = () => Array.from({ length: ANZAHL }, (_, i) => i);

/** Sortiert eine Hand: "reihen" nach Farbe und Rang, "saetze" nach Rang. Joker stehen hinten. */
export function sortiere(hand, art) {
  const k = (id) => {
    if (istJoker(id)) return 1000 + id;
    return art === "saetze" ? rang(id) * 10 + farbe(id) : farbe(id) * 20 + rang(id);
  };
  return hand.slice().sort((a, b) => k(a) - k(b) || a - b);
}
