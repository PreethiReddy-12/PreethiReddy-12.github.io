// The 3D layer of the portfolio: a fixed, transparent WebGL canvas behind the page.
// The page stays plain HTML (SEO, screen readers, no-JS); this module only adds
// the avatar, lights, particles and floating shapes on top of it.
//
// The avatar lives in "slots": empty elements in the page marked [data-slot]. Each
// frame she is placed so her feet sit at the bottom of the active slot and her
// height fills it, so she scrolls with the layout and flies to the next slot when
// a new section comes into view.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Points, BufferGeometry, BufferAttribute,
  ShaderMaterial, MeshBasicMaterial, MeshPhysicalMaterial, ShadowMaterial, PlaneGeometry, CircleGeometry,
  RingGeometry, IcosahedronGeometry, OctahedronGeometry, TorusGeometry, TorusKnotGeometry, SphereGeometry,
  CapsuleGeometry, ExtrudeGeometry, Shape, HemisphereLight, DirectionalLight, PointLight, Color, Vector2, Vector3,
  Raycaster, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap, AdditiveBlending,
  NormalBlending, PMREMGenerator, DoubleSide, MathUtils,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createAvatar } from './avatar.js';

const html = document.documentElement;
const fail = why => { html.classList.remove('w3d', 'has-3d'); html.classList.add('no-3d'); if (why) console.info('[3d] using the 2D fallback:', why); };

function supportsWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

function start() {
  const canvas = document.getElementById('world');
  if (!canvas || !supportsWebGL()) return fail('WebGL is not available');

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const small = () => innerWidth < 760;
  const lowPower = !fine || small() || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  let shadows = !lowPower;

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { return fail(e.message); }
  // software-only WebGL (no GPU) would make the whole page sluggish: keep the 2D version
  const force = /[?&]force3d/.test(location.search);
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(gl.RENDERER)) + ' ' + (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '');
    if (!force && /swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(gpu)) { renderer.dispose(); return fail('software rendering only (' + gpu.trim() + ')'); }
  } catch (e) { /* the check is optional */ }
  let dprCap = lowPower ? 1.3 : 1.75;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .55;
  pmrem.dispose();

  const camera = new PerspectiveCamera(28, innerWidth / innerHeight, .1, 120);
  const CAM_Z = 12;
  camera.position.set(0, 0, reduce ? CAM_Z : CAM_Z + 7);

  /* ---------- theme colours from the page's CSS variables ---------- */
  const css = () => getComputedStyle(html);
  const theme = { a1: new Color(), a2: new Color(), a3: new Color(), dark: true };
  function readTheme() {
    const s = css();
    const col = (v, d) => { try { return new Color((s.getPropertyValue(v) || d).trim()); } catch (e) { return new Color(d); } };
    theme.a1.copy(col('--a1', '#60a5fa')); theme.a2.copy(col('--a2', '#38bdf8')); theme.a3.copy(col('--a3', '#a5b4fc'));
    theme.dark = (html.dataset.theme || 'dark') === 'dark';
  }
  readTheme();

  /* ---------- lights ---------- */
  const hemi = new HemisphereLight(0xffffff, 0x223355, 1.1); scene.add(hemi);
  const key = new DirectionalLight(0xfff0e0, 2.4); key.position.set(4, 6, 7); scene.add(key, key.target);
  key.castShadow = shadows; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004; key.shadow.normalBias = .02;
  const rim = new DirectionalLight(theme.a1, 3); rim.position.set(-5, 4, -6); scene.add(rim, rim.target);
  const fill = new PointLight(theme.a2, 12, 14, 1.6); scene.add(fill);

  /* ---------- avatar + her platform ---------- */
  const avatar = createAvatar({ accent: '#' + theme.a1.getHexString(), shadows });
  const rig = new Group(); rig.add(avatar.root); scene.add(rig);
  const floor = new Group(); rig.add(floor);
  const shadowCatcher = new Mesh(new CircleGeometry(1.25, 48), new ShadowMaterial({ opacity: .28 }));
  shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.position.y = .003; shadowCatcher.receiveShadow = true; floor.add(shadowCatcher);
  const radial = (stops, size = 256) => {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
  };
  const blob = new Mesh(new PlaneGeometry(2.2, 2.2), new MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,.55)'], [.45, 'rgba(0,0,0,.18)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = .002; blob.scale.set(1, .8, 1); floor.add(blob);
  const ringMat = new MeshBasicMaterial({ color: theme.a1, transparent: true, opacity: .55, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
  const ring = new Mesh(new RingGeometry(.95, 1.0, 64), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = .01; floor.add(ring);
  const ring2 = new Mesh(new RingGeometry(1.12, 1.135, 64, 1, 0, Math.PI * 1.4), ringMat); ring2.rotation.x = -Math.PI / 2; ring2.position.y = .01; floor.add(ring2);
  const pulse = new Mesh(new RingGeometry(.2, .26, 48), new MeshBasicMaterial({ color: theme.a2, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
  pulse.rotation.x = -Math.PI / 2; pulse.position.y = .012; floor.add(pulse);
  floor.scale.set(1, 1, .55);   // the camera looks almost straight on, so flatten the ellipse

  // three small shapes that orbit her
  const orbit = new Group(); rig.add(orbit);
  const orbMats = [0, 1, 2].map(() => new MeshPhysicalMaterial({ color: 0xffffff, roughness: .15, metalness: .3, clearcoat: 1, emissive: 0x000000 }));
  const orbs = [new OctahedronGeometry(.13), new TorusGeometry(.1, .04, 12, 32), new IcosahedronGeometry(.12, 0)]
    .map((g, i) => { const m = new Mesh(g, orbMats[i]); m.castShadow = shadows; orbit.add(m); return m; });

  /* ---------- glow behind everything (replaces the CSS aurora when 3D is on) ---------- */
  const glowTex = radial([[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  const glows = [0, 1, 2].map(i => {
    const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: .3 }));
    m.position.z = -14; m.renderOrder = -2; scene.add(m); return m;
  });

  /* ---------- particles ---------- */
  const PN = lowPower ? 260 : 650, PH = 14;
  const pg = new BufferGeometry(), pp = new Float32Array(PN * 3), ps = new Float32Array(PN);
  for (let i = 0; i < PN; i++) { pp[i * 3] = (Math.random() - .5) * 26; pp[i * 3 + 1] = (Math.random() - .5) * PH * 2; pp[i * 3 + 2] = -9 + Math.random() * 11; ps[i] = Math.random(); }
  pg.setAttribute('position', new BufferAttribute(pp, 3)); pg.setAttribute('aSeed', new BufferAttribute(ps, 1));
  const pUni = { uTime: { value: 0 }, uScroll: { value: 0 }, uH: { value: PH }, uPx: { value: 1 }, uOpacity: { value: .8 },
    uC1: { value: theme.a1 }, uC2: { value: theme.a2 }, uC3: { value: theme.a3 } };
  const particles = new Points(pg, new ShaderMaterial({
    uniforms: pUni, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float aSeed; uniform float uTime, uScroll, uH, uPx; uniform vec3 uC1, uC2, uC3; varying vec3 vC; varying float vA;
      void main(){ vec3 p = position; float d = clamp((p.z + 9.0) / 11.0, 0.0, 1.0);
        p.y = mod(p.y + uH + uTime * (0.04 + aSeed * 0.07) + uScroll * (0.25 + d * 0.75), 2.0 * uH) - uH;
        p.x += sin(uTime * 0.25 + aSeed * 40.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = (2.0 + aSeed * 5.0) * uPx * (9.0 / -mv.z);
        vC = aSeed < 0.33 ? uC1 : aSeed < 0.66 ? uC2 : uC3;
        vA = (0.25 + 0.75 * abs(sin(uTime * (0.4 + aSeed) + aSeed * 30.0))) * (0.35 + d * 0.65); }`,
    fragmentShader: `uniform float uOpacity; varying vec3 vC; varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); a *= a; gl_FragColor = vec4(vC, a * vA * uOpacity); }`,
  }));
  particles.renderOrder = -1; scene.add(particles);

  // a few sparkles that trail behind her when she flies and burst when she lands
  const SN = 90, sg = new BufferGeometry(), sp = new Float32Array(SN * 3), sl = new Float32Array(SN), sv = new Float32Array(SN * 3);
  sg.setAttribute('position', new BufferAttribute(sp, 3)); sg.setAttribute('aLife', new BufferAttribute(sl, 1));
  const sUni = { uPx: { value: 1 }, uC: { value: theme.a2 } };
  const sparks = new Points(sg, new ShaderMaterial({
    uniforms: sUni, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float aLife; uniform float uPx; varying float vL; void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv; gl_PointSize = 9.0 * aLife * uPx * (12.0 / -mv.z); }`,
    fragmentShader: `uniform vec3 uC; varying float vL; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r);
      gl_FragColor = vec4(mix(vec3(1.0), uC, 0.6), a * vL); }`,
  }));
  sparks.frustumCulled = false; scene.add(sparks);
  let sparkI = 0;
  function spark(at, spread = .3, speed = 1) {
    const i = sparkI++ % SN;
    sp[i * 3] = at.x + (Math.random() - .5) * spread; sp[i * 3 + 1] = at.y + (Math.random() - .5) * spread; sp[i * 3 + 2] = at.z + (Math.random() - .5) * spread;
    sv[i * 3] = (Math.random() - .5) * speed; sv[i * 3 + 1] = (Math.random() - .2) * speed; sv[i * 3 + 2] = (Math.random() - .5) * speed * .5; sl[i] = 1;
  }

  /* ---------- floating shapes at the edges, with scroll parallax ---------- */
  const shapeOf = {
    check() { const s = new Shape(); s.moveTo(-.42, .02); s.lineTo(-.26, .18); s.lineTo(-.1, .02); s.lineTo(.3, .42); s.lineTo(.46, .26); s.lineTo(-.1, -.3); s.closePath(); return new ExtrudeGeometry(s, { depth: .16, bevelSize: .04, bevelThickness: .04, bevelSegments: 3 }).center(); },
    code() { const s = new Shape(); s.moveTo(-.12, .36); s.lineTo(-.48, 0); s.lineTo(-.12, -.36); s.lineTo(-.02, -.26); s.lineTo(-.28, 0); s.lineTo(-.02, .26); s.closePath();
      const r = new Shape(); r.moveTo(.12, .36); r.lineTo(.48, 0); r.lineTo(.12, -.36); r.lineTo(.02, -.26); r.lineTo(.28, 0); r.lineTo(.02, .26); r.closePath();
      return new ExtrudeGeometry([s, r], { depth: .14, bevelSize: .03, bevelThickness: .03, bevelSegments: 3 }).center(); },
  };
  const floatGeos = [() => new IcosahedronGeometry(.55, 0), () => new TorusGeometry(.42, .15, 20, 48), shapeOf.check, () => new OctahedronGeometry(.5),
    () => new TorusKnotGeometry(.32, .1, 96, 14), shapeOf.code, () => new SphereGeometry(.4, 32, 24), () => new CapsuleGeometry(.22, .5, 8, 20),
    () => new IcosahedronGeometry(.45, 1), shapeOf.check];
  const floaters = [];
  const FN = lowPower ? 5 : 8;
  for (let i = 0; i < FN; i++) {
    const mat = new MeshPhysicalMaterial({ color: 0xffffff, roughness: .12 + (i % 3) * .1, metalness: i % 4 === 0 ? .7 : .15, clearcoat: 1, clearcoatRoughness: .1,
      iridescence: i % 3 === 1 ? .8 : 0, emissive: 0x000000, transparent: true, opacity: 1, flatShading: i === 0 || i === 3 });
    const m = new Mesh(floatGeos[i](), mat);
    const side = i % 2 ? 1 : -1;
    m.userData = { side, fx: .86 + Math.random() * .14, z: -3 - Math.random() * 5, y0: (i / FN) * 2 - 1 + (Math.random() - .5) * .15, par: .45 + Math.random() * .5,
      rs: new Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(.6), ci: i % 3, hover: 0, pop: 0, base: .5 + Math.random() * .3 };
    m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    scene.add(m); floaters.push(m);
  }

  /* ---------- applying theme colours ---------- */
  function applyTheme() {
    readTheme();
    const dark = theme.dark;
    avatar.setAccent('#' + theme.a1.getHexString());
    rim.color.copy(theme.a1); rim.intensity = dark ? 3 : 1.6;
    fill.color.copy(theme.a2); fill.intensity = dark ? 12 : 5;
    hemi.color.set(dark ? 0xdfe8ff : 0xffffff); hemi.groundColor.copy(theme.a1).multiplyScalar(dark ? .25 : .5); hemi.intensity = dark ? 1.15 : 1.5;
    key.intensity = dark ? 2.4 : 2.1;
    ringMat.color.copy(theme.a1); ringMat.blending = dark ? AdditiveBlending : NormalBlending; ringMat.opacity = dark ? .55 : .45; ringMat.needsUpdate = true;
    pulse.material.color.copy(theme.a2);
    orbMats.forEach((m, i) => { m.color.copy([theme.a1, theme.a2, theme.a3][i]); m.emissive.copy(m.color).multiplyScalar(dark ? .25 : .05); });
    floaters.forEach(m => { const c = [theme.a1, theme.a2, theme.a3][m.userData.ci]; m.material.color.copy(c).lerp(new Color(dark ? 0x0b1020 : 0xffffff), dark ? .15 : .1);
      m.material.emissive.copy(c).multiplyScalar(dark ? .12 : 0); m.material.opacity = dark ? .95 : .85; });
    glows.forEach((g, i) => { g.material.color.copy([theme.a1, theme.a2, theme.a3][i]); g.material.blending = dark ? AdditiveBlending : NormalBlending; g.material.opacity = dark ? .32 : .2; g.material.needsUpdate = true; });
    particles.material.blending = dark ? AdditiveBlending : NormalBlending; particles.material.needsUpdate = true;
    pUni.uOpacity.value = dark ? .85 : .55;
    shadowCatcher.material.opacity = dark ? .35 : .18;
    blob.material.opacity = dark ? 1 : .7;
  }
  applyTheme();
  new MutationObserver(() => applyTheme()).observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });

  /* ---------- layout: screen <-> world ---------- */
  let W = innerWidth, H = innerHeight;
  const tmp = new Vector3(), dir = new Vector3();
  const pxPerUnit = (z = 0) => H / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z));
  function screenToWorld(x, y, z = 0, out = new Vector3()) {
    tmp.set(x / W * 2 - 1, -(y / H) * 2 + 1, .5).unproject(camera);
    dir.copy(tmp).sub(camera.position).normalize();
    return out.copy(camera.position).addScaledVector(dir, (z - camera.position.z) / dir.z);
  }
  function worldToScreen(v) { tmp.copy(v).project(camera); return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, z: tmp.z }; }
  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
    const px = renderer.getPixelRatio() * Math.min(H / 900, 1.3);
    pUni.uPx.value = px; sUni.uPx.value = px;
  }
  resize(); addEventListener('resize', resize, { passive: true });

  /* ---------- slots ---------- */
  const slots = [...document.querySelectorAll('[data-slot]')];
  const bubble = document.getElementById('avBubble');
  let active = null, travel = null, settledAt = 0, gestureUntil = 0, lastSaid = null;
  const pos = new Vector3(), target = new Vector3(); let scale = 1, scaleT = 1, firstPlace = true;
  const prevPos = new Vector3(); let velY = 0;

  function slotGeom(el) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const ppu = pxPerUnit(0);
    const wide = el.dataset.pose === 'present' || el.dataset.pose === 'fly' ? 2.1 : 1.8;
    const s = Math.min(r.height * .94 / ppu / avatar.height, r.width * .98 / ppu / wide);
    screenToWorld(r.left + r.width / 2, r.bottom - r.height * .03, 0, target);
    return { r, s, p: target.clone() };
  }
  function pickSlot() {
    let best = null, bd = Infinity;
    for (const el of slots) {
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom < 0 || r.top > H) continue;
      const d = Math.abs((r.top + r.bottom) / 2 - H * .48);
      if (d < bd) { bd = d; best = el; }
    }
    return best;
  }
  function poseFor(el, now) { return now < gestureUntil && el.dataset.gesture ? el.dataset.gesture : (el.dataset.pose || 'idle'); }

  let bubbleT = 0;
  function say(text, ms = 2600) {
    if (!bubble || !text) return;
    bubble.textContent = text; bubble.classList.add('on'); bubbleT = performance.now() + ms;
  }

  // facts for when she is clicked, taken from the page itself
  const facts = ["I find bugs before users do 🐞", 'Fresh B.E. graduate in AI & ML 🎓', 'CGPA 8.9 / 10 ✨', 'I test with Playwright, Postman & JMeter 🧪',
    'I build with React, Python & Kotlin 💻', 'Top 6 at the Docathon 🏆', 'Interned at Electrobtech Innovations', "Open to QA & developer roles. Let's talk!"];
  let factI = Math.floor(Math.random() * facts.length);
  function react(msg) {
    avatar.react(); say(msg || facts[factI++ % facts.length], 2800);
    for (let i = 0; i < 26; i++) spark(new Vector3(pos.x, pos.y + avatar.height * scale * .5, pos.z), avatar.height * scale * .6, 2.2 * scale);
  }
  slots.forEach(el => {
    el.addEventListener('click', () => { react(); document.querySelectorAll('.av-hint').forEach(h => h.classList.add('gone')); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); react(); } });
  });
  document.addEventListener('portfolio:react', e => react(e.detail && e.detail.say));
  document.addEventListener('portfolio:sent', () => { react('Thank you! I will reply soon 💌'); launchPlane(); });

  /* ---------- a paper plane for the contact form ---------- */
  const plane = new Mesh((() => { const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, .5, -.4, 0, -.3, 0, .02, -.15, 0, 0, .5, 0, .02, -.15, .4, 0, -.3, 0, 0, .5, 0, -.14, -.3, 0, .02, -.15]), 3));
    g.computeVertexNormals(); return g; })(), new MeshPhysicalMaterial({ color: 0xffffff, roughness: .4, side: DoubleSide }));
  plane.visible = false; scene.add(plane); let planeT = -1;
  function launchPlane() { if (reduce) return; planeT = 0; plane.visible = true; }

  /* ---------- pointer ---------- */
  const mouse = new Vector2(W / 2, H / 3), ndc = new Vector2(); let mouseMoved = false;
  const ray = new Raycaster();
  addEventListener('pointermove', e => { mouse.set(e.clientX, e.clientY); mouseMoved = true; }, { passive: true });
  document.addEventListener('pointerleave', () => { mouseMoved = false; });
  addEventListener('click', e => {
    if (e.target.closest('a, button, input, textarea, label, [role=button], [role=tab], [tabindex], .card, .composer, .term, .hobby')) return;
    ndc.set(e.clientX / W * 2 - 1, -(e.clientY / H) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(floaters, false)[0];
    if (hit) { hit.object.userData.pop = 1; for (let i = 0; i < 16; i++) spark(hit.point, .4, 2); }
  });

  /* ---------- the loop ---------- */
  let last = performance.now(), t0 = last, frames = 0, slowFrames = 0, scrollWorld = 0, stopped = false;
  const camT = new Vector3();
  function frame(now) {
    if (stopped) return;
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    let dt = Math.min(Math.max((now - last) / 1000, 0), .1); last = Math.max(now, last);
    // drop quality on slow devices
    frames++; if (dt > .034) slowFrames++;
    if (frames === 90) {
      if (slowFrames > 45 && dprCap > .8) {
        dprCap -= .3; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap)); resize();
        if (shadows) { shadows = false; renderer.shadowMap.enabled = false; key.castShadow = false; }
      } else if (slowFrames > 70 && !force) {
        // still too slow at the lowest quality: stop and fall back to the photo
        stopped = true; renderer.setAnimationLoop(null); renderer.dispose(); if (bubble) bubble.classList.remove('on');
        return fail('frame rate too low');
      }
      frames = 0; slowFrames = 0;
    }
    const t = (now - t0) / 1000, anim = reduce ? 0 : t;

    // camera: cinematic dolly-in on load, gentle parallax with the pointer
    const mx = mouse.x / W - .5, my = mouse.y / H - .5;
    camT.set(reduce ? 0 : mx * .5, reduce ? 0 : -my * .3, CAM_Z);
    camera.position.x = MathUtils.damp(camera.position.x, camT.x, 2.2, dt);
    camera.position.y = MathUtils.damp(camera.position.y, camT.y, 2.2, dt);
    camera.position.z = MathUtils.damp(camera.position.z, camT.z, 1.6, dt);
    camera.lookAt(0, 0, 0); camera.updateMatrixWorld();

    // pick the slot and place her in it
    const el = pickSlot();
    if (el && el !== active) {
      const prev = active; active = el;
      if (prev && !reduce) travel = { from: pos.clone(), fromS: scale, t: 0, dur: .95 };
      else travel = null;
      gestureUntil = now + 3200;
      if (!prev && !reduce && firstPlace) travel = { from: null, fromS: 0, t: 0, dur: 1.2, drop: true };
      avatar.state.travel = travel ? 1 : 0;
    }
    if (active) {
      const g = slotGeom(active);
      if (g) {
        scaleT = g.s;
        if (travel) {
          travel.t += dt / travel.dur;
          const k = Math.min(travel.t, 1), e = 1 - Math.pow(1 - k, 3);
          if (travel.drop) {   // first appearance: drop in from above
            const fall = 1 - MathUtils.smootherstep(k, 0, .8);
            pos.copy(g.p); pos.y += fall * 3 * g.s + Math.sin(Math.min(k / .8, 1) * Math.PI) * 0; scale = g.s;
          } else {
            pos.lerpVectors(travel.from, g.p, e); pos.y += Math.sin(k * Math.PI) * 1.4 * Math.max(scale, .3); pos.z = Math.sin(k * Math.PI) * 1.5;
            scale = MathUtils.lerp(travel.fromS, g.s, e);
            if (Math.random() < .8) spark(new Vector3(pos.x, pos.y + avatar.height * scale * .4, pos.z), .4 * scale, .6);
          }
          if (k >= 1) {
            const dropped = travel.drop; travel = null; avatar.state.travel = 0; settledAt = now; gestureUntil = now + 3200;
            pulse.userData.t = 0;
            for (let i = 0; i < 22; i++) spark(new Vector3(pos.x, pos.y + .1, pos.z), .8 * scale, 1.6 * scale);
            const msg = active.dataset.say;
            if (msg && (msg !== lastSaid || dropped)) { say(msg, dropped ? 4200 : 2600); lastSaid = msg; }
            firstPlace = false;
          }
        } else { pos.copy(g.p); scale = MathUtils.damp(scale, scaleT, 10, dt); }
        avatar.setPose(poseFor(active, now));
      }
    }
    velY = dt ? (pos.y - prevPos.y) / dt / Math.max(scale, .1) : 0; prevPos.copy(pos);
    rig.position.copy(pos); rig.scale.setScalar(Math.max(scale, .0001));
    rig.visible = !!active && scale > .01;
    // keep her facing the camera, turned slightly toward the page centre
    rig.rotation.y = MathUtils.damp(rig.rotation.y, MathUtils.clamp(-pos.x * .05, -.35, .35), 4, dt);

    // look at the pointer (relative to her head on screen)
    const headW = new Vector3(pos.x, pos.y + avatar.height * .82 * scale, pos.z);
    const hs = worldToScreen(headW);
    if (mouseMoved || !fine) avatar.lookAt((mouse.x - hs.x) / (W * .35), -(mouse.y - hs.y) / (H * .4));
    else avatar.lookAt(Math.sin(t * .4) * .3, Math.sin(t * .27) * .15);
    avatar.update(dt, anim, { reduce, worldVelY: velY });

    // speech bubble above her head
    if (bubble) {
      if (bubble.classList.contains('on') && now > bubbleT) bubble.classList.remove('on');
      const top = worldToScreen(new Vector3(pos.x, pos.y + (avatar.height + .25) * scale, pos.z));
      const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
      const bx = MathUtils.clamp(top.x - bw / 2, 8, W - bw - 8), by = MathUtils.clamp(top.y - bh - 6, 74, H - bh - 8);
      bubble.style.transform = `translate(${bx}px, ${by}px)`;
      bubble.style.setProperty('--tail', MathUtils.clamp(top.x - bx, 18, bw - 18) + 'px');
      if (!rig.visible || top.y < 0 || top.y > H + 200) bubble.classList.remove('on');
    }

    // platform, orbiters, landing pulse
    ring.rotation.z = anim * .25; ring2.rotation.z = -anim * .4;
    ringMat.opacity = (theme.dark ? .45 : .38) + Math.sin(anim * 2) * .1;
    if (pulse.userData.t !== undefined) {
      pulse.userData.t += dt; const p = pulse.userData.t / .9;
      pulse.scale.setScalar(1 + p * 6); pulse.material.opacity = Math.max(0, .8 * (1 - p));
      if (p >= 1) delete pulse.userData.t;
    }
    const orbitOn = active && ['present', 'think'].includes(active.dataset.pose) && !travel && now > gestureUntil - 2400 ? 1 : 0;
    orbit.userData.k = MathUtils.damp(orbit.userData.k || 0, orbitOn, 3, dt);
    orbs.forEach((o, i) => {
      const a = anim * .7 + i * (Math.PI * 2 / 3), r = 1.05;
      o.position.set(Math.cos(a) * r, 1.5 + Math.sin(anim * 1.3 + i * 2) * .35 + i * .25, Math.sin(a) * r * .8);
      o.rotation.set(anim * (.6 + i * .2), anim * .9, 0); o.scale.setScalar(orbit.userData.k + .0001);
    });
    orbit.visible = orbit.userData.k > .01;

    // lights follow her so she is always nicely lit
    key.target.position.copy(pos); key.position.set(pos.x + 4 * Math.max(scale, .4), pos.y + 6 * Math.max(scale, .4), 7);
    if (shadows) { const c = key.shadow.camera, s = 2.2 * Math.max(scale, .3); if (Math.abs(c.right - s) > .05) { c.left = -s; c.right = s; c.top = s * 1.6; c.bottom = -s * .6; c.near = .1; c.far = 30; c.updateProjectionMatrix(); } }
    rim.target.position.copy(pos); rim.position.set(pos.x - 5, pos.y + 4 * Math.max(scale, .4), -6);
    fill.position.set(pos.x + 1.5 * scale, pos.y + 2.4 * scale, 2.5);

    // environment: scroll parallax for particles, floaters and glow
    scrollWorld = MathUtils.damp(scrollWorld, scrollY / pxPerUnit(0), 6, dt);
    pUni.uTime.value = anim; pUni.uScroll.value = scrollWorld * .35;
    const ppuW = pxPerUnit(0);
    glows.forEach((g, i) => {
      const s = Math.max(W, H) / ppuW * [1.1, .8, .9][i] * 2.2;
      g.scale.set(s, s, 1);
      g.position.x = [.42, -.1, -.45][i] * W / ppuW * 2.4 + (reduce ? 0 : Math.sin(anim * .1 + i * 2) * 1.5) - mx * 1.2;
      g.position.y = [.3, -.05, -.45][i] * H / ppuW * 2.4 + (reduce ? 0 : Math.cos(anim * .12 + i) * 1.2) + my * .8 - (scrollWorld * .05 % 6);
    });
    ndc.set(mouse.x / W * 2 - 1, -(mouse.y / H) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hovered = mouseMoved && fine ? ray.intersectObjects(floaters, false)[0] : null;
    floaters.forEach(m => {
      const u = m.userData, ppu = pxPerUnit(u.z), halfW = W / 2 / ppu, halfH = H / 2 / ppu, span = halfH * 2 * 1.6;
      const x = u.side * halfW * (small() ? .95 : u.fx);
      let y = u.y0 * halfH * 1.6 + scrollWorld * u.par * (pxPerUnit(0) / ppu) * .6;
      y = ((y + span / 2) % span + span) % span - span / 2;
      m.position.set(x + (reduce ? 0 : Math.sin(anim * .5 + u.y0 * 9) * .2), y + (reduce ? 0 : Math.sin(anim * .7 + u.fx * 10) * .25), u.z);
      u.hover = MathUtils.damp(u.hover, hovered && hovered.object === m ? 1 : 0, 6, dt);
      u.pop = Math.max(0, u.pop - dt * 1.4);
      const sc = u.base * (small() ? .65 : 1) * (1 + u.hover * .25 + Math.sin(u.pop * Math.PI) * .5);
      m.scale.setScalar(sc);
      m.rotation.x += (u.rs.x * (reduce ? 0 : 1) + u.hover * 1.5 + u.pop * 8) * dt;
      m.rotation.y += (u.rs.y * (reduce ? 0 : 1) + u.hover * 2 + u.pop * 8) * dt;
    });
    document.body.classList.toggle('over-shape', !!hovered);

    // sparkles
    for (let i = 0; i < SN; i++) if (sl[i] > 0) {
      sl[i] = Math.max(0, sl[i] - dt * 1.3);
      sp[i * 3] += sv[i * 3] * dt; sp[i * 3 + 1] += sv[i * 3 + 1] * dt; sp[i * 3 + 2] += sv[i * 3 + 2] * dt; sv[i * 3 + 1] -= dt * .8;
    }
    sg.attributes.position.needsUpdate = true; sg.attributes.aLife.needsUpdate = true;

    // paper plane after sending a message
    if (planeT >= 0) {
      planeT += dt / 2.2; const k = planeT;
      plane.position.set(pos.x + (k * 9 - .5) * Math.max(scale, .5), pos.y + avatar.height * scale * .6 + Math.sin(k * 5) * .4 + k * 4, 1 + k * 2);
      plane.rotation.set(-.3 + Math.sin(k * 5) * .3, Math.PI / 2 - .3, Math.sin(k * 7) * .4);
      plane.scale.setScalar(Math.max(scale, .5) * .9);
      if (Math.random() < .5) spark(plane.position, .1, .3);
      if (k >= 1) { planeT = -1; plane.visible = false; }
    }

    renderer.render(scene, camera);
  }

  html.classList.remove('no-3d'); html.classList.add('w3d', 'has-3d');
  if (!fine) document.querySelectorAll('.av-hint').forEach(h => { h.textContent = 'tap me'; });
  requestAnimationFrame(frame);

  // a small handle for debugging from the console
  window.__world = { avatar, react, say, camera, screenToWorld, pxPerUnit, setPose: p => { gestureUntil = 0; active && (active.dataset.pose = p); } };
}

try { start(); } catch (e) { console.error(e); fail(e.message); }
