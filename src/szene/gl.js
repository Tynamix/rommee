// Dünne Hülle um WebGL2: Programme, Drehkörper, Texturen.

export function programm(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [art, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(art);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name.replace("[0]", "")] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

/** Dreht ein Profil [[radius, höhe], …] um die y-Achse. Knicke entstehen durch doppelte Punkte. */
export function drehkoerper(gl, profil, teile = 40) {
  const v = [], ix = [];
  const m = profil.length;
  for (let i = 0; i < m; i++) {
    const a = profil[Math.max(0, i - 1)], b = profil[Math.min(m - 1, i + 1)], c = profil[i];
    const vor = same(a, c) ? null : a, nach = same(b, c) ? null : b;
    const von = vor || c, bis = nach || c;
    let nr = bis[1] - von[1], ny = -(bis[0] - von[0]);
    const l = Math.hypot(nr, ny) || 1;
    nr /= l; ny /= l;
    for (let k = 0; k <= teile; k++) {
      const w = (k / teile) * Math.PI * 2;
      v.push(c[0] * Math.cos(w), c[1], c[0] * Math.sin(w), nr * Math.cos(w), ny, nr * Math.sin(w));
    }
  }
  const z = teile + 1;
  for (let i = 0; i < m - 1; i++) for (let k = 0; k < teile; k++) {
    const a = i * z + k;
    ix.push(a, a + z, a + 1, a + 1, a + z, a + z + 1);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  return { vao, anzahl: ix.length, hoehe: Math.max(...profil.map((q) => q[1])) };
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

export function textur(gl, { wrapS = gl.CLAMP_TO_EDGE, wrapT = gl.CLAMP_TO_EDGE } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const e = gl.getExtension("EXT_texture_filter_anisotropic");
  if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  return t;
}
