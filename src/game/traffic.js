// Bengaluru-style street life on Chandapura Road (the loop around the plaza): autos, scooters, cars and BMTC buses
// driving on the left in both directions, buses that stop at their stops, and a metro train that
// shuttles along the elevated viaduct. Vehicles brake (and honk) for anyone walking in their lane.
// Each vehicle is a handful of merged meshes (one per material), so the whole fleet stays cheap.
import { Group, Mesh, BoxGeometry, CylinderGeometry, SphereGeometry, MeshStandardMaterial, MeshPhysicalMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow, sign } from './kit.js';

/* ---------- a path with rounded corners, sampled so position and heading can be read at any s ---------- */
function makeTrack(pts, r, closed) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (!closed && (i === 0 || i === n - 1)) { out.push(p); continue; }
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const p1 = [p[0] - (p[0] - a[0]) / l1 * r, p[1] - (p[1] - a[1]) / l1 * r], p2 = [p[0] + (b[0] - p[0]) / l2 * r, p[1] + (b[1] - p[1]) / l2 * r];
    for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; out.push([u * u * p1[0] + 2 * u * t * p[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * p[1] + t * t * p2[1]]); }
  }
  if (closed) out.push(out[0]);
  const S = [0];
  for (let i = 1; i < out.length; i++) S.push(S[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  return { p: out, S, L: S[S.length - 1], closed };
}
function at(T, s, o) {
  if (T.closed) s = ((s % T.L) + T.L) % T.L; else s = Math.max(0, Math.min(T.L, s));
  let lo = 0, hi = T.S.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T.S[m] <= s) lo = m; else hi = m; }
  const a = T.p[lo], b = T.p[hi], L = T.S[hi] - T.S[lo] || 1, f = (s - T.S[lo]) / L;
  o.x = a[0] + (b[0] - a[0]) * f; o.z = a[1] + (b[1] - a[1]) * f; o.dx = (b[0] - a[0]) / L; o.dz = (b[1] - a[1]) / L;
  return o;
}
// nearest point on the track: s along it and the signed sideways offset (+ = left of the direction of s)
function project(T, x, z) {
  let best = 1e9, bs = 0, blat = 0;
  for (let i = 0; i < T.p.length - 1; i++) {
    const a = T.p[i], b = T.p[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)), px = a[0] + dx * t, pz = a[1] + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; const L = Math.sqrt(L2); bs = T.S[i] + t * L; blat = ((x - px) * dz - (z - pz) * dx) / L; }
  }
  return { s: bs, lat: blat, d: best };
}

/* ---------- vehicle models (facing +z) ---------- */
const box = (w, h, d, x, y, z) => new BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const wheel = (r, w, x, y, z) => new CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, y, z);
function assemble(parts, shadows) {
  const by = new Map();
  for (const [g, m] of parts) { if (!by.has(m)) by.set(m, []); by.get(m).push(g.index ? g : g); }
  const grp = new Group();
  for (const [m, gs] of by) {
    const mesh = new Mesh(mergeGeometries(gs.map(g => g.toNonIndexed())), m);
    mesh.castShadow = shadows; grp.add(mesh);
  }
  return grp;
}

export function createTraffic(scene, transit, quality) {
  const hi = quality.level === 'high', shadows = quality.shadows;
  const std = (color, rough = .6, metal = 0) => new MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const paintCache = new Map();
  const paint = color => {
    if (!paintCache.has(color)) paintCache.set(color, hi ? new MeshPhysicalMaterial({ color, roughness: .35, metalness: .5, clearcoat: 1, clearcoatRoughness: .08 }) : std(color, .35, .45));
    return paintCache.get(color);
  };
  const MT = {
    glass: std('#1a2128', .08, .6), tyre: std('#141414', .9), black: std('#1c1c1e', .6), chrome: std('#c9cdd1', .25, .9),
    head: glow('#fff4d6', .5, 3.2), tail: glow('#ff3324', .5, 2.4), seat: std('#2a2a2a', .8), skin: std('#8d5a3b', .6),
    khaki: std('#b9a27a', .8), cream: std('#efe6c8', .55), roof: std('#c8c8c4', .6), steel: std('#e6e8ea', .3, .7), purple: std('#7b3fb0', .4, .2),
  };

  function car(color) {
    const p = paint(color);
    const parts = [
      [box(1.74, .62, 4.1, 0, .3, 0), p], [box(1.56, .5, 2.1, 0, .92, -.15), MT.glass], [box(1.52, .08, 1.9, 0, 1.42, -.2), p],
      [box(1.78, .18, .14, 0, .32, 2.05), MT.black], [box(1.78, .18, .14, 0, .32, -2.05), MT.black],
      [box(.34, .12, .05, .6, .74, 2.06), MT.head], [box(.34, .12, .05, -.6, .74, 2.06), MT.head],
      [box(.34, .12, .05, .6, .74, -2.06), MT.tail], [box(.34, .12, .05, -.6, .74, -2.06), MT.tail],
    ];
    for (const x of [-.8, .8]) for (const z of [-1.3, 1.3]) parts.push([wheel(.31, .22, x, .31, z), MT.tyre]);
    return { g: assemble(parts, shadows), len: 4.2, w: 1.8, type: 'car', vmax: 7.5 + Math.random() * 2 };
  }
  function auto() {   // a Bengaluru autorickshaw: green body, yellow top, black canopy, a driver in khaki
    const green = paint('#2f8a3a'), yellow = paint('#f2c21b');
    const parts = [
      [box(1.25, .36, 2.1, 0, .22, -.15), green], [box(1.0, .85, .35, 0, .42, 1.0), yellow], [box(.95, .45, .05, 0, 1.27, .95), MT.glass],
      [box(1.32, .08, 2.05, 0, 1.74, -.15), MT.black], [box(1.32, .95, .08, 0, .82, -1.18), MT.black],
      [box(.06, .48, 1.5, .63, .58, -.35), yellow], [box(.06, .48, 1.5, -.63, .58, -.35), yellow],
      [box(.05, 1.0, .05, .6, .74, .82), MT.black], [box(.05, 1.0, .05, -.6, .74, .82), MT.black],
      [box(1.1, .5, .14, 0, .58, -.85), MT.seat], [box(.44, .5, .3, 0, .82, .42), MT.khaki],
      [new SphereGeometry(.14, 10, 8).translate(0, 1.47, .44), MT.skin], [box(.16, .16, .05, 0, .98, 1.19), MT.head],
      [box(.12, .1, .04, .5, .45, -1.23), MT.tail], [box(.12, .1, .04, -.5, .45, -1.23), MT.tail],
      [wheel(.22, .14, 0, .22, 1.0), MT.tyre], [wheel(.22, .14, .55, .22, -.75), MT.tyre], [wheel(.22, .14, -.55, .22, -.75), MT.tyre],
    ];
    return { g: assemble(parts, shadows), len: 2.7, w: 1.35, type: 'auto', vmax: 6 + Math.random() * 1.5 };
  }
  const shirts = ['#3a6ea5', '#b23a48', '#e0b84c', '#3f7d4e', '#6b4fa0', '#f1f1f1', '#d8763a'];
  function scooter() {
    const body = paint(['#c0392b', '#1f4e8c', '#e7e7e7', '#222222', '#2e8b57'][Math.floor(Math.random() * 5)]);
    const shirt = std(shirts[Math.floor(Math.random() * shirts.length)], .8), helmet = paint(['#111111', '#d32f2f', '#f5f5f5', '#1565c0'][Math.floor(Math.random() * 4)]);
    const parts = [
      [box(.4, .34, 1.15, 0, .3, -.05), body], [box(.42, .72, .16, 0, .38, .56), body], [box(.6, .05, .05, 0, 1.12, .5), MT.black],
      [box(.36, .1, .62, 0, .66, -.22), MT.seat], [box(.42, .6, .28, 0, .78, -.18), shirt], [new SphereGeometry(.17, 12, 10).translate(0, 1.56, -.13), helmet],
      [box(.08, .08, .55, .22, 1.18, .15), shirt], [box(.08, .08, .55, -.22, 1.18, .15), shirt],
      [box(.15, .45, .15, .14, .5, .12), MT.black], [box(.15, .45, .15, -.14, .5, .12), MT.black],
      [box(.14, .12, .04, 0, .86, .65), MT.head], [box(.12, .08, .04, 0, .55, -.62), MT.tail],
      [wheel(.26, .1, 0, .26, .62), MT.tyre], [wheel(.26, .1, 0, .26, -.62), MT.tyre],
    ];
    return { g: assemble(parts, shadows), len: 1.8, w: .75, type: 'scooter', vmax: 8 + Math.random() * 2 };
  }
  function bus(n) {   // a BMTC city bus; the doors are on the left (+x when facing +z)
    const green = paint('#1f7a3c');
    const parts = [
      [box(2.45, 1.1, 10.4, 0, .45, 0), green], [box(2.43, .95, 10.2, 0, 1.55, 0), MT.glass], [box(2.45, .55, 10.4, 0, 2.5, 0), MT.cream],
      [box(2.3, .14, 10.1, 0, 3.05, 0), MT.roof], [box(2.47, .1, 10.42, 0, 1.5, 0), MT.cream],
      [box(.04, 2.0, 1.1, 1.23, .45, 3.7), MT.glass], [box(.04, 2.0, 1.1, 1.23, .45, -.6), MT.glass],
      [box(2.47, .22, .14, 0, .42, 5.2), MT.black], [box(2.47, .22, .14, 0, .42, -5.2), MT.black],
      [box(.36, .16, .05, .85, .85, 5.21), MT.head], [box(.36, .16, .05, -.85, .85, 5.21), MT.head],
      [box(.3, .2, .05, .9, .8, -5.21), MT.tail], [box(.3, .2, .05, -.9, .8, -5.21), MT.tail],
    ];
    for (const x of [-1.05, 1.05]) for (const z of [-3.4, 3.4]) parts.push([wheel(.5, .34, x, .5, z), MT.tyre]);
    const g = assemble(parts, shadows);
    const front = sign(n, { width: 2.1, px: 512, ratio: .16, bg: '#111111', fg: '#ffb020', size: .62, glowy: true });
    front.position.set(0, 2.78, 5.215); g.add(front);
    for (const sd of [-1, 1]) {
      const side = sign('BMTC', { width: 2.4, px: 512, ratio: .22, bg: '#1f7a3c', radius: 0, fg: '#ffffff', size: .75 });
      side.position.set(sd * 1.232, .98, -2.4); side.rotation.y = sd * Math.PI / 2; g.add(side);
    }
    return { g, len: 10.5, w: 2.45, type: 'bus', vmax: 6.5, route: n };
  }
  function metroCar(head) {
    const parts = [
      [box(2.8, 2.9, 10, 0, .5, 0), MT.steel], [box(2.82, .35, 10.02, 0, 1.05, 0), MT.purple], [box(2.83, .95, 9.2, 0, 1.85, 0), MT.glass],
      [box(2.6, .22, 9.8, 0, 3.4, 0), MT.roof], [box(2.2, .5, 1.8, 0, 0, 3.5), MT.black], [box(2.2, .5, 1.8, 0, 0, -3.5), MT.black],
      [box(.05, 2.0, 1.3, 1.41, .55, 2), MT.glass], [box(.05, 2.0, 1.3, 1.41, .55, -2), MT.glass],
      [box(.05, 2.0, 1.3, -1.41, .55, 2), MT.glass], [box(.05, 2.0, 1.3, -1.41, .55, -2), MT.glass],
    ];
    if (head) parts.push([box(2.82, 1.2, .1, 0, 1.75, 5.0), MT.glass], [box(2.82, 1.25, .12, 0, .5, 5.0), MT.purple],
      [box(.4, .14, .05, .9, 1.2, 5.06), MT.head], [box(.4, .14, .05, -.9, 1.2, 5.06), MT.head]);
    return assemble(parts, shadows);
  }

  /* ---------- the road traffic ---------- */
  const road = makeTrack(transit.loop, transit.corner, true), LANE = transit.lane;
  const stopS = transit.stops.map(st => ({ id: st.id, s: project(road, st.x, st.z).s }));
  const plan = quality.level === 'low'
    ? { f: ['bus', 'auto', 'car', 'scooter'], r: ['bus', 'car', 'auto', 'scooter'] }
    : hi ? { f: ['bus', 'auto', 'car', 'scooter', 'car', 'auto', 'scooter', 'car'], r: ['bus', 'car', 'auto', 'scooter', 'car', 'auto', 'scooter', 'car'] }
      : { f: ['bus', 'auto', 'car', 'scooter', 'car', 'auto'], r: ['bus', 'car', 'auto', 'scooter', 'car', 'scooter'] };
  const colors = ['#f4f4f2', '#b8bcc2', '#c62828', '#1e3a6b', '#5b6168', '#111316', '#f4f4f2', '#8a1c2b'];
  const vehicles = [];
  let routeNo = 0;
  for (const lane of [1, -1]) {
    const list = lane > 0 ? plan.f : plan.r, gap = road.L / list.length;
    list.forEach((type, i) => {
      const v = type === 'bus' ? bus('Chandapura') : type === 'car' ? car(colors[(i * 3 + (lane > 0 ? 0 : 1)) % colors.length]) : type === 'auto' ? auto() : scooter();
      Object.assign(v, { lane, s: (i * gap + (lane < 0 ? gap / 2 : 0) + Math.random() * 4) % road.L, v: 0, honk: 0, dwell: 0, served: null });
      scene.add(v.g); vehicles.push(v);
    });
  }
  const rideBus = vehicles[0];   // the forward-lane bus doubles as the one you can ride
  const o = { x: 0, z: 0, dx: 0, dz: 0 };
  const fwdDist = (from, to, lane) => { const d = (to - from) * lane; return ((d % road.L) + road.L) % road.L; };
  function place(v) {
    at(road, v.s, o);
    const dx = o.dx * v.lane, dz = o.dz * v.lane, off = LANE * v.lane;
    v.g.position.set(o.x + o.dz * off, 0, o.z - o.dx * off);
    v.g.rotation.y = Math.atan2(dx, dz);
  }

  /* ---------- the metro ---------- */
  const met = transit.metro, rail = makeTrack(met.pts, met.r, false);
  const stS = met.stations.map(st => ({ id: st.id, s: project(rail, st.x, st.z).s }));
  const cars = [metroCar(true), metroCar(false), metroCar(true)];
  cars[2].children.forEach(m => m.geometry.rotateY(Math.PI));
  cars.forEach(c => scene.add(c));
  const train = { s: stS[0].s, v: 0, target: 1, dir: 1, dwell: 4, ride: null };
  const CAR = 10.5;
  function placeTrain() {
    cars.forEach((c, k) => { at(rail, train.s + (1 - k) * CAR, o); c.position.set(o.x, met.y, o.z); c.rotation.y = Math.atan2(o.dx, o.dz); });
  }

  /* ---------- per frame ---------- */
  const status = { blocked: null, onZebra: false, lane: 0 };
  function onZebra(x, z) {
    return transit.zebras.some(zb => zb.along === 'x' ? Math.abs(x - zb.x) < 1.7 && Math.abs(z - zb.z) < 3.7 : Math.abs(z - zb.z) < 1.7 && Math.abs(x - zb.x) < 3.7);
  }
  function update(dt, player) {
    status.blocked = null; status.onZebra = false; status.honk = false;
    let pp = null;
    if (player && player.onStreet) {
      pp = project(road, player.x, player.z);
      status.onZebra = onZebra(player.x, player.z);
    }
    // leaders per lane, by position
    for (const lane of [1, -1]) {
      const L = vehicles.filter(v => v.lane === lane);
      for (const v of L) {
        let target = v.vmax;
        // the vehicle ahead in this lane
        let gap = 1e9;
        for (const u of L) if (u !== v) { const d = fwdDist(v.s, u.s, lane) - (v.len + u.len) / 2; if (d < gap) gap = d; }
        if (gap < 16) target = Math.min(target, Math.max(0, (gap - 2.2) * .9));
        // buses stop at every stop on their side of the road
        if (v.type === 'bus' && lane > 0 && !v.script) {
          for (const st of stopS) {
            const d = fwdDist(v.s, st.s, 1);
            if (d < 14 && v.served !== st.id) { target = Math.min(target, Math.max(.4, d * .7)); if (d < .4) { v.s = st.s; v.v = 0; v.dwell = 3.5; v.served = st.id; } }
          }
          if (v.dwell > 0) { v.dwell -= dt; target = 0; }
        }
        // someone walking in this lane: slow down, stop short of them, honk
        if (pp && !v.script) {
          const inLane = pp.d < 6 && Math.abs(pp.lat) < transit.halfWidth - .05 && Math.abs(pp.lat - LANE * lane) < (v.w / 2 + .55);
          const d = fwdDist(v.s, pp.s, lane);
          if (inLane && d < v.len / 2 + 14) {
            const room = d - v.len / 2 - 1.7;
            target = Math.min(target, Math.max(0, room * 1.3));
            if (room < .25) v.v = 0;
            if (d < v.len / 2 + 11) { status.blocked = v; status.lane = lane; }
            if (d < v.len / 2 + 9 && v.honk <= 0 && !status.onZebra) { v.honk = 4; status.honk = true; }
          }
        }
        v.honk -= dt;
        if (v.script) {   // the bus you are riding
          const sc = v.script, left = fwdDist(v.s, sc.to, 1);
          if (sc.wait > 0) { sc.wait -= dt; target = 0; }
          else target = left < .3 && v.v < .5 ? 0 : Math.min(sc.vmax, Math.max(1.2, Math.sqrt(2 * 2.2 * left)));
          if (sc.wait <= 0 && left < .3 && v.v < .6) { v.s = sc.to; v.v = 0; v.script = null; v.served = sc.stopId; v.dwell = 2; sc.done = true; }
        }
        const acc = target > v.v ? 2.4 : 6.5;
        v.v += Math.max(-acc * dt, Math.min(acc * dt, target - v.v));
        if (v.v < 0) v.v = 0;
      }
    }
    for (const v of vehicles) { v.s = ((v.s + v.v * dt * v.lane) % road.L + road.L) % road.L; place(v); }

    // the train: station to station, waiting a few seconds at each
    if (train.dwell > 0) { train.dwell -= dt; train.v = 0; }
    else {
      const goal = train.ride ? train.ride.to : stS[train.target].s, rem = goal - train.s, dir = Math.sign(rem) || 1;
      const vmax = train.ride ? 17 : 11, want = Math.min(vmax, Math.sqrt(2 * 1.3 * Math.abs(rem)));
      train.v += Math.max(-2 * dt, Math.min(1.3 * dt, want - train.v));
      train.s += dir * Math.min(train.v * dt, Math.abs(rem));
      if (Math.abs(rem) < .05) {
        train.v = 0; train.dwell = 5;
        if (train.ride) { train.ride.done = true; train.ride = null; train.dwell = 3; train.target = stS.findIndex(x => Math.abs(x.s - train.s) < .5); }
        // ping-pong through the stations
        const i = train.target;
        if (i >= stS.length - 1) train.dir = -1; else if (i <= 0) train.dir = 1;
        train.target = Math.max(0, Math.min(stS.length - 1, i + train.dir));
      }
    }
    placeTrain();
    return status;
  }

  // keep people out of the bodywork: push a point out of any vehicle's footprint
  const lp = new Vector3();
  function collide(p, R) {
    for (const v of vehicles) {
      const gx = v.g.position.x, gz = v.g.position.z;
      if (Math.abs(p.x - gx) > 7 || Math.abs(p.z - gz) > 7) continue;
      const c = Math.cos(v.g.rotation.y), s = Math.sin(v.g.rotation.y);
      lp.set(p.x - gx, 0, p.z - gz);
      const lx = lp.x * c - lp.z * s, lz = lp.x * s + lp.z * c, hx = v.w / 2 + R, hz = v.len / 2 + R;
      if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
        const nx = hx - Math.abs(lx) < hz - Math.abs(lz) ? Math.sign(lx || 1) * hx : lx, nz = hx - Math.abs(lx) < hz - Math.abs(lz) ? lz : Math.sign(lz || 1) * hz;
        p.x = gx + nx * c + nz * s; p.z = gz - nx * s + nz * c;
      }
    }
  }

  /* ---------- rides ---------- */
  function rideBusFrom(fromId, toId) {
    const a = stopS.find(x => x.id === fromId), b = stopS.find(x => x.id === toId), v = rideBus;
    v.s = a.s; v.v = 0; v.dwell = 0;
    const span = fwdDist(a.s, b.s, 1);
    // anyone in the bus's lane along the way drops back behind it, so the ride is clear
    vehicles.filter(u => u.lane === 1 && u !== v).forEach((u, k) => { if (fwdDist(a.s, u.s, 1) < span + 25) u.s = (a.s - 18 - k * 15 + road.L) % road.L; u.v = 0; });
    v.script = { to: b.s, stopId: toId, vmax: 15, wait: 1.4, done: false };
    place(v);
    return v.script;
  }
  function rideTrain(fromId, toId) {
    const a = stS.find(x => x.id === fromId), b = stS.find(x => x.id === toId);
    train.s = a.s; train.v = 0; train.dwell = 1.6; train.ride = { to: b.s, done: false };
    placeTrain();
    return train.ride;
  }
  // where to look from during a ride
  function rideView(mode, out, fwd) {
    if (mode === 'bus') { at(road, rideBus.s, o); out.copy(rideBus.g.position); fwd.set(o.dx, 0, o.dz); }
    else { at(rail, train.s, o); out.set(o.x, met.y, o.z); fwd.set(o.dx, 0, o.dz).multiplyScalar(train.ride && train.ride.to < train.s ? -1 : 1); }
    return out;
  }

  function skipRide(mode) {
    if (mode === 'bus' && rideBus.script) { const sc = rideBus.script; rideBus.s = sc.to; rideBus.v = 0; rideBus.script = null; rideBus.served = sc.stopId; rideBus.dwell = 2; sc.done = true; place(rideBus); }
    if (mode === 'metro' && train.ride) { train.s = train.ride.to; train.v = 0; train.dwell = 3; train.ride.done = true; train.ride = null; train.target = stS.findIndex(x => Math.abs(x.s - train.s) < .5); placeTrain(); }
  }
  update(0, null);
  return { update, skipRide, collide, rideBusFrom, rideTrain, rideView, vehicles, train, road, project: (x, z) => project(road, x, z), stopS, stS };
}
