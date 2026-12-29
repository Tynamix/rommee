// Einstieg: verbindet Startbild, Partie, Spielansicht und Szene.
import { Szene } from "./szene/szene.js";
import { Startbild } from "./ui/startbild.js";
import { Spielansicht } from "./ui/spielansicht.js";
import { Dialoge } from "./ui/dialoge.js";
import { Partie } from "./partie.js";
import { Denker } from "./ki/denker.js";
import * as klang from "./klang.js";
import { ladeEinstellungen, ladeSpiel, merkeEinstellungen, merkeSpiel } from "./speicher.js";

const schirm = (name) => { document.body.dataset.schirm = name; };

async function los() {
  let szene;
  try {
    szene = new Szene(document.getElementById("buehne"));
  } catch (e) {
    console.error(e);
    document.body.dataset.schirm = "fehler";
    return;
  }
  const dialoge = new Dialoge();
  const ansicht = new Spielansicht(szene, dialoge);
  const denker = new Denker();
  let partie = null;

  klang.setzeStumm(!!ladeEinstellungen().stumm);
  dialoge.beiTon = (stumm) => merkeEinstellungen({ stumm });
  addEventListener("pointerdown", () => klang.wecke(), { capture: true });

  function insSpiel() {
    partie = new Partie(ansicht, denker);
    ansicht.partie = partie;
    ansicht.imSpiel = true;
    ansicht.wahl.clear();
    schirm("spiel");
  }
  const startbild = new Startbild(szene, {
    regeln: (o) => dialoge.regeln(o),
    start: async (o) => {
      insSpiel();
      const p = partie;
      // Erst die Kamerafahrt, dann wird gegeben
      ansicht.kamera.breite = innerWidth; ansicht.kamera.hoehe = innerHeight;
      const fertig = p.beginne(o);
      szene.fahreKamera(ansicht.kamera, 1.5);
      await fertig;
    },
    fortsetzen: () => {
      const s = ladeSpiel();
      if (!s) return startbild.zeige();
      insSpiel();
      partie.setzeFort(s);
      szene.fahreKamera(ansicht.kamera, 1.5);
    },
  });
  ansicht.beimBeenden = () => {
    if (partie.S.phase === "ende" && partie.S.ergebnis.vorbei) merkeSpiel(null);
    partie.verlasse();
    ansicht.partie = null; ansicht.imSpiel = false;
    szene.beendeWirbel();
    szene.hoefe = [];
    for (let id = 0; id < 110; id++) szene.verstecke(id);
    schirm("start");
    startbild.zeige(false);
  };
  document.getElementById("menue").onclick = () => dialoge.menue({
    S: partie.S, regeln: () => dialoge.regeln(partie.S), beenden: () => ansicht.beenden(),
  });

  let uhr;
  addEventListener("resize", () => {
    clearTimeout(uhr);
    uhr = setTimeout(() => {
      szene.passeAn();
      if (ansicht.partie) ansicht.passeAn();
      else if (!document.activeElement.matches("input")) startbild.richteEin(true); // nicht, wenn nur die Tastatur aufgeht
    }, 80);
  });

  szene.passeAn();
  await Promise.all([szene.ladeKarten(new URL("../assets/karten.webp", import.meta.url).href), document.fonts.ready]);
  startbild.zeige();
  szene.starte();
  schirm("start");
  window.Rommee = { szene, ansicht, get partie() { return partie; } }; // zum Testen in der Konsole
}
los();
