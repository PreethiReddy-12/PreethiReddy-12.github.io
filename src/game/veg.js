// Vegetation: realistic trees (bark tubes + leaf-cluster cards cut from a scanned CC0 leaf
// set), shrubs, a field of grass blades that follows the player, and wild flowers.
//
// Performance: every tree species/variant is one InstancedMesh pair (trunk + crown) with two
// levels of detail; every 0.4 s each tree is put in the near (full) or far (few big cards)
// set by its distance to the player. Grass is a fixed pool of instanced clumps that wraps
// around the camera on the GPU, so its cost does not grow with the size of the world.
import {
  BufferGeometry, BufferAttribute, Float32BufferAttribute, InstancedMesh, Mesh, MeshStandardMaterial, Matrix4, Quaternion, Vector3, Euler,
  PlaneGeometry, TubeGeometry, CatmullRomCurve3, CylinderGeometry, Color, DoubleSide, TextureLoader, SRGBColorSpace,
  InstancedBufferGeometry, InstancedBufferAttribute, DataTexture, RedFormat, LinearFilter, CanvasTexture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { textureSet } from './tex.js';

function rng(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

/* ---------- tree geometry ---------- */
// a tapered tube along a curve; uv scaled so the bark keeps its size
function limb(points, r0, r1, radial = 7, segs = 6) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
  const g = new TubeGeometry(curve, segs, 1, radial, false), pos = g.attributes.position, c = new Vector3(), v = new Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, c); const r = r0 + (r1 - r0) * (i / segs);
    for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c); pos.setXYZ(k, v.x, v.y, v.z); }
  }
  const len = curve.getLength(), uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len / 1.2, uv.getY(k) * Math.max(1, r0 * 12));
  g.computeVertexNormals(); return g;
}
const TYPES = {
  rain:   { trunkH: [3.6, 4.6], trunkR: .34, crown: [4.8, 1.9, 4.8], cy: 6.1, cards: 74, size: [2.3, 3.1], branches: 6 },
  round:  { trunkH: [2.8, 3.4], trunkR: .25, crown: [3.0, 2.7, 3.0], cy: 4.9, cards: 58, size: [1.8, 2.5], branches: 5 },
  column: { trunkH: [1.8, 2.2], trunkR: .18, crown: [1.45, 4.3, 1.45], cy: 5.6, cards: 50, size: [1.3, 1.8], branches: 3 },
  bush:   { trunkH: [0, 0], trunkR: 0, crown: [1.05, .72, 1.05], cy: .72, cards: 16, size: [1.0, 1.4], branches: 0 },
};
function treeGeometry(type, seed, lod) {
  const T = TYPES[type], R = rng(seed), [rx, ry, rz] = T.crown, cy = T.cy;
  // trunk and main branches
  const parts = [];
  if (T.trunkR) {
    const th = T.trunkH[0] + R() * (T.trunkH[1] - T.trunkH[0]), lean = (R() - .5) * .5;
    parts.push(limb([[0, -.05, 0], [lean * .3, th * .5, lean * .1], [lean, th, lean * .4]], T.trunkR, T.trunkR * .62, lod ? 6 : 9, lod ? 3 : 6));
    if (!lod) for (let b = 0; b < T.branches; b++) {
      const a = b / T.branches * Math.PI * 2 + R(), ex = Math.cos(a) * rx * .6, ez = Math.sin(a) * rz * .6, ey = cy + (R() - .3) * ry * .6;
      parts.push(limb([[lean, th * .92, lean * .4], [ex * .45 + lean, (th + ey) * .5 + .3, ez * .45], [ex, ey, ez]], T.trunkR * .5, .05, 6, 5));
    }
  }
  const trunk = parts.length ? mergeGeometries(parts) : null;
  // crown: leaf-cluster cards on an ellipsoid shell, normals pointing out of the crown
  const n = lod ? Math.max(6, Math.round(T.cards * .2)) : T.cards, cards = [];
  const q = new Quaternion(), e = new Euler(), m = new Matrix4(), p = new Vector3(), s = new Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const u = R() * 2 - 1, a = R() * Math.PI * 2, rr = Math.sqrt(1 - u * u), shell = .55 + .45 * Math.sqrt(R());
    p.set(Math.cos(a) * rr * rx * shell, u * ry * shell + cy, Math.sin(a) * rr * rz * shell);
    const size = (T.size[0] + R() * (T.size[1] - T.size[0])) * (lod ? 1.7 : 1);
    const g = new PlaneGeometry(size, size);
    e.set((R() - .5) * 1.2, a + Math.PI / 2 + (R() - .5) * 1.4, (R() - .5) * .8); q.setFromEuler(e); m.compose(p, q, s); g.applyMatrix4(m);
    const quad = (R() * 4) | 0, ou = (quad % 2) * .5, ov = (quad >> 1) * .5, uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ou + uv.getX(k) * .5, ov + uv.getY(k) * .5);
    const nrm = new Vector3(p.x / rx, (p.y - cy) / ry + .5, p.z / rz).normalize(), nn = g.attributes.normal;
    for (let k = 0; k < nn.count; k++) nn.setXYZ(k, nrm.x, nrm.y, nrm.z);
    cards.push(g);
  }
  return { trunk, crown: mergeGeometries(cards) };
}

/* ---------- materials ---------- */
const loader = new TextureLoader();
function tex(url) { const t = loader.load(url); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; }
export function createVegetation(scene, quality) {
  const small = quality.level !== 'high' ? '_s' : '';
  const wind = { value: 0 };
  const sway = (mat, amt, base) => {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uWind = wind;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
        #else
          float ph = 0.0;
        #endif
        float k = max(position.y - ${base.toFixed(2)}, 0.0);
        transformed.x += (sin(uWind * 1.3 + ph + position.z * 0.4) * 0.6 + sin(uWind * 3.1 + ph * 2.0) * 0.25) * ${amt.toFixed(3)} * k;
        transformed.z += cos(uWind * 1.1 + ph * 1.3 + position.x * 0.4) * ${(amt * .6).toFixed(3)} * k;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.05;`);   // a hint of light passing through the leaves
    };
    return mat;
  };
  const leafMat = sway(new MeshStandardMaterial({ map: tex(`assets/tex/foliage${small}.webp`), alphaTest: .5, side: DoubleSide, roughness: .78,
    alphaToCoverage: quality.level === 'high' }), .03, 2);
  const barkMat = new MeshStandardMaterial({ color: '#6b5a49', roughness: .95 });

  /* ---------- trees ---------- */
  const trees = [];
  function addTree(x, z, s = 1, kind) {
    const type = kind === 'pine' ? 'column' : kind === 'bush' ? 'bush' : kind === 'round' ? (Math.random() < .55 ? 'round' : 'rain')
      : (r => r < .4 ? 'rain' : r < .8 ? 'round' : 'column')(Math.random());
    trees.push({ x, z, s: s * (.85 + Math.random() * .3), type, v: Math.random() < .5 ? 0 : 1, yaw: Math.random() * 6.28, far: Math.hypot(x, z) > 97 });
  }
  const groups = [];
  const tints = ['#e9f2d8', '#f4f0cf', '#dbe8cc', '#f0e6c6', '#d8e6c0'].map(c => new Color(c));
  function buildTrees() {
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), sc = new Vector3();
    for (const type of Object.keys(TYPES)) for (const v of [0, 1]) {
      const list = trees.filter(t => t.type === type && t.v === v); if (!list.length) continue;
      const near = treeGeometry(type, 11 + v * 7 + type.length, false), far = treeGeometry(type, 11 + v * 7 + type.length, true);
      const mk = (geo, mat) => { if (!geo) return null; const im = new InstancedMesh(geo, mat, list.length); im.frustumCulled = false; im.castShadow = quality.shadows; im.receiveShadow = true; im.count = 0; scene.add(im); return im; };
      const g = { list, nT: mk(near.trunk, barkMat), nC: mk(near.crown, leafMat), fT: mk(far.trunk, barkMat), fC: mk(far.crown, leafMat), mats: [] };
      for (const t of list) { q.setFromAxisAngle(up, t.yaw); m.compose(p.set(t.x, 0, t.z), q, sc.setScalar(t.s)); g.mats.push(m.clone()); }
      g.cols = list.map((t, i) => tints[(i * 7 + v) % tints.length]);
      for (const im of [g.nC, g.fC]) list.forEach((t, i) => im.setColorAt(i, g.cols[i]));
      // distant trees do not cast shadows: the shadow map only covers the area around the player
      if (g.fT) g.fT.castShadow = false; g.fC.castShadow = false;
      groups.push(g);
    }
    lod(new Vector3(0, 0, 28), true);
  }
  const NEAR = quality.level === 'low' ? 26 : quality.level === 'mid' ? 42 : 60;
  let lodT = 0;
  function lod(focus, force) {
    for (const g of groups) {
      let a = 0, b = 0;
      g.list.forEach((t, i) => {
        const nearT = !t.far && quality.level !== 'low' ? Math.hypot(t.x - focus.x, t.z - focus.z) < NEAR : false;
        if (nearT) { g.nC.setMatrixAt(a, g.mats[i]); g.nC.setColorAt(a, g.cols[i]); g.nT && g.nT.setMatrixAt(a, g.mats[i]); a++; }
        else { g.fC.setMatrixAt(b, g.mats[i]); g.fC.setColorAt(b, g.cols[i]); g.fT && g.fT.setMatrixAt(b, g.mats[i]); b++; }
      });
      g.nC.count = a; if (g.nT) g.nT.count = a; g.fC.count = b; if (g.fT) g.fT.count = b;
      for (const im of [g.nC, g.nT, g.fT, g.fC]) if (im) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    }
  }

  /* ---------- grass blades around the player ---------- */
  let grass = null, grassU = null;
  function makeGrass(maskData, maskN, half) {
    const N = { low: 0, mid: 7000, high: 16000 }[quality.level] || 0; if (!N) return;
    const SIZE = quality.level === 'high' ? 44 : 32;
    const blades = [0, 1, 2].map(i => { const g = new PlaneGeometry(.9, .55); g.translate(0, .275, 0); g.rotateY(i * Math.PI / 3); return g; });
    const base = mergeGeometries(blades), nrm = base.attributes.normal;
    for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, 0, 1, 0);
    const geo = new InstancedBufferGeometry().copy(base); geo.instanceCount = N;
    const off = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { off[i * 3] = Math.random() * SIZE; off[i * 3 + 1] = Math.random() * SIZE; off[i * 3 + 2] = Math.random(); }
    geo.setAttribute('aOff', new InstancedBufferAttribute(off, 3));
    const mask = new DataTexture(maskData, maskN, maskN, RedFormat); mask.magFilter = mask.minFilter = LinearFilter; mask.needsUpdate = true;
    grassU = { uCenter: { value: new Vector3() }, uSize: { value: SIZE }, uMask: { value: mask }, uHalf: { value: half } };
    const mat = new MeshStandardMaterial({ map: tex('assets/tex/grassblades.webp'), alphaTest: .45, side: DoubleSide, color: '#b9c98f', roughness: .9,
      alphaToCoverage: quality.level === 'high' });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, grassU, { uWind: wind });
      sh.vertexShader = 'attribute vec3 aOff; uniform vec3 uCenter; uniform float uSize, uHalf, uWind; uniform sampler2D uMask;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 o = uCenter.xz - uSize * 0.5;
        vec2 wp = o + mod(aOff.xy - o, uSize);
        float m = texture2D(uMask, (wp + uHalf) / (2.0 * uHalf)).r;
        float d = length(wp - uCenter.xz);
        float sc = (0.55 + aOff.z * 0.9) * smoothstep(0.45, 0.65, m) * (1.0 - smoothstep(uSize * 0.3, uSize * 0.5, d));
        float a = aOff.z * 6.2831;
        transformed.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * transformed.xz;
        transformed *= sc;
        transformed.x += sin(uWind * 1.9 + wp.x * 0.35 + wp.y * 0.21) * 0.12 * position.y * 1.8;
        transformed.xz += wp;`);
    };
    grass = new Mesh(geo, mat); grass.frustumCulled = false; grass.receiveShadow = true; scene.add(grass);
  }

  /* ---------- wild flowers (static, instanced) ---------- */
  function flowerTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const cols = ['#ffffff', '#ffd84a', '#f6a6c8', '#c9a7ff', '#ff9d5c'];
    for (let k = 0; k < 9; k++) {
      const x = 14 + Math.random() * 100, y = 30 + Math.random() * 60, col = cols[k % cols.length];
      g.strokeStyle = '#4d6b2e'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 6, 128); g.stroke();
      g.fillStyle = col; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2, 3.2, 2, a, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#f2b51d'; g.beginPath(); g.arc(x, y, 1.8, 0, Math.PI * 2); g.fill();
    }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
  }
  function scatterFlowers(points) {
    if (!points.length) return;
    const base = mergeGeometries([0, 1].map(i => { const g = new PlaneGeometry(.7, .7); g.translate(0, .35, 0); g.rotateY(i * Math.PI / 2); return g; }));
    const nn = base.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, 0, 1, 0);
    const im = new InstancedMesh(base, sway(new MeshStandardMaterial({ map: flowerTexture(), alphaTest: .5, side: DoubleSide, roughness: .8 }), .12, 0), points.length);
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    points.forEach(([x, z, y = 0], i) => { q.setFromAxisAngle(up, Math.random() * 6.28); m.compose(new Vector3(x, y, z), q, new Vector3().setScalar(.7 + Math.random() * .6)); im.setMatrixAt(i, m); });
    im.receiveShadow = true; scene.add(im);
  }

  // the ground textures and bark arrive after the world is built
  function applyTextures() {
    const b = textureSet('bark');
    if (b.c) { barkMat.map = b.c; barkMat.color.set('#d8cfc4'); if (b.n) barkMat.normalMap = b.n; if (b.orm) { barkMat.aoMap = b.orm; barkMat.aoMap.channel = 0; barkMat.roughnessMap = b.orm; } barkMat.needsUpdate = true; }
  }

  return {
    addTree, trees, applyTextures, makeGrass, scatterFlowers,
    buildTrees,
    update(dt, t, focus) {
      wind.value = t;
      if (grassU) grassU.uCenter.value.copy(focus);
      if ((lodT -= dt) <= 0) { lodT = .4; lod(focus); }
    },
  };
}
