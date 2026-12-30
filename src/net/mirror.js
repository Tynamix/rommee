// The game as this phone knows it. The server only sends the number of cards in other hands and in the stack.
// Any unknown cards stand in for them here; you only ever see their backs.
import { ANZAHL } from "../regeln/karten.js";

/**
 * Fills the gaps in `view`. Stand-ins stay where they were in `old`, so that cards move the way they really did.
 * If a card turns up somewhere other than its stand-in lies, the two trade places: `swap(a, b)` gets to know which.
 */
export function fill(view, me, old = null, event = null, swap = () => {}) {
  const known = new Set([...view.ablage, ...view.tisch.flatMap((g) => g.karten), ...view.spieler[me].hand]);
  const stack = old ? old.stapel.slice() : [];
  const hands = view.spieler.map((_, i) => (old && i !== me ? old.spieler[i].hand.slice() : []));
  const actor = event && event.who !== me ? event.who : null;
  if (actor !== null && event.kind === "draw" && event.from === "stapel" && stack.length) hands[actor].push(stack.pop());

  for (const k of known) {
    const zone = [stack, ...hands].find((z) => z.includes(k));
    if (!zone) continue; // was visible before
    // My own new card comes from the top of the stack, everything else from the hand of whoever is playing
    const origin = view.spieler[me].hand.includes(k) ? stack : actor !== null ? hands[actor] : null;
    if (origin && (origin === stack || origin !== zone)) {
      const other = origin.findLast((x) => !known.has(x));
      const top = origin === stack && origin.at(-1) === k;
      if (other !== undefined && !top) {
        const from = zone.indexOf(k), to = origin.lastIndexOf(other);
        zone[from] = other;
        origin[to] = k;
        swap(k, other);
      }
    }
  }
  const keep = (zone, n) => zone.filter((k) => !known.has(k)).slice(0, n);
  const newStack = keep(stack, view.stapel.length), newHands = hands.map((h, i) => (i === me ? [] : keep(h, view.spieler[i].hand.length)));
  const placed = new Set([...known, ...newStack, ...newHands.flat()]);
  const spare = Array.from({ length: ANZAHL }, (_, k) => k).filter((k) => !placed.has(k));
  // Cards taken back from the table return to whoever is playing
  const order = view.spieler.map((_, i) => i).filter((i) => i !== me).sort((a, b) => (b === actor) - (a === actor));
  for (const i of order) while (newHands[i].length < view.spieler[i].hand.length) newHands[i].push(spare.shift());
  while (newStack.length < view.stapel.length) newStack.unshift(spare.shift());
  return { ...view, stapel: newStack, spieler: view.spieler.map((s, i) => (i === me ? s : { ...s, hand: newHands[i] })) };
}
