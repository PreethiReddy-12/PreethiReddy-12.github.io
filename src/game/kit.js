// Small building kit: everything static is added to a Batch and merged into one mesh per
// material, which keeps draw calls low on modest laptops.
import {
  BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, Matrix4, Euler, Quaternion, Vector3,
  Mesh, MeshStandardMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace, PlaneGeometry,
  BufferAttribute, DoubleSide, Shape, ExtrudeGeometry, TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3(), _p = new Vector3();
const UNIT_BOX = new BoxGeometry(1, 1, 1);

const cache = new Map();
// shared physically based materials for plain painted / coated surfaces (o.rough, o.metal)
export function lam(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!cache.has(k)) { const { rough = .8, metal = 0, ...rest } = o; cache.set(k, new MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...rest })); }
  return cache.get(k);
}
// emissive "light" materials whose glow follows the time of day (see setGlow)
export const glowMats = [];
export function glow(color, base = .25, night = 1.4) {
  const m = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: base, roughness: .5 });
  m.userData = { base, night }; glowMats.push(m); return m;
}
export function setGlow(k) { glowMats.forEach(m => { m.emissiveIntensity = m.userData.base + (m.userData.night - m.userData.base) * k; }); }

export class Batch {
  constructor() { this.map = new Map(); }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const ud = mat.userData || {};
    // textured materials: box-project world coordinates, so one tile = ud.worldUV metres everywhere
    if (ud.worldUV) {
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, k = 1 / ud.worldUV;
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (ay >= ax && ay >= az) uv.setXY(i, x * k, z * k);
        else if (ax >= az) uv.setXY(i, -z * Math.sign(n.getX(i)) * k, y * k);
        else uv.setXY(i, x * Math.sign(n.getZ(i)) * k, y * k);
      }
    }
    // per-object random number (window interiors pick a room layout from it)
    if (ud.seeded) g.setAttribute('seed', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(this.seed ?? Math.random()), 1));
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
    return this;
  }
  // box standing on y (its base), rotated around Y
  box(mat, w, h, d, x, y, z, ry = 0) { return this.add(UNIT_BOX, mat, x, y + h / 2, z, 0, ry, 0, w, h, d); }
  cyl(mat, rt, rb, h, x, y, z, seg = 12) { return this.add(new CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z); }
  cone(mat, r, h, x, y, z, seg = 4, ry = Math.PI / 4) { return this.add(new ConeGeometry(r, h, seg), mat, x, y + h / 2, z, 0, ry); }
  sphere(mat, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 10) { return this.add(new SphereGeometry(r, seg, Math.max(6, seg * .7 | 0)), mat, x, y, z, 0, 0, 0, sx, sy, sz); }
  torus(mat, r, t, x, y, z, rx = 0, ry = 0, arc = Math.PI * 2) { return this.add(new TorusGeometry(r, t, 6, 24, arc), mat, x, y, z, rx, ry); }
  // a gable roof (triangular prism) along X, centred on x/z, base at y
  gable(mat, w, d, h, x, y, z, ry = 0) {
    const s = new Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); s.closePath();
    const g = new ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2);
    return this.add(g, mat, x, y, z, 0, ry);
  }
  // a row of windows on one facade: n columns x rows
  windows(mat, { x, y, z, ry = 0, cols, rows, w = 1.2, h = 1.4, gapX = 2.2, gapY = 3.2, depth = .12 }) {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const ox = (i - (cols - 1) / 2) * gapX;
      this.box(mat, w, h, depth, x + ox * c, y + j * gapY, z - ox * s, ry);
    }
    return this;
  }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [mat, list] of this.map) {
      const m = new Mesh(mergeGeometries(list), mat);
      m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix();
      parent.add(m); out.push(m); list.forEach(g => g.dispose());
    }
    this.map.clear();
    return out;
  }
}

/* ---------- text on canvas ---------- */
export const FONT = '"Inter", system-ui, sans-serif', SERIF = '"Instrument Serif", Georgia, serif', MONO = '"JetBrains Mono", Consolas, monospace';

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// wrap text into lines that fit maxW
export function wrap(g, text, maxW) {
  const words = String(text).split(' '), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}

// a canvas texture drawn by fn(g, w, h)
export function canvasTex(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); fn(g, w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

// a flat sign (plane) with a title and optional subtitle; width in metres, height follows the canvas
export function sign(title, { sub = '', width = 6, px = 1024, ratio = .28, bg = '#fffaf0', fg = '#1d2340', accent = '#e07a3f', font = FONT,
  weight = 700, size = .5, subSize = .2, radius = .12, border = 0, borderColor = accent, glowy = false, double = false, align = 'center' } = {}) {
  const W = px, H = Math.round(px * ratio);
  const tex = canvasTex(W, H, g => {
    if (bg) { g.fillStyle = bg; roundRect(g, 0, 0, W, H, H * radius); g.fill(); }
    if (border) { g.strokeStyle = borderColor; g.lineWidth = border; roundRect(g, border / 2, border / 2, W - border, H - border, H * radius); g.stroke(); }
    g.fillStyle = fg; g.textAlign = align; g.textBaseline = 'middle';
    const tx = align === 'center' ? W / 2 : W * .06;
    let fs = H * size; g.font = `${weight} ${fs}px ${font}`;
    while (g.measureText(title).width > W * .9 && fs > 10) { fs *= .94; g.font = `${weight} ${fs}px ${font}`; }
    g.fillText(title, tx, sub ? H * .4 : H * .52);
    if (sub) { g.fillStyle = accent; g.font = `500 ${H * subSize}px ${font === SERIF ? FONT : font}`; g.fillText(sub, tx, H * .76); }
  });
  const mat = glowy ? new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: double ? DoubleSide : 0 })
    : new MeshStandardMaterial({ map: tex, transparent: !!(radius && bg), side: double ? DoubleSide : 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .22, roughness: .55 });
  const m = new Mesh(new PlaneGeometry(width, width * ratio), mat);
  m.userData.tex = tex;
  return m;
}
