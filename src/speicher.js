// Merkt sich Einstellungen und das laufende Spiel auf diesem Gerät. Ohne Speicher (privater Modus) geht es auch.
const lies = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const schreibe = (k, w) => { try { if (w === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(w)); } catch { /* dann eben nicht */ } };

export const ladeEinstellungen = () => lies("rommee-einstellungen") || {};
export const merkeEinstellungen = (e) => schreibe("rommee-einstellungen", { ...ladeEinstellungen(), ...e });
export function ladeSpiel() {
  const s = lies("rommee-spiel");
  return s && s.S && s.S.version === 1 ? s : null;
}
export const merkeSpiel = (s) => schreibe("rommee-spiel", s);
/** Room of an online game. After a day the server no longer has it. */
export function loadRoom() {
  const r = lies("rommee-room");
  return r && Date.now() - r.time < 24 * 3600e3 ? r : null;
}
export const rememberRoom = (r) => schreibe("rommee-room", r);
