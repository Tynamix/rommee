// Einstieg: verbindet Startbild, Partie, Spielansicht und Szene.
import { Szene } from "./szene/szene.js";
import { Startbild } from "./ui/startbild.js";
import { Spielansicht } from "./ui/spielansicht.js";
import { Dialoge } from "./ui/dialoge.js";
import { Partie } from "./partie.js";
import { Denker } from "./ki/denker.js";
import { server } from "./net/address.js";
import { Net } from "./net/net.js";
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
  const net = new Net({
    ansicht, denker, redraw: () => startbild.update(), showStart: () => leaveTable(),
    showGame: () => {
      partie?.verlasse();
      partie = null;
      ansicht.partie = net.game;
      ansicht.imSpiel = true;
      ansicht.wahl.clear();
      dialoge.schliesse();
      schirm("spiel");
      ansicht.kamera.breite = innerWidth; ansicht.kamera.hoehe = innerHeight;
      szene.fahreKamera(ansicht.kamera, 1.5);
    },
  });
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
  }, net);
  ansicht.beimBeenden = () => {
    if (partie.S.phase === "ende" && partie.S.ergebnis.vorbei) merkeSpiel(null);
    partie.verlasse();
    leaveTable();
  };
  /** Back to the start screen, from any kind of game or none */
  function leaveTable() {
    if (!ansicht.partie) return startbild.update();
    partie = null;
    dialoge.schliesse();
    ansicht.partie = null; ansicht.imSpiel = false;
    szene.beendeWirbel();
    szene.hoefe = [];
    for (let id = 0; id < 110; id++) szene.verstecke(id);
    schirm("start");
    startbild.zeige(false);
  }
  document.getElementById("menue").onclick = () => dialoge.menue({
    S: ansicht.partie.S, regeln: () => dialoge.regeln(ansicht.partie.S), online: !!net.game, beenden: () => (net.game ? net.leave() : ansicht.beenden()),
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
  // Page reloaded: back into the room
  if (server() && net.invitation && net.invitation === net.remembered?.code) net.join(net.invitation);
  window.Rommee = { szene, ansicht, net, startbild, get partie() { return ansicht.partie; } }; // zum Testen in der Konsole
}
los();
