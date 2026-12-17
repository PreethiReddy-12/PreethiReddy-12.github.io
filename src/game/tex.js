// PBR material library: photo-scanned CC0 texture sets from ambientCG (assets/tex/, see
// assets/CREDITS.md). Materials are created straight away with the set's average colour, and
// the textures are swapped in by loadTextures() while the loading screen is up, so the world
// can be built before a single image has arrived.
//
// Static geometry gets world-space UVs (see Batch in kit.js): material.userData.worldUV is
// the size of one texture tile in metres, so bricks, slabs and planks keep a real-world
// scale on every wall and floor, whatever the box size.
import { TextureLoader, RepeatWrapping, SRGBColorSpace, NoColorSpace, MeshStandardMaterial, Color, LinearMipmapLinearFilter } from 'three';

const BASE = 'assets/tex/';
// average colour of each set (shown until the texture arrives, and on very old GPUs)
const AVG = {
  asphalt: '#3b3c3e', paving: '#b8b3a9', cobble: '#9f9585', brick: '#9c5741', plaster: '#dcd8d0', concrete: '#9a9b9b',
  curb: '#aaa498', grass: '#4d6a2b', dirt: '#6f6349', wood: '#7b583a', floor: '#a06c3c', roof: '#a3553a', metal: '#8e9297',
  marble: '#d9d9d7', tiles: '#e2e2e0', bark: '#5b4b3b',
};
// default tile size in metres
const SCALE = { asphalt: 6, paving: 2.4, cobble: 3, brick: 2.2, plaster: 3, concrete: 3.2, curb: 2, grass: 3.5, dirt: 4,
  wood: 1.6, floor: 2.4, roof: 2.2, metal: 2, marble: 2.5, tiles: 1.8, bark: 1.2 };
const METAL = new Set(['metal']);

let cfg = { level: 'mid', aniso: 4 };
export function configureTextures(level, aniso) { cfg = { level, aniso }; }

const mats = [];
const cache = new Map();
// a textured physically based material; o.tint multiplies the photo colour (paint, stain)
export function pbr(set, o = {}) {
  const key = set + JSON.stringify(o);
  if (cache.has(key)) return cache.get(key);
  const tint = new Color(o.tint || '#ffffff');
  const m = new MeshStandardMaterial({
    color: tint.clone().multiply(new Color(AVG[set])), roughness: o.rough ?? 1, metalness: METAL.has(set) ? (o.metal ?? 1) : (o.metal ?? 0),
    side: o.side || 0, envMapIntensity: o.env ?? 1,
  });
  if (o.emissive) { m.emissive = new Color(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; }
  m.userData = { worldUV: o.scale ?? SCALE[set], set, tint, normal: o.normal ?? 1 };
  mats.push(m); cache.set(key, m);
  return m;
}

const loader = new TextureLoader();
function load(url, srgb) {
  return new Promise(res => loader.load(url, t => {
    t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.anisotropy = cfg.aniso; t.minFilter = LinearMipmapLinearFilter; res(t);
  }, undefined, () => res(null)));
}
const sets = new Map();
// load every set that is in use; low quality takes the small colour maps only
export async function loadTextures(onProgress = () => {}, extra = []) {
  const want = [...new Set([...mats.map(m => m.userData.set), ...extra])];
  const big = cfg.level === 'high', mid = cfg.level !== 'low';
  let done = 0;
  await Promise.all(want.map(async s => {
    const [c, n, orm] = await Promise.all([
      load(`${BASE}${s}_c${big || cfg.level === 'mid' ? '' : '_s'}.webp`, true),
      mid ? load(`${BASE}${s}_n${big ? '' : '_s'}.webp`, false) : null,
      mid ? load(`${BASE}${s}_orm.webp`, false) : null,
    ]);
    sets.set(s, { c, n, orm });
    onProgress(++done / want.length);
  }));
  for (const m of mats) applySet(m);
}
function applySet(m) {
  const t = sets.get(m.userData.set); if (!t || !t.c) return;
  m.map = t.c; m.color.copy(m.userData.tint);
  if (t.n) { m.normalMap = t.n; m.normalScale.set(m.userData.normal, m.userData.normal); }
  if (t.orm) {
    m.aoMap = t.orm; m.aoMap.channel = 0; m.aoMapIntensity = .85; m.roughnessMap = t.orm;
    if (m.metalness > 0) m.metalnessMap = t.orm;
  }
  m.needsUpdate = true;
}
// textures for materials made outside pbr() (the ground, tree bark)
export function textureSet(name) { return sets.get(name) || {}; }
