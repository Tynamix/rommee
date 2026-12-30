// Startbildschirm: Spielart, Mitspieler und Regeln wählen. Darüber das Titelbild in 3D.
import { MAX_SPIELER, MIN_SPIELER } from "../regeln/spiel.js";
import { COMPUTER_NAMES, LEVELS } from "../ki/names.js";
import { ladeEinstellungen, ladeSpiel, merkeEinstellungen } from "../speicher.js";
import { DREH, TITEL_ORT } from "../szene/szene.js";
import { Kamera } from "../szene/kamera.js";
import { server } from "../net/address.js";
import { el } from "./dom.js";
import { Lobby } from "./lobby.js";

const TITELKARTEN = [22, 24, 104, 23, 13]; // Herz 10, Dame, Joker, Bube, Ass

export class Startbild {
  /**
   * @param {{start: Function, fortsetzen: Function, regeln: Function}} rufe
   * @param {import("../net/net.js").Net} net
   */
  constructor(szene, rufe, net) {
    this.net = net;
    this.szene = szene;
    this.rufe = rufe;
    this.kamera = new Kamera();
    this.$wurzel = document.getElementById("start");
    this.$plaetze = document.getElementById("plaetze");
    this.$fehler = document.getElementById("startfehler");
    this.$los = document.getElementById("los");
    this.$fort = document.getElementById("fortsetzen");
    this.$choice = document.getElementById("auswahl");
    this.$rejoin = document.getElementById("rejoin");
    const e = ladeEinstellungen();
    this.where = server() && e.where === "online" ? "online" : "local";
    this.wahl = {
      modus: e.modus === "raeuber" ? "raeuber" : "normal",
      minimum: [0, 30, 40].includes(e.minimum) ? e.minimum : 30,
      ziel: [0, 250, 500].includes(e.ziel) ? e.ziel : 500,
      ueberEck: e.ueberEck !== false,
      plaetze: Array.isArray(e.plaetze) && e.plaetze.length ? e.plaetze.slice(0, MAX_SPIELER) : [{ typ: "mensch", name: "" }],
    };
    for (const name of ["modus", "minimum", "ziel", "ueberEck"]) {
      for (const f of this.$wurzel.querySelectorAll(`input[name=${name}]`)) {
        f.onchange = () => {
          this.wahl[name] = name === "modus" ? f.value : JSON.parse(f.value);
          this.merke();
          if (net.room) net.send({ t: "settings", [name]: this.wahl[name] });
        };
      }
    }
    this.lobby = new Lobby(net, this.$plaetze);
    for (const f of this.$wurzel.querySelectorAll("input[name=where]")) f.onchange = () => { this.where = f.value; net.error = ""; merkeEinstellungen({ where: this.where }); this.update(); };
    this.$rejoin.onclick = () => net.join(net.remembered.code);
    this.$los.onclick = () => (this.view === "local" ? this.starte() : this.view === "room" ? net.send({ t: "start" }) : net.invitation ? net.join(net.invitation) : net.open(this.settings));
    this.$fort.onclick = () => rufe.fortsetzen();
    document.getElementById("startregeln").onclick = () => rufe.regeln(net.room?.settings ?? this.wahl);
    if (window.visualViewport) visualViewport.addEventListener("resize", () => this.ueberTastatur());
    this.$wurzel.addEventListener("focusin", () => setTimeout(() => this.ueberTastatur(), 250));
  }
  merke() { merkeEinstellungen(this.wahl); }

  get settings() { const { modus, minimum, ziel, ueberEck } = this.wahl; return { modus, minimum, ziel, ueberEck }; }

  // ---------- On this device or online ----------

  /** local: everybody at this device, entry: name and code, room: waiting for the others */
  get view() { return this.net.room ? "room" : this.where === "online" ? "entry" : "local"; }
  update() {
    const { net } = this;
    if (net.active || net.invitation || net.error) this.where = "online";
    const { view } = this, values = view === "room" ? net.room.settings : this.wahl;
    this.$choice.dataset.view = view;
    document.getElementById("where").hidden = !server() || net.active || !!net.invitation;
    for (const f of this.$wurzel.querySelectorAll("input[name=where]")) f.checked = f.value === this.where;
    for (const name of ["modus", "minimum", "ziel", "ueberEck"]) for (const f of this.$wurzel.querySelectorAll(`input[name=${name}]`)) {
      f.checked = f.value === String(values[name]);
      f.closest("fieldset").disabled = view === "room" && !net.hosting; // only the host decides
    }
    const back = server() && !net.active && net.remembered;
    this.$rejoin.hidden = !back || back.code === net.invitation;
    if (back) this.$rejoin.querySelector("span").textContent = `Raum ${back.code}`;
    this.$fehler.textContent = "";
    this.$los.disabled = false;
    if (view === "local") { this.$los.textContent = "Karten geben"; this.zeigePlaetze(); return; }
    this.$los.classList.remove("gesperrt");
    const { text, ready } = this.lobby.show(() => this.update());
    this.$los.textContent = text;
    this.$los.disabled = !ready;
  }

  // ---------- Mitspieler ----------

  zeigePlaetze() {
    const P = this.wahl.plaetze;
    let mensch = 0;
    const karten = P.map((p, i) => {
      const nr = p.typ === "mensch" ? ++mensch : 0;
      const weg = el("button", { class: "weg", "aria-label": `${p.name || "Spieler " + nr} entfernen`, onclick: () => { P.splice(i, 1); this.merke(); this.zeigePlaetze(); } }, "×");
      if (p.typ === "mensch") {
        const feld = el("input", { type: "text", maxlength: 12, placeholder: `Spieler ${nr}`, "aria-label": `Name von Spieler ${nr}`, autocomplete: "off", autocapitalize: "words", enterkeyhint: "done", spellcheck: "false" });
        feld.value = p.name;
        feld.oninput = () => { p.name = feld.value; this.merke(); };
        feld.onkeydown = (e) => { if (e.key === "Enter") feld.blur(); };
        return el("li", { class: "platz mensch" }, feld, el("small", {}, "Mensch"), P.length > 1 && weg);
      }
      const stufe = el("button", { class: "stufe", "aria-label": `Stärke von ${p.name}: ${p.stufe}. Tippen zum Ändern` });
      const male = () => stufe.replaceChildren(...LEVELS.map(([s], k) => el("i", { class: k <= LEVELS.findIndex((x) => x[0] === p.stufe) ? "an" : null })), LEVELS.find((x) => x[0] === p.stufe)[1]);
      stufe.onclick = () => { p.stufe = LEVELS[(LEVELS.findIndex((x) => x[0] === p.stufe) + 1) % 3][0]; male(); this.merke(); };
      male();
      return el("li", { class: "platz computer" }, el("b", {}, p.name), stufe, weg);
    });
    if (P.length < MAX_SPIELER) {
      karten.push(el("li", { class: "platz frei" },
        el("button", { onclick: () => this.neu("mensch") }, "+ Mensch"),
        el("button", { onclick: () => this.neu("computer") }, "+ Computer")));
    }
    this.$plaetze.replaceChildren(...karten);
    this.$fehler.textContent = "";
    this.$los.classList.toggle("gesperrt", !!this.hinweis());
  }
  neu(typ) {
    const P = this.wahl.plaetze;
    const name = typ === "mensch" ? "" : COMPUTER_NAMES.find((n) => !P.some((p) => p.name === n));
    P.push(typ === "mensch" ? { typ, name } : { typ, name, stufe: "mittel" });
    this.merke();
    this.zeigePlaetze();
    if (typ === "mensch") [...this.$plaetze.querySelectorAll("input")].pop().focus();
  }
  hinweis() {
    const P = this.wahl.plaetze;
    if (!P.some((p) => p.typ === "mensch")) return "Mindestens ein Mensch muss mitspielen.";
    if (P.length < MIN_SPIELER) return "Füge noch einen Menschen oder Computer hinzu.";
    return "";
  }
  starte() {
    const h = this.hinweis();
    this.$fehler.textContent = h;
    if (h) return;
    let nr = 0;
    const spieler = this.wahl.plaetze.map((p) => (p.typ === "mensch" ? { ...p, name: p.name.trim() || `Spieler ${++nr}` } : p));
    this.rufe.start({ ...this.wahl, spieler });
  }
  /** Schiebt das Namensfeld über die Handy-Tastatur, falls der Browser das nicht selbst tut. */
  ueberTastatur() {
    const v = window.visualViewport, f = document.activeElement;
    const verdeckt = v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0;
    const tippt = f && f.matches("#auswahl input[type=text]");
    this.$wurzel.style.paddingBottom = tippt && verdeckt > 80 ? `${verdeckt}px` : "";
    if (!tippt || verdeckt <= 80) return;
    const b = f.getBoundingClientRect(), ende = v.offsetTop + v.height;
    if (b.bottom > ende - 12) this.$wurzel.scrollBy({ top: b.bottom - ende + 90, behavior: "smooth" });
  }

  // ---------- Titelbild ----------

  zeige(sofort = true) {
    const s = ladeSpiel();
    this.$fort.hidden = !s;
    if (s) this.$fort.querySelector("span").textContent = `${s.S.modus === "raeuber" ? "Räuberrommé" : "Rommé"} mit ${s.S.spieler.map((x) => x.name).join(", ")}`;
    this.update();
    this.richteEin(sofort);
  }

  richteEin(sofort) {
    const { szene, kamera } = this;
    const W = innerWidth, H = innerHeight, quer = W > H * 1.1;
    const held = document.getElementById("held").getBoundingClientRect();
    const mitteX = held.left + held.width / 2;
    const einheit = Math.min(held.width / 8.6, held.height / (quer ? 8.8 : 5.6));
    kamera.breite = W; kamera.hoehe = H;
    kamera.stelle(TITEL_ORT, 1.17, einheit);
    const ziel = kamera.zuTisch(mitteX, held.height * (quer ? 0.7 : 0.86));
    kamera.ort[0] += TITEL_ORT[0] - ziel[0];
    kamera.ort[2] += TITEL_ORT[2] - ziel[2];
    const [, , z] = TITEL_ORT;
    szene.requisiten.dinge = szene.requisiten.dinge.filter((d) => d.ort === "spiel").concat([
      { art: "kerzeHoch", x: -2.7, z: z - 2.0, s: 0.8, saat: 1 }, { art: "kerzeMittel", x: -1.15, z: z - 3.1, s: 0.8, saat: 2 },
      { art: "kerzeKlein", x: 2.95, z: z - 0.6, s: 0.75, saat: 3 }, { art: "becher", x: 2.1, z: z - 3.2, s: 0.9, saat: 4 },
    ].map((d) => ({ ...d, ort: "titel" })));
    TITELKARTEN.forEach((id, i) => {
      const w = (i - 2) * -0.24, r = 2.6;
      szene.bewege(id, {
        p: [-Math.sin(w) * r, -0.7 + Math.cos(w) * r * 0.62 + i * 0.01, z + 2.7 - Math.cos(w) * r * 0.45 + i * 0.02],
        q: DREH.zurKamera(1.0, w), s: 1.75, ebene: 2000 + i, schwebt: 0.3,
      }, { sofort });
    });
    szene.fahreKamera(kamera, sofort ? 0 : 1.5);
  }
}
