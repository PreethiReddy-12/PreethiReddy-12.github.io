// Architecture kit: facades with framed windows, interior-mapped glass (fake rooms behind
// every window: no extra geometry), entrances, cornices, flat roofs with parapets, water
// tanks and AC units, gable roofs, glass curtain walls, and street furniture (streetlights,
// benches, bins, bollards) and parked cars.
import {
  ShaderMaterial, UniformsLib, UniformsUtils, Color, Vector3, Shape, ExtrudeGeometry, CylinderGeometry, BoxGeometry,
  MeshPhysicalMaterial, TorusGeometry,
} from 'three';
import { lam, glow } from './kit.js';
import { pbr } from './tex.js';

/* ---------- interior-mapped window glass ---------- */
// shared light state, updated every frame from the sky (see main.js)
export const glassLight = {
  uNight: { value: 0 }, uSkyTop: { value: new Color('#7fa6d0') }, uSkyHor: { value: new Color('#c8d8e6') },
  uSunDir: { value: new Vector3(0, 1, 0) }, uSunCol: { value: new Color('#ffffff') },
};
const ROOM = { office: 0, classroom: 1, lab: 2, home: 3, lobby: 4, shop: 5 };
const interiorCache = new Map();
export function interior(type = 'office', o = {}) {
  const key = type + JSON.stringify(o);
  if (interiorCache.has(key)) return interiorCache.get(key);
  const uniforms = UniformsUtils.merge([UniformsLib.fog, {
    uWall: { value: new Color(o.wall || '#d8d3c8') }, uFloor: { value: new Color(o.floor || '#8a7a66') }, uTint: { value: new Color(o.tint || '#ffffff') },
    uDepth: { value: o.depth ?? 1.1 }, uType: { value: ROOM[type] ?? 0 }, uRefl: { value: o.refl ?? 1 }, uLitShare: { value: o.lit ?? .6 },
  }]);
  Object.assign(uniforms, glassLight);
  const m = new ShaderMaterial({
    uniforms, fog: true,
    vertexShader: `attribute float seed; varying vec2 vUv; varying vec3 vWP, vWN; varying float vSeed;
      #include <fog_pars_vertex>
      void main() { vUv = uv; vSeed = seed; vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; vWN = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uNight, uDepth, uType, uRefl, uLitShare; uniform vec3 uSkyTop, uSkyHor, uSunDir, uSunCol, uWall, uFloor, uTint;
      varying vec2 vUv; varying vec3 vWP, vWN; varying float vSeed;
      #include <fog_pars_fragment>
      float h1(float n) { return fract(sin(n * 91.345 + 3.1) * 47453.5453); }
      float rect(vec2 p, vec2 a, vec2 b) { return step(a.x, p.x) * step(p.x, b.x) * step(a.y, p.y) * step(p.y, b.y); }
      void main() {
        vec3 N = normalize(vWN), T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-4)), B = vec3(0.0, 1.0, 0.0);
        vec3 V = normalize(vWP - cameraPosition);
        vec3 d = vec3(dot(V, T), dot(V, B), max(-dot(V, N), 0.02));
        vec3 p = vec3(vUv, 0.0);
        vec3 tt = vec3((d.x > 0.0 ? 1.0 - p.x : -p.x) / d.x, (d.y > 0.0 ? 1.0 - p.y : -p.y) / d.y, uDepth / d.z);
        float t = min(min(tt.x, tt.y), tt.z);
        vec3 h = p + d * t;
        float s = vSeed * 17.0;
        float lit = step(1.0 - uLitShare, h1(s * 5.0));
        vec3 wall = uWall * (0.78 + 0.32 * h1(s * 7.0)), flo = uFloor * (0.75 + 0.35 * h1(s * 3.0));
        vec3 col;
        if (t == tt.z) {                                   // back wall + its decor
          col = wall;
          if (uType < 0.5) col = mix(col, vec3(0.9), rect(h.xy, vec2(0.28, 0.42), vec2(0.72, 0.74)) * step(0.45, h1(s * 11.0)));
          else if (uType < 1.5) col = mix(col, vec3(0.07, 0.19, 0.13), rect(h.xy, vec2(0.1, 0.36), vec2(0.9, 0.78)));
          else if (uType < 2.5) col = mix(col, vec3(0.04, 0.07, 0.11), rect(fract(h.xy * vec2(3.0, 1.0)), vec2(0.08, 0.4), vec2(0.92, 0.8)));
          else if (uType < 3.5) col = mix(col, vec3(0.55, 0.38, 0.26), rect(h.xy, vec2(0.38, 0.45), vec2(0.62, 0.66)));
          else if (uType < 4.5) col = mix(col, vec3(0.14, 0.15, 0.17), rect(h.xy, vec2(0.18, 0.28), vec2(0.82, 0.88)));
          else col = mix(col, vec3(0.45, 0.3, 0.2), rect(fract(h.xy * vec2(1.0, 4.0)), vec2(0.0, 0.0), vec2(1.0, 0.12)));
        } else if (t == tt.y) {
          if (d.y > 0.0) {                                 // ceiling with light panels
            vec2 c = vec2(h.x, h.z / uDepth);
            float panel = rect(fract(c * vec2(2.0, 2.0)), vec2(0.2, 0.3), vec2(0.8, 0.7));
            col = vec3(0.82) + panel * lit * vec3(3.0, 2.8, 2.5);
          } else col = flo;
        } else col = wall * 0.9;
        // soft darkening into the corners
        float ao = smoothstep(0.0, 0.18, min(min(h.x, 1.0 - h.x), min(h.y, 1.0 - h.y)) + (1.0 - h.z / uDepth) * 0.3);
        col *= 0.55 + 0.45 * ao;
        // a furniture layer: desks, screens and chairs (not in homes and lobbies)
        float tf = uDepth * 0.42 / d.z;
        if (tf < t && uType != 3.0 && uType != 4.0) {
          vec2 f = (p + d * tf).xy;
          float desk = rect(f, vec2(0.04, 0.2), vec2(0.96, 0.27)) + rect(fract(f * vec2(3.0, 1.0)), vec2(0.06, 0.0), vec2(0.1, 0.2));
          float screen = uType < 0.5 || (uType > 1.5 && uType < 2.5) ? rect(fract(f * vec2(3.0, 1.0)), vec2(0.32, 0.28), vec2(0.68, 0.43)) : 0.0;
          float chair = rect(fract(f * vec2(3.0, 1.0) + 0.5), vec2(0.35, 0.05), vec2(0.65, 0.3));
          if (uType > 4.5) { desk = rect(f, vec2(0.0, 0.0), vec2(1.0, 0.32)); screen = 0.0; chair = 0.0; }   // shop counter
          if (desk + chair > 0.5) col = mix(vec3(0.16, 0.13, 0.11), vec3(0.42, 0.32, 0.24), step(0.5, desk)) * (0.7 + 0.3 * ao);
          if (screen > 0.5) col = vec3(0.03, 0.04, 0.06) + vec3(0.25, 0.45, 0.8) * lit * 1.4;
        }
        // blinds pulled part-way down in some windows
        float blind = h1(s * 13.0) < 0.35 ? 0.45 + 0.45 * h1(s * 17.0) : 2.0;
        float day = 1.0 - uNight;
        vec3 light = vec3(1.0, 0.92, 0.8) * lit * 1.25 * uNight + vec3(0.42, 0.44, 0.46) * day * (0.55 + 0.45 * lit);
        vec3 inside = col * light;
        if (vUv.y > blind) inside = vec3(0.74, 0.7, 0.62) * (0.85 + 0.15 * step(0.5, fract(vUv.y * 46.0))) * (day * 0.55 + uNight * (0.05 + lit * 0.7));
        inside *= uTint;
        // glass: sky reflection with Fresnel, and a sun glint
        float cosT = max(dot(-V, N), 0.0);
        float fres = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
        vec3 r = reflect(V, N);
        vec3 sky = mix(uSkyHor, uSkyTop, clamp(r.y * 1.4, 0.0, 1.0));
        sky = mix(sky, vec3(0.16, 0.17, 0.15) * (0.3 + 0.7 * day), smoothstep(0.0, -0.25, r.y));
        float k = clamp((fres + 0.1) * uRefl, 0.0, 0.92);
        vec3 c = mix(inside, sky, k) + uSunCol * pow(max(dot(r, normalize(uSunDir)), 0.0), 400.0) * 3.0 * uRefl * day;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.userData.seeded = true;
  interiorCache.set(key, m);
  return m;
}

/* ---------- materials of the kit ---------- */
const MAT = () => ({
  frameDark: lam('#2a2c30', { rough: .4, metal: .7 }),
  frameWhite: lam('#e8e6e1', { rough: .45 }),
  sill: pbr('curb', { tint: '#ece6da' }),
  spandrel: lam('#1d262f', { rough: .12, metal: .85 }),
  steel: pbr('metal', { tint: '#8c9096', rough: .6 }),
  darkSteel: pbr('metal', { tint: '#3a3d42', rough: .55 }),
  concrete: pbr('concrete'),
  roofSlab: pbr('curb', { tint: '#b9b3a6' }),
  tank: lam('#17181b', { rough: .55 }),
  door: interior('lobby', { depth: 2.5, wall: '#cfc7ba', floor: '#a59a8a', refl: .8, lit: .95 }),
});

export function createArch({ B, solid, post, quality }) {
  const M = MAT();
  let seed = 1;
  const nextSeed = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;

  // a framed window on a wall face; (cx, cy, cz) is the centre of the opening on the wall surface,
  // ry the facing (0 = +z), frame: 'dark' | 'white'
  function windowAt(cx, cy, cz, ry, w, h, glass, { frame = 'dark', sill = true, mullion = w > 1.5, depth = 1 } = {}) {
    const nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry), fm = frame === 'white' ? M.frameWhite : M.frameDark;
    B.seed = nextSeed();
    B.box(glass, w, h, .04, cx + nx * .01, cy - h / 2, cz + nz * .01, ry);
    const ft = .07, fd = .1, o = .04;
    B.box(fm, w + ft * 2, ft, fd, cx + nx * o, cy + h / 2, cz + nz * o, ry);
    B.box(fm, w + ft * 2, ft, fd, cx + nx * o, cy - h / 2 - ft, cz + nz * o, ry);
    for (const s of [-1, 1]) B.box(fm, ft, h, fd, cx + nx * o + tx * s * (w / 2 + ft / 2), cy - h / 2, cz + nz * o + tz * s * (w / 2 + ft / 2), ry);
    if (mullion) B.box(fm, ft * .8, h, fd * .8, cx + nx * o, cy - h / 2, cz + nz * o, ry);
    if (h > 1.6) B.box(fm, w, ft * .8, fd * .8, cx + nx * o, cy + h / 2 - h * .28, cz + nz * o, ry);
    if (sill) B.box(M.sill, w + .3, .07, .22, cx + nx * .1, cy - h / 2 - ft - .07, cz + nz * .1, ry);
  }

  // a building on a rectangular footprint, faces aligned with the axes after rotation ry (multiple of PI/2)
  //  o: { x, z, w, d, ry, floors, fh, wall, base, band, glass, win: {w, h, gap, frame}, faces: ['front','back','left','right'],
  //       entrance: { w, h, offset, canopy }, roof: 'flat' | 'gable' | 'none', roofMat, rooftop, parapet, curtain, cornice }
  function building(o) {
    const { x, z, w, d, ry = 0, floors = 2, fh = 3.4, wall, base = M.concrete } = o;
    const H = floors * fh + .6, c = Math.cos(ry), s = Math.sin(ry);
    const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];          // local -> world
    // the massing
    B.box(wall, w, H, d, x, 0, z, ry);
    B.box(base, w + .12, .65, d + .12, x, 0, z, ry);
    if (o.band !== false) for (let f = 1; f < floors; f++) B.box(o.band || M.sill, w + .1, .16, d + .1, x, .6 + f * fh - .1, z, ry);
    B.box(o.cornice || M.sill, w + .35, .32, d + .35, x, H - .1, z, ry);
    // windows on every requested face
    const faces = o.faces || ['front', 'back', 'left', 'right'];
    const FACE = { front: [0, d / 2, 0, w], back: [0, -d / 2, Math.PI, w], right: [w / 2, 0, Math.PI / 2, d], left: [-w / 2, 0, -Math.PI / 2, d] };
    const win = o.win || { w: 1.4, h: 1.6, gap: 2.6 };
    for (const f of faces) {
      const [fx, fz, fry, len] = FACE[f], wr = ry + fry;
      const n = Math.max(1, Math.floor((len - 1.2) / win.gap)), span = (n - 1) * win.gap;
      for (let fl = 0; fl < floors; fl++) for (let i = 0; i < n; i++) {
        const along = -span / 2 + i * win.gap;
        if (f === 'front' && fl === 0 && o.entrance && Math.abs(along - (o.entrance.offset || 0)) < (o.entrance.w || 2.4) / 2 + win.w / 2 + .3) continue;
        // position along the face: rotate the face's own tangent
        const lx = fx + Math.cos(fry) * along, lz = fz - Math.sin(fry) * along;
        const [wx, wz] = L(lx, lz);
        const cy = .6 + fl * fh + fh * .5 + (win.dy ?? .15);
        windowAt(wx, cy, wz, wr, win.w, win.h, o.glass, { frame: win.frame, depth: 1 });
      }
    }
    // entrance: glass doors, frame, canopy and steps
    if (o.entrance) {
      const e = o.entrance, ew = e.w || 2.4, eh = e.h || 2.7, [ex, ez] = L(e.offset || 0, d / 2);
      B.seed = nextSeed();
      B.box(M.door, ew, eh, .05, ex + s * .02, .65, ez + c * .02, ry);
      B.box(M.frameDark, ew + .2, .12, .14, ex + s * .05, .65 + eh, ez + c * .05, ry);
      B.box(M.frameDark, .08, eh, .14, ex + s * .05, .65, ez + c * .05, ry);
      for (const k of [-1, 1]) B.box(M.frameDark, .1, eh, .14, ex + s * .05 + c * k * (ew / 2 + .05), .65, ez + c * .05 - s * k * (ew / 2 + .05), ry);
      if (e.canopy !== false) { const [cx, cz] = L(e.offset || 0, d / 2 + .9); B.box(M.concrete, ew + 1.6, .22, 1.9, cx, .65 + eh + .25, cz, ry); }
      const [sx, sz] = L(e.offset || 0, d / 2 + .45); B.box(M.sill, ew + 1.2, .22, .9, sx, 0, sz, ry); B.box(M.sill, ew + 1.6, .11, 1.4, sx + s * .2, 0, sz + c * .2, ry);
    }
    // roof
    const top = H + .22;
    if (o.roof === 'gable') {
      const along = w >= d;
      B.gable(o.roofMat || pbr('roof'), (along ? w : d) + .9, (along ? d : w) + .9, o.roofH || Math.min(w, d) * .28, x, top - .2, z, ry + (along ? 0 : Math.PI / 2));
    } else if (o.roof !== 'none') {
      const ph = o.parapet ?? .9;
      B.box(M.roofSlab, w - .3, .04, d - .3, x, top - .2, z, ry);
      for (const [lx, lz, pw, pd] of [[0, d / 2 - .1, w, .2], [0, -d / 2 + .1, w, .2], [w / 2 - .1, 0, .2, d], [-w / 2 + .1, 0, .2, d]]) {
        const [px, pz] = L(lx, lz); B.box(wall, Math.abs(c) > .5 ? pw : pd, ph, Math.abs(c) > .5 ? pd : pw, px, top - .2, pz, 0);
      }
      if (o.rooftop !== false) {
        // a black water tank on a stand, AC condensers and a stair room, as on most Bengaluru roofs
        const [tx, tz] = L(w * .28, -d * .22);
        B.box(M.darkSteel, 1.6, .5, 1.6, tx, top - .2, tz); B.cyl(M.tank, .72, .72, 1.3, tx, top + .3, tz, 18); B.cyl(M.tank, .3, .3, .15, tx, top + 1.6, tz, 12);
        for (let i = 0; i < Math.max(1, Math.round(w / 8)); i++) { const [ax, az] = L(-w * .3 + i * 2.2, d * .25); B.box(M.steel, 1.1, .8, .5, ax, top - .2, az, ry); B.cyl(M.darkSteel, .3, .3, .02, ax + s * .26, top + .15, az + c * .26, 14); }
        if (w > 10) { const [rx, rz] = L(-w * .25, -d * .25); B.box(wall, 3, 2.6, 2.6, rx, top - .2, rz, ry); B.box(M.sill, 3.2, .2, 2.8, rx, top + 2.4, rz, ry); }
      }
    }
    return { H, top, L };
  }

  // a glass curtain-wall tower: full-height glazing between slim mullions, dark spandrels at each slab
  function curtainTower(o) {
    const { x, z, w, d, floors = 5, fh = 3.6, glass } = o;
    const H = floors * fh, y0 = o.lobby ? fh : 0;
    B.box(M.spandrel, w - .1, H - y0, d - .1, x, y0, z);
    const bay = o.bay || 1.6;
    const faces = [[0, d / 2, 0, w], [0, -d / 2, Math.PI, w], [w / 2, 0, Math.PI / 2, d], [-w / 2, 0, -Math.PI / 2, d]];
    for (const [fx, fz, ry, len] of faces) {
      const n = Math.round(len / bay), bw = len / n, tx = Math.cos(ry), tz = -Math.sin(ry), nx = Math.sin(ry), nz = Math.cos(ry);
      for (let f = (o.lobby ? 1 : 0); f < floors; f++) for (let i = 0; i < n; i++) {
        const a = -len / 2 + (i + .5) * bw;
        B.seed = nextSeed();
        B.box(glass, bw - .06, fh - .85, .04, x + fx + tx * a + nx * .02, f * fh + .7, z + fz + tz * a + nz * .02, ry);
      }
      for (let i = 0; i <= n; i++) { const a = -len / 2 + i * bw; B.box(M.frameDark, .07, H, .16, x + fx + tx * a + nx * .05, 0, z + fz + tz * a + nz * .05, ry); }
      for (let f = 1; f <= floors; f++) B.box(M.frameDark, len, .1, .16, x + fx + nx * .05, f * fh - .15, z + fz + nz * .05, ry);
    }
    B.box(M.darkSteel, w + .3, .5, d + .3, x, H, z);
    return { H };
  }

  /* ---------- street furniture ---------- */
  const lights = [];
  const lampGlow = glow('#fff4dc', .03, 5), bollardGlow = glow('#fff1d0', 0, 2.5), headGlow = glow('#fffaf0', .1, 1.2), tailGlow = glow('#b3121c', .3, 1.6);
  function streetlight(x, z, ry = 0, h = 6) {
    const ax = Math.sin(ry), az = Math.cos(ry);
    B.cyl(M.darkSteel, .07, .12, h, x, 0, z, 10); B.cyl(M.darkSteel, .2, .22, .5, x, 0, z, 10);
    B.add(new BoxGeometry(.06, .06, 1.5), M.darkSteel, x + ax * .7, h - .1, z + az * .7, 0, ry);
    B.box(M.darkSteel, .32, .1, .62, x + ax * 1.4, h - .2, z + az * 1.4, ry);
    B.box(lampGlow, .26, .02, .52, x + ax * 1.4, h - .22, z + az * 1.4, ry);
    post(x, z, .2);
    lights.push([x + ax * 1.4, h - .5, z + az * 1.4]);
  }
  function bench(x, z, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), wood = pbr('wood', { tint: '#c8a07a', scale: 1.2 }), iron = M.darkSteel;
    for (let i = 0; i < 4; i++) { const o = -.18 + i * .13; B.box(wood, 1.8, .045, .1, x - s * o, .44, z - c * o, ry); }
    for (let i = 0; i < 3; i++) { const o = .26, y = .58 + i * .13; B.add(new BoxGeometry(1.8, .1, .04), wood, x - s * o, y, z - c * o, -.12, ry); }
    for (const k of [-.78, .78]) { B.box(iron, .06, .44, .5, x + c * k, 0, z - s * k, ry); B.add(new BoxGeometry(.06, .5, .06), iron, x + c * k - s * .28, .7, z - s * k - c * .28, -.12, ry); }
    post(x, z, .55);
  }
  const bins = [];
  function bin(x, z) { bins.push([x, z]); B.cyl(M.darkSteel, .24, .22, .85, x, 0, z, 14); B.cyl(M.steel, .26, .26, .05, x, .85, z, 14); post(x, z, .3); }
  function bollard(x, z) { B.cyl(M.darkSteel, .09, .1, .9, x, 0, z, 10); B.cyl(bollardGlow, .1, .1, .06, x, .78, z, 10); }

  /* ---------- parked cars ---------- */
  const paint = c => quality.level === 'high' ? new MeshPhysicalMaterial({ color: c, metalness: .55, roughness: .32, clearcoat: 1, clearcoatRoughness: .08 })
    : lam(c, { rough: .3, metal: .5 });
  const paints = ['#e9e9e7', '#b9bcc0', '#1f2124', '#7a1c1c', '#2b4b78', '#e9e9e7', '#c7c7c5'].map(paint);
  const carGlass = lam('#0f1418', { rough: .05, metal: .6 }), tyre = lam('#151515', { rough: .9 }), rim = lam('#b8bcc2', { rough: .3, metal: .9 });
  const bodyShape = new Shape(); [[-2.2, .32], [-2.24, .72], [-2.0, .86], [-1.0, .98], [1.5, 1.0], [2.2, .9], [2.24, .55], [2.16, .32]].forEach(([a, b], i) => i ? bodyShape.lineTo(a, b) : bodyShape.moveTo(a, b));
  const bodyGeo = new ExtrudeGeometry(bodyShape, { depth: 1.7, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: 2 }); bodyGeo.translate(0, 0, -.85);
  const cabShape = new Shape(); [[-1.0, .96], [-.5, 1.4], [.75, 1.43], [1.42, .98]].forEach(([a, b], i) => i ? cabShape.lineTo(a, b) : cabShape.moveTo(a, b));
  const cabGeo = new ExtrudeGeometry(cabShape, { depth: 1.5, bevelEnabled: true, bevelThickness: .04, bevelSize: .04, bevelSegments: 1 }); cabGeo.translate(0, 0, -.75);
  const wheelGeo = new CylinderGeometry(.33, .33, .24, 20).rotateX(Math.PI / 2), rimGeo = new CylinderGeometry(.2, .2, .26, 12).rotateX(Math.PI / 2);
  let carN = 0;
  function car(x, z, ry = 0) {
    const p = paints[carN++ % paints.length];
    B.add(bodyGeo, p, x, 0, z, 0, ry); B.add(cabGeo, carGlass, x, 0, z, 0, ry);
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const [lx, lz] of [[-1.4, .82], [1.4, .82], [-1.4, -.82], [1.4, -.82]]) { const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c; B.add(wheelGeo, tyre, wx, .33, wz, 0, ry); B.add(rimGeo, rim, wx, .33, wz, 0, ry); }
    for (const k of [-.6, .6]) { B.add(new BoxGeometry(.06, .12, .32), headGlow, x - 2.27 * c + k * s, .74, z + 2.27 * s + k * c, 0, ry); B.add(new BoxGeometry(.06, .12, .36), tailGlow, x + 2.27 * c + k * s, .76, z - 2.27 * s + k * c, 0, ry); }
    solid(x, z, Math.abs(c) > .5 ? 4.6 : 1.9, Math.abs(c) > .5 ? 1.9 : 4.6, 1.4, '#9aa0a8', false);
  }

  return { M, windowAt, building, curtainTower, streetlight, bench, bin, bins, bollard, car, lights, nextSeed };
}
