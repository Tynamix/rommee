// Kleine Vektor- und Drehungshilfen. Quaternionen als [x, y, z, w].

export const klemme = (v, a, b) => Math.max(a, Math.min(b, v));
export const misch = (a, b, t) => a + (b - a) * t;
export const misch3 = (a, b, t) => [misch(a[0], b[0], t), misch(a[1], b[1], t), misch(a[2], b[2], t)];

export const qmal = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qachse = (x, y, z, w) => {
  const s = Math.sin(w / 2);
  return [x * s, y * s, z * s, Math.cos(w / 2)];
};
export function qmisch(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const v = d < 0 ? -1 : 1;
  d = Math.min(1, Math.abs(d));
  const th = Math.acos(d);
  const k0 = th < 1e-3 ? 1 - t : Math.sin((1 - t) * th) / Math.sin(th);
  const k1 = th < 1e-3 ? t * v : (v * Math.sin(t * th)) / Math.sin(th);
  const q = [0, 1, 2, 3].map((i) => a[i] * k0 + b[i] * k1);
  const l = Math.hypot(...q);
  return q.map((x) => x / l);
}

export const sanft = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const aus = (t) => 1 - Math.pow(1 - t, 3);
