// Läuft in einem eigenen Thread, damit die Bilder beim Nachdenken nicht stocken.
import { planeZug, waehleStapel } from "./gegner.js";

self.onmessage = ({ data: { nr, frage, sicht } }) => {
  self.postMessage({ nr, antwort: frage === "stapel" ? waehleStapel(sicht) : planeZug(sicht) });
};
