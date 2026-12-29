/** Baut ein Element. Texte landen immer als Text im Dokument, nie als HTML. */
export function el(name, attribute = {}, ...kinder) {
  const e = document.createElement(name);
  for (const [k, w] of Object.entries(attribute)) {
    if (k.startsWith("on")) e[k] = w;
    else if (w === true) e.setAttribute(k, "");
    else if (w !== false && w != null) e.setAttribute(k, w);
  }
  e.append(...kinder.flat(Infinity).filter((k) => k != null && k !== false));
  return e;
}
