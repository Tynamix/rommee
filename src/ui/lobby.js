// Online part of the start screen: open a room, enter one, wait for the others.
import { encode } from "../vendor/qr.js";
import { LEVELS } from "../ki/names.js";
import { linkTo } from "../net/net.js";
import { MAX_SPIELER, MIN_SPIELER } from "../regeln/spiel.js";
import { el } from "./dom.js";

function qrCode(text) {
  const { size, data } = encode(text, { border: 2 }), box = el("div", { class: "qr", role: "img", "aria-label": "QR-Code zum Mitspielen" });
  let d = "";
  data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
  box.innerHTML = `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path d="${d}"/></svg>`; // only numbers, no text from others
  return box;
}
const textField = (o) => el("input", { type: "text", autocomplete: "off", spellcheck: "false", enterkeyhint: "done", ...o });

export class Lobby {
  constructor(net, $seats) {
    this.net = net;
    this.$online = document.getElementById("online");
    this.$seats = $seats;
    document.getElementById("leave").onclick = () => net.leave();
  }
  /**
   * Draws the current state.
   * @param {() => void} update redraws the start screen
   * @returns {{text: string, ready: boolean}} label of the main button and whether it may be pressed
   */
  show(update) {
    this.update = update;
    const { net } = this;
    if (net.room) return this.showRoom(net.room);
    this.nameField = null;
    return net.active ? this.showConnecting() : this.showEntry();
  }

  showConnecting() {
    this.$online.replaceChildren(
      el("p", { role: "status" }, this.net.connection.attempt > 1 ? "Der Server antwortet nicht. Ich versuche es weiter." : "Verbinde …"),
      el("button", { class: "knopf", onclick: () => this.net.end("", true) }, "Abbrechen"));
    return { text: "Verbinde …", ready: false };
  }

  showEntry() {
    const { net } = this, { invitation } = net, $main = document.getElementById("los");
    const named = () => !!net.name.trim();
    const check = () => { $main.disabled = !named(); enter.disabled = !named() || !/^[a-z]{5}$/i.test(code.value); };
    const name = textField({ maxlength: 12, autocapitalize: "words", placeholder: "Dein Name", value: net.name, oninput: () => { net.setName(name.value); check(); }, onkeydown: (e) => { if (e.key === "Enter") name.blur(); } });
    const code = textField({ maxlength: 5, autocapitalize: "characters", placeholder: "5 Buchstaben", oninput: check, onkeydown: (e) => { if (e.key === "Enter" && !enter.disabled) enter.click(); } });
    const enter = el("button", { class: "knopf", disabled: true, onclick: () => net.join(code.value.toUpperCase()) }, "Beitreten");
    this.$online.replaceChildren(...[
      net.error && el("p", { class: "problem", role: "alert" }, net.error),
      invitation && el("p", {}, "Du bist eingeladen in den Raum ", el("b", {}, invitation), "."),
      el("label", { class: "field" }, "So heißt du am Tisch", name),
      !invitation && el("div", { class: "withcode" }, el("label", { class: "field" }, "Mit Code zu anderen dazusetzen", code), enter),
      !invitation && el("p", {}, "Oder eröffne einen eigenen Raum und lade die anderen ein."),
      invitation && el("button", { class: "knopf leise", onclick: () => net.end("", true) }, "Nicht mitspielen"),
    ].filter(Boolean));
    return { text: invitation ? "Mitspielen" : "Raum eröffnen", ready: named() };
  }

  showRoom(room) {
    const { net } = this, { hosting } = net, link = linkTo(room.code), missing = MIN_SPIELER - room.seats.length;
    const share = el("button", { class: "knopf", onclick: async () => {
      try {
        if (navigator.share) await navigator.share({ title: "Rommé", text: "Spiel mit!", url: link });
        else { await navigator.clipboard.writeText(link); share.textContent = "Link kopiert"; }
      } catch { /* cancelled */ }
    } }, navigator.share ? "Link teilen" : "Link kopieren");
    if (this.qrLink !== link) { this.qr = qrCode(link); this.qrLink = link; }
    this.$online.replaceChildren(
      el("div", { class: "invite" }, this.qr, el("div", {}, el("small", {}, "Raum"), el("b", {}, room.code), share)));

    const typing = document.activeElement === this.nameField, caret = this.nameField?.selectionStart; // someone joins while I type my name
    const seats = room.seats.map((s) => this.seat(s, room));
    if (hosting && room.seats.length < MAX_SPIELER) seats.push(el("li", { class: "platz frei wide" }, el("button", { onclick: () => net.send({ t: "computer" }) }, "+ Computer")));
    this.$seats.replaceChildren(...seats);
    if (typing) { this.nameField.focus({ preventScroll: true }); this.nameField.setSelectionRange(caret, caret); }

    const host = room.seats.find((s) => s.id === room.host)?.name;
    return { text: missing > 0 ? "Warte auf andere …" : hosting ? "Karten geben" : `Warte auf ${host} …`, ready: hosting && missing <= 0 };
  }
  seat(s, room) {
    const { net } = this, me = s.id === room.me;
    const remove = net.hosting && !me && el("button", { class: "weg", "aria-label": `${s.name} entfernen`, onclick: () => net.send({ t: "remove", id: s.id }) }, "×");
    if (s.type === "computer") {
      const at = LEVELS.findIndex(([l]) => l === s.level), dots = [LEVELS.map((_, i) => el("i", { class: i <= at ? "an" : null })), LEVELS[at][1]];
      const level = net.hosting
        ? el("button", { class: "stufe", "aria-label": `Stärke von ${s.name}: ${LEVELS[at][1]}. Tippen zum Ändern`, onclick: () => net.send({ t: "level", id: s.id, level: LEVELS[(at + 1) % LEVELS.length][0] }) }, dots)
        : el("span", { class: "stufe" }, dots);
      return el("li", { class: "platz computer" }, el("b", {}, s.name), level, remove);
    }
    if (!me) return el("li", { class: "platz mensch" + (s.here ? "" : " away") }, el("b", {}, s.name), el("small", {}, !s.here ? "offline" : s.id === room.host ? "gibt die Karten" : "ist da"), remove);
    this.nameField ??= textField({ maxlength: 12, autocapitalize: "words", "aria-label": "Dein Name", oninput: () => {
      net.setName(this.nameField.value);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => net.send({ t: "name", name: this.nameField?.value }), 400);
    }, onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); } });
    if (document.activeElement !== this.nameField) this.nameField.value = s.name;
    return el("li", { class: "platz mensch" }, this.nameField, el("small", {}, "Du"));
  }
}
