// Alles, was sich über den Tisch legt: Sichtschutz, Rundenergebnis, Regeln und Menü.
import { el } from "./dom.js";
import * as klang from "../klang.js";

export class Dialoge {
  constructor() {
    this.offen = null;
  }
  /** @param {{fest?: boolean}} o  fest = lässt sich nicht einfach wegwischen */
  zeige(klasse, inhalt, { fest = false } = {}) {
    this.schliesse();
    const d = el("dialog", { class: klasse }, el("div", { class: "blatt" }, inhalt));
    d.addEventListener("cancel", (e) => { if (fest) e.preventDefault(); });
    d.addEventListener("close", () => { d.remove(); if (this.offen === d) this.offen = null; });
    if (!fest) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    document.body.append(d);
    d.showModal();
    this.offen = d;
    return d;
  }
  schliesse() {
    clearTimeout(this.spaeter);
    if (this.offen) { const d = this.offen; this.offen = null; d.close(); }
  }

  sichtschutz(name) {
    return new Promise((fertig) => {
      this.zeige("weitergeben", [
        el("p", {}, "Handy weitergeben an"),
        el("h2", {}, name),
        el("button", { class: "knopf haupt", onclick: () => { klang.wecke(); this.schliesse(); fertig(); } }, "Karten aufdecken"),
      ], { fest: true });
    });
  }

  /** @param {{weiter: Function, neu: Function, online?: {me: number, ready: boolean, names: string[]}}} o */
  ergebnis(S, e, { weiter, neu, online }, verzug) {
    this.schliesse();
    const du = S.spieler.filter((s) => s.typ === "mensch").length === 1;
    const heisst = (i) => ((online ? i === online.me : du && S.spieler[i].typ === "mensch") ? "Du" : S.spieler[i].name);
    const gewinnt = (l) => (l.length === 1 && heisst(l[0]) !== "Du" ? "gewinnt" : l.length === 1 ? "gewinnst" : "gewinnen");
    const liste = e.vorbei && S.ziel ? e.gewinner : e.sieger === null ? [] : [e.sieger];
    const titel = !liste.length ? "Keine Karten mehr" : `${liste.map(heisst).join(" und ")} ${gewinnt(liste)}${e.vorbei ? "!" : " die Runde"}`;
    const text = e.sieger === null ? "Der Stapel ist aufgebraucht. Alle zählen ihre Handkarten."
      : e.handrommee ? "Handrommé: alles auf einen Schlag ausgelegt. Die anderen zählen doppelt."
      : e.vorbei && S.ziel ? `Nach ${S.runden.length} ${S.runden.length === 1 ? "Runde" : "Runden"} mit den wenigsten Minuspunkten.` : "Handkarten zählen als Minuspunkte.";
    const knoepfe = e.vorbei
      ? [el("button", { class: "knopf haupt", onclick: () => { this.schliesse(); neu(); } }, online ? "Zurück in den Raum" : "Neues Spiel")]
      : online ? this.nextTogether(online, weiter)
      : [el("button", { class: "knopf haupt", onclick: () => { this.schliesse(); weiter(); } }, "Nächste Runde")];
    this.spaeter = setTimeout(() => this.zeige("ergebnis", [
      el("h2", {}, titel), el("p", {}, text), this.tabelle(S, e.punkte, liste), el("div", { class: "knoepfe" }, knoepfe),
    ], { fest: true }), verzug);
  }
  /** Online the next round starts once everybody has seen the result */
  nextTogether({ ready, names }, proceed) {
    const button = el("button", { class: "knopf haupt", disabled: ready, onclick: () => { button.disabled = true; this.waiting.ready = true; proceed(); this.zeigeWarten(); } }, "Nächste Runde");
    this.waiting = { ready, names, text: el("p", { class: "klein", role: "status" }) };
    this.zeigeWarten();
    return [button, this.waiting.text];
  }
  zeigeWarten(names = this.waiting?.names) {
    const w = this.waiting;
    if (!w) return;
    w.names = names;
    w.text.textContent = w.ready && names.length ? `Warte auf ${names.join(", ")} …` : "";
  }
  /** Takes away the result, but not the menu or the rules */
  schliesseErgebnis() {
    clearTimeout(this.spaeter);
    this.waiting = null;
    if (this.offen?.classList.contains("ergebnis")) this.schliesse();
  }

  tabelle(S, runde, vorn = []) {
    const folge = S.spieler.map((_, i) => i).sort((a, b) => S.spieler[a].punkte - S.spieler[b].punkte);
    return el("table", {},
      el("thead", {}, el("tr", {}, el("th", {}, "Name"), runde && el("th", {}, "Runde"), el("th", {}, S.ziel ? `Gesamt (bis ${S.ziel})` : "Gesamt"))),
      el("tbody", {}, folge.map((i) => el("tr", { class: vorn.includes(i) ? "vorn" : null },
        el("td", {}, S.spieler[i].name), runde && el("td", {}, `+${runde[i]}`), el("td", {}, String(S.spieler[i].punkte))))));
  }

  menue({ S, regeln, beenden, online }) {
    const ton = el("button", { class: "knopf", onclick: () => {
      klang.setzeStumm(!klang.istStumm());
      ton.textContent = klang.istStumm() ? "Ton einschalten" : "Ton ausschalten";
      this.beiTon(klang.istStumm());
    } }, klang.istStumm() ? "Ton einschalten" : "Ton ausschalten");
    this.zeige("menue", [
      el("h2", {}, S.modus === "raeuber" ? "Räuberrommé" : "Rommé"),
      S.runden.length ? this.tabelle(S, null) : el("p", {}, "Erste Runde, noch keine Punkte."),
      el("div", { class: "knoepfe" },
        el("button", { class: "knopf haupt", onclick: () => this.schliesse() }, "Weiterspielen"),
        el("button", { class: "knopf", onclick: regeln }, "Spielregeln"), ton,
        el("button", { class: "knopf leise", onclick: () => { this.schliesse(); beenden(); } }, online ? "Spiel verlassen" : "Zum Startbildschirm"),
        el("p", { class: "klein" }, online ? "Wenn du gehst, spielt der Computer für dich weiter. Zurückkommen kannst du jederzeit." : "Der Spielstand bleibt gespeichert.")),
    ]);
  }

  regeln({ modus, minimum, ziel, ueberEck }) {
    const r = modus === "raeuber";
    const teil = (titel, ...punkte) => [el("h3", {}, titel), el("ul", {}, punkte.filter(Boolean).map((p) => el("li", {}, p)))];
    this.zeige("regeln", [
      el("h2", {}, r ? "So geht Räuberrommé" : "So geht Rommé"),
      el("p", {}, "Werde als Erstes alle 13 Handkarten los. Gespielt wird mit 104 Karten und 6 Jokern."),
      teil("Dein Zug", "Zieh eine Karte, verdeckt vom Stapel oder die oberste vom Ablagestapel.", "Leg aus und leg an, so viel du magst.", "Wirf eine Karte ab. Auch deine letzte Karte wirfst du ab, damit ist die Runde gewonnen."),
      teil("Kombinationen", "Satz: 3 oder 4 gleiche Werte in verschiedenen Farben.", "Reihe: ab 3 Karten einer Farbe in Folge. Das Ass steht vor der 2 oder nach dem König.",
        ueberEck ? "Über Eck ist erlaubt: Nach dem Ass geht es mit der 2 weiter, zum Beispiel König, Ass, 2." : "Über Eck gilt nicht: Nach dem Ass ist Schluss.", "Ein Joker ersetzt jede Karte. Es dürfen nicht mehr Joker als echte Karten sein."),
      teil("Zum ersten Mal auslegen", minimum ? `Dafür brauchst du mindestens ${minimum} Punkte auf einmal. Mehrere Kombinationen zählen zusammen.` : "Eine beliebige Kombination genügt.", "2 bis 10 zählen ihren Wert, Bube, Dame und König 10, das Ass 11 (am Anfang einer Reihe wie Ass, 2, 3 nur 1).", "Vorher darfst du die oberste Karte vom Ablagestapel nur nehmen, wenn du sie sofort auslegst."),
      r ? teil("Räubern", "Bist du draußen, darfst du alles auf dem Tisch umbauen: Karten wegnehmen, verschieben, neu zusammenstellen.", "Am Ende deines Zuges muss jede Kombination wieder stimmen. Was rot leuchtet, ist noch nicht fertig.", "Karten vom Tisch darfst du nicht auf die Hand nehmen. Auch ein frei gewordener Joker bleibt auf dem Tisch.")
        : teil("Anlegen und Joker tauschen", "Bist du draußen, darfst du an alle Kombinationen anlegen.", "Hast du die Karte, für die ein Joker liegt, leg sie auf den Joker. Du bekommst ihn auf die Hand.", "Sonst bleibt alles liegen, wie es ist."),
      teil("Punkte", "Wer noch Karten hat, zählt sie als Minuspunkte: Joker 20, Ass 11, Bilder 10.", "Handrommé: Wer alles in einem einzigen Zug auslegt, verdoppelt die Punkte der anderen.", ziel ? `Hat jemand ${ziel} Punkte, ist Schluss. Es gewinnt, wer am wenigsten hat.` : "Gespielt wird eine einzelne Runde."),
      teil("Bedienung", "Karten antippen und dann auf den Tisch, eine Kombination oder den Ablagestapel tippen. Oder einfach hinziehen.", "Auf der Hand kannst du Karten umstecken, auch wenn andere dran sind."),
      el("p", { class: "klein" }, "Figuren der Hofkarten: „svg-cards“ von David Bellot und Huub de Beer, LGPL 2.1, Farben angepasst."),
      el("div", { class: "knoepfe" }, el("button", { class: "knopf haupt", onclick: () => this.schliesse() }, "Verstanden")),
    ]);
  }
}
