// Übersetzt Finger und Maus in Tippen und Ziehen. Was unter dem Finger liegt, fragt sie beim Empfänger nach.
const SCHWELLE = 9;

export class Eingabe {
  /**
   * @param {HTMLElement} flaeche
   * @param {{finde(x,y): any, darfZiehen(ding): boolean, tippe(ding,x,y): void,
   *          ziehStart(ding,x,y): void, ziehe(x,y): void, ziehEnde(x,y,abbruch): void}} empfaenger
   */
  constructor(flaeche, empfaenger) {
    this.e = empfaenger;
    this.griff = null;
    flaeche.addEventListener("pointerdown", (ev) => {
      if (this.griff || ev.button) return;
      const ding = empfaenger.finde(ev.clientX, ev.clientY);
      this.griff = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, ding, zieht: false };
      flaeche.setPointerCapture(ev.pointerId);
    });
    flaeche.addEventListener("pointermove", (ev) => {
      const g = this.griff;
      if (!g || g.id !== ev.pointerId) return;
      if (!g.zieht) {
        if (g.tot || Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < SCHWELLE) return;
        if (!empfaenger.darfZiehen(g.ding)) { g.tot = true; return; }
        g.zieht = true;
        empfaenger.ziehStart(g.ding, ev.clientX, ev.clientY);
      }
      empfaenger.ziehe(ev.clientX, ev.clientY);
    });
    const ende = (ev, abbruch) => {
      const g = this.griff;
      if (!g || g.id !== ev.pointerId) return;
      this.griff = null;
      if (g.zieht) empfaenger.ziehEnde(ev.clientX, ev.clientY, abbruch);
      else if (!abbruch && !g.tot) empfaenger.tippe(g.ding, ev.clientX, ev.clientY);
    };
    flaeche.addEventListener("pointerup", (ev) => ende(ev, false));
    flaeche.addEventListener("pointercancel", (ev) => ende(ev, true));
  }
}
