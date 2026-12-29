// Kleine, im Browser erzeugte Klänge. Kein Ton vor dem ersten Tippen, das verlangen die Browser.
const LAUT = 0.5;
let ctx = null, aus = null;
let stumm = false;

export const istStumm = () => stumm;
export function setzeStumm(s) { stumm = s; }

export function wecke() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      const k = ctx.createDynamicsCompressor(), g = ctx.createGain();
      g.gain.value = LAUT;
      k.connect(g).connect(ctx.destination);
      aus = k;
    }
    if (ctx.state === "suspended") ctx.resume();
  } catch { /* Ton ist Zugabe */ }
}
const bereit = () => !stumm && ctx && ctx.state === "running";

function ton(f, { d = 0.3, v = 0.1, ab = 0, art = "sine", bis = f } = {}) {
  const t = ctx.currentTime + ab, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = art;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(bis, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(aus);
  o.start(t); o.stop(t + d + 0.02);
}
function rauschen(f, { d = 0.1, v = 0.3, ab = 0, bis = f, q = 0.8, huelle = 2, anlauf = 0 } = {}) {
  const t = ctx.currentTime + ab, n = Math.ceil(ctx.sampleRate * d), b = ctx.createBuffer(1, n, ctx.sampleRate), x = b.getChannelData(0);
  for (let i = 0; i < n; i++) { const u = i / n; x[i] = (Math.random() * 2 - 1) * Math.pow(1 - u, huelle) * (anlauf ? Math.min(1, u / anlauf) : 1); }
  const s = ctx.createBufferSource(), fi = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; fi.type = "bandpass"; fi.Q.value = q;
  fi.frequency.setValueAtTime(f, t); fi.frequency.exponentialRampToValueAtTime(bis, t + d);
  g.gain.value = v;
  s.connect(fi).connect(g).connect(aus);
  s.start(t);
}

const KLAENGE = {
  // Papier gleitet über Papier
  gleiten: () => rauschen(1700 + Math.random() * 500, { d: 0.15, v: 0.22, bis: 3600, anlauf: 0.35, huelle: 1.4 }),
  // Karte landet auf Holz
  legen: () => { rauschen(1500 + Math.random() * 400, { d: 0.05, v: 0.42, huelle: 4 }); ton(150 + Math.random() * 25, { d: 0.08, v: 0.13, bis: 85 }); },
  geben: () => rauschen(2100 + Math.random() * 900, { d: 0.06, v: 0.15, huelle: 3 }),
  tippen: () => rauschen(3200, { d: 0.025, v: 0.13, huelle: 3 }),
  mischen: () => { for (let i = 0; i < 16; i++) rauschen(1900 + Math.random() * 1200, { d: 0.035, v: 0.10 + 0.08 * Math.sin((i / 15) * Math.PI), ab: i * 0.028 + Math.random() * 0.008, huelle: 3 }); },
  fehler: () => { ton(196, { d: 0.14, v: 0.07, art: "triangle" }); ton(165, { d: 0.2, v: 0.07, ab: 0.09, art: "triangle" }); },
  dran: () => { ton(659, { d: 0.5, v: 0.06 }); ton(988, { d: 0.7, v: 0.045, ab: 0.09 }); },
  auslegen: () => [523, 659, 784].forEach((f, i) => ton(f, { d: 0.45, v: 0.05, ab: i * 0.06 })),
  sieg: () => [392, 523, 659, 784, 1047].forEach((f, i) => { ton(f, { d: 0.9, v: 0.075, ab: i * 0.1 }); ton(f * 2, { d: 0.6, v: 0.02, ab: i * 0.1 }); }),
  verloren: () => [392, 349, 294].forEach((f, i) => ton(f, { d: 0.6, v: 0.06, ab: i * 0.16, art: "triangle" })),
};
export function spiele(name) { if (bereit()) KLAENGE[name](); }
