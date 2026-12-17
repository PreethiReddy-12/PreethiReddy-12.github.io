// A stylised, fully procedural 3D cartoon of Preethi, modelled on photo.jpg:
// long dark-brown waist-length hair, brown eyes, a cream shirt with navy and brown florals
// (sleeves rolled), black high-waisted wide-leg trousers, white sneakers, a black watch, a thin
// gold necklace with a heart pendant and a small gold ear stud.
// The body is a simple joint hierarchy (no skinning), so every pose is a set of
// joint rotations that the animator blends between.
import {
  Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  SphereGeometry, CapsuleGeometry, CylinderGeometry, LatheGeometry, CircleGeometry,
  BoxGeometry, TorusGeometry, ShapeGeometry, ExtrudeGeometry, TubeGeometry, Shape, PlaneGeometry,
  CatmullRomCurve3, Vector2, Vector3, Quaternion, CanvasTexture, RepeatWrapping,
  SRGBColorSpace, DoubleSide, Color, MathUtils,
} from 'three';

const TAU = Math.PI * 2, _q = new Quaternion();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

function seeded(s) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

/* ---------- fabric: white shirt with navy flowers, brown dahlias and swirls ---------- */
function shirtTexture() {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), rnd = seeded(19);
  g.fillStyle = '#f4ebe6'; g.fillRect(0, 0, N, N);
  const tiled = (x, y, r, fn) => {
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      if (x + dx + r < 0 || x + dx - r > N || y + dy + r < 0 || y + dy - r > N) continue;
      g.save(); g.translate(x + dx, y + dy); fn(r); g.restore();
    }
  };
  const dahlia = r => {
    g.rotate(rnd() * TAU);
    for (let ring = 0; ring < 3; ring++) {
      const rr = r * (1 - ring * .3), n = 14 - ring * 3;
      g.fillStyle = ring % 2 ? '#9a6a55' : '#6e4535';
      for (let i = 0; i < n; i++) {
        g.save(); g.rotate(i / n * TAU + ring * .2);
        g.beginPath(); g.ellipse(0, -rr * .55, rr * .16, rr * .5, 0, 0, TAU); g.fill(); g.restore();
      }
    }
    g.fillStyle = '#4e2f24'; g.beginPath(); g.arc(0, 0, r * .16, 0, TAU); g.fill();
  };
  const bloom = r => {
    g.rotate(rnd() * TAU);
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate(i / 5 * TAU);
      g.fillStyle = '#1c2140'; g.beginPath(); g.ellipse(0, -r * .52, r * .3, r * .5, 0, 0, TAU); g.fill();
      g.strokeStyle = '#f6f1e9'; g.lineWidth = r * .05; g.beginPath(); g.moveTo(0, -r * .2); g.lineTo(0, -r * .78); g.stroke();
      g.restore();
    }
    g.fillStyle = '#f6f1e9'; g.beginPath(); g.arc(0, 0, r * .22, 0, TAU); g.fill();
    g.fillStyle = '#1c2140'; g.beginPath(); g.arc(0, 0, r * .12, 0, TAU); g.fill();
  };
  const swirl = r => {
    g.rotate(rnd() * TAU); g.strokeStyle = '#1c2140'; g.lineWidth = r * .1; g.lineCap = 'round';
    g.beginPath();
    for (let a = 0; a < TAU * 1.6; a += .08) { const rr = r * (1 - a / (TAU * 1.9)); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.stroke(); g.beginPath(); g.moveTo(r, 0); g.quadraticCurveTo(r * 1.6, r * .9, r * 2.2, r * .4); g.stroke();
  };
  for (let i = 0; i < 6; i++) tiled(rnd() * N, rnd() * N, 90 + rnd() * 40, dahlia);
  for (let i = 0; i < 7; i++) tiled(rnd() * N, rnd() * N, 48 + rnd() * 20, bloom);
  for (let i = 0; i < 12; i++) tiled(rnd() * N, rnd() * N, 30 + rnd() * 16, swirl);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function screenTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#0b1020'; g.fillRect(6, 6, 244, 148);
  const rnd = seeded(5), cols = ['#c792ea', '#ffffff', '#fbbf24', '#6ee7a8', '#8ab4f8'];
  for (let y = 18, i = 0; y < 150; y += 12, i++) {
    let x = 16 + (i % 4 > 1 ? 14 : 0);
    for (let k = 0; k < 4 && x < 230; k++) { const w = 12 + rnd() * 46; g.fillStyle = cols[(i + k) % cols.length]; g.globalAlpha = .9; g.fillRect(x, y, w, 5); x += w + 7; }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

/* ---------- geometry helpers ---------- */
function limb(r, len, mat, seg = 18) {
  const geo = new CapsuleGeometry(r, len, 6, seg); geo.translate(0, -len / 2, 0);
  const m = new Mesh(geo, mat); m.castShadow = true; return m;
}
// a tube whose radius follows taper(t), used for hair strands, brows, lashes and the necklace
function strand(points, radius, mat, { segs = 40, radial = 10, taper = t => 1 - t * .9, flat = 1 } = {}) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
  const geo = new TubeGeometry(curve, segs, radius, radial, false);
  const pos = geo.attributes.position, v = new Vector3(), c = new Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, c); const k = Math.max(taper(i / segs), .02);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k); v.z *= flat; v.add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  const m = new Mesh(geo, mat); m.castShadow = true; return m;
}
const bothEnds = t => Math.pow(Math.sin(Math.PI * Math.min(Math.max(t, 0), 1)), .55);

/* ---------- the character ---------- */
export function createAvatar({ accent = '#60a5fa', shadows = true } = {}) {
  const fabric = shirtTexture();
  const sleeveFabric = fabric.clone(); sleeveFabric.repeat.set(1, .8); sleeveFabric.needsUpdate = true;
  fabric.repeat.set(1.5, 1.05);

  const M = {
    skin: new MeshPhysicalMaterial({ color: '#d39a74', roughness: .58, sheen: .25, sheenColor: new Color('#ff9f80'), sheenRoughness: .8 }),
    skinShade: new MeshStandardMaterial({ color: '#c0845f', roughness: .6 }),
    hair: new MeshPhysicalMaterial({ color: '#21110b', roughness: .42, sheen: .55, sheenColor: new Color('#7a4a2c'), sheenRoughness: .35, clearcoat: .25, clearcoatRoughness: .4, side: DoubleSide }),
    shirt: new MeshStandardMaterial({ map: fabric, roughness: .78 }),
    sleeve: new MeshStandardMaterial({ map: sleeveFabric, roughness: .78 }),
    collar: new MeshStandardMaterial({ map: fabric, roughness: .78, side: DoubleSide }),
    pants: new MeshStandardMaterial({ color: '#211e1e', roughness: .88 }),
    strap: new MeshStandardMaterial({ color: '#141416', roughness: .45 }),
    watchFace: new MeshStandardMaterial({ color: '#0d0f13', roughness: .08, metalness: .4 }),
    slit: new MeshStandardMaterial({ color: '#0e0d0f', roughness: .9 }),
    lace: new MeshStandardMaterial({ color: '#e2ded6', roughness: .9 }),
    shoe: new MeshStandardMaterial({ color: '#f4f2ee', roughness: .62 }),
    sole: new MeshStandardMaterial({ color: '#e4e0d8', roughness: .75 }),
    gold: new MeshStandardMaterial({ color: '#e5ad45', metalness: 1, roughness: .22 }),
    eyeWhite: new MeshStandardMaterial({ color: '#fbfaf7', roughness: .15 }),
    iris: new MeshStandardMaterial({ color: '#5b341f', roughness: .2 }),
    pupil: new MeshStandardMaterial({ color: '#140b07', roughness: .1 }),
    shine: new MeshBasicMaterial({ color: '#ffffff' }),
    lash: new MeshStandardMaterial({ color: '#1d110c', roughness: .6 }),
    brow: new MeshStandardMaterial({ color: '#2e1a12', roughness: .7 }),
    mouth: new MeshStandardMaterial({ color: '#7e2f38', roughness: .5 }),
    lips: new MeshStandardMaterial({ color: '#c7706d', roughness: .45 }),
    teeth: new MeshStandardMaterial({ color: '#ffffff', roughness: .3 }),
    blush: new MeshBasicMaterial({ color: '#f0766c', transparent: true, opacity: .22, depthWrite: false }),
    button: new MeshStandardMaterial({ color: '#ffffff', roughness: .25 }),
    device: new MeshStandardMaterial({ color: '#262b3a', roughness: .35, metalness: .6 }),
    screen: new MeshBasicMaterial({ color: accent, map: screenTexture() }),
  };

  const root = new Group(); root.name = 'avatar';
  const body = new Group(); root.add(body);            // body bobs/jumps/spins inside root
  const J = {};                                        // joints

  /* hips + legs */
  J.hips = new Group(); J.hips.position.y = 1.29; body.add(J.hips);
  const pelvis = new Mesh(new SphereGeometry(.3, 32, 20), M.pants);
  pelvis.scale.set(1.06, .62, .74); pelvis.position.y = -.1; pelvis.castShadow = true; J.hips.add(pelvis);
  for (const s of [1, -1]) {
    const th = new Group(); th.position.set(.15 * s, -.12, 0); J.hips.add(th);
    th.add(limb(.145, .5, M.pants));
    const kn = new Group(); kn.position.y = -.54; th.add(kn);
    const shin = new Mesh(new CylinderGeometry(.15, .2, .54, 20, 1, true).translate(0, -.24, 0), M.pants);
    shin.material.side = DoubleSide; shin.castShadow = true; kn.add(shin);
    const knee = new Mesh(new SphereGeometry(.15, 18, 12), M.pants); kn.add(knee);
    const ft = new Group(); ft.position.y = -.5; kn.add(ft);
    const shoe = new Mesh(new CapsuleGeometry(.1, .17, 6, 16), M.shoe);
    shoe.rotation.x = Math.PI / 2; shoe.scale.set(1.05, 1, .8); shoe.position.set(0, -.05, .06); shoe.castShadow = true;
    // white sneakers: a chunky sole, laces across the top and a heel tab
    const sole = new Mesh(new CapsuleGeometry(.108, .19, 4, 16), M.sole);
    sole.rotation.x = Math.PI / 2; sole.scale.set(1.1, 1, .42); sole.position.set(0, -.112, .06);
    ft.add(shoe, sole);
    for (let i = 0; i < 4; i++) { const l = new Mesh(new BoxGeometry(.1, .008, .014), M.lace); l.position.set(0, .018 - i * .006, .1 + i * .035); l.rotation.x = -.35; ft.add(l); }
    const tab = new Mesh(new BoxGeometry(.05, .06, .02), M.sole); tab.position.set(0, -.02, -.08); ft.add(tab);
    J[s > 0 ? 'thL' : 'thR'] = th; J[s > 0 ? 'knL' : 'knR'] = kn;
  }

  /* torso */
  J.spine = new Group(); J.hips.add(J.spine);
  const torsoPts = [[.33, -.16], [.335, -.02], [.305, .18], [.285, .36], [.3, .54], [.33, .68], [.335, .76], [.3, .83], [.2, .875], [.09, .895]]
    .map(([r, y]) => new Vector2(r, y));
  const torso = new Mesh(new LatheGeometry(torsoPts, 48), M.shirt);
  torso.scale.z = .7; torso.castShadow = true; J.spine.add(torso);
  // high-waisted trousers: the shirt is tucked in, with a waistband and a button
  const waist = new Mesh(new LatheGeometry([[.345, -.17], [.348, -.05], [.322, .1], [.315, .13]].map(([r, y]) => new Vector2(r, y)), 48), M.pants);
  waist.scale.z = .72; waist.castShadow = true; J.spine.add(waist);
  for (const s of [1, -1]) {
    const pk = [[.17, .1], [.215, .02], [.26, -.08]].map(([x, y]) => [x * s, y, .72 * Math.sqrt(.348 * .348 - x * x) + .006]);
    J.spine.add(strand(pk, .009, M.slit, { taper: () => 1, radial: 5, segs: 10 }));
  }
  const wbtn = new Mesh(new CylinderGeometry(.022, .022, .012, 14), M.gold); wbtn.rotation.x = Math.PI / 2; wbtn.position.set(0, .085, .232); J.spine.add(wbtn);
  const frontZ = (x, y) => {   // front surface of the torso at height y (spine space)
    let r = torsoPts[0].x;
    for (let i = 1; i < torsoPts.length; i++) if (y <= torsoPts[i].y) { const a = torsoPts[i - 1], b = torsoPts[i]; r = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); break; }
    return .7 * Math.sqrt(Math.max(r * r - x * x, 0));
  };
  // V-neck and the big pointed collar: thin shells cut from the same lathe as the torso,
  // so they follow its curve; their outline comes from a canvas alpha mask
  const neckPts = torsoPts.slice(4);                               // y .54 -> .895
  const patch = (rScale, draw, mat) => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); draw(g, 512);
    const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
    const m = new Mesh(new LatheGeometry(neckPts.map(v => new Vector2(v.x * rScale, v.y)), 40, -.9, 1.8), mat(tex));
    m.scale.z = .7; J.spine.add(m); return m;
  };
  // u runs across the front (left to right), v from y .54 (0) up to the neck (1); canvas y is flipped
  const P2 = (u, v) => [u * 512, (1 - v) * 512];
  patch(1.035, (g, N) => {
    g.fillStyle = '#c4835c'; g.beginPath();
    g.moveTo(...P2(.2, 1.02)); g.lineTo(...P2(.5, .16)); g.lineTo(...P2(.8, 1.02)); g.closePath(); g.fill();
  }, tex => new MeshStandardMaterial({ map: tex, alphaTest: .5, roughness: .55, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  const col = patch(1.075, (g, N) => {
    const img = fabric.image;
    for (const s of [1, -1]) {
      g.save(); g.beginPath();
      const pts = [[.5 - .32 * s, 1.03], [.5 - .02 * s, .2], [.5 - .2 * s, .38], [.5 - .5 * s, .5], [.5 - .5 * s, 1.03]];
      pts.forEach(([u, v], i) => (i ? g.lineTo : g.moveTo).call(g, ...P2(u, v))); g.closePath();
      g.clip(); g.drawImage(img, 0, 0, N * .9, N * .9); g.restore();
      g.beginPath(); pts.slice(0, 4).forEach(([u, v], i) => (i ? g.lineTo : g.moveTo).call(g, ...P2(u, v)));
      g.strokeStyle = '#cbbcab'; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke();
    }
  }, tex => new MeshStandardMaterial({ map: tex, alphaTest: .5, roughness: .78, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
  col.castShadow = true;
  [.5, .38, .26, .14].forEach(y => {
    const b = new Mesh(new SphereGeometry(.019, 12, 8), M.button); b.scale.z = .5;
    b.position.set(0, y, frontZ(0, y) + .006); J.spine.add(b);
  });
  // necklace with a little heart pendant, dipping into the V-neck
  const chain = strand([[-.075, .9], [-.07, .84], [-.045, .76], [0, .7], [.045, .76], [.07, .84], [.075, .9]].map(([x, y]) => [x, y, frontZ(x, y) * 1.035 + .01]), .0065, M.gold, { taper: () => 1, radial: 6 });
  const heart = new Group();
  for (const s of [1, -1]) { const lobe = new Mesh(new SphereGeometry(.014, 12, 8), M.gold); lobe.position.set(.009 * s, 0, 0); heart.add(lobe); }
  const tip = new Mesh(new SphereGeometry(.0145, 12, 8), M.gold); tip.scale.set(1, 1.3, 1); tip.position.y = -.012; heart.add(tip);
  heart.position.set(0, .678, frontZ(0, .678) * 1.035 + .014); heart.scale.z = .6;
  J.spine.add(chain, heart);

  /* arms (L = +x = the viewer's right) */
  const hands = [];
  for (const s of [1, -1]) {
    const sh = new Group(); sh.position.set(.335 * s, .74, 0); J.spine.add(sh);
    const cap = new Mesh(new SphereGeometry(.11, 20, 14), M.sleeve); cap.castShadow = true; sh.add(cap);
    sh.add(limb(.095, .42, M.sleeve));
    const el = new Group(); el.position.y = -.47; sh.add(el);
    el.add(limb(.068, .34, M.skin));
    const roll = new Mesh(new CylinderGeometry(.1, .098, .13, 18), M.sleeve); roll.position.y = -.05; roll.castShadow = true; el.add(roll);
    if (s > 0) {   // wristwatch on her left wrist
      const band = new Mesh(new CylinderGeometry(.074, .074, .035, 18), M.strap); band.position.y = -.33; el.add(band);
      const face = new Mesh(new BoxGeometry(.05, .058, .016), M.watchFace); face.position.set(0, -.33, .072); el.add(face);
    }
    const wr = new Group(); wr.position.y = -.42; el.add(wr);
    const palm = new Mesh(new SphereGeometry(.072, 18, 14), M.skin); palm.scale.set(.88, 1.12, .62); palm.position.y = -.06; palm.castShadow = true;
    const thumb = limb(.026, .05, M.skin, 10); thumb.position.set(-.045 * s, -.03, .03); thumb.rotation.z = -.6 * s;
    wr.add(palm, thumb); hands.push(wr);
    J[s > 0 ? 'shL' : 'shR'] = sh; J[s > 0 ? 'elL' : 'elR'] = el; J[s > 0 ? 'wrL' : 'wrR'] = wr;
  }
  // a phone she can hold to her ear (contact pose)
  const phone = new Mesh(new BoxGeometry(.07, .14, .015), M.device); phone.position.set(-.02, -.08, .05); phone.rotation.set(0, 0, .2);
  phone.visible = false; J.wrL.add(phone);

  /* neck + head */
  J.neck = new Group(); J.neck.position.y = .84; J.spine.add(J.neck);
  const neck = new Mesh(new CylinderGeometry(.068, .078, .28, 18), M.skin); neck.position.y = .12; neck.castShadow = true; J.neck.add(neck);
  J.head = new Group(); J.head.position.y = .22; J.head.scale.set(.8, .84, .82); J.neck.add(J.head);

  const R = .37, C = new Vector3(0, .3, .02);
  const hg = new SphereGeometry(R, 56, 40), hp = hg.attributes.position;
  const jaw = y => (y < 0 ? 1 - .2 * Math.pow(-y / R, 1.35) : 1);
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i), k = jaw(y);
    hp.setXYZ(i, x * k, y < 0 ? y * 1.05 : y, z * k);
  }
  hg.computeVertexNormals();
  const head = new Mesh(hg, M.skin); head.position.copy(C); head.castShadow = true; J.head.add(head);
  // point on the face surface (head space) and its outward normal
  const surf = (x, y, lift = 0) => {
    const yy = y < 0 ? y / 1.05 : y, k = jaw(yy);
    const z = k * Math.sqrt(Math.max(R * R - (x / k) * (x / k) - yy * yy, 0));
    const n = new Vector3(x / (k * k), yy, z / (k * k)).normalize();
    return { p: new Vector3(x, y, z).addScaledVector(n, lift).add(C), n };
  };
  const onFace = (obj, x, y, lift = 0) => {
    const { p, n } = surf(x, y, lift); obj.position.copy(p);
    obj.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n); J.head.add(obj); return obj;
  };

  // eyes: a white ellipsoid with an iris/pupil cap that rotates to look around
  const eyes = [];
  for (const s of [1, -1]) {
    const wrap = new Group();
    const ball = new Group(); ball.scale.set(.86, 1.06, .46); wrap.add(ball);
    ball.add(new Mesh(new SphereGeometry(.085, 28, 20), M.eyeWhite));
    const look = new Group(); ball.add(look);
    const irisCap = new Mesh(new SphereGeometry(.0858, 28, 12, 0, TAU, 0, .82), M.iris); irisCap.rotation.x = Math.PI / 2;
    const pupilCap = new Mesh(new SphereGeometry(.0864, 20, 8, 0, TAU, 0, .38), M.pupil); pupilCap.rotation.x = Math.PI / 2;
    look.add(irisCap, pupilCap);
    const sh1 = new Mesh(new CircleGeometry(.017, 16), M.shine); sh1.position.set(.024, .03, .04);
    const sh2 = new Mesh(new CircleGeometry(.008, 12), M.shine); sh2.position.set(-.018, -.022, .04);
    wrap.add(sh1, sh2);
    const lash = strand([[-.072, .04, .03], [-.04, .082, .035], [0, .096, .036], [.045, .086, .032], [.078, .058, .024], [.103, .072, .016]].map(([x, y, z]) => [x * s, y, z]),
      .0115, M.lash, { taper: t => .45 + .55 * Math.sin(Math.PI * Math.min(t * 1.1, 1)), radial: 6 });
    wrap.add(lash);
    onFace(wrap, .132 * s, -.02, -.012);
    eyes.push({ wrap, look });
    // brow
    const bp = [.05, .11, .17, .215].map((x, i) => { const y = [.118, .15, .155, .132][i]; const { p } = surf(x * s, y, .006); return [p.x, p.y, p.z]; });
    J.head.add(strand(bp, .013, M.brow, { taper: t => .55 + .45 * Math.sin(Math.PI * t * .9 + .2), radial: 6 }));
    // cheek blush + ear with a gold stud
    const blush = new Mesh(new CircleGeometry(.058, 24), M.blush); onFace(blush, .205 * s, -.11, .004);
    const ear = new Mesh(new SphereGeometry(.07, 16, 12), M.skin); ear.scale.set(.45, 1, .8); ear.position.set(.355 * s, .28, -.02); J.head.add(ear);
    const stud = new Mesh(new SphereGeometry(.016, 12, 8), M.gold); stud.position.set(.37 * s, .22, .0); J.head.add(stud);
  }
  // nose
  const nose = new Mesh(new SphereGeometry(.03, 16, 12), M.skinShade); nose.scale.set(1.1, .85, .9); onFace(nose, 0, -.085, -.012);
  // smile: lips, open mouth and a strip of teeth
  const smile = new Group();
  const ms = new Shape(); ms.moveTo(-.072, .01); ms.quadraticCurveTo(0, -.085, .072, .01); ms.quadraticCurveTo(0, -.012, -.072, .01);
  const mouthMesh = new Mesh(new ShapeGeometry(ms, 16), M.mouth);
  const ts = new Shape(); ts.moveTo(-.058, .0); ts.quadraticCurveTo(0, -.034, .058, .0); ts.quadraticCurveTo(0, -.016, -.058, .0);
  const teeth = new Mesh(new ShapeGeometry(ts, 12), M.teeth); teeth.position.z = .002;
  const lip = strand([[-.078, .014, 0], [-.04, -.04, .004], [0, -.062, .006], [.04, -.04, .004], [.078, .014, 0]], .011, M.lips, { taper: bothEnds, radial: 6 });
  smile.add(mouthMesh, teeth, lip);
  onFace(smile, 0, -.175, .004);

  /* hair */
  const hairCap = new Mesh(new SphereGeometry(R * 1.07, 48, 24, 0, TAU, 0, 1.28), M.hair);
  hairCap.rotation.x = -.34; hairCap.position.copy(C); hairCap.castShadow = true; J.head.add(hairCap);
  const fr = 1.15;  // open front angle (radians each side) of the side/back hair shell
  const hairShell = new Mesh(new SphereGeometry(R * 1.09, 48, 32, Math.PI / 2 + fr, TAU - 2 * fr, 0, 2.25), M.hair);
  hairShell.position.copy(C); hairShell.castShadow = true; J.head.add(hairShell);
  // side-swept fringe from a slightly off-centre parting
  const onCap = (az, el, lift = 1.085) => {   // az: around from the front, el: up from the equator
    const r = R * lift; return [Math.sin(az) * Math.cos(el) * r + C.x, Math.sin(el) * r + C.y, Math.cos(az) * Math.cos(el) * r + C.z];
  };
  for (const s of [1, -1]) for (const [da, de, rad] of [[0, 0, .05], [.1, -.07, .042], [-.07, .07, .04]]) {
    const pts = [[.08, 1.2], [.42, .95], [.78, .62], [1.05, .3], [1.2, .02], [1.28, -.3]].map(([az, el]) => onCap((az + da) * s * (s > 0 ? .95 : 1.05), el + de));
    J.head.add(strand(pts, rad, M.hair, { taper: t => .55 + .45 * Math.sin(Math.PI * Math.min(t * 1.3, 1)) - t * .3, radial: 8 }));
  }
  // long hair: a back curtain and strands falling over the shoulders (attached to the
  // spine so they rest on the body when the head turns)
  const hairBack = new Group(); hairBack.position.set(0, 1.31, -.05); J.spine.add(hairBack);
  const curtainGeo = new CylinderGeometry(R * .9, .42, 1.42, 40, 16, true, Math.PI / 2, Math.PI);
  curtainGeo.translate(0, -.71, 0);
  const cp = curtainGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {   // uneven, slightly tapered ends
    const y = cp.getY(i), x = cp.getX(i);
    if (y < -1.3) cp.setY(i, y + .06 * Math.abs(Math.sin(x * 23)) - .05 * (1 - Math.abs(x) / .4));
  }
  curtainGeo.computeVertexNormals();
  const curtain = new Mesh(curtainGeo, M.hair); curtain.scale.z = .62; curtain.position.z = -.04; curtain.castShadow = true; hairBack.add(curtain);
  const front = [];
  for (const s of [1, -1]) for (const [dx, len, dz, rad] of [[0, 1, 0, .1], [.06, .88, -.012, .085], [-.04, .8, .012, .075]]) {
    const pts = [[.19, 1.22, .02], [.26, 1.04, .07], [.3, .88, .17], [.29, .7, .245], [.27, .5, .25], [.26, .32, .23], [.25, .14, .2]]
      .map(([x, y, z], i) => [(x + dx * (i / 6)) * s, 1.22 - (1.22 - y) * len, z + dz]);
    const m = strand(pts, rad, M.hair, { taper: t => (1 - Math.pow(t, 2.2) * .9) * (.8 + .2 * Math.min(t * 4, 1)), flat: .42, radial: 12 });
    J.spine.add(m); front.push(m);
  }

  /* props */
  const laptop = new Group(); laptop.position.set(0, 1.42, .62); root.add(laptop);
  const base = new Mesh(new BoxGeometry(.62, .03, .42), M.device); base.castShadow = true; laptop.add(base);
  const lid = new Group(); lid.position.set(0, .015, -.2); laptop.add(lid);
  const lidBox = new Mesh(new BoxGeometry(.62, .4, .025), M.device); lidBox.position.y = .2; lid.add(lidBox);
  const scr = new Mesh(new BoxGeometry(.57, .35, .005), M.screen); scr.position.set(0, .2, .015); lid.add(scr);
  lid.rotation.x = -.25; laptop.scale.setScalar(.001); laptop.visible = false;

  /* hobby props, held while she walks around (see setHobby) */
  const hob = {};
  { // a smartphone held in both hands for photos: screen towards her, camera lens facing the scene
    const g = new Group(); g.position.set(.06, -.13, .02); g.rotation.set(0, 0, .15);
    g.add(new Mesh(new BoxGeometry(.075, .155, .012), M.device));
    const sc = new Mesh(new PlaneGeometry(.066, .142), M.screen); sc.position.z = .0065; g.add(sc);
    const lens = new Mesh(new CylinderGeometry(.009, .009, .004, 12), M.pupil); lens.rotation.x = Math.PI / 2; lens.position.set(-.022, .06, -.007); g.add(lens);
    const flash = new Mesh(new SphereGeometry(.03, 10, 8), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
    flash.position.set(-.022, .06, -.03); g.add(flash);
    g.visible = false; J.wrR.add(g); hob.photo = g; hob.flash = flash;
  }
  { // an open notebook in her left hand and a pen in her right
    const g = new Group(); g.position.set(-.02, -.16, .03); g.rotation.set(0, 0, -.2);
    const cover = new Mesh(new BoxGeometry(.3, .22, .012), new MeshStandardMaterial({ color: '#7a3b2a', roughness: .7 })); g.add(cover);
    const pages = new Mesh(new BoxGeometry(.28, .2, .014), new MeshStandardMaterial({ color: '#f6f1e6', roughness: .9 })); pages.position.z = .006; g.add(pages);
    for (let i = 0; i < 5; i++) { const l = new Mesh(new PlaneGeometry(.1, .004), new MeshBasicMaterial({ color: '#7d8aa8' })); l.position.set(.065, .06 - i * .03, .0135); g.add(l); }
    g.visible = false; J.wrL.add(g); hob.write = g;
    const pen = new Mesh(new CylinderGeometry(.006, .004, .15, 8), new MeshStandardMaterial({ color: '#1d2340', roughness: .3, metalness: .4 }));
    pen.position.set(0, -.13, .03); pen.rotation.x = .5; pen.visible = false; J.wrR.add(pen); hob.pen = pen;
  }
  { // a galvanised watering can hanging from her right hand
    const g = new Group(); g.position.set(0, -.12, 0);
    const tin = new MeshStandardMaterial({ color: '#9fb0b8', roughness: .4, metalness: .85 });
    const body = new Mesh(new CylinderGeometry(.1, .11, .2, 20), tin); body.position.y = -.14; g.add(body);
    const handle = new Mesh(new TorusGeometry(.07, .012, 6, 16, Math.PI), tin); handle.rotation.y = Math.PI / 2; handle.position.y = -.04; g.add(handle);
    const spout = new Mesh(new CylinderGeometry(.012, .022, .24, 8), tin); spout.position.set(0, -.1, .15); spout.rotation.x = .9; g.add(spout);
    const stream = new Mesh(new CylinderGeometry(.01, .025, .5, 8, 1, true).translate(0, -.25, 0), new MeshBasicMaterial({ color: '#cfe9ff', transparent: true, opacity: 0, depthWrite: false }));
    stream.position.set(0, -.02, .25); g.add(stream);
    g.visible = false; J.wrR.add(g); hob.garden = g; hob.stream = stream;
  }
  { // a closed laptop carried at her side while walking (she opens it when she stops)
    const g = new Group(); g.position.set(0, -.16, .02);
    g.add(new Mesh(new BoxGeometry(.03, .24, .34), M.device));
    g.visible = false; J.wrR.add(g); hob.freelance = g;
  }

  { // an empty takeaway cup (and a paper plate) in her left hand, on the way to a dustbin
    const paper = new MeshStandardMaterial({ color: '#f4efe6', roughness: .85 });
    const g = new Group(); g.position.set(0, -.13, .04);
    const cup = new Mesh(new CylinderGeometry(.05, .038, .13, 12), paper); g.add(cup);
    const sleeve = new Mesh(new CylinderGeometry(.051, .046, .05, 12), new MeshStandardMaterial({ color: '#8a5a3c', roughness: .8 })); sleeve.position.y = -.01; g.add(sleeve);
    const lid = new Mesh(new CylinderGeometry(.053, .053, .015, 12), new MeshStandardMaterial({ color: '#3b2a22', roughness: .6 })); lid.position.y = .072; g.add(lid);
    const plate = new Group(); plate.position.set(.02, -.09, .1); plate.rotation.x = .35;
    plate.add(new Mesh(new CylinderGeometry(.14, .12, .012, 16), paper));
    const crumple = new Mesh(new SphereGeometry(.04, 6, 5), new MeshStandardMaterial({ color: '#e9dfc8', roughness: 1, flatShading: true })); crumple.position.set(.03, .03, 0); plate.add(crumple);
    g.add(plate); g.visible = false; J.wrL.add(g); hob.carry = g; hob.plate = plate;
  }

  if (!shadows) root.traverse(o => { o.castShadow = false; });

  /* ---------- poses: target joint rotations, some animated by time ---------- */
  const rest = { hips: [0, 0, 0], spine: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
    shL: [0, 0, .12], elL: [-.16, 0, 0], wrL: [0, 0, 0], shR: [0, 0, -.12], elR: [-.16, 0, 0], wrR: [0, 0, 0],
    thL: [0, 0, .02], knL: [0, 0, 0], thR: [0, 0, -.02], knR: [0, 0, 0] };
  const wave = (t, side = 1) => {
    const w = Math.sin(t * 9) * .32;
    return side > 0 ? { shL: [-.25, 0, 1.3], elL: [0, 0, 1.75 + w], wrL: [0, 0, w * .4] }
      : { shR: [-.25, 0, -1.3], elR: [0, 0, -1.75 - w], wrR: [0, 0, -w * .4] };
  };
  const hipHand = { shR: [.07, -.09, -.76], elR: [-.39, 0, 1.4], wrR: [0, 0, .25] };
  const hipHandL = { shL: [.02, .15, .76], elL: [-.03, 0, -1.41], wrL: [0, 0, -.25] };
  const P = {
    idle: () => ({}),
    hip: () => ({ ...hipHand, head: [0, 0, -.05], spine: [0, 0, .02] }),
    wave: t => ({ ...wave(t, 1), ...hipHand, head: [0, 0, .1], spine: [0, 0, -.03] }),
    think: () => ({ shL: [-1.12, 0, -.19], elL: [-2.11, 0, -.55], wrL: [.3, 0, 0], shR: [-.47, .01, .27], elR: [-1.43, 0, 1.22],
      head: [.06, .08, .14], spine: [0, 0, .02] }),
    point: () => ({ shR: [-.6, 0, -.72], elR: [-.1, 0, 0], ...hipHandL,
      head: [.22, -.32, .05], spine: [.04, -.12, 0] }),
    present: t => ({ shL: [-.62, 0, .62 + Math.sin(t * 1.6) * .05], elL: [-.5, 0, 0], shR: [-.62, 0, -.62 - Math.sin(t * 1.6) * .05], elR: [-.5, 0, 0],
      head: [-.06, 0, 0] }),
    laptop: t => ({ shL: [-.6, 0, 0], elL: [-.31 + Math.sin(t * 14) * .05, 0, -.42], shR: [-.6, 0, 0], elR: [-.31 + Math.sin(t * 14 + 2) * .05, 0, .42],
      head: [.28, 0, 0], neck: [.08, 0, 0] }),
    explain: t => ({ ...P.laptop(t), head: [.02 + Math.sin(t * 1.7) * .03, Math.sin(t * 1.1) * .14, Math.sin(t * .8) * .04], neck: [0, 0, 0], spine: [0, Math.sin(t * .9) * .04, 0] }),
    walk: t => {
      const s = Math.sin(t * 5.2);
      return { thL: [-s * .42, 0, 0], knL: [Math.max(0, s) * .7, 0, 0], thR: [s * .42, 0, 0], knR: [Math.max(0, -s) * .7, 0, 0],
        shL: [s * .38, 0, .1], elL: [-.35, 0, 0], shR: [-s * .38, 0, -.1], elR: [-.35, 0, 0], spine: [.05, s * .06, 0], head: [0, -s * .04, 0] };
    },
    call: t => ({ shL: [.05, -.53, 1.99], elL: [.23, 0, 2.06], wrL: [0, -.4, 0], ...wave(t, -1), head: [0, .05, .18] }),
    fly: () => ({ shL: [0, 0, 1.15], elL: [0, 0, .3], shR: [0, 0, -1.15], elR: [0, 0, -.3], thL: [-.55, 0, 0], knL: [1.05, 0, 0], thR: [.15, 0, 0], knR: [.45, 0, 0],
      spine: [.08, 0, 0], head: [-.12, 0, 0] }),
    cheer: () => ({ shL: [0, 0, 2.7], elL: [0, 0, .3], shR: [0, 0, -2.7], elR: [0, 0, -.3], head: [-.15, 0, 0] }),
    // relaxed, hands in pockets (like the portrait)
    pockets: t => ({ shL: [.14, 0, .24], elL: [-.9, 0, -.6], wrL: [0, 0, 0], shR: [.14, 0, -.24], elR: [-.9, 0, .6], wrR: [0, 0, 0],
      head: [0, 0, -.06 + Math.sin(t * .6) * .03], spine: [0, 0, .015] }),
    // seated at a café table, hands resting on it
    sit: () => ({ thL: [-1.5, 0, .05], knL: [1.45, 0, 0], thR: [-1.5, 0, -.05], knR: [1.45, 0, 0],
      shL: [-.75, 0, .12], elL: [-.9, 0, -.25], shR: [-.75, 0, -.12], elR: [-.9, 0, .25], spine: [-.05, 0, 0], head: [.05, 0, 0] }),
    // seated and talking: one hand gestures while she explains
    talk: t => ({ thL: [-1.5, 0, .05], knL: [1.45, 0, 0], thR: [-1.5, 0, -.05], knR: [1.45, 0, 0],
      shL: [-.75, 0, .12], elL: [-.9, 0, -.25], shR: [-.9 + Math.sin(t * 2.2) * .12, 0, -.3], elR: [-1.2 + Math.sin(t * 3.1) * .25, 0, .5],
      wrR: [0, Math.sin(t * 2.6) * .3, 0], spine: [-.02, Math.sin(t * .9) * .05, 0], head: [.02, Math.sin(t * 1.1) * .12, Math.sin(t * .7) * .05] }),
    // game locomotion: st.phase is advanced by the controller from the distance walked
    gWalk: () => {
      const s = Math.sin(st.phase), c = Math.cos(st.phase);
      return { thL: [-s * .5, 0, .02], knL: [Math.max(0, -c) * .85 + .05, 0, 0], thR: [s * .5, 0, -.02], knR: [Math.max(0, c) * .85 + .05, 0, 0],
        shL: [s * .45, 0, .14], elL: [-.3, 0, 0], shR: [-s * .45, 0, -.14], elR: [-.3, 0, 0], spine: [.04, s * .07, 0], head: [-.02, -s * .05, 0],
        hips: [0, -s * .05, 0] };
    },
    gRun: () => {
      const s = Math.sin(st.phase), c = Math.cos(st.phase);
      return { thL: [-s * .85 - .15, 0, .03], knL: [Math.max(0, -c) * 1.6 + .2, 0, 0], thR: [s * .85 - .15, 0, -.03], knR: [Math.max(0, c) * 1.6 + .2, 0, 0],
        shL: [s * .9, 0, .2], elL: [-1.3, 0, 0], shR: [-s * .9, 0, -.2], elR: [-1.3, 0, 0], spine: [.2, s * .1, 0], head: [-.14, -s * .06, 0],
        hips: [0, -s * .08, 0] };
    },
    gJump: () => ({ thL: [-.9, 0, .05], knL: [1.4, 0, 0], thR: [.2, 0, -.05], knR: [.5, 0, 0], shL: [-.4, 0, 1.25], elL: [-.3, 0, .4], shR: [-.4, 0, -1.25], elR: [-.3, 0, -.4],
      spine: [.08, 0, 0], head: [-.12, 0, 0] }),
    gFall: () => ({ thL: [-.35, 0, .08], knL: [.45, 0, 0], thR: [-.1, 0, -.08], knR: [.3, 0, 0], shL: [0, 0, 1.6], elL: [0, 0, .3], shR: [0, 0, -1.6], elR: [0, 0, -.3],
      head: [.08, 0, 0] }),
  };

  /* ---------- animation state ---------- */
  const st = {
    pose: 'idle', hobby: null, snap: 0, carry: null, toss: 0, look: new Vector2(), lookT: new Vector2(), blink: 1, nextBlink: 1.5, blinkT: 0,
    jump: 0, spin: 0, travel: 0, hairVel: 0, phase: 0, poseSpeed: 0, lastY: 0, props: { laptop: 0, phone: 0 },
  };
  const cur = {}; for (const k in rest) cur[k] = rest[k].slice();

  function setPose(name) { if (P[name]) st.pose = name; }
  // a hobby she keeps doing while she walks: 'photo' | 'write' | 'garden' | 'freelance' | null
  function setHobby(name) { st.hobby = name || null; }
  function setCarry(kind) { st.carry = kind || null; }
  function toss() { st.toss = 1; }
  function handWorld(out) { return J.wrL.getWorldPosition(out); }
  // camera shutter: raise the phone and flash (main.js grabs the picture)
  function snap() { st.snap = 1; }
  const FREE = new Set(['idle', 'pockets', 'gWalk', 'gRun', 'gJump', 'gFall']);
  // arm poses for each hobby, layered over the walk (moving) or the standing pose
  const H = {
    photo: (t, moving) => moving
      ? { shR: [-1.05, 0, .42], elR: [-1.55, 0, 0], wrR: [.1, 0, 0], shL: [-1.05, 0, -.42], elL: [-1.55, 0, 0], head: [.22, 0, 0] }
      : { shR: [-1.55, 0, .42], elR: [-1.3, 0, 0], wrR: [-.1, 0, 0], shL: [-1.55, 0, -.42], elL: [-1.3, 0, 0], head: [.05, 0, 0] },
    write: (t, moving) => ({ shL: [-1.0, 0, -.3], elL: [-1.25, 0, 0], wrL: [0, 0, 0],
      shR: [-.95, 0, .38], elR: [-1.35 + (moving ? 0 : Math.sin(t * 9) * .06), 0, 0], wrR: [0, moving ? 0 : Math.sin(t * 13) * .25, 0], head: [.3, 0, 0], neck: [.1, 0, 0] }),
    garden: (t, moving) => moving ? { shR: [Math.sin(st.phase) * -.2, 0, -.18], elR: [-.15, 0, 0], wrR: [0, 0, 0] }
      : { shR: [-.75, 0, -.12], elR: [-.25, 0, 0], wrR: [.75 + Math.sin(t * 2) * .08, 0, 0], head: [.25, 0, 0] },
    freelance: (t, moving) => moving ? { shR: [Math.sin(st.phase) * -.25, 0, -.2], elR: [-.2, 0, 0] } : null,
  };
  // x/y in [-1, 1]: where the pointer is relative to the head (right/up positive)
  function lookAt(x, y) { st.lookT.set(MathUtils.clamp(x, -1, 1), MathUtils.clamp(y, -1, 1)); }
  function react() { st.jump = 1; st.spin = 1; }
  function setAccent(hex) { M.screen.color.set(hex); }

  function update(dt, t, { reduce = false, worldVelY = 0 } = {}) {
    let pose = st.travel > 0 ? P.fly(t) : st.jump > .25 ? P.cheer(t) : P[st.pose](reduce ? 0 : t);
    const moving = st.pose === 'gWalk' || st.pose === 'gRun';
    const doing = st.hobby && FREE.has(st.pose) && st.travel <= 0 && st.jump <= .25 ? st.hobby : null;
    // freelancing: when she stops, she opens the laptop and types
    if (doing === 'freelance' && !moving && !/^g(Jump|Fall)$/.test(st.pose)) pose = P.laptop(t);
    else if (doing) { const ov = H[doing](t, moving); if (ov) pose = { ...pose, ...ov }; }
    if (doing === 'photo' && st.snap > 0) pose = { ...pose, ...H.photo(t, false) };
    if ((st.carry || st.toss > 0) && FREE.has(st.pose) && st.travel <= 0) {
      const p = 1 - st.toss, sw = st.toss > 0 ? Math.sin(Math.min(p / .6, 1) * Math.PI) : 0;
      pose = { ...pose, shL: [-.45 - sw * 1.5, 0, .16], elL: [-1.0 + sw * .8, 0, 0], wrL: [0, 0, 0] };
    }
    st.toss = Math.max(0, st.toss - dt / .75);
    const k = reduce ? 60 : st.poseSpeed || (st.travel > 0 ? 7 : 9);
    st.look.x = damp(st.look.x, st.lookT.x, 6, dt); st.look.y = damp(st.look.y, st.lookT.y, 6, dt);
    for (const j in rest) {
      const tgt = pose[j] || rest[j], c = cur[j];
      for (let a = 0; a < 3; a++) c[a] = damp(c[a], tgt[a], k, dt);
      J[j].rotation.set(c[0], c[1], c[2]);
    }
    // layered motion: breathing, sway, looking at the pointer
    const br = reduce ? 0 : Math.sin(t * 1.7);
    torso.scale.set(1 + br * .012, 1, .7 * (1 + br * .016));
    J.spine.rotation.z += reduce ? 0 : Math.sin(t * .8) * .015;
    J.head.rotation.y += st.look.x * .42; J.head.rotation.x += -st.look.y * .22;
    J.neck.rotation.y += st.look.x * .12;
    body.position.y = reduce ? 0 : Math.abs(Math.sin(t * .85)) * .015;
    for (const e of eyes) { e.look.rotation.y = st.look.x * .32; e.look.rotation.x = -st.look.y * .26; }
    // blink every few seconds
    st.nextBlink -= dt;
    if (st.nextBlink <= 0) { st.blinkT = .16; st.nextBlink = 2.2 + Math.random() * 3.2; }
    if (st.blinkT > 0) { st.blinkT -= dt; st.blink = Math.abs(st.blinkT / .08 - 1); } else st.blink = 1;
    for (const e of eyes) e.wrap.scale.y = Math.max(st.blink, .08);
    // jump + spin reaction
    if (st.jump > 0) {
      st.jump = Math.max(0, st.jump - dt / 1.1);
      const p = 1 - st.jump; body.position.y += Math.sin(Math.min(p / .7, 1) * Math.PI) * .55;
      body.rotation.y = MathUtils.smootherstep(p, 0, .75) * TAU;
    } else body.rotation.y = 0;
    // hair follows motion a little
    const hv = MathUtils.clamp(worldVelY * .05, -.25, .25);
    st.hairVel = damp(st.hairVel, hv, 5, dt);
    hairBack.rotation.x = -.04 + st.hairVel * .5 + (reduce ? 0 : Math.sin(t * 1.3) * .015);
    front.forEach((m, i) => { m.rotation.x = st.hairVel * .25 + (reduce ? 0 : Math.sin(t * 1.4 + i) * .01); });
    // hands slip into the pockets
    const hs = st.pose === 'pockets' && !doing && !st.carry && st.toss <= 0 && st.travel <= 0 && st.jump <= .25 ? .05 : 1;
    for (const h of hands) h.scale.setScalar(damp(h.scale.x, hs, 8, dt));
    // props
    hob.carry.visible = !!st.carry; hob.plate.visible = st.carry === 'plate';
    hob.photo.visible = doing === 'photo'; hob.write.visible = hob.pen.visible = doing === 'write';
    hob.garden.visible = doing === 'garden'; hob.freelance.visible = doing === 'freelance' && moving;
    st.snap = Math.max(0, st.snap - dt / .9);
    hob.flash.material.opacity = st.snap > .55 && st.snap < .75 ? 1 : 0;
    hob.stream.material.opacity = doing === 'garden' && !moving ? .55 : 0;
    if (hob.stream.material.opacity) { hob.stream.parent.getWorldQuaternion(_q); hob.stream.quaternion.copy(_q.invert()); hob.stream.scale.y = .9 + Math.sin(t * 20) * .1; }
    const wantLaptop = (st.pose === 'laptop' || st.pose === 'explain' || (doing === 'freelance' && !moving)) && st.travel <= 0 ? 1 : 0, wantPhone = st.pose === 'call' && st.travel <= 0 ? 1 : 0;
    st.props.laptop = damp(st.props.laptop, wantLaptop, 7, dt); st.props.phone = wantPhone;
    laptop.visible = st.props.laptop > .02; laptop.scale.setScalar(Math.max(st.props.laptop, .001));
    laptop.position.y = 1.42 + (reduce ? 0 : Math.sin(t * 2) * .02);
    phone.visible = !!wantPhone && st.jump <= .25;
  }

  return { root, body, joints: J, materials: M, setPose, setHobby, snap, setCarry, toss, handWorld, lookAt, react, setAccent, update, state: st,
    height: 3.06, headTop: new Vector3(0, 3.06, 0) };
}
