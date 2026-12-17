// The town: every location, its colliders, interaction points, discovery zones and the
// shapes drawn on the mini-map. Coordinates are metres; north is -z, the entrance is south.
//
// Surfaces use the PBR material library (tex.js: scanned CC0 textures at real-world scale),
// buildings come from the architecture kit (arch.js: framed windows with fake interiors,
// entrances, cornices, roofs), and the cafés and the office lobby have real interiors seen
// through clear glass. Static geometry is merged per material to keep draw calls low.
import {
  Group, Mesh, PlaneGeometry, CircleGeometry, RingGeometry, IcosahedronGeometry, TorusGeometry, CylinderGeometry, BoxGeometry, SphereGeometry,
  MeshBasicMaterial, MeshStandardMaterial, Sprite, SpriteMaterial, Points, BufferGeometry, BufferAttribute, PointsMaterial,
  AdditiveBlending, DoubleSide, Box3, Vector3, InstancedMesh, Object3D, CanvasTexture, SRGBColorSpace, TubeGeometry, CatmullRomCurve3,
} from 'three';
import { Batch, lam, glow, sign, canvasTex, wrap, FONT, SERIF, MONO } from './kit.js';
import { pbr } from './tex.js';
import { createArch, interior } from './arch.js';

const PI = Math.PI, S = 0, W = -PI / 2, N = PI, E = PI / 2;   // facing directions for signs

export function buildTown(scene, env, content, quality) {
  const ctx = {
    colliders: { boxes: [], circles: [] }, blockers: [], interacts: [], zones: [], anim: [],
    map: { rects: [], circles: [], paths: [], labels: [] }, paths: [], lights: [], props: [],
  };
  const hi = quality.level !== 'low';
  const B = new Batch();            // opaque static geometry
  const G = new Batch();            // clear glass (casts no shadow)
  const add = o => { scene.add(o); return o; };
  const place = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return add(o); };
  const build = () => { B.build(scene); G.build(scene, { cast: false }); };

  /* ---------- helpers ---------- */
  // solid axis-aligned block: collider, camera blocker and a mini-map rectangle
  function solid(x, z, w, d, h, mapColor = '#c9bfae', blocker = true) {
    ctx.colliders.boxes.push({ x, z, w, d });
    if (blocker) ctx.blockers.push(new Box3(new Vector3(x - w / 2, 0, z - d / 2), new Vector3(x + w / 2, h, z + d / 2)));
    if (mapColor) ctx.map.rects.push({ x, z, w, d, c: mapColor });
  }
  const post = (x, z, r) => ctx.colliders.circles.push({ x, z, r });
  const A = createArch({ B, solid, post, quality });

  /* ---------- materials ---------- */
  const M = {
    paving: pbr('paving'), pavingWarm: pbr('paving', { tint: '#f2e7d4' }), cobble: pbr('cobble'), asphalt: pbr('asphalt'),
    curb: pbr('curb'), concrete: pbr('concrete'), stone: pbr('concrete', { tint: '#efe8da', scale: 2.6 }), plaster: pbr('plaster'),
    cream: pbr('plaster', { tint: '#f6ead2' }), brick: pbr('brick'), wood: pbr('wood'), woodDark: pbr('wood', { tint: '#86705c' }),
    painted: pbr('wood', { tint: '#f4f1ea', scale: 1 }), floor: pbr('floor'), roof: pbr('roof'), slate: pbr('roof', { tint: '#7a7d82' }),
    metal: pbr('metal'), dark: A.M.darkSteel, steel: A.M.steel, marble: pbr('marble'), tiles: pbr('tiles'), granite: pbr('tiles', { tint: '#5d626b', scale: 2.4 }),
    dirt: pbr('dirt', { tint: '#c9b8a6' }), terracotta: lam('#a65b3d', { rough: .85 }), fabric: lam('#ece6d8', { rough: 1 }), fabricRed: lam('#7d2f2a', { rough: 1 }),
    leaf: lam('#3f6a34', { rough: .7 }), black: lam('#121316', { rough: .5 }), white: lam('#f3f2ee', { rough: .6 }), paint: lam('#ecebe6', { rough: .7 }),
  };
  const clearGlass = new MeshStandardMaterial({ color: '#d4e1e6', transparent: true, opacity: .16, roughness: .03, metalness: .1, envMapIntensity: 1.8, depthWrite: false });
  const warmLight = glow('#ffd9a8', .35, 2.6), coolLight = glow('#f4f6ff', .5, 2.2), ledStrip = glow('#2fd6f0', .25, 1.6);

  // a walkway or road made of paving segments; mapColor draws it on the mini-map
  function path(pts, w, mat = M.paving, y = .025, mapColor = '#e6dccb') {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      B.add(new PlaneGeometry(w, len), mat, (ax + bx) / 2, y, (az + bz) / 2, -PI / 2, 0, -Math.atan2(bx - ax, bz - az) + PI);
      B.add(new CircleGeometry(w / 2, 24), mat, bx, y, bz, -PI / 2);
      ctx.paths.push({ ax, az, bx, bz, w });
    }
    B.add(new CircleGeometry(w / 2, 24), mat, pts[0][0], y, pts[0][1], -PI / 2);
    ctx.map.paths.push({ pts, w, c: mapColor });
  }
  function disc(x, z, r, mat, y = .03, mapColor) { B.add(new CircleGeometry(r, 64), mat, x, y, z, -PI / 2); if (mapColor) ctx.map.circles.push({ x, z, r, c: mapColor }); }
  // a raised kerb ring around a disc
  function kerbRing(x, z, r, y = 0) { B.add(new RingGeometry(r - .25, r, 64), M.curb, x, y + .1, z, -PI / 2); B.add(new CylinderGeometry(r, r, .1, 64, 1, true), M.curb, x, y + .05, z); }
  function tree(x, z, s = 1, kind) { env.addTree(x, z, s, kind); post(x, z, .45 * s); }
  // a classic park lantern
  function lamp(x, z) {
    B.cyl(M.dark, .06, .09, 3.4, x, 0, z, 10); B.cyl(M.dark, .16, .18, .45, x, 0, z, 10);
    B.cyl(M.dark, .2, .14, .12, x, 3.4, z, 8); B.box(warmLight, .26, .38, .26, x, 3.52, z); B.cyl(M.dark, .05, .24, .2, x, 3.9, z, 4);
    post(x, z, .2); ctx.lights.push([x, 3.6, z]);
  }
  const bench = (x, z, ry = 0) => A.bench(x, z, ry);
  // a planted bed: stone kerb, soil, flowers and low shrubs
  const flowerPts = [];
  function flowerBed(x, z, w, d) {
    B.box(M.curb, w, .28, .15, x, 0, z - d / 2 + .075); B.box(M.curb, w, .28, .15, x, 0, z + d / 2 - .075);
    B.box(M.curb, .15, .28, d, x - w / 2 + .075, 0, z); B.box(M.curb, .15, .28, d, x + w / 2 - .075, 0, z);
    B.box(M.dirt, w - .3, .22, d - .3, x, 0, z);
    for (let i = 0; i < w * d * 2.2; i++) flowerPts.push([x + (Math.random() - .5) * (w - .5), z + (Math.random() - .5) * (d - .5), .2]);
    for (let i = 0; i < Math.max(1, Math.round(w / 2.5)); i++) env.addTree(x - w / 2 + (i + .5) * w / Math.max(1, Math.round(w / 2.5)), z + (Math.random() - .5) * d * .3, .55, 'bush');
    solid(x, z, w, d, .3, '#e9a1a8', false);
  }
  function signAt(text, x, y, z, ry, opts) { return place(sign(text, opts), x, y, z, ry); }
  function zone(id, name, sub, x, z, r, icon, spawn, color) { ctx.zones.push({ id, name, sub, x, z, r, icon, spawn, color }); ctx.map.labels.push({ x, z, icon, id }); }
  function interact(id, x, z, r, label, action, extra = {}) { ctx.interacts.push({ id, x, z, r, label, action, ...extra }); }
  // a soft light marker above interaction points so they're easy to spot (a glow + a ring on the ground)
  const beacons = [];
  const haloTex = new CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.65)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return c; })());
  haloTex.colorSpace = SRGBColorSpace;
  const ringGeo = new RingGeometry(.52, .6, 48);
  function beacon(x, y, z, color = '#ffd166') {
    const m = new Sprite(new SpriteMaterial({ map: haloTex, color, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: .85 }));
    m.scale.setScalar(.55); m.position.set(x, y, z); add(m);
    const ring = new Mesh(ringGeo, new MeshBasicMaterial({ color, transparent: true, opacity: .5, side: DoubleSide, depthWrite: false }));
    ring.rotation.x = -PI / 2; ring.position.set(x, .06, z); add(ring);
    beacons.push({ m, y, ring });
  }
  ctx.anim.push((dt, t) => beacons.forEach((b, i) => {
    const k = (t * .6 + i * .3) % 1;
    b.m.position.y = b.y + Math.sin(t * 1.6 + i) * .1; b.m.material.opacity = .65 + Math.sin(t * 2.4 + i) * .2;
    b.ring.scale.setScalar(1 + k * .5); b.ring.material.opacity = .45 * (1 - k);
  }));

  /* ======================= A. WELCOME PLAZA (0, 0) ======================= */
  disc(0, 0, 16.5, M.cobble, .03, '#efe6d6'); disc(0, 0, 12.5, M.pavingWarm, .035); disc(0, 0, 8, M.paving, .04);
  kerbRing(0, 0, 16.5, -.04);
  // fountain: a two-tier stone basin with real water and spray
  B.cyl(M.stone, 3.55, 3.7, .7, 0, 0, 0, 48); B.add(new TorusGeometry(3.45, .16, 8, 64), M.stone, 0, .72, 0, PI / 2);
  env.water(0, .62, 0, 3.3);
  B.cyl(M.stone, .42, .6, 2.2, 0, 0, 0, 24); B.cyl(M.stone, 1.45, .55, .42, 0, 2.2, 0, 32); B.add(new TorusGeometry(1.38, .08, 8, 48), M.stone, 0, 2.62, 0, PI / 2);
  env.water(0, 2.56, 0, 1.3);
  B.cyl(M.stone, .12, .2, .5, 0, 2.6, 0, 12);
  post(0, 0, 3.7);
  const FP = hi ? 420 : 160, fg = new BufferGeometry(), fpos = new Float32Array(FP * 3), fvel = new Float32Array(FP * 3);
  fg.setAttribute('position', new BufferAttribute(fpos, 3));
  const fountain = new Points(fg, new PointsMaterial({ color: '#e8f6ff', size: .09, map: haloTex, transparent: true, opacity: .6, depthWrite: false }));
  add(fountain);
  const resetDrop = i => { const a = Math.random() * PI * 2, s = .7 + Math.random() * .5; fpos[i * 3] = 0; fpos[i * 3 + 1] = 3.05; fpos[i * 3 + 2] = 0; fvel[i * 3] = Math.cos(a) * s; fvel[i * 3 + 1] = 2.4 + Math.random() * .8; fvel[i * 3 + 2] = Math.sin(a) * s; };
  for (let i = 0; i < FP; i++) { resetDrop(i); fpos[i * 3 + 1] = -1; }
  let fi = 0;
  ctx.anim.push(dt => {
    for (let k = 0; k < (hi ? 9 : 5); k++) resetDrop(fi++ % FP);
    for (let i = 0; i < FP; i++) {
      fvel[i * 3 + 1] -= 7 * dt; fpos[i * 3] += fvel[i * 3] * dt; fpos[i * 3 + 1] += fvel[i * 3 + 1] * dt; fpos[i * 3 + 2] += fvel[i * 3 + 2] * dt;
      if (fpos[i * 3 + 1] < .65) fpos[i * 3 + 1] = -5;
    }
    fg.attributes.position.needsUpdate = true;
  });
  // entrance gateway (south): stone piers with a lintel and the welcome lettering
  for (const x of [-5.5, 5.5]) {
    B.box(M.stone, 1.5, .5, 1.5, x, 0, 17); B.box(M.stone, 1.25, 6.7, 1.25, x, .5, 17); B.box(M.stone, 1.55, .35, 1.55, x, 7.2, 17);
    B.box(M.dark, .06, 5.6, 1.27, x - .63, .8, 17); B.box(M.dark, .06, 5.6, 1.27, x + .63, .8, 17);
    solid(x, 17, 1.3, 1.3, 7.5, '#d9774f');
  }
  B.box(M.stone, 12.5, 1.6, 1.1, 0, 7.4, 17); B.box(M.stone, 13, .25, 1.3, 0, 9, 17); B.box(M.dark, 12.6, .08, 1.15, 0, 7.35, 17);
  signAt("PREETHI'S WORLD", 0, 8.2, 17.58, S, { width: 10.5, ratio: .13, bg: null, fg: '#3b2a1f', font: FONT, weight: 800, size: .8 });
  signAt('Welcome!', 0, 8.2, 16.42, N, { width: 10.5, ratio: .13, bg: null, fg: '#3b2a1f', weight: 800, size: .8 });
  signAt("Hey! I'm Preethi. Welcome to my world!", 0, 5.6, 17.7, S, { width: 9.5, ratio: .12, bg: '#1d2340', fg: '#ffffff', weight: 700, size: .5, radius: .5, sub: '', glowy: true });
  // welcome billboard inside the plaza
  const board = sign('Welcome to my world', { sub: 'Walk around · press E at the glowing markers', width: 7, ratio: .42, bg: '#1d2340', fg: '#ffffff', accent: '#ffd166', font: SERIF, weight: 400, size: .3, subSize: .085, glowy: true });
  const bx = -9.5, bz = -9, bry = Math.atan2(0 - bx, 24 - bz);
  place(board, bx, 4.4, bz, bry);
  B.box(M.dark, 7.3, 3.1, .12, bx - Math.sin(bry) * .09, 2.85, bz - Math.cos(bry) * .09, bry);
  for (const k of [-1, 1]) { const px = bx + k * Math.cos(bry) * 2.6, pz = bz - k * Math.sin(bry) * 2.6; B.box(M.dark, .22, 3, .22, px, 0, pz, bry); B.box(M.stone, .5, .3, .5, px, 0, pz, bry); post(px, pz, .3); }
  interact('welcome', bx + Math.sin(bry) * 2, bz + Math.cos(bry) * 2, 3.2, 'Read the welcome board', 'welcome'); beacon(bx + Math.sin(bry) * 2, 2.2, bz + Math.cos(bry) * 2);
  // controls board by the spawn point
  const touch = matchMedia('(pointer: coarse)').matches;
  const ctl = sign('How to explore', { width: 3.4, ratio: .62, bg: '#fffaf0', fg: '#1d2340', size: .13, glowy: true });
  const ctlTex = ctl.userData.tex, cg = ctlTex.image.getContext('2d'), CW = ctlTex.image.width, CH = ctlTex.image.height;
  cg.fillStyle = '#fffaf0'; cg.fillRect(0, 0, CW, CH); cg.fillStyle = '#1d2340'; cg.font = `800 ${CH * .1}px ${FONT}`; cg.textAlign = 'left'; cg.fillText('How to explore', CW * .07, CH * .14);
  const rows = touch ? [['Joystick', 'walk (push far to run)'], ['Drag right side', 'look around'], ['⤒ button', 'jump'], ['E button', 'interact'], ['☰', 'menu, map & fast travel']]
    : [['W A S D / Arrows', 'walk'], ['Shift', 'run'], ['Space', 'jump'], ['Drag mouse', 'look around'], ['E', 'interact'], ['M · Esc', 'map · menu']];
  rows.forEach(([k, v], i) => { const y = CH * (.3 + i * .12); cg.font = `700 ${CH * .07}px ${MONO}`; cg.fillStyle = '#d9774f'; cg.fillText(k, CW * .07, y); cg.font = `600 ${CH * .072}px ${FONT}`; cg.fillStyle = '#1d2340'; cg.fillText(v, CW * .5, y); });
  ctlTex.needsUpdate = true;
  place(ctl, 6.2, 2.1, 22.5, -.5); B.box(M.dark, 3.55, 2.25, .08, 6.2 + Math.sin(-.5) * -.06, .98, 22.5 + Math.cos(-.5) * -.06, -.5); B.box(M.dark, .16, 1.1, .16, 6.2, 0, 22.5); post(6.2, 22.5, .4);
  // signpost with arrows to every place
  const dirs = [['College', 0, -70, '#7a2f1a'], ['Internships', 50, 0, '#24456e'], ['Tech Park', -57, 0, '#155e6b'], ['Project Expo', 44, 60, '#4b3a78'], ['Cafés', -46, 44, '#6b4a2a'], ['Contact', 0, 78, '#7a2848']];
  B.cyl(M.dark, .08, .1, 4.4, 5, 0, 10, 10); B.cyl(M.dark, .14, .14, .1, 5, 4.4, 10, 10); post(5, 10, .3);
  dirs.forEach(([name, tx, tz, c], i) => {
    const a = Math.atan2(tx - 5, tz - 10);
    const arrow = sign(name + '  →', { width: 2.1, ratio: .22, bg: c, fg: '#ffffff', size: .55, radius: .1, double: true });
    arrow.geometry.translate(1.05, 0, 0); place(arrow, 5, 3.9 - i * .5, 10, a - PI / 2);
  });
  [[-12, 8], [12, -8], [-12, -8], [12, 8]].forEach(([x, z]) => lamp(x * 1.12, z * 1.5));
  bench(-7, 12.5, 2.6); bench(7, -12.5, -.5); bench(-13, -3, 1.6); bench(13, 3, -1.6);
  flowerBed(-11, 5, 3, 1.4); flowerBed(11, -5, 3, 1.4);
  zone('welcome', 'Welcome Plaza', 'Where every journey starts', 0, 6, 24, '⌂', [0, 21.5, 0], '#ffd166');

  build();
  /* ======================= B. COLLEGE CAMPUS (0, -70) ======================= */
  path([[0, -16], [0, -40]], 5); path([[0, -40], [0, -79]], 6, M.pavingWarm);
  // compound wall: brick with a concrete coping, piers every few metres
  const wall = (x, z, w, d) => {
    B.box(M.brick, w, 1.75, d, x, 0, z); B.box(M.curb, w + .12, .12, d + .12, x, 1.75, z);
    const along = w > d, len = along ? w : d, n = Math.floor(len / 4.5);
    for (let i = 0; i <= n; i++) { const o = -len / 2 + i * len / n; B.box(M.brick, along ? .45 : d + .2, 2.05, along ? d + .2 : .45, x + (along ? o : 0), 0, z + (along ? 0 : o)); B.box(M.curb, along ? .55 : d + .3, .1, along ? d + .3 : .55, x + (along ? o : 0), 2.05, z + (along ? 0 : o)); }
    solid(x, z, w, d, 1.8, '#cdbfa5', false);
  };
  wall(-25, -40, 41, .5); wall(25, -40, 41, .5); wall(-45.5, -68.5, .5, 57); wall(45.5, -68.5, .5, 57); wall(0, -97, 91.5, .5);
  // main gate: stone piers, a beam carrying the name, and open steel gates
  for (const x of [-4.2, 4.2]) { B.box(M.stone, 1.6, .4, 1.6, x, 0, -40); B.box(M.stone, 1.4, 5.1, 1.4, x, .4, -40); B.box(M.stone, 1.7, .5, 1.7, x, 5.5, -40); solid(x, -40, 1.4, 1.4, 6, '#b9573b'); }
  B.box(M.stone, 10, .9, 1, 0, 5.1, -40);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) B.box(M.dark, .05, 2, .05, s * (4.9 + i * .2), 0, -39.3 - i * .15, 0);
  signAt('THE OXFORD COLLEGE OF ENGINEERING', 0, 6.65, -39.35, S, { width: 9.6, ratio: .09, bg: '#fff5e0', fg: '#7a2f1a', weight: 800, size: .62, radius: .2 });
  signAt('Bengaluru · Est. 1974', 0, 4.55, -39.45, S, { width: 4, ratio: .12, bg: null, fg: '#3b2a1f', weight: 600, size: .55 });
  // main building: three floors of classrooms behind a columned portico, and a clock tower
  const MB = { x: 0, z: -86, w: 44, d: 14, h: 13 };
  A.building({ x: MB.x, z: MB.z, w: MB.w, d: MB.d, floors: 3, fh: 4.1, wall: M.cream, base: M.stone, band: M.stone, cornice: M.stone,
    glass: interior('classroom', { wall: '#e6dccb', floor: '#8b7f70' }), win: { w: 1.6, h: 2.3, gap: 2.8, frame: 'white' }, entrance: { w: 3, h: 3.4, canopy: false }, rooftop: false });
  // portico
  B.box(M.stone, 14, .5, 6, 0, 0, -77.5); B.box(M.stone, 13, .3, 5, 0, .5, -77.5);
  for (let i = 0; i < 4; i++) { const x = -4.5 + i * 3; B.cyl(M.stone, .45, .5, 7.6, x, .8, -75.6, 24); B.box(M.stone, 1.1, .3, 1.1, x, .8, -75.6); B.box(M.stone, 1.1, .3, 1.1, x, 8.1, -75.6); post(x, -75.6, .55); }
  B.box(M.stone, 13, .9, 4.6, 0, 8.4, -77.3);
  B.gable(M.roof, 13.4, 4.8, 2.4, 0, 9.3, -77.3, 0);
  signAt('THE OXFORD COLLEGE OF ENGINEERING', 0, 8.85, -74.98, S, { width: 11, ratio: .07, bg: null, fg: '#5a2a18', weight: 800, size: .7 });
  // clock tower
  B.box(M.cream, 6, 9, 6, 0, MB.h, -88); B.box(M.stone, 6.4, .4, 6.4, 0, MB.h, -88); B.box(M.stone, 6.6, .5, 6.6, 0, MB.h + 9, -88);
  for (const s of [-1, 1]) A.windowAt(s * 3.02, MB.h + 2.4, -88, s * E, 1, 2.2, interior('lobby', { lit: .3 }), { frame: 'white' });
  B.cone(M.roof, 4.75, 4.2, 0, MB.h + 9.5, -88, 4, PI / 4); B.cyl(M.dark, .04, .06, 1.6, 0, MB.h + 13.6, -88, 6);
  const clock = sign('', { width: 3.2, ratio: 1, bg: null });
  { const tx = clock.userData.tex, g = tx.image.getContext('2d'), Z = tx.image.width; g.clearRect(0, 0, Z, Z);
    g.fillStyle = '#f7f1e3'; g.beginPath(); g.arc(Z / 2, Z / 2, Z * .46, 0, PI * 2); g.fill(); g.strokeStyle = '#2a2420'; g.lineWidth = Z * .035; g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; g.lineWidth = Z * (i % 3 ? .015 : .03); g.beginPath(); g.moveTo(Z / 2 + Math.cos(a) * Z * .35, Z / 2 + Math.sin(a) * Z * .35); g.lineTo(Z / 2 + Math.cos(a) * Z * .42, Z / 2 + Math.sin(a) * Z * .42); g.stroke(); }
    tx.needsUpdate = true; clock.material.transparent = true; }
  place(clock, 0, MB.h + 5.5, -84.97, S);
  const hands = new Group(); place(hands, 0, MB.h + 5.5, -84.9, S);
  const hh = new Mesh(new BoxGeometry(.1, .8, .05).translate(0, .4, 0), M.black), mh = new Mesh(new BoxGeometry(.07, 1.2, .05).translate(0, .6, 0), M.black);
  hands.add(hh, mh);
  ctx.anim.push(() => { const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60, h = d.getHours() % 12 + m / 60; mh.rotation.z = -m / 60 * PI * 2; hh.rotation.z = -h / 12 * PI * 2; });
  solid(MB.x, MB.z, MB.w, MB.d, MB.h + 1, '#e4cfa2'); solid(0, -77.5, 14, 4.4, 1, null, false);
  interact('education', 0, -72.5, 3.4, 'Enter the college', 'education'); beacon(0, 2.4, -72.5, '#ffb07a');
  // classroom block
  A.building({ x: -28, z: -60, w: 16, d: 10, floors: 2, fh: 3.7, wall: M.cream, base: M.stone, band: M.stone, cornice: M.stone, roof: 'gable', roofMat: M.roof, roofH: 2.6,
    glass: interior('classroom', { wall: '#e9e1d2' }), win: { w: 1.6, h: 1.9, gap: 3, frame: 'white' }, entrance: { w: 2.2 } });
  signAt('CLASSROOMS', -28, 4.45, -54.85, S, { width: 4.5, ratio: .16, bg: '#7a2f1a', fg: '#fff5e0', size: .55 });
  solid(-28, -60, 16, 10, 11, '#e4cfa2');
  interact('classrooms', -28, -52.5, 3, 'Visit the classrooms', 'learning'); beacon(-28, 2.4, -52.5, '#ffb07a');
  // AI & ML lab: a newer block, concrete and wide glazing
  A.building({ x: 28, z: -60, w: 14, d: 10, floors: 2, fh: 3.2, wall: pbr('concrete', { tint: '#eef0f2' }), base: M.granite, band: M.dark, cornice: M.dark,
    glass: interior('lab', { wall: '#e8edf2', floor: '#9aa3ad', lit: .8 }), win: { w: 2.5, h: 1.9, gap: 3.1 }, entrance: { w: 2.4 } });
  signAt('AI & ML LAB', 28, 7.5, -54.85, S, { width: 4.5, ratio: .16, bg: '#18233d', fg: '#7fe3ff', size: .55, glowy: true });
  solid(28, -60, 14, 10, 8, '#cfdbe8');
  interact('lab', 28, -52.5, 3, 'Look inside the AI & ML lab', 'lab'); beacon(28, 2.4, -52.5, '#7fe3ff');
  // notice board (achievements & scholarship)
  B.box(M.woodDark, .2, 2.4, .2, 6.3, 0, -50); B.box(M.woodDark, .2, 2.4, .2, 10.7, 0, -50); B.box(M.woodDark, 4.9, .14, .5, 8.5, 3.82, -50);
  const nb = sign('NOTICE BOARD', { sub: 'Achievements · Scholarship · Certificates', width: 4.6, ratio: .5, bg: '#f4e4c1', fg: '#7a2f1a', accent: '#1d2340', size: .16, subSize: .07, border: 18, borderColor: '#6b4a30' });
  place(nb, 8.5, 2.6, -49.88, S); solid(8.5, -50, 4.8, .4, 3.8, '#8a5a32');
  interact('notice', 8.5, -47.5, 2.6, 'Read the notice board', 'achievements'); beacon(8.5, 1.6, -47.4, '#ffd166');
  // flagpole + waving flag
  B.cyl(M.steel, .06, .09, 9, -7.5, 0, -50, 12); B.cyl(M.stone, .6, .7, .4, -7.5, 0, -50, 16); post(-7.5, -50, .3);
  const flagGeo = new PlaneGeometry(2.4, 1.5, 16, 8); flagGeo.translate(1.2, 0, 0);
  const flag = new Mesh(flagGeo, new MeshStandardMaterial({ color: '#c4532f', side: DoubleSide, roughness: .9 })); flag.castShadow = true; place(flag, -7.5, 8.1, -50, 0);
  const fbase = flagGeo.attributes.position.array.slice();
  ctx.anim.push((dt, t) => { const p = flagGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = fbase[i * 3]; p.setZ(i, (Math.sin(x * 2.2 - t * 5) * .18 + Math.sin(x * 4.1 - t * 7.3 + fbase[i * 3 + 1]) * .05) * x / 2.4); } p.needsUpdate = true; flagGeo.computeVertexNormals(); });
  // gardens, lamps and trees along the walkway
  for (let z = -46; z > -74; z -= 7) { tree(-6, z, .9, 'round'); tree(6, z, .9, 'round'); lamp(-3.8, z - 3.5); lamp(3.8, z - 3.5); }
  flowerBed(-15, -48, 8, 2); flowerBed(15, -70, 8, 2); flowerBed(-15, -70, 8, 2);
  bench(-12, -66, 0); bench(12, -66, 0); bench(-18, -76, 0);
  for (const [x, z] of [[-38, -46], [-40, -78], [38, -46], [40, -78], [-38, -92], [38, -92], [-20, -46], [20, -46]]) tree(x, z, 1.2);
  // hedges along the compound wall
  for (let x = -42; x <= 42; x += 2.2) if (Math.abs(x) > 8) env.addTree(x, -41.6, .7, 'bush');
  // parking: asphalt bays with painted lines and a few parked cars
  { const px = -32, pz = -79;
    B.add(new PlaneGeometry(13, 9), M.asphalt, px, .028, pz, -PI / 2); ctx.map.rects.push({ x: px, z: pz, w: 13, d: 9, c: '#9aa0a8' });
    for (let i = 0; i <= 4; i++) B.box(M.paint, .1, .012, 4.8, px - 6 + i * 3, .03, pz - 1.8);
    B.box(M.paint, 12, .012, .1, px, .03, pz + .6);
    B.box(M.curb, 13, .15, .25, px, 0, pz - 4.4);
    [-4.5, -1.5, 4.5].forEach((dx, i) => A.car(px + dx, pz - 1.8, PI / 2 + (i === 1 ? PI : 0)));
    ctx.paths.push({ ax: px - 6.5, az: pz, bx: px + 6.5, bz: pz, w: 9 }); }
  // basketball court for life on campus
  { const cx = 31, cz = -82;
    B.add(new PlaneGeometry(15, 10), pbr('asphalt', { tint: '#7f9a86', scale: 4 }), cx, .03, cz, -PI / 2);
    B.add(new PlaneGeometry(14, 9), pbr('asphalt', { tint: '#b0705a', scale: 4 }), cx, .033, cz, -PI / 2);
    B.box(M.paint, 14, .01, .08, cx, .035, cz - 4.5); B.box(M.paint, 14, .01, .08, cx, .035, cz + 4.5); B.box(M.paint, .08, .01, 9, cx - 7, .035, cz); B.box(M.paint, .08, .01, 9, cx + 7, .035, cz); B.box(M.paint, .08, .01, 9, cx, .035, cz);
    B.add(new RingGeometry(1.75, 1.83, 48), M.paint, cx, .036, cz, -PI / 2);
    for (const s of [-1, 1]) { const x = cx + s * 7.6; B.cyl(M.dark, .08, .08, 3.4, x, 0, cz, 10); B.box(M.dark, .9, .08, .08, x - s * .45, 3.05, cz); B.box(M.white, .06, 1.05, 1.8, x - s * .92, 2.7, cz);
      B.add(new TorusGeometry(.23, .02, 6, 20), lam('#d0532a', { rough: .5, metal: .4 }), x - s * 1.2, 3.05, cz, PI / 2); post(x, cz, .2); } }
  zone('college', 'College Campus', 'The Oxford College of Engineering', 0, -66, 30, '🎓', [0, -44, 0], '#d9774f');

  build();
  /* ======================= D. INTERNSHIP AVENUE (x = 50) ======================= */
  path([[16, 0], [50, 0]], 7, M.asphalt, .022, '#8b919c'); path([[50, -36], [50, 36]], 7, M.asphalt, .022, '#8b919c');
  // markings: dashed centre lines, solid edge lines and a zebra crossing
  for (let x = 19; x < 46; x += 4) if (Math.abs(x - 40) > 2.5) B.box(M.paint, 1.8, .01, .14, x, .024, 0);
  for (let z = -33; z < 34; z += 4) if (Math.abs(z) > 5) B.box(M.paint, .14, .01, 1.8, 50, .024, z);
  for (const s of [-1, 1]) { B.box(M.paint, 29.5, .01, .1, 31.25, .024, s * 3.15); B.box(M.paint, .1, .01, 32.5, 50 + s * 3.15, .024, -19.75); B.box(M.paint, .1, .01, 32.5, 50 + s * 3.15, .024, 19.75); }
  for (let i = 0; i < 7; i++) B.box(M.paint, 2.6, .01, .5, 40, .025, (i - 3) * .9);
  // kerbs along the carriageway
  B.box(M.curb, 29.9, .13, .22, 31.05, 0, 3.6); B.box(M.curb, 29.9, .13, .22, 31.05, 0, -3.6);
  B.box(M.curb, .22, .13, 72, 53.6, 0, 0); B.box(M.curb, .22, .13, 26.8, 46.4, 0, -17); B.box(M.curb, .22, .13, 20.8, 46.4, 0, 14);
  path([[55, -36], [55, 36]], 2.4, M.paving, .03); path([[45, -30.3], [45, -4.5]], 2.4, M.paving, .03); path([[45, 4.5], [45, 24.3]], 2.4, M.paving, .03);
  path([[58.2, -36], [58.2, 36]], 3.8, M.pavingWarm, .028, '#e6dccb');
  for (let z = -32; z <= 32; z += 10) { A.streetlight(56.6, z, -PI / 2); if (Math.abs(z) > 6) tree(43, z + 5, .8, 'round'); }
  for (const z of [-12, 12]) { A.bin(54.6, z + 2); A.bollard(56.4, z - 3.5); }
  const offices = [
    { id: 'electrobtech', name: 'ELECTROBTECH', sub: 'Electrobtech Innovations Pvt. Ltd.', z: -24, color: '#3f7fd9' },
    { id: 'mindmatrix', name: 'MINDMATRIX', sub: 'MindMatrix.io', z: 0, color: '#8b5cf6' },
    { id: 'pocketplans', name: 'POCKETPLANS', sub: 'PocketPlans Entertainment', z: 24, color: '#16a37f' },
  ];
  // Electrobtech: a glass office tower with an open, double-height lobby
  { const o = offices[0], x = 67, z = o.z, w = 14, d = 15, fh = 3.6;
    A.curtainTower({ x, z, w, d, floors: 5, fh, glass: interior('office', { wall: '#dfe3e6', floor: '#77808a', refl: 1.15 }), lobby: true, bay: 1.75 });
    // lobby: stone floor, ceiling lights, a reception desk, seating and plants, behind clear glass
    B.box(M.marble, w - .3, .06, d - .3, x, 0, z); B.box(M.white, w - .3, .1, d - .3, x, fh - .25, z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) B.box(coolLight, 1.6, .03, .5, x + i * 4, fh - .28, z + j * 4.5);
    B.box(M.woodDark, 1.1, 1.1, 4, x + 3.5, 0, z); B.box(M.marble, 1.25, .06, 4.15, x + 3.5, 1.1, z); B.box(M.plaster, .2, 3, 6, x + 6.6, 0, z);
    signAt(o.name, x + 6.45, 2.2, z, W, { width: 3.6, ratio: .14, bg: null, fg: '#1b3a66', size: .62 });
    for (const [lx, lz] of [[-5.6, -6.3], [-5.6, 6.3], [5.6, -6.3], [5.6, 6.3]]) { B.cyl(M.concrete, .4, .32, .6, x + lx, 0, z + lz, 16); env.addTree(x + lx, z + lz, .55, 'bush'); }
    ctx.props.push({ name: 'armchair', x: x - 3, z: z - 4, ry: PI / 2 }, { name: 'armchair', x: x - 3, z: z - 2.2, ry: PI / 2 }, { name: 'cafe_table', x: x - 1.8, z: z - 3.1, ry: 0 },
      { name: 'office_desk', x: x + 1, z: z + 4.5, ry: -PI / 2 }, { name: 'office_desk', x: x + 1, z: z + 2, ry: -PI / 2 });
    ctx.lights.push([x, 3, z]);
    for (const [fx, fz, len, ry] of [[x - w / 2, z, d, -PI / 2], [x + w / 2, z, d, PI / 2], [x, z - d / 2, w, PI], [x, z + d / 2, w, 0]]) {
      const nx = Math.sin(ry), nz = Math.cos(ry);
      G.box(clearGlass, Math.abs(nx) > .5 ? .04 : len - .2, fh - .2, Math.abs(nx) > .5 ? len - .2 : .04, fx + nx * .02, .05, fz + nz * .02);
    }
    B.box(M.dark, 3, .25, 5, x - 8.2, 3.2, z); B.box(M.dark, .12, 3.2, .12, x - 9.5, 0, z - 2.3); B.box(M.dark, .12, 3.2, .12, x - 9.5, 0, z + 2.3);
    signAt(o.name, x - 7.6, 19.6, z, W, { width: 11, ratio: .14, bg: '#14213d', fg: '#8fd3ff', size: .62, glowy: true });
    signAt(o.sub, x - 7.62, 4.1, z, W, { width: 6, ratio: .12, bg: '#ffffff', fg: '#14213d', size: .5 });
    solid(x, z, 14, 15, 19, '#9fb9d8'); }
  // MindMatrix: a modern studio block with two round glass stair towers
  { const o = offices[1], x = 67, z = o.z;
    A.building({ x, z, w: 14, d: 13, ry: -PI / 2, floors: 3, fh: 3.5, wall: pbr('plaster', { tint: '#ecebf2' }), base: M.granite, band: pbr('concrete', { tint: '#d9d6e2' }), cornice: M.dark,
      glass: interior('office', { wall: '#e6e2ef', floor: '#857f92' }), win: { w: 2.6, h: 1.9, gap: 3.2 }, entrance: { w: 2.6 } });
    const towerGlass = lam('#27323d', { rough: .06, metal: .9 });
    for (const dz of [-7, 7]) {
      B.cyl(towerGlass, 2.2, 2.2, 12.5, x - 5.5, 0, z + dz, 32);
      for (let y = 0; y <= 12.5; y += 3.5) B.cyl(M.concrete, 2.26, 2.26, .2, x - 5.5, y, z + dz, 32);
      for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; B.box(M.dark, .06, 12.5, .06, x - 5.5 + Math.cos(a) * 2.21, 0, z + dz + Math.sin(a) * 2.21); }
      B.cyl(M.dark, 2.35, 2.35, .4, x - 5.5, 12.5, z + dz, 32);
      post(x - 5.5, z + dz, 2.3);
    }
    signAt(o.name, x - 6.75, 11.55, z, W, { width: 7, ratio: .16, bg: '#3b2a6b', fg: '#efe7ff', size: .6, glowy: true });
    solid(x, z, 13, 14, 12, '#c3b2ef'); }
  // PocketPlans: a two-storey startup house with a pitched roof, a shopfront and planters
  { const o = offices[2], x = 67, z = o.z;
    A.building({ x, z, w: 14, d: 13, ry: -PI / 2, floors: 2, fh: 3.5, wall: pbr('plaster', { tint: '#f7ecdc' }), base: M.brick, band: M.woodDark, cornice: M.woodDark,
      roof: 'gable', roofMat: M.slate, roofH: 3.6, glass: interior('office', { wall: '#efe6d8', floor: '#a07a55' }), win: { w: 2.2, h: 2, gap: 2.9 }, entrance: { w: 3, canopy: false } });
    B.box(lam('#1f7a5c', { rough: .5, metal: .4 }), 2.2, .16, 3.2, x - 7.6, 3.4, z);
    for (const dz of [-5, 5]) { B.box(M.concrete, 1.1, .7, 1.1, x - 7.4, 0, z + dz); env.addTree(x - 7.4, z + dz, .6, 'bush'); post(x - 7.4, z + dz, .6); }
    signAt(o.name, x - 6.62, 4.15, z, W, { width: 6.5, ratio: .17, bg: '#16a37f', fg: '#ffffff', size: .6 });
    solid(x, z, 13, 14, 11, '#f2c49c'); }
  const shortName = { electrobtech: 'Electrobtech', mindmatrix: 'MindMatrix', pocketplans: 'PocketPlans' };
  offices.forEach(o => { interact(o.id, 57.6, o.z, 3, `Go inside ${shortName[o.id]}`, 'enterOffice', { key: o.id }); beacon(57.6, 2.4, o.z, o.color); });
  // walk-in office rooms: each sits beneath its own building (so the map position stays right)
  // and is sealed, so nothing of the town shows through. main.js moves you in and out with a fade.
  const ROOM_Y = -30, roomLook = {
    electrobtech: { wall: '#e3e8ee', accent: '#1b3a66', floor: M.marble },
    mindmatrix: { wall: '#ebe7f3', accent: '#3b2a6b', floor: M.floor },
    pocketplans: { wall: '#f5ecdf', accent: '#16a37f', floor: M.wood },
  };
  const winGlow = glow('#cfe4f6', .9, .18);
  ctx.rooms = {};
  offices.forEach(o => {
    const x = 67, z = o.z, Y = ROOM_Y, w = 12, d = 11, h = 4, L = roomLook[o.id], gap = 1.7;
    const it = content && content.internships && content.internships[o.id];
    const wall = lam(L.wall, { rough: .85 }), accent = lam(L.accent, { rough: .6 });
    B.box(L.floor, w + .6, .2, d + .6, x, Y - .2, z);
    B.box(M.white, w + .6, .25, d + .6, x, Y + h, z);
    B.box(accent, .25, h, d + .6, x + w / 2 + .12, Y, z);                       // east: the company wall
    B.box(wall, w + .6, h, .25, x, Y, z - d / 2 - .12);
    B.box(wall, w + .6, h, .25, x, Y, z + d / 2 + .12);
    const seg = (d - gap) / 2;                                                    // west: the way out
    B.box(wall, .25, h, seg, x - w / 2 - .12, Y, z - gap / 2 - seg / 2); B.box(wall, .25, h, seg, x - w / 2 - .12, Y, z + gap / 2 + seg / 2);
    B.box(wall, .25, h - 2.5, gap, x - w / 2 - .12, Y + 2.5, z);
    B.box(M.woodDark, .1, 2.5, gap - .1, x - w / 2 - .05, Y, z); B.box(M.steel, .06, .05, .5, x - w / 2 + .03, Y + 1.1, z + .45);
    B.box(glow('#4ade80', .9, 1.4), .04, .22, .6, x - w / 2 + .02, Y + 2.75, z);   // a green EXIT light
    B.box(M.woodDark, w, .12, .06, x, Y, z - d / 2 + .03); B.box(M.woodDark, w, .12, .06, x, Y, z + d / 2 - .03);  // skirting
    // daylight "windows" along the south wall
    for (const dx of [-3.6, 0, 3.6]) { B.box(winGlow, 2.6, 1.7, .04, x + dx, Y + 1.05, z + d / 2 - .02); B.box(M.dark, 2.75, .08, .07, x + dx, Y + 1, z + d / 2 - .03); B.box(M.dark, .06, 1.7, .07, x + dx, Y + 1.05, z + d / 2 - .03); }
    for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) B.box(coolLight, 1.8, .03, .5, x + i * 3, Y + h - .03, z + j * 2.6);
    // the company name on its wall, and a screen with my role and dates
    signAt(o.sub, x + w / 2 - .02, Y + 2.35, z, W, { width: 6, ratio: .13, bg: null, fg: '#ffffff', size: .6 });
    if (it && !it.pending) signAt(it.role, x - 1, Y + 1.5, z - d / 2 + .04, S, { sub: it.dates.replace(/\s*[—–-]\s*/, ' – '), width: 3.6, ratio: .36, bg: '#1d2340', fg: '#ffffff', accent: o.color, size: .26, subSize: .17 });
    // furniture: desks along the north wall, a lounge corner by the windows
    const circles = [];
    for (const dx of [2.4, 4.6]) { ctx.props.push({ name: 'office_desk', x: x + dx, y: Y, z: z - 3.6, ry: 0 }); circles.push({ x: x + dx, z: z - 3.6, r: .95 }); }
    ctx.props.push({ name: 'armchair', x: x + 3.6, y: Y, z: z + 3.9, ry: PI }, { name: 'armchair', x: x + 1.8, y: Y, z: z + 3.9, ry: PI },
      { name: 'cafe_table', x: x + 2.7, y: Y, z: z + 2.6, ry: 0 }, { name: 'plant_a', x: x + w / 2 - .7, y: Y, z: z - d / 2 + .7, ry: 0 });
    circles.push({ x: x + 3.6, z: z + 3.9, r: .6 }, { x: x + 1.8, z: z + 3.9, r: .6 }, { x: x + 2.7, z: z + 2.6, r: .5 });
    B.box(accent, 3.2, .015, 2.2, x - 1.4, Y, z + 1.2);                       // a rug
    ctx.lights.push([x - 2.5, Y + h - .1, z], [x + 3, Y + h - .1, z]);
    // keep the camera inside the walls
    ctx.blockers.push(new Box3(new Vector3(x + w / 2, Y, z - d), new Vector3(x + w / 2 + 1, Y + h + 1, z + d)), new Box3(new Vector3(x - w / 2 - 1, Y, z - d), new Vector3(x - w / 2, Y + h + 1, z + d)),
      new Box3(new Vector3(x - w, Y, z - d / 2 - 1), new Vector3(x + w, Y + h + 1, z - d / 2)), new Box3(new Vector3(x - w, Y, z + d / 2), new Vector3(x + w, Y + h + 1, z + d / 2 + 1)),
      new Box3(new Vector3(x - w, Y + h, z - d), new Vector3(x + w, Y + h + 1, z + d)));
    interact(o.id + '-exit', x - w / 2 + .9, z, 1.4, 'Head back outside', 'exitOffice', { key: o.id, room: o.id, y: Y, noSpot: true });
    ctx.rooms[o.id] = { id: o.id, x, z, y: Y, w, d, circles, spawn: { x: x - w / 2 + 3.2, z, yaw: PI / 2 }, out: { x: 55.4, z, yaw: -PI / 2 } };
  });
  // houses across the street so the avenue feels lived in
  for (const [z, c, r] of [[-20, '#f6ddcc', M.roof], [20, '#dfe7ee', M.slate]]) {
    A.building({ x: 36, z, w: 7, d: 8, ry: PI / 2, floors: 2, fh: 2.6, wall: pbr('plaster', { tint: c }), base: M.stone, band: false, cornice: M.stone, roof: 'gable', roofMat: r, roofH: 2.4,
      glass: interior('home', { wall: '#efe4d2', floor: '#8a6a4a', lit: .45 }), win: { w: 1.1, h: 1.4, gap: 2.9, frame: 'white' }, entrance: { w: 1.2, h: 2.2 } });
    solid(36, z, 8, 7, 8, '#e0c7b5');
  }
  zone('internships', 'Internship Avenue', 'Where I learned on the job', 50, 0, 22, '💼', [44.9, -9, 0], '#3f7fd9');
  offices.forEach(o => zone(o.id, o.sub, ({ electrobtech: 'Web Development & QA internship', pocketplans: 'Developer internship · where I work now', mindmatrix: 'Android app development internship' })[o.id] || 'Internship', 58, o.z, 7, '🏢', [56, o.z, 0], o.color));

  build();
  /* ======================= E. TECHNOLOGY PARK (-57, 0) ======================= */
  path([[-16, 0], [-40, 0]], 5, M.granite, .025, '#c9d3df');
  for (let x = -18; x > -40; x -= 3) { B.box(ledStrip, .12, .02, 1.2, x, .03, 2.55); B.box(ledStrip, .12, .02, 1.2, x, .03, -2.55); }
  const TP = { x: -57, z: 0 };
  disc(TP.x, TP.z, 17, M.granite, .03, '#3c4558'); kerbRing(TP.x, TP.z, 17, -.04);
  for (const r of [5, 9.5, 14]) B.add(new RingGeometry(r, r + .1, 96), ledStrip, TP.x, .04, TP.z, -PI / 2);
  // central hologram: polished pedestal, a spinning wireframe and floating skill tokens
  B.cyl(M.concrete, 2.2, 2.5, 1, TP.x, 0, TP.z, 48); B.cyl(M.dark, 1.85, 1.85, .06, TP.x, 1, TP.z, 48); B.cyl(ledStrip, 1.7, 1.7, .02, TP.x, 1.06, TP.z, 48); post(TP.x, TP.z, 2.7);
  const holo = new Mesh(new IcosahedronGeometry(1.6, 1), new MeshBasicMaterial({ color: '#59f0ff', wireframe: true, transparent: true, opacity: .5 }));
  place(holo, TP.x, 4, TP.z); const holo2 = new Mesh(new TorusGeometry(2.6, .02, 6, 96), new MeshBasicMaterial({ color: '#b28bff', transparent: true, opacity: .7 })); place(holo2, TP.x, 4, TP.z);
  const cone = new Mesh(new CylinderGeometry(.6, 1.7, 3, 32, 1, true), new MeshBasicMaterial({ color: '#2fe0ff', transparent: true, opacity: .07, side: DoubleSide, depthWrite: false, blending: AdditiveBlending }));
  place(cone, TP.x, 2.5, TP.z);
  const allSkills = content ? [...content.skills.flatMap(g => g.items), ...content.cv_extra.aiSkills] : [];
  const tokens = allSkills.map((s, i) => {
    const tex = canvasTex(512, 112, g => { g.fillStyle = 'rgba(12,20,40,.82)'; g.beginPath(); g.roundRect(4, 4, 504, 104, 52); g.fill(); g.strokeStyle = ['#2fe0ff', '#b28bff', '#ffd166'][i % 3]; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#ffffff'; g.font = `600 44px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; let fs = 44; while (g.measureText(s).width > 460) { fs -= 2; g.font = `600 ${fs}px ${MONO}`; } g.fillText(s, 256, 58); });
    const sp = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); sp.scale.set(2.6, .57, 1); add(sp);
    return { sp, a: i / allSkills.length * PI * 2, h: 3 + (i % 4) * 1.1, r: 4.2 + (i % 3) * .9 };
  });
  ctx.anim.push((dt, t) => {
    holo.rotation.y = t * .5; holo.rotation.x = t * .3; holo2.rotation.x = 1.2 + Math.sin(t) * .2; holo2.rotation.y = t * .8;
    tokens.forEach(k => { const a = k.a + t * .18; k.sp.position.set(TP.x + Math.cos(a) * k.r, k.h + Math.sin(t * 1.4 + k.a * 3) * .25, TP.z + Math.sin(a) * k.r); });
  });
  // LED display panels, one per skill group (+ AI & ML from the CV), on steel frames
  const groups = content ? [...content.skills, { group: 'AI & ML', items: content.cv_extra.aiSkills }] : [];
  const gCols = ['#2fe0ff', '#b28bff', '#ffd166', '#5cf2a6'];
  groups.forEach((gr, i) => {
    const a = PI / 2 + (i - (groups.length - 1) / 2) * .8 + PI, x = TP.x + Math.sin(a) * 11.5, z = TP.z + Math.cos(a) * 11.5, ry = a + PI;
    const tex = canvasTex(1024, 640, g => {
      g.fillStyle = '#0a1224'; g.fillRect(0, 0, 1024, 640); g.strokeStyle = gCols[i % 4]; g.lineWidth = 8; g.strokeRect(4, 4, 1016, 632);
      g.fillStyle = gCols[i % 4]; g.font = `700 30px ${MONO}`; g.fillText('SKILLS / ' + String(i + 1).padStart(2, '0'), 56, 80);
      g.fillStyle = '#ffffff'; g.font = `700 76px ${FONT}`; g.fillText(gr.group, 56, 170);
      let cx = 56, cy = 250; g.font = `500 34px ${MONO}`;
      gr.items.forEach(it => { const w = g.measureText(it).width + 48; if (cx + w > 970) { cx = 56; cy += 78; } g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.beginPath(); g.roundRect(cx, cy, w, 58, 29); g.stroke(); g.fillStyle = '#e8eefc'; g.fillText(it, cx + 24, cy + 40); cx += w + 16; });
      g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `500 28px ${FONT}`; g.fillText('Press E for details', 56, 600);
    });
    const scr = new Mesh(new PlaneGeometry(5.2, 3.25), new MeshBasicMaterial({ map: tex, side: DoubleSide, toneMapped: false, color: '#e6e6e6' }));
    place(scr, x, 3.1, z, ry);
    B.box(M.dark, 5.45, 3.5, .14, x - Math.sin(ry) * .09, 1.35, z - Math.cos(ry) * .09, ry);
    for (const k of [-1.8, 1.8]) B.box(M.dark, .14, 1.4, .14, x + Math.cos(ry) * k - Math.sin(ry) * .09, 0, z - Math.sin(ry) * k - Math.cos(ry) * .09, ry);
    B.box(ledStrip, 5.4, .04, .04, x, 1.3, z, ry); post(x, z, .5);
    interact('skills-' + i, x + Math.sin(ry) * 2.2, z + Math.cos(ry) * 2.2, 2.6, 'Explore ' + gr.group + ' skills', 'skills', { group: i });
  });
  // the playground arcade: links to the live demos on the classic page
  { const x = TP.x + 3, z = TP.z + 14.5;
    B.box(M.black, 1.6, 2.4, 1.2, x, 0, z); B.box(lam('#c23a6a', { rough: .4, metal: .3 }), 1.64, .12, 1.24, x, 2.4, z); B.box(glow('#59f0ff', .6, 1.6), 1.2, .9, .05, x, 1.25, z - .63);
    B.box(M.dark, 1.3, .1, .4, x, 1.05, z - .75); solid(x, z, 1.6, 1.2, 2.5, '#ff5d8f');
    signAt('PLAYGROUND', x, 2.75, z - .62, N, { width: 1.8, ratio: .25, bg: '#1d2340', fg: '#ffd166', size: .5, glowy: true });
    interact('arcade', x, z - 2, 2.2, 'Play the playground demos', 'playground'); beacon(x, 3.4, z, '#ff5d8f'); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2 + .2, x = TP.x + Math.cos(a) * 16, z = TP.z + Math.sin(a) * 16; if (Math.abs(Math.sin(a)) < .25 && Math.cos(a) > 0) continue;
    B.cyl(M.dark, .07, .09, 4.2, x, 0, z, 10); B.box(M.dark, .16, .9, .16, x, 4.2, z); B.box(coolLight, .04, .7, .04, x + .09, 4.3, z); post(x, z, .2); ctx.lights.push([x, 4.4, z]); }
  zone('techpark', 'Technology Park', 'Skills, tools and the playground', TP.x, TP.z, 18, '⚙', [-42, 0, 0], '#18b6c9');

  build();
  /* ======================= F. PROJECT EXPO (44, 60) ======================= */
  path([[11, 11], [26, 30], [40, 48]], 4.5);
  const EX = { x: 44, z: 61, w: 30, d: 20 };
  // a glass pavilion: polished concrete floor, slim steel columns, a deep roof with a timber soffit
  B.box(pbr('concrete', { tint: '#e7e4df', rough: .55, scale: 4 }), EX.w, .2, EX.d, EX.x, 0, EX.z);
  ctx.map.rects.push({ x: EX.x, z: EX.z, w: EX.w, d: EX.d, c: '#d9ccf2' });
  B.box(M.white, EX.w + 1, .55, EX.d + 1, EX.x, 6.15, EX.z); B.box(M.wood, EX.w + .9, .15, EX.d + .9, EX.x, 6, EX.z); B.box(M.dark, EX.w + 1.1, .2, EX.d + 1.1, EX.x, 6.7, EX.z);
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) B.box(coolLight, 2.4, .02, .3, EX.x + i * 5.6, 5.98, EX.z + j * 6);
  for (const dx of [-14.5, -4.8, 4.8, 14.5]) for (const dz of [-9.5, 9.5]) { B.box(M.dark, .3, 6, .3, EX.x + dx, 0, EX.z + dz); post(EX.x + dx, EX.z + dz, .35); }
  G.box(clearGlass, EX.w, 5.9, .06, EX.x, .1, EX.z + EX.d / 2);
  for (let i = 0; i <= 10; i++) B.box(M.dark, .06, 5.9, .1, EX.x - EX.w / 2 + i * EX.w / 10, .1, EX.z + EX.d / 2);
  for (const sx of [-1, 1]) {
    G.box(clearGlass, .06, 5.9, EX.d, EX.x + sx * EX.w / 2, .1, EX.z);
    for (let i = 0; i <= 6; i++) B.box(M.dark, .1, 5.9, .06, EX.x + sx * EX.w / 2, .1, EX.z - EX.d / 2 + i * EX.d / 6);
    ctx.colliders.boxes.push({ x: EX.x + sx * EX.w / 2, z: EX.z, w: .3, d: EX.d }); ctx.blockers.push(new Box3(new Vector3(EX.x + sx * EX.w / 2 - .15, 0, EX.z - EX.d / 2), new Vector3(EX.x + sx * EX.w / 2 + .15, 6, EX.z + EX.d / 2)));
  }
  ctx.colliders.boxes.push({ x: EX.x, z: EX.z + EX.d / 2, w: EX.w, d: .3 });
  signAt('PROJECT EXPO', EX.x, 7.6, EX.z - EX.d / 2 - .6, N, { width: 9, ratio: .16, bg: '#2a2140', fg: '#ffffff', size: .62, sub: '' });
  signAt('PROJECT EXPO', EX.x, 7.6, EX.z - EX.d / 2 - .6, S, { width: 9, ratio: .16, bg: '#2a2140', fg: '#ffffff', size: .62 });
  B.box(M.dark, 9.2, 1.6, .08, EX.x, 6.8, EX.z - EX.d / 2 - .6);
  const projects = content ? content.projects : [];
  const catCol = { testing: '#22c55e', web: '#3b82f6', mobile: '#f59e0b', ai: '#a855f7' };
  projects.forEach((p, i) => {
    const row = i < 5 ? 0 : 1, n = row ? projects.length - 5 : Math.min(5, projects.length), k = row ? i - 5 : i;
    const x = EX.x + (k - (n - 1) / 2) * 5.4, z = EX.z + (row ? 4.5 : -2.5), ry = N;
    const col = catCol[p.cats[0]] || '#8b5cf6';
    B.box(M.white, 1.1, 1.1, .8, x, .2, z); B.box(glow(col, .4, 1.4), 1.12, .03, .82, x, 1.3, z); post(x, z, .75);
    const tex = canvasTex(800, 520, g => {
      g.fillStyle = '#0d1426'; g.fillRect(0, 0, 800, 520); g.fillStyle = col; g.fillRect(0, 0, 800, 16);
      g.fillStyle = col; g.font = `700 26px ${MONO}`; g.fillText(p.kind.toUpperCase(), 44, 76);
      g.fillStyle = '#ffffff'; g.font = `700 58px ${FONT}`; wrap(g, p.title, 712).slice(0, 2).forEach((l, j) => g.fillText(l, 44, 156 + j * 66));
      g.fillStyle = '#aab6d3'; g.font = `400 28px ${FONT}`; wrap(g, p.desc, 712).slice(0, 3).forEach((l, j) => g.fillText(l, 44, 300 + j * 38));
      let cx = 44; g.font = `500 24px ${MONO}`; p.stack.slice(0, 4).forEach(s => { const w = g.measureText(s).width + 32; g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 2; g.beginPath(); g.roundRect(cx, 432, w, 44, 22); g.stroke(); g.fillStyle = '#e8eefc'; g.fillText(s, cx + 16, 462); cx += w + 10; });
    });
    const scr = new Mesh(new PlaneGeometry(2.5, 1.625), new MeshBasicMaterial({ map: tex, toneMapped: false, color: '#e6e6e6' }));
    scr.position.set(x, 2.35, z - .1); scr.rotation.set(-.12, ry, 0); add(scr);
    const bez = new Mesh(new BoxGeometry(2.62, 1.74, .05), M.black); bez.position.set(x, 2.35, z - .06); bez.rotation.set(-.12, ry, 0); bez.castShadow = true; add(bez);
    B.box(M.dark, .1, 1, .1, x, 1.3, z);
    interact('project-' + i, x, z - 1.9, 1.7, 'View ' + p.title, 'project', { index: i });
  });
  { const x = EX.x + 11.5, z = EX.z - 8.4; B.box(lam('#24292f', { rough: .4, metal: .5 }), 1.4, 2, 1, x, 0, z); signAt('All repos', x, 1.5, z - .52, N, { width: 1.3, ratio: .3, bg: '#ffffff', fg: '#24292f', size: .45 }); post(x, z, .9);
    interact('repos', x, z - 1.8, 1.8, 'See all my GitHub repositories', 'repos'); beacon(x, 2.6, z, '#ffffff'); }
  // a trophy for the Docathon finalist
  { const x = EX.x - 11.5, z = EX.z - 8.4, gold = new MeshStandardMaterial({ color: '#e9b44c', metalness: 1, roughness: .22 });
    B.box(M.white, 1.2, 1, 1.2, x, 0, z); B.box(M.black, 1.25, .08, 1.25, x, 1, z); post(x, z, .9);
    const cup = new Group(); cup.add(new Mesh(new CylinderGeometry(.45, .15, .8, 32).translate(0, .4, 0), gold), new Mesh(new CylinderGeometry(.1, .1, .3, 16).translate(0, -.15, 0), gold), new Mesh(new TorusGeometry(.25, .05, 12, 32), gold));
    cup.children[2].position.set(.45, .45, 0); cup.traverse(o => { o.castShadow = true; }); place(cup, x, 1.38, z); ctx.anim.push((dt, t) => { cup.rotation.y = t * .6; });
    interact('trophy', x, z - 1.8, 1.8, 'Look at the trophy', 'achievements'); }
  zone('expo', 'Project Exhibition', 'Things I have built & tested', EX.x, EX.z - 2, 17, '★', [40, 46, 0], '#8b5cf6');

  build();
  /* ======================= C. CAFÉS (-46, 44) ======================= */
  path([[-11, 11], [-30, 34]], 4.5);
  const CP = { x: -46, z: 44 };
  B.add(new PlaneGeometry(30, 24), M.cobble, CP.x, .03, CP.z, -PI / 2); ctx.map.rects.push({ x: CP.x, z: CP.z, w: 30, d: 24, c: '#ead2ad' });
  B.box(M.curb, 30.2, .1, .2, CP.x, 0, CP.z - 12); B.box(M.curb, 30.2, .1, .2, CP.x, 0, CP.z + 12); B.box(M.curb, .2, .1, 24, CP.x - 15, 0, CP.z); B.box(M.curb, .2, .1, 24, CP.x + 15, 0, CP.z);
  const cafeLights = [];
  function cafe(x, z, ry, wall, trim, name, sub) {
    const g = new Batch(), gg = new Batch(), fw = 12, fd = 8, H = 4.6, c = Math.cos(ry), s = Math.sin(ry);
    const wallM = pbr('plaster', { tint: wall }), trimM = lam(trim, { rough: .55, metal: .2 });
    // shell built around the origin facing +z, then placed: brick back and sides, rendered front
    g.box(M.brick, fw, H, .3, 0, 0, -fd / 2 + .15); g.box(M.brick, .3, H, fd, -fw / 2 + .15, 0, 0); g.box(M.brick, .3, H, fd, fw / 2 - .15, 0, 0);
    g.box(wallM, 8.9, .7, .3, -1.55, 0, fd / 2 - .15);                 // stall riser under the windows
    g.box(wallM, 1.3, .7, .3, 3.6, 2.55, fd / 2 - .15);                // over the door
    g.box(wallM, fw, 1.35, .3, 0, H - 1.35, fd / 2 - .15);             // fascia above the shopfront
    g.box(wallM, .8, H, .32, -fw / 2 + .4, 0, fd / 2 - .15); g.box(wallM, .8, H, .32, fw / 2 - .4, 0, fd / 2 - .15); g.box(wallM, .9, H, .32, 2.45, 0, fd / 2 - .15); g.box(wallM, .95, H, .32, 4.72, 0, fd / 2 - .15);
    g.box(M.stone, fw + .4, .3, fd + .4, 0, H, 0); g.box(M.slate, fw - .4, .05, fd - .4, 0, H + .3, 0);
    g.box(M.stone, fw + .1, .12, .45, 0, .7, fd / 2 - .05);
    // shopfront: big windows with dark frames and a glazed door
    gg.box(clearGlass, 7.7, 2.55, .04, -1.85, .7, fd / 2 - .2); gg.box(clearGlass, 1.3, 2.5, .04, 3.6, .05, fd / 2 - .2);
    for (const fx of [-5.7, -3.1, -.5, 2.1]) g.box(M.black, .07, 2.55, .1, fx, .7, fd / 2 - .2);
    g.box(M.black, 7.7, .07, .1, -1.85, 3.22, fd / 2 - .2); g.box(M.black, 7.7, .07, .1, -1.85, .72, fd / 2 - .2);
    g.box(M.black, 1.45, .08, .12, 3.6, 2.55, fd / 2 - .2); for (const k of [-.68, .68]) g.box(M.black, .08, 2.55, .12, 3.6 + k, 0, fd / 2 - .2);
    g.box(M.metal, .04, .9, .04, 3.15, .8, fd / 2 - .12);
    // interior: wooden floor, a warm ceiling with pendant lamps, a counter with an espresso machine, shelves and plants
    g.box(M.floor, fw - .6, .05, fd - .6, 0, .02, 0); g.box(lam('#3a2a20', { rough: .9 }), fw - .6, .06, fd - .6, 0, H - .1, 0);
    g.box(M.woodDark, 6, 1.05, .8, -1, 0, -fd / 2 + 1.4); g.box(M.marble, 6.15, .05, .9, -1, 1.05, -fd / 2 + 1.4);
    g.box(M.steel, .7, .45, .5, -2.6, 1.1, -fd / 2 + 1.35); g.box(M.black, .6, .06, .4, -2.6, 1.55, -fd / 2 + 1.35); g.cyl(M.steel, .05, .05, .12, -2.75, .98, -fd / 2 + 1.6, 8); g.cyl(M.steel, .05, .05, .12, -2.45, .98, -fd / 2 + 1.6, 8);
    g.box(M.black, .35, .5, .35, .3, 1.1, -fd / 2 + 1.35);
    for (let i = 0; i < 3; i++) { g.box(M.woodDark, 5, .05, .3, -1, 1.8 + i * .55, -fd / 2 + .45); for (let k = 0; k < 7; k++) g.cyl(k % 2 ? M.white : M.terracotta, .07, .07, .2 + (k % 3) * .04, -3.2 + k * .72, 1.85 + i * .55, -fd / 2 + .45, 10); }
    for (const lx of [-4, -1.5, 1, 3.5]) { g.cyl(M.black, .008, .008, .9, lx, H - 1, 1, 4); g.cyl(M.black, .05, .26, .22, lx, H - 1.22, 1, 16); g.sphere(warmLight, .07, lx, H - 1.26, 1, 1, 1, 8); }
    for (const [lx, lz] of [[-4, 1.4], [-1, 1.8], [2, 1.2]]) { g.cyl(M.dark, .05, .05, .72, lx, 0, lz, 8); g.cyl(M.wood, .36, .36, .04, lx, .72, lz, 20); g.cyl(M.dark, .25, .25, .02, lx, 0, lz, 16);
      for (const a of [0, PI]) { const cx = lx + Math.cos(a) * .55, cz = lz + Math.sin(a) * .55; g.box(M.wood, .4, .04, .4, cx, .45, cz); g.box(M.wood, .04, .42, .4, cx + Math.cos(a) * .2, .47, cz); for (const [dx, dz] of [[-.17, -.17], [.17, -.17], [-.17, .17], [.17, .17]]) g.box(M.dark, .025, .45, .025, cx + dx, 0, cz + dz); } }
    const menu = sign('MENU', { sub: 'Filter coffee · Masala chai · Cold brew', width: 1.8, ratio: .6, bg: '#22201e', fg: '#f4efe6', accent: '#d9c7a8', font: SERIF, weight: 400, size: .22, subSize: .07 });
    menu.position.set(2.8, 2.55, -fd / 2 + .32);
    // striped fabric awning over the shopfront
    const stripes = canvasTex(256, 64, q => { for (let i = 0; i < 8; i++) { q.fillStyle = i % 2 ? '#efe9dc' : trim; q.fillRect(i * 32, 0, 32, 64); } q.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < 64; y += 3) q.fillRect(0, y, 256, 1); });
    g.add(new BoxGeometry(fw - 1, .04, 1.9), new MeshStandardMaterial({ map: stripes, roughness: 1 }), 0, 3.45, fd / 2 + .9, .32, 0);
    for (const k of [-5.3, 5.3]) g.add(new BoxGeometry(.04, .04, 1.95), M.black, k, 3.42, fd / 2 + .9, .32, 0);
    const grp = new Group(); g.build(grp); gg.build(grp, { cast: false }); grp.add(menu); place(grp, x, 0, z, ry);
    for (const [lx, lz] of [[-5.1, -.6], [5.1, -.8]]) { const px = x + lx * c + lz * s, pz = z - lx * s + lz * c; env.addTree(px, pz, .45, 'bush'); }
    const sg = sign(name, { sub, width: 5, ratio: .26, bg: '#1d2340', fg: '#ffe7c2', accent: '#d9c7a8', font: SERIF, weight: 400, size: .6, subSize: .16 });
    sg.position.set(0, 3.95, fd / 2 + .02); sg.scale.setScalar(.8); grp.add(sg);
    const wx = Math.abs(s) > .5 ? fd : fw, wz = Math.abs(s) > .5 ? fw : fd; solid(x, z, wx, wz, 6, wall);
    ctx.lights.push([x + s * 1, 3.3, z + c * 1]); cafeLights.push([x, z]);
    // a lounge table with armchairs inside, seen through the window
    ctx.props.push({ name: 'armchair', x: x + 3.9 * c + 1 * s, z: z - 3.9 * s + 1 * c, ry: ry - PI / 2 + .3 }, { name: 'plant_a', x: x + 5 * c + 2.8 * s, z: z - 5 * s + 2.8 * c, ry: 0, high: true });
    return { door: [x + s * (fd / 2 + 2.2), z + c * (fd / 2 + 2.2)] };
  }
  const cafeA = cafe(-40, 60, N, '#efe2d2', '#7d2f2a', 'Café Curious', 'About me · come say hi');
  const cafeB = cafe(-65, 41, E, '#e0e6da', '#2f5a3e', 'Hobby Corner', 'Photography · Writing · Gardening');
  interact('about', cafeA.door[0], cafeA.door[1], 3, 'Order a coffee & meet Preethi', 'about'); beacon(cafeA.door[0], 2.4, cafeA.door[1], '#ffb07a');
  interact('hobbies', cafeB.door[0], cafeB.door[1], 3, 'Browse the hobby corner', 'hobbies'); beacon(cafeB.door[0], 2.4, cafeB.door[1], '#8fd18f');
  // outdoor seating: bistro tables with chairs (loaded models) under market umbrellas
  const tables = [[-50, 36], [-44, 38], [-38, 36], [-50, 48], [-34, 46]];
  tables.forEach(([x, z], i) => {
    ctx.props.push({ name: 'cafe_set', x, z, ry: i * 1.3 });
    B.cyl(M.woodDark, .035, .035, 2.7, x, 0, z, 8); B.cyl(M.dark, .25, .25, .06, x, 0, z, 16);
    B.add(new CylinderGeometry(.05, 1.6, .5, 8, 1, true), i % 2 ? M.fabricRed : M.fabric, x, 2.75, z, 0, i * .4);
    B.add(new CylinderGeometry(.06, .06, .12, 8), M.woodDark, x, 3.04, z);
    post(x, z, 1.5);
  });
  // string lights over the square, hung from steel poles on a thin wire
  const bulbs = [], poles = [[-58, 33], [-34, 33], [-34, 54], [-58, 54]];
  poles.forEach(([x, z]) => { B.cyl(M.dark, .06, .08, 4.3, x, 0, z, 8); post(x, z, .2); });
  for (let i = 0; i < 4; i++) {
    const [ax, az] = poles[i], [bx2, bz2] = poles[(i + 1) % 4], pts = [];
    for (let k = 0; k <= 14; k++) { const f = k / 14, p = [ax + (bx2 - ax) * f, 4.15 - Math.sin(f * PI) * .9, az + (bz2 - az) * f]; pts.push(new Vector3(...p)); if (k && k < 14) bulbs.push([p[0], p[1] - .08, p[2]]); }
    B.add(new TubeGeometry(new CatmullRomCurve3(pts), 28, .008, 3), M.black);
  }
  { const im = new InstancedMesh(new SphereGeometry(.06, 8, 6), glow('#ffcf8a', .3, 4), bulbs.length), d = new Object3D(); bulbs.forEach((p, i) => { d.position.set(...p); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }); add(im); }
  ctx.lights.push([-46, 3.6, 44]);
  // a coffee cart at the edge of the square (loaded model)
  ctx.props.push({ name: 'coffee_cart', x: -40, z: 32, ry: PI }); post(-40.3, 32, 1.1);
  interact('snack', -40, 30.3, 1.9, 'Grab a masala chai & samosa', 'snack', { noSpot: true });
  // dustbins around the café square, for cups and paper plates
  for (const [bx2, bz2] of [[-43.6, 33.4], [-56.5, 44.5], [-36.5, 51.5], [-31, 40]]) A.bin(bx2, bz2);
  // hobby props: camera on a tripod, a plant to water, a writing desk
  const camX = -55, camZ = 50;
  for (let k = 0; k < 3; k++) { const a = k / 3 * PI * 2; B.add(new CylinderGeometry(.02, .025, 1.5, 6), M.dark, camX + Math.cos(a) * .3, .7, camZ + Math.sin(a) * .3, Math.sin(a) * .2, 0, -Math.cos(a) * .2); }
  B.box(M.black, .5, .34, .26, camX, 1.4, camZ); B.add(new CylinderGeometry(.12, .12, .25, 20), M.dark, camX, 1.57, camZ + .22, PI / 2); B.add(new CylinderGeometry(.09, .09, .02, 20), lam('#1a2533', { rough: .05, metal: .8 }), camX, 1.57, camZ + .35, PI / 2);
  post(camX, camZ, .5); interact('camera', camX + 1.4, camZ, 1.8, 'Take a photo', 'photo'); beacon(camX, 2.3, camZ, '#ffffff');
  const potX = -55, potZ = 39;
  B.cyl(M.terracotta, .45, .32, .6, potX, 0, potZ, 24); B.add(new TorusGeometry(.43, .05, 8, 24), M.terracotta, potX, .58, potZ, PI / 2); B.cyl(M.dirt, .4, .4, .02, potX, .56, potZ, 24); post(potX, potZ, .5);
  const plant = new Group(); place(plant, potX, .6, potZ);
  const stem = new Mesh(new CylinderGeometry(.025, .04, 1, 8).translate(0, .5, 0), lam('#4c7a36', { rough: .7 })); plant.add(stem);
  const leafGeo = new SphereGeometry(.22, 12, 8); leafGeo.scale(1, .18, .55);
  const leaves = [0, 1, 2].map(i => { const l = new Mesh(leafGeo, M.leaf); l.position.set(i % 2 ? .16 : -.16, .3 + i * .25, 0); l.rotation.z = i % 2 ? -.4 : .4; plant.add(l); return l; });
  const bloom = new Group(); for (let i = 0; i < 6; i++) { const p = new Mesh(leafGeo, lam('#e2608c', { rough: .6 })); p.scale.setScalar(.45); p.rotation.y = i / 6 * PI * 2; p.position.set(Math.cos(i / 6 * PI * 2) * .08, 0, -Math.sin(i / 6 * PI * 2) * .08); bloom.add(p); }
  bloom.add(new Mesh(new SphereGeometry(.045, 8, 6), lam('#f2c033'))); bloom.position.y = 1.05; plant.add(bloom);
  plant.traverse(o => { o.castShadow = true; });
  ctx.plant = { stage: 0, set(st) { this.stage = st; stem.scale.y = [.25, .5, .75, 1, 1][st]; leaves.forEach((l, i) => l.visible = st > i); bloom.visible = st >= 4; } };
  ctx.plant.set(0);
  interact('plant', potX + 1.6, potZ, 1.8, 'Water the plant', 'water'); beacon(potX, 1.9, potZ, '#7dd3fc');
  B.box(M.wood, 1.6, .06, .8, -59, .78, 48); for (const [dx, dz] of [[-.7, -.3], [.7, -.3], [-.7, .3], [.7, .3]]) B.box(M.woodDark, .06, .78, .06, -59 + dx, 0, 48 + dz);
  B.box(M.white, .5, .02, .36, -59.2, .84, 48); B.box(lam('#1d2340', { rough: .6 }), .3, .2, .03, -58.6, .84, 48, .3); B.cyl(M.white, .05, .04, .11, -59.55, .84, 47.75, 12); post(-59, 48, .9);
  interact('notebook', -57.4, 48, 1.7, 'Read the notebook', 'writing');
  for (const [x, z] of [[-32, 34], [-32, 52], [-60, 56], [-61, 33]]) { B.box(M.concrete, 1.1, .6, 1.1, x, 0, z); env.addTree(x, z, .55, 'bush'); post(x, z, .6); }
  // pond with ducks
  env.pond(-20, 64, 8); post(-20, 64, 8.6); ctx.map.circles.push({ x: -20, z: 64, r: 8, c: '#7fc4e8' });
  const duckBody = lam('#8a6a4c', { rough: .8 }), duckHead = lam('#1f5a3a', { rough: .4 }), duckBill = lam('#e0a12a', { rough: .6 });
  const ducks = [0, 1, 2].map(i => { const d = new Group(); d.add(new Mesh(new SphereGeometry(.3, 12, 8), duckBody), new Mesh(new SphereGeometry(.15, 12, 8), i ? duckHead : duckBody), new Mesh(new ConeGeometryShim(), duckBill));
    d.children[0].scale.set(1.35, .7, .9); d.children[1].position.set(.32, .26, 0); d.children[2].position.set(.48, .24, 0); add(d); return d; });
  ctx.anim.push((dt, t) => ducks.forEach((d, i) => { const a = t * (.15 + i * .04) + i * 2, r = 3 + i * 1.3; d.position.set(-20 + Math.cos(a) * r, .1 + Math.sin(t * 3 + i) * .02, 64 + Math.sin(a) * r); d.rotation.y = -a - PI; }));
  // the "why hire me?" table: she sits here and makes her case
  { const x = -43, z = 47, wood = M.wood;
    B.cyl(M.marble, .8, .8, .05, x, .8, z, 40); B.cyl(M.dark, .05, .05, .8, x, 0, z, 10); B.cyl(M.dark, .38, .42, .04, x, 0, z, 24);
    const chair = (cx, cz, ry) => { B.box(wood, .5, .05, .48, cx, .46, cz, ry);
      for (let k = 0; k < 3; k++) B.add(new BoxGeometry(.5, .06, .03), wood, cx + Math.sin(ry) * -.24, .62 + k * .13, cz + Math.cos(ry) * -.24, 0, ry);
      for (const [dx, dz] of [[-.21, -.2], [.21, -.2], [-.21, .2], [.21, .2]]) B.box(M.dark, .03, .46, .03, cx + dx, 0, cz + dz);
      for (const k of [-.23, .23]) B.add(new BoxGeometry(.025, .52, .025), M.dark, cx + Math.cos(ry) * k + Math.sin(ry) * -.24, .72, cz - Math.sin(ry) * k + Math.cos(ry) * -.24, 0, ry); };
    chair(x, z + 1.15, Math.PI);     // her chair (she faces the table, north)
    chair(x, z - 1.15, 0);           // the visitor's chair
    B.cyl(M.white, .065, .05, .11, x - .25, .85, z + .3, 16); B.cyl(lam('#3b2416', { rough: .2 }), .058, .058, .005, x - .25, .955, z + .3, 16); B.cyl(M.white, .1, .1, .01, x - .25, .85, z + .3, 20);  // her coffee
    B.cyl(M.white, .065, .05, .11, x + .3, .85, z - .3, 16); B.cyl(M.white, .1, .1, .01, x + .3, .85, z - .3, 20);
    const board = sign('Why hire me?', { sub: 'Sit down for a coffee ☕', width: 1.9, ratio: .55, bg: '#1d2340', fg: '#ffe7c2', accent: '#ffd166', font: SERIF, weight: 400, size: .3, subSize: .12, glowy: true });
    place(board, x + 1.9, 1.35, z + 1.6, Math.PI * .85);
    B.add(new BoxGeometry(2, 1.15, .05), M.woodDark, x + 1.9 - Math.sin(PI * .85) * .03, 1.35, z + 1.6 - Math.cos(PI * .85) * .03, 0, PI * .85); B.box(M.woodDark, .08, .9, .08, x + 1.9, 0, z + 1.6); post(x + 1.9, z + 1.6, .3);
    post(x, z, .95);
    ctx.hireSeat = { x, z: z + 1.15, yaw: Math.PI, seatY: .5 };
    interact('hire', x + .9, z + 2.4, 2.3, 'Sit down: why should you hire me?', 'hire'); beacon(x, 2.6, z + 1.15, '#ffd166'); }
  // freelance web development: an outdoor desk with a monitor showing a website being built
  { const x = -28, z = 47, W = -PI / 2, wood = M.wood, dark = M.dark;
    B.box(wood, 1.1, .05, 2.3, x, .88, z); for (const [dx, dz] of [[-.45, -1.05], [.45, -1.05], [-.45, 1.05], [.45, 1.05]]) B.box(dark, .05, .88, .05, x + dx, 0, z + dz);
    const site = canvasTex(640, 400, g => {
      g.fillStyle = '#f3f5fb'; g.fillRect(0, 0, 640, 400); g.fillStyle = '#dde2ee'; g.fillRect(0, 0, 640, 34);
      ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(20 + i * 20, 17, 6, 0, PI * 2); g.fill(); });
      g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(90, 8, 460, 18, 9); g.fill();
      const gr = g.createLinearGradient(0, 34, 640, 220); gr.addColorStop(0, '#3f7fd9'); gr.addColorStop(1, '#8b5cf6'); g.fillStyle = gr; g.fillRect(0, 34, 640, 190);
      g.fillStyle = '#ffffff'; g.font = `700 40px ${FONT}`; g.fillText('Your website', 40, 112); g.font = `400 20px ${FONT}`; g.fillText('fast · responsive · tested', 40, 146);
      g.fillStyle = '#ffd166'; g.beginPath(); g.roundRect(40, 166, 150, 38, 19); g.fill(); g.fillStyle = '#1d2340'; g.font = `700 16px ${FONT}`; g.fillText('Get started', 70, 191);
      for (let i = 0; i < 3; i++) { g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(40 + i * 192, 246, 176, 130, 14); g.fill(); g.fillStyle = ['#3f7fd9', '#16a37f', '#e07a3f'][i]; g.fillRect(60 + i * 192, 266, 44, 44);
        g.fillStyle = '#c7cede'; g.fillRect(60 + i * 192, 324, 130, 10); g.fillRect(60 + i * 192, 344, 96, 10); }
    });
    const mon = new Mesh(new PlaneGeometry(1.5, .94), new MeshBasicMaterial({ map: site, toneMapped: false, color: '#e0e0e0' }));
    B.box(dark, .06, .4, .06, x + .1, .93, z); B.box(dark, .3, .02, .25, x + .1, .93, z); B.box(M.black, 1.6, 1.04, .04, x + .14, 1.28, z, W);
    mon.position.set(x + .1, 1.8, z); mon.rotation.y = W; add(mon);
    B.box(lam('#b9bcc4', { rough: .3, metal: .9 }), .36, .015, .5, x - .2, .93, z - .65); B.add(new BoxGeometry(.012, .3, .5), lam('#b9bcc4', { rough: .3, metal: .9 }), x + .0, 1.08, z - .65, 0, 0, -.25);  // laptop
    B.cyl(M.white, .05, .04, .11, x - .25, .93, z + .75, 12);                                                                                                       // coffee
    B.box(M.black, .5, .06, .5, x - 1, .48, z); B.box(M.black, .06, .55, .48, x - 1.25, .53, z); B.cyl(M.dark, .04, .04, .48, x - 1, 0, z, 8); B.cyl(M.dark, .25, .25, .03, x - 1, 0, z, 12);
    signAt('Freelance web dev', x + .55, 2.75, z, W, { sub: 'Websites & web apps', width: 2.4, ratio: .34, bg: '#1d2340', fg: '#ffffff', accent: '#ffd166', size: .3, subSize: .13, glowy: true });
    B.box(dark, .06, .5, .06, x + .55, 2.3, z - .9); B.box(dark, .06, .5, .06, x + .55, 2.3, z + .9);
    solid(x, z, 1.2, 2.4, 1.1, '#8a5a36', false);
    interact('freelance', x - 1.8, z, 2.2, 'Freelance web development', 'freelance'); beacon(x, 3.4, z, '#ffd166'); }

  // Preethi's garden: raised beds, sunflowers, a watering can and a little picket fence
  { const x = -55, z = 27, w = 11, d = 6, fence = M.painted;
    for (const [fx, fz, fw, fd] of [[x, z - d / 2, w, .12], [x - w / 2, z, .12, d], [x + w / 2, z, .12, d], [x - w / 2 + 1.8, z + d / 2, 3.6, .12], [x + w / 2 - 1.8, z + d / 2, 3.6, .12]]) {
      B.box(fence, Math.max(fw, .05), .08, Math.max(fd, .05), fx, .55, fz); B.box(fence, Math.max(fw, .05), .08, Math.max(fd, .05), fx, .25, fz); solid(fx, fz, Math.max(fw, .2), Math.max(fd, .2), .8, null, false);
      const n = Math.max(fw, fd) / .2; for (let i = 0; i <= n; i++) { const t = i / n - .5; B.box(fence, .07, .85, .025, fx + (fw > fd ? t * fw : 0), 0, fz + (fw > fd ? 0 : t * fd), fw > fd ? 0 : PI / 2); }
    }
    B.add(new PlaneGeometry(w - .3, d - .3), M.dirt, x, .03, z, -PI / 2);
    flowerBed(x - 3, z - 1.2, 3, 1.4); flowerBed(x + 3, z - 1.2, 3, 1.4);
    // a vegetable bed: little green sprouts in rows
    B.box(M.woodDark, 3, .25, 1.2, x, 0, z - 1.6); B.box(M.dirt, 2.85, .26, 1.05, x, 0, z - 1.6); solid(x, z - 1.6, 3, 1.2, .3, '#7a5a3e', false);
    for (let i = 0; i < 14; i++) { const sx = x - 1.3 + (i % 7) * .43, sz = z - 1.9 + (i > 6 ? .6 : 0); for (let k = 0; k < 3; k++) B.add(new SphereGeometry(.09, 8, 6), M.leaf, sx + Math.cos(k * 2.1) * .06, .3, sz + Math.sin(k * 2.1) * .06, 0, k * 2.1, .6, 1, .3, .5); }
    // sunflowers along the back fence
    const petal = lam('#f2b623', { rough: .7 }), seed = lam('#4a2f17', { rough: .9 }), stemM = lam('#4f7a35', { rough: .7 });
    for (let i = 0; i < 6; i++) { const sx = x - 4.2 + i * 1.7, sz = z - 2.4, h = 1.6 + (i % 3) * .3;
      B.cyl(stemM, .025, .035, h, sx, 0, sz, 6); B.add(new SphereGeometry(.18, 10, 6), M.leaf, sx + .12, h * .55, sz, 0, 0, -.5, 1, .15, .6);
      for (let k = 0; k < 14; k++) { const a = k / 14 * PI * 2; B.add(new SphereGeometry(.1, 6, 4), petal, sx + Math.cos(a) * .2, h + Math.sin(a) * .2, sz + .06, 0, 0, a, 1.2, .38, .12); }
      B.add(new CylinderGeometry(.14, .14, .06, 16), seed, sx, h, sz + .08, PI / 2); }
    // watering can (galvanised steel)
    const galv = pbr('metal', { tint: '#c4cdd2', rough: .5 });
    B.cyl(galv, .18, .2, .38, x + 1.4, 0, z + 1.4, 20); B.add(new CylinderGeometry(.025, .04, .55, 8), galv, x + 1.72, .38, z + 1.4, 0, 0, -.95); B.add(new TorusGeometry(.14, .018, 6, 16, PI), galv, x + 1.4, .4, z + 1.4, 0, PI / 2);
    signAt("Preethi's garden", x, 1.15, z + d / 2 + .15, 0, { sub: 'Gardening teaches patience 🌱', width: 2.6, ratio: .34, bg: '#fff7e0', fg: '#2f6b3a', accent: '#16a37f', size: .3, subSize: .13 });
    B.box(M.woodDark, .08, .9, .08, x - .9, 0, z + d / 2 + .1); B.box(M.woodDark, .08, .9, .08, x + .9, 0, z + d / 2 + .1);
    interact('garden', x, z + d / 2 + 1.8, 2.2, 'Water my garden', 'water'); beacon(x, 2.2, z + 1, '#16a37f'); }
  zone('cafes', 'Café Corner', 'Coffee, hobbies and a little about me', CP.x, CP.z, 17, '☕', [-34, 38, 0], '#c0843d');

  build();
  /* ======================= G. CONTACT GARDEN (0, 78) ======================= */
  path([[0, 16], [0, 64]], 5);
  for (let z = 22; z < 62; z += 8) { lamp(-3.6, z); lamp(3.6, z + 4); }
  disc(0, 78, 15, M.pavingWarm, .03, '#f3d7e1'); disc(0, 78, 14.2, M.paving, .035); kerbRing(0, 78, 15, -.04);
  for (let i = 0; i < 28; i += 2) { const a = i / 28 * PI * 2; if (Math.abs(a - PI * 1.5) < .3) continue; env.addTree(Math.cos(a) * 15.8, 78 + Math.sin(a) * 15.8, .6, 'bush'); }
  for (let i = 0; i < 60; i++) { const a = Math.random() * PI * 2; if (Math.abs(a - PI * 1.5) < .3) continue; const r = 15.4 + Math.random() * .9; flowerPts.push([Math.cos(a) * r, 78 + Math.sin(a) * r]); }
  // gazebo: painted timber posts on a stone base, a hexagonal tiled roof
  B.add(new CylinderGeometry(4, 4.1, .3, 6), M.stone, 0, .15, 78, 0, PI / 6); B.add(new CylinderGeometry(3.9, 3.9, .02, 6), M.paving, 0, .31, 78, 0, PI / 6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2, cx = Math.cos(a) * 3.5, cz = 78 + Math.sin(a) * 3.5; B.box(M.painted, .2, 3.6, .2, cx, .3, cz, -a); post(cx, cz, .25);
    const b = (i + 1) / 6 * PI * 2; B.add(new BoxGeometry(.12, .22, 3.5), M.painted, (cx + Math.cos(b) * 3.5) / 2, 3.75, (cz + 78 + Math.sin(b) * 3.5) / 2, 0, -(a + b) / 2); }
  B.add(new CylinderGeometry(.15, 4.6, 2.4, 6), M.roof, 0, 5.1, 78, 0, PI / 6); B.cyl(M.metal, .05, .09, .7, 0, 6.3, 78, 8);
  const ctaText = content ? content.cta.replace(/\?\s*/, '? ') : "Let's talk.";
  const plaque = sign("Thanks for visiting!", { sub: ctaText, width: 3.6, ratio: .4, bg: '#1d2340', fg: '#ffffff', accent: '#ffd166', font: SERIF, weight: 400, size: .3, subSize: .11, glowy: true });
  place(plaque, 0, 1.9, 78.3, N); B.box(M.dark, 3.7, 1.5, .08, 0, 1.15, 78.36); B.box(M.dark, .16, 1.2, .16, 0, 0, 78.4);
  const kiosks = content ? [
    { id: 'github', label: 'GitHub', color: '#24292f', href: (content.socials.find(s => /github/i.test(s.text)) || {}).href },
    { id: 'linkedin', label: 'LinkedIn', color: '#0a66c2', href: (content.socials.find(s => /linkedin/i.test(s.text)) || {}).href },
    { id: 'email', label: 'Email', color: '#e0457b', href: 'mailto:' + content.email },
    { id: 'resume', label: 'Résumé', color: '#d9774f', href: content.cv },
    { id: 'instagram', label: 'Instagram', color: '#c13584', href: (content.socials.find(s => /instagram/i.test(s.text)) || {}).href },
  ] : [];
  kiosks.forEach((k, i) => {
    const a = PI * .25 + i / (kiosks.length - 1) * PI * .5 + PI, x = Math.cos(a) * -10, z = 78 + Math.sin(a) * -10;
    const face = Math.atan2(0 - x, 78 - z);
    // a slim information totem: stone plinth, dark steel body, a lit band in the brand colour
    B.box(M.stone, 1.1, .2, .7, x, 0, z, face); B.box(M.dark, .9, 2.1, .4, x, .2, z, face); B.box(glow(k.color, .5, 2), .92, .08, .42, x, 2.0, z, face);
    post(x, z, .8);
    signAt(k.label, x + Math.sin(face) * .21, 1.25, z + Math.cos(face) * .21, face, { width: .8, ratio: .3, bg: k.color, fg: '#ffffff', size: .5, radius: .05 });
    interact('contact-' + k.id, x + Math.sin(face) * 2, z + Math.cos(face) * 2, 1.8, k.id === 'resume' ? 'Download my résumé' : k.id === 'email' ? 'Write me an email' : 'Open my ' + k.label, 'contact', { kiosk: k });
    beacon(x, 3.2, z, k.color);
  });
  bench(-9, 70, -2.2); bench(9, 70, 2.2);
  zone('contact', 'Contact Garden', "Let's talk", 0, 78, 17, '✉', [0, 65, 0], '#e0457b');

  build();
  /* ======================= H. SCHOOLS: Class X and Class XII, outside the college ======================= */
  const findEd = re => (content ? content.education.find(e => re.test(e.title)) : null) || { title: '', org: '', dates: '', points: [] };
  const edX = findEd(/class x\b|icse/i), edXII = findEd(/xii|puc/i);
  // Mahatma Vidyalaya (Class X, ICSE): a two-storey school with a tiled roof and a playground, west of the campus
  { const x = -68, z = -52, w = 16, d = 11;
    path([[-57, -17], [-63, -32], [-68, -42]], 3.2);
    A.building({ x, z, w, d, floors: 2, fh: 3.4, wall: pbr('plaster', { tint: '#f4d896' }), base: M.stone, band: lam('#3f6fa8', { rough: .6 }), cornice: M.white,
      roof: 'gable', roofMat: M.roof, roofH: 3, glass: interior('classroom', { wall: '#efe3c6' }), win: { w: 1.5, h: 1.4, gap: 2.9, frame: 'white', dy: -.15 }, entrance: { w: 2, h: 2.6, canopy: false } });
    B.box(lam('#3f6fa8', { rough: .6 }), 3.2, .25, 1.6, x, 2.9, z + d / 2 + .7); for (const k of [-1.4, 1.4]) B.box(M.white, .14, 2.9, .14, x + k, 0, z + d / 2 + 1.35);
    signAt(edX.org || 'Mahatma Vidyalaya', x, 6.98, z + d / 2 + .08, S, { width: 7.5, ratio: .14, bg: '#3f6fa8', fg: '#ffffff', size: .58 });
    signAt('Class X (ICSE) · ' + (edX.dates || ''), x, 3.5, z + d / 2 + 1.52, S, { width: 4.6, ratio: .12, bg: '#fff7e0', fg: '#3f6fa8', size: .55 });
    solid(x, z, w, d, 10, '#f2d48a');
    // playground: swing and slide (painted steel), on a rubber mat
    const red = lam('#b8382f', { rough: .45, metal: .5 }), blue = lam('#2f6fa8', { rough: .35, metal: .3 });
    const sx = x + 5.5, sz = z + 9;
    B.add(new PlaneGeometry(4.5, 3), lam('#5a3a30', { rough: 1 }), sx, .03, sz, -PI / 2);
    for (const dx of [-1.3, 1.3]) { B.add(new CylinderGeometry(.05, .05, 2.6, 10), red, sx + dx, 1.25, sz - .5, .25, 0, 0); B.add(new CylinderGeometry(.05, .05, 2.6, 10), red, sx + dx, 1.25, sz + .5, -.25, 0, 0); post(sx + dx, sz, .3); }
    B.add(new CylinderGeometry(.05, .05, 2.7, 10), red, sx, 2.5, sz, 0, 0, Math.PI / 2);
    B.box(M.black, .6, .04, .25, sx, .6, sz); B.add(new CylinderGeometry(.008, .008, 1.9, 4), M.steel, sx - .28, 1.55, sz); B.add(new CylinderGeometry(.008, .008, 1.9, 4), M.steel, sx + .28, 1.55, sz);
    B.box(blue, .8, .05, 3, x - 5, .9, z + 9.5, 0); B.add(new BoxGeometry(.8, .05, 2.4), blue, x - 5, .95, z + 8.2, -.6, 0);
    for (const k of [-.42, .42]) B.add(new BoxGeometry(.04, .2, 2.4), blue, x - 5 + k, 1.05, z + 8.2, -.6, 0);
    solid(x - 5, z + 9, 1.2, 3.6, 2, null, false);
    for (const [tx, tz] of [[x - 9.5, z + 4], [x + 9.5, z + 4]]) tree(tx, tz, 1);
    interact('school', x, z + d / 2 + 3, 3, 'Visit my school', 'schooling', { which: 'x' }); beacon(x, 2.4, z + d / 2 + 3, '#3f6fa8');
    zone('school', edX.org || 'Mahatma Vidyalaya', 'My school · Class X (ICSE)', x, z + 6, 13, '🏫', [-66, -37, 0], '#3f6fa8'); }
  // Krupanidhi Pre-University College (Class XII): a three-storey brick college east of the campus
  { const x = 68, z = -52, w = 14, d = 11;
    path([[50, -36], [60, -40], [68, -42]], 3.2);
    A.building({ x, z, w, d, floors: 3, fh: 3.13, wall: M.brick, base: M.stone, band: M.white, cornice: M.white,
      glass: interior('classroom', { wall: '#ece4d6' }), win: { w: 1.6, h: 1.8, gap: 3.1, frame: 'white' }, entrance: { w: 2.2, canopy: false } });
    for (const dx of [-1.8, 1.8]) { B.cyl(M.white, .22, .26, 3.2, x + dx, 0, z + d / 2 + 1.2, 20); post(x + dx, z + d / 2 + 1.2, .3); }
    B.box(M.white, 4.6, .35, 2, x, 3.2, z + d / 2 + 1);
    signAt(edXII.org || 'Krupanidhi Pre-University College', x, 10.35, z + d / 2 + .12, S, { width: 11, ratio: .1, bg: '#fff7e0', fg: '#7a2f1a', size: .62 });
    signAt('Class XII (PUC) · ' + (edXII.dates || ''), x, 4.15, z + d / 2 + 2.05, S, { width: 4.4, ratio: .12, bg: '#7a2f1a', fg: '#ffffff', size: .55 });
    solid(x, z, w, d, 11, '#c98a72');
    for (const [tx, tz] of [[x - 9, z + 3], [x + 8.5, z + 7]]) tree(tx, tz, 1);
    flowerBed(x - 4.5, z + d / 2 + 4, 3, 1.2); flowerBed(x + 4.5, z + d / 2 + 4, 3, 1.2);
    interact('puc', x, z + d / 2 + 3.2, 3, 'Visit my PU college', 'schooling', { which: 'xii' }); beacon(x, 2.4, z + d / 2 + 3.2, '#b5563b');
    zone('puc', edXII.org || 'Krupanidhi PU College', 'My PU college · Class XII', x, z + 6, 13, '📘', [66, -37, 0], '#b5563b'); }

  /* ======================= I. ROADS: Chandapura Road (a loop around the plaza), bus stops and the metro ======================= */
  // two lanes with left-hand traffic, like Bengaluru. The ring joins Internship Avenue (x = 50).
  const RX0 = -32, RX1 = 50, RZ0 = -34, RZ1 = 28, RH = 3.5, asphaltMap = '#8b919c';
  function roadRect(x0, z0, x1, z1) {   // an axis-aligned stretch of carriageway
    const w = x1 - x0, d = z1 - z0;
    B.add(new PlaneGeometry(w, d), M.asphalt, (x0 + x1) / 2, .031, (z0 + z1) / 2, -PI / 2);
    const hor = w > d, cz = (z0 + z1) / 2, cx = (x0 + x1) / 2;
    const seg = hor ? { ax: x0, az: cz, bx: x1, bz: cz, w: d } : { ax: cx, az: z0, bx: cx, bz: z1, w };
    ctx.paths.push(seg); ctx.map.paths.push({ pts: [[seg.ax, seg.az], [seg.bx, seg.bz]], w: seg.w, c: asphaltMap });
  }
  roadRect(RX0 - RH, RZ0 - RH, RX1 - RH, RZ0 + RH);   // north
  roadRect(RX0 - RH, RZ1 - RH, RX1 - RH, RZ1 + RH);   // south
  roadRect(RX0 - RH, RZ0 + RH, RX0 + RH, RZ1 - RH);   // west
  // zebra crossings where the walkways meet the road
  const zebras = [{ x: 0, z: RZ0, along: 'x' }, { x: 0, z: RZ1, along: 'x' }, { x: -24.8, z: RZ1, along: 'x' }, { x: 24.4, z: RZ1, along: 'x' }, { x: RX0, z: 0, along: 'z' }, { x: 40, z: 0, along: 'x', spur: true }];
  for (const zb of zebras) if (!zb.spur) for (let i = 0; i < 7; i++) {
    if (zb.along === 'x') B.box(M.paint, 2.6, .012, .5, zb.x, .033, zb.z + (i - 3) * .9); else B.box(M.paint, .5, .012, 2.6, zb.x + (i - 3) * .9, .033, zb.z);
  }
  const nearZebra = (v, c) => zebras.some(zb => !zb.spur && (zb.along === 'x' ? Math.abs(zb.z - c) < 1 && Math.abs(zb.x - v) < 2.4 : Math.abs(zb.x - c) < 1 && Math.abs(zb.z - v) < 2.4));
  // centre dashes and edge lines
  for (const zc of [RZ0, RZ1]) {
    for (let x = RX0 + 5; x < RX1 - 6; x += 4) if (!nearZebra(x, zc)) B.box(M.paint, 1.8, .01, .14, x, .033, zc);
    for (const sd of [-1, 1]) B.box(M.paint, RX1 - RX0 - 10, .01, .1, (RX0 + RX1) / 2 - 1.5, .033, zc + sd * 3.15);
  }
  for (let z = RZ0 + 5; z < RZ1 - 4; z += 4) if (!nearZebra(z, RX0)) B.box(M.paint, .14, .01, 1.8, RX0, .033, z);
  for (const sd of [-1, 1]) B.box(M.paint, .1, .01, RZ1 - RZ0 - 9, RX0 + sd * 3.15, .033, (RZ0 + RZ1) / 2);
  // kerbs, then paved footpaths on both sides
  B.box(M.curb, RX1 - RX0 + 1, .13, .22, (RX0 + RX1) / 2 - 3, 0, RZ0 - 3.6); B.box(M.curb, RX1 - RX0 - 7.2, .13, .22, (RX0 + RX1) / 2 + .6, 0, RZ0 + 3.6);
  B.box(M.curb, RX1 - RX0 + 1, .13, .22, (RX0 + RX1) / 2 - 3, 0, RZ1 + 3.6); B.box(M.curb, RX1 - RX0 - 7.2, .13, .22, (RX0 + RX1) / 2 + .6, 0, RZ1 - 3.6);
  B.box(M.curb, .22, .13, RZ1 - RZ0 + 7.4, RX0 - 3.6, 0, (RZ0 + RZ1) / 2); B.box(M.curb, .22, .13, RZ1 - RZ0 - 7.2, RX0 + 3.6, 0, (RZ0 + RZ1) / 2);
  path([[RX0 - 5.8, RZ0 - 4.8], [RX1 - 3.6, RZ0 - 4.8]], 2.2, M.paving, .029); path([[RX0 + 3.7, RZ0 + 4.8], [RX1 - 6.2, RZ0 + 4.8]], 2.2, M.paving, .029);
  path([[RX0 - 5.8, RZ1 + 4.8], [RX1 - 3.6, RZ1 + 4.8]], 2.2, M.paving, .029); path([[RX0 + 3.7, RZ1 - 4.8], [30, RZ1 - 4.8]], 2.2, M.paving, .029);
  path([[RX0 - 4.8, RZ0 - 3.7], [RX0 - 4.8, RZ1 + 3.7]], 2.2, M.paving, .029); path([[RX0 + 4.8, RZ0 + 5.9], [RX0 + 4.8, RZ1 - 5.9]], 2.2, M.paving, .029);
  for (const x of [-20, 12, 36]) { A.streetlight(x, RZ0 - 4.8 + 1.1, 0); A.streetlight(x - 8, RZ1 + 4.8 - 1.1, PI); }
  for (const z of [-22, 14]) A.streetlight(RX0 - 4.8 + 1.1, z, PI / 2);
  // green street-name boards at the crossings
  for (const [nx, nz, ry] of [[3.4, RZ0 + 4.2, S], [-3.4, RZ1 - 4.2, N], [RX0 + 4.2, 3.4, E]]) {
    B.cyl(M.dark, .05, .05, 2.33, nx, 0, nz, 8); post(nx, nz, .12);
    for (const back of [0, PI]) signAt('Chandapura Road', nx + Math.sin(ry + back) * .02, 2.55, nz + Math.cos(ry + back) * .02, ry + back, { width: 2.4, ratio: .2, bg: '#1f6f43', fg: '#ffffff', size: .5, radius: .05 });
  }

  // BMTC bus stops: a shelter with a bench on the outer footpath, facing the road
  const greenBMTC = lam('#1f7a3c', { rough: .45, metal: .3 }), shelterGlass = lam('#a9c2cc', { rough: .08, metal: .4 });
  const stops = [
    { id: 'techpark', name: 'Tech Park', near: 'Skills, tools & the playground', x: RX0 - 4.8, z: -12, ry: E },
    { id: 'college', name: 'College Gate', near: 'College, my school & PU college', x: -8, z: RZ0 - 4.8, ry: S },
    { id: 'avenue', name: 'Internship Avenue', near: 'Electrobtech, MindMatrix & PocketPlans', x: RX1 + 5.4, z: -6, ry: W },
    { id: 'expo', name: 'Project Expo', near: 'Everything I have built & tested', x: 14, z: RZ1 + 4.8, ry: N },
    { id: 'cafes', name: 'Café Corner', near: 'Coffee, hobbies & a little about me', x: -14, z: RZ1 + 4.8, ry: N },
  ];
  for (const st of stops) {
    const c = Math.cos(st.ry), sn = Math.sin(st.ry), L = (lx, lz) => [st.x + lx * c + lz * sn, st.z - lx * sn + lz * c];
    const put = (mat, w, h, d, lx, y, lz) => { const [wx, wz] = L(lx, lz); B.box(mat, w, h, d, wx, y, wz, st.ry); };
    put(greenBMTC, 3.9, .12, 1.7, 0, 2.55, -.15); put(shelterGlass, 3.6, 1.8, .05, 0, .55, -.78); put(M.dark, 3.7, .08, .1, 0, .5, -.78);
    for (const lx of [-1.8, 1.8]) { put(M.dark, .09, 2.55, .09, lx, 0, -.78); put(M.dark, .09, 2.55, .09, lx, 0, .55); const [px, pz] = L(lx, -.78); post(px, pz, .12); }
    put(M.wood, 2.8, .07, .42, 0, .46, -.45); put(M.dark, 2.6, .44, .05, 0, 0, -.62);
    const [sx, sz] = L(0, .62); signAt(`BMTC  ·  ${st.name}`, sx, 2.62, sz, st.ry, { width: 3.7, ratio: .12, bg: '#1f7a3c', fg: '#ffffff', size: .55 });
    const [ix, iz] = L(0, 1.05); st.ix = ix; st.iz = iz;
    interact('bus-' + st.id, ix, iz, 2.1, `BMTC bus stop · ${st.name}: take a bus`, 'transit', { mode: 'bus', stop: st.id, noSpot: true });
    beacon(ix, 2.3, iz, '#2fa35a');
  }

  // the metro: an elevated viaduct over the road median, with three stations
  const MET = { pts: [[-40, RZ0], [RX1, RZ0], [RX1, 34]], r: 10, y: 7.4 };
  const deckMat = pbr('concrete', { tint: '#d8d6d0' }), purple = lam('#7b3fb0', { rough: .4, metal: .2 });
  const deckSeg = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    B.box(deckMat, 3.4, .9, len + .05, cx, MET.y - .9, cz, ry);
    for (const sd of [-1, 1]) B.box(deckMat, .16, .6, len + .05, cx + Math.cos(ry) * sd * 1.62, MET.y, cz - Math.sin(ry) * sd * 1.62, ry);
    for (const sd of [-1, 1]) B.box(M.steel, .08, .1, len + .05, cx + Math.cos(ry) * sd * .72, MET.y, cz - Math.sin(ry) * sd * .72, ry);
  };
  deckSeg(MET.pts[0][0], RZ0, RX1 - MET.r, RZ0);
  for (let i = 0; i < 6; i++) {   // the bend, as short straight pieces
    const a0 = -PI / 2 + i / 6 * PI / 2, a1 = -PI / 2 + (i + 1) / 6 * PI / 2, cx = RX1 - MET.r, cz = RZ0 + MET.r;
    deckSeg(cx + Math.cos(a0) * MET.r, cz + Math.sin(a0) * MET.r, cx + Math.cos(a1) * MET.r, cz + Math.sin(a1) * MET.r);
  }
  deckSeg(RX1, RZ0 + MET.r, RX1, MET.pts[2][1]);
  const pier = (x, z, ry = 0) => { B.cyl(deckMat, .55, .62, MET.y - .9, x, 0, z, 16); B.box(deckMat, 2.8, .7, 1.3, x, MET.y - 1.6, z, ry); ctx.colliders.circles.push({ x, z, r: .7, keep: true }); };
  for (const x of [-36, -22, -10, 8, 20, 32]) pier(x, RZ0);
  for (const z of [-12, 4, 18, 31]) pier(RX1, z, PI / 2);
  ctx.map.paths.push({ pts: [[-40, RZ0], [RX1 - 4, RZ0], [RX1, RZ0 + 4], [RX1, 34]], w: 1.3, c: '#8b5cf6' });
  const stations = [
    { id: 'techpark', name: 'Tech Park', near: 'Skills, tools & the playground', x: -18, z: RZ0, along: 'x', ex: -18, ez: RZ0 + 8.4, ery: S },
    { id: 'college', name: 'College', near: 'College, my school & PU college', x: 18, z: RZ0, along: 'x', ex: 18, ez: RZ0 + 8.4, ery: S },
    { id: 'avenue', name: 'Internship Avenue', near: 'Electrobtech, MindMatrix & PocketPlans', x: RX1, z: 12, along: 'z', ex: RX1 - 8.4, ez: 12, ery: W },
  ];
  for (const st of stations) {
    const hor = st.along === 'x', bx = (w, h, d, x, y, z, mat) => B.box(mat, hor ? d : w, h, hor ? w : d, x, y, z);
    // platforms either side of the track, a canopy on posts and the station name
    for (const sd of [-1, 1]) {
      const ox = hor ? 0 : sd * 3.1, oz = hor ? sd * 3.1 : 0;
      bx(2.8, .35, 22, st.x + ox, MET.y - .35, st.z + oz, deckMat);
      for (const k of [-9, -3, 3, 9]) { const px = st.x + (hor ? k : sd * 4.2), pz = st.z + (hor ? sd * 4.2 : k); B.box(M.dark, .14, 3.4, .14, px, MET.y, pz); }
      bx(.9, .06, 22, st.x + (hor ? 0 : sd * 4.25), MET.y + 3.4, st.z + (hor ? sd * 4.25 : 0), purple);
    }
    bx(9.6, .2, 22.6, st.x, MET.y + 3.5, st.z, M.white);
    for (const sd of [-1, 1]) signAt(`Metro  ·  ${st.name}`, st.x + (hor ? 0 : sd * 4.85), MET.y + 2.75, st.z + (hor ? sd * 4.85 : 0), hor ? (sd > 0 ? S : N) : (sd > 0 ? E : W), { width: 7, ratio: .12, bg: '#7b3fb0', fg: '#ffffff', size: .55, glowy: true });
    // street entrance: a stair tower on the inner side, bridged to the platform
    { const x = st.ex, z = st.ez, glassT = lam('#5d6b7d', { rough: .1, metal: .5 });
      B.box(glassT, 3.2, MET.y, 3, x, 0, z, st.ery); B.box(purple, 3.5, .35, 3.3, x, MET.y, z, st.ery);
      const bxz = hor ? [x, (z + st.z + 4.5) / 2] : [(x + st.x - 4.5) / 2, z];
      B.box(glassT, hor ? 2.4 : Math.abs(x - st.x) - 5.9, 2.6, hor ? Math.abs(z - st.z) - 5.9 : 2.4, bxz[0], MET.y - .3, bxz[1]);
      const c = Math.cos(st.ery), sn = Math.sin(st.ery), fx = x + sn * 1.55, fz = z + c * 1.55;
      B.box(M.dark, 1.8, 2.4, .08, fx, 0, fz, st.ery);
      signAt('M  ·  Metro', fx + sn * .02, 3, fz + c * .02, st.ery, { width: 2.6, ratio: .3, bg: '#7b3fb0', fg: '#ffffff', size: .5, glowy: true });
      solid(x, z, 3.2, 3, MET.y, '#8b5cf6');
      st.ix = x + sn * 2.6; st.iz = z + c * 2.6;
      interact('metro-' + st.id, st.ix, st.iz, 2.2, `Metro · ${st.name} station: take the metro`, 'transit', { mode: 'metro', stop: st.id, noSpot: true });
      beacon(st.ix, 2.4, st.iz, '#a78bfa'); }
  }
  ctx.transit = {
    loop: [[RX0, RZ0], [RX1, RZ0], [RX1, RZ1], [RX0, RZ1]], corner: 5, lane: 1.8, halfWidth: RH,
    zebras, stops, metro: { ...MET, stations },
  };
  ctx.bins = A.bins;
  // nothing may stand on the new carriageways (hand-placed trees and their trunks from earlier)
  const onRoad = (x, z, pad) => (Math.abs(z - RZ0) < RH + pad || Math.abs(z - RZ1) < RH + pad) && x > RX0 - RH - pad && x < RX1 + RH ||
    Math.abs(x - RX0) < RH + pad && z > RZ0 - RH - pad && z < RZ1 + RH + pad;
  for (let i = env.veg.trees.length - 1; i >= 0; i--) { const t = env.veg.trees[i]; if (onRoad(t.x, t.z, 2.6)) env.veg.trees.splice(i, 1); }
  ctx.colliders.circles = ctx.colliders.circles.filter(c => c.keep || !onRoad(c.x, c.z, .2));

  /* ---------- trees everywhere else, kept off paths and buildings ---------- */
  const clear = (x, z, pad = 1.5) => {
    for (const p of ctx.paths) { const dx = p.bx - p.ax, dz = p.bz - p.az, L = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - p.ax) * dx + (z - p.az) * dz) / L)); if (Math.hypot(x - p.ax - dx * t, z - p.az - dz * t) < p.w / 2 + pad) return false; }
    for (const b of ctx.colliders.boxes) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return false;
    for (const c of ctx.colliders.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
    for (const zn of [[0, 0, 18], [-57, 0, 18], [0, 78, 17], [-46, 44, 16], [44, 61, 18], [0, -68, 0], [-68, -46, 13], [68, -46, 13], [-55, 27, 7.5], [-28, 47, 4]]) if (Math.hypot(x - zn[0], z - zn[1]) < zn[2]) return false;
    if (Math.abs(x) < 46 && z < -39 && z > -98) return false;   // campus interior: only the planted trees
    if (x > 30 && x < 76 && Math.abs(z) < 40) return false;     // the avenue's buildings and forecourts
    return true;
  };
  const ring = hi ? 260 : 150;
  for (let i = 0; i < ring; i++) { const a = Math.random() * PI * 2, r = 99 + Math.random() * 26; env.addTree(Math.cos(a) * r, Math.sin(a) * r, 1 + Math.random() * .9); }
  let placed = 0;
  for (let i = 0; i < 4000 && placed < (hi ? 120 : 70); i++) {
    const x = (Math.random() - .5) * 190, z = (Math.random() - .5) * 190;
    if (Math.hypot(x, z) > 93 || !clear(x, z, 2.2)) continue;
    tree(x, z, .8 + Math.random() * .6); placed++;
  }
  // shrubs scattered on the lawns
  for (let i = 0, n = 0; i < 3000 && n < (hi ? 90 : 40); i++) { const x = (Math.random() - .5) * 190, z = (Math.random() - .5) * 190; if (Math.hypot(x, z) > 92 || !clear(x, z, 1.2)) continue; env.addTree(x, z, .5 + Math.random() * .4, 'bush'); n++; }
  env.buildTrees();
  env.scatter(hi ? 2600 : 900, (x, z) => clear(x, z, .6));
  env.veg.scatterFlowers(flowerPts);

  build();
  ctx.places = { offices, kiosks };
  return ctx;
}

// small cone pointing along +x (duck bill), kept separate to avoid an import cycle in the batch helpers
function ConeGeometryShim() { const g = new CylinderGeometry(0, .06, .16, 8); g.rotateZ(-PI / 2); g.scale(1, .5, 1); return g; }
