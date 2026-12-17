// Preethi's World: an explorable 3D town version of the portfolio.
// Vanilla three.js, bundled with esbuild into js/game.min.js (see package.json).
import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector3, Ray, Mesh, CircleGeometry, MeshBasicMaterial, PointLight,
  ACESFilmicToneMapping, SRGBColorSpace, PCFShadowMap, MathUtils, CanvasTexture, CylinderGeometry, MeshStandardMaterial,
} from 'three';
import { createTraffic } from './traffic.js';
import { configureTextures, loadTextures } from './tex.js';
import { createPost } from './post.js';
import { loadProps } from './props.js';
import { createAvatar } from '../world/avatar.js';
import { createEnv, WORLD_R } from './env.js';
import { buildTown } from './places.js';
import { loadContent } from './content.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { createJimmy } from './jimmy.js';

const $ = s => document.querySelector(s);
const html = document.documentElement;
const params = new URLSearchParams(location.search);
const store = { get: (k, d) => { try { const v = localStorage.getItem('pw-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem('pw-' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const dampAngle = (a, b, k, dt) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * (1 - Math.exp(-k * dt)); };
const setLoad = (p, msg) => { $('#loadBar').style.width = p + '%'; if (msg) $('#loadMsg').textContent = msg; };
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------- quality tiers (Low / Medium / High) ----------
   low:  no shadows, small textures (colour only), no post-processing, fewer trees and no grass blades
   mid:  1024 shadows, 1K colour + 512 normal/roughness maps, half-res ambient occlusion, bloom, FXAA, 3 lamp lights at night
   high: 2048 shadows over a wider area, all 1K maps, full-res ambient occlusion, bloom, SMAA, 4 lamp lights, denser grass */
const TIERS = {
  low: { shadows: false, shadowMap: 512, dpr: 1, lamps: 2 },
  mid: { shadows: true, shadowMap: 1024, dpr: 1.25, lamps: 3 },
  high: { shadows: true, shadowMap: 2048, dpr: 1.5, lamps: 4 },
};
TIERS.medium = TIERS.mid;
const touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
if (touch) html.classList.add('touch');

async function boot() {
  if (html.classList.contains('no-gl')) return;
  if (touch) {
    $('#ctlList').innerHTML = '<div><b>Joystick</b>walk</div><div><b>Push far</b>run</div><div><b>⤒</b>jump</div><div><b>Drag</b>look around</div><div><b>E</b>interact</div><div><b>Tap</b>signs &amp; screens</div><div><b>⚡</b>shortcuts</div><div><b>☰</b>menu &amp; map</div><div><b>Jimmy</b>follows you 🐶</div>';
    $('#hint').innerHTML = '<b class="th-title">How to play</b>' +
      '<span><span class="kbd">🕹 Joystick</span> walk · push far to run</span><span><span class="kbd">Drag screen</span> look around</span>' +
      '<span><span class="kbd">⤒</span> jump</span><span><span class="kbd">E</span> interact at glowing markers</span>' +
      '<span><span class="kbd">Tap</span> signs, screens &amp; buildings</span><span><span class="kbd">⚡</span> shortcuts</span><span><span class="kbd">☰</span> map &amp; fast travel</span>' +
      '<small class="th-close">Tap to hide</small>';
    $('#hint').addEventListener('click', () => $('#hint').classList.add('fade'));
  }

  /* renderer + software-GPU check */
  const canvas = $('#game');
  const savedQ = params.get('q') || store.get('quality', 'auto');
  const autoLevel = touch || (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'mid';
  const quality = { auto: savedQ === 'auto', level: TIERS[savedQ] ? (savedQ === 'medium' ? 'mid' : savedQ) : autoLevel };
  Object.assign(quality, TIERS[quality.level]);
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch (e) { html.className = 'no-gl'; return; }
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu) && !params.has('force3d')) {
    $('#loader').hidden = true; $('#fallback').hidden = false;
    await new Promise(r => $('#tryAnyway').addEventListener('click', r, { once: true }));
    $('#fallback').hidden = true; $('#loader').hidden = false;
    Object.assign(quality, TIERS.low, { level: 'low', auto: false });
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.dpr));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = quality.shadows; renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(touch ? 62 : 55, innerWidth / innerHeight, .2, 900);
  const baseFov = camera.fov;
  configureTextures(quality.level, Math.min(renderer.capabilities.getMaxAnisotropy(), quality.level === 'high' ? 8 : quality.level === 'mid' ? 4 : 2));
  const post = createPost(renderer, scene, camera);

  /* content (from index.html) */
  setLoad(10, 'Reading the portfolio…');
  let content;
  try { content = await loadContent(); }
  catch (e) {
    console.warn('[world] could not load content', e);
    setLoad(100, 'Could not read the portfolio content. Please open this page from the website.'); return;
  }
  setLoad(30, 'Planting trees…'); await nextFrame();
  const env = createEnv(scene, renderer, quality);
  setLoad(45, 'Building the town…'); await nextFrame();
  const town = buildTown(scene, env, content, quality);
  setLoad(55, 'Loading materials…'); await nextFrame();
  await loadTextures(p => setLoad(55 + p * 20, 'Loading materials…'), ['grass', 'dirt', 'bark']);
  env.applyTextures();
  const traffic = createTraffic(scene, town.transit, quality);
  // a few real lights that follow the player at night (the nearest street lamps and café interiors)
  const lampLights = [];
  for (let i = 0; i < 4; i++) { const l = new PointLight('#ffcf96', 0, 18, 2); l.visible = i < quality.lamps; scene.add(l); lampLights.push(l); }
  let lampT = 0;
  function updateLamps(dt, focus) {
    const k = env.night;
    if ((lampT -= dt) <= 0) {
      lampT = .5;
      const near = town.lights.filter(p => (p[1] < -5) === !!P.room).map(p => [p, (p[0] - focus.x) ** 2 + (p[2] - focus.z) ** 2]).sort((a, b) => a[1] - b[1]);
      lampLights.forEach((l, i) => { const p = near[i]; if (p) l.position.set(p[0][0], p[0][1] - .3, p[0][2]); });
    }
    lampLights.forEach(l => { l.intensity = !l.visible ? 0 : P.room ? 26 : k * 45; });
  }

  /* the player */
  setLoad(75, 'Getting Preethi ready…'); await nextFrame();
  const avatar = createAvatar({ accent: '#d9774f', shadows: quality.shadows });
  const AV_SCALE = .58; avatar.root.scale.setScalar(AV_SCALE); scene.add(avatar.root);
  avatar.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const blobTex = new CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return c; })());
  const blob = new Mesh(new CircleGeometry(.75, 20), new MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; scene.add(blob);

  const spawn = town.zones.find(z => z.id === 'welcome').spawn;
  const P = { pos: new Vector3(spawn[0], 0, spawn[1]), vel: new Vector3(), yaw: Math.PI, onGround: true, floor: 0, room: null, idle: 0, landed: 0, R: .42 };
  const cam = { yaw: 0, pitch: .3, dist: 7.5, cur: 7.5, target: P.pos.clone().add(new Vector3(0, 1.5, 0)), lastDrag: -10 };

  /* state: discoveries, explored spots, plant */
  const found = new Set(store.get('found', []));
  const seen = new Set(store.get('seen', []));
  const mainIds = ['welcome', 'college', 'school', 'puc', 'internships', 'techpark', 'expo', 'cafes', 'contact'];
  const spotIds = [...new Set(town.interacts.filter(i => !i.noSpot).map(i => i.id))];
  town.plant.set(Math.min(store.get('plant', 0), 4));
  const audio = createAudio();
  let paused = false, started = false, t = 0;

  const game = {
    touch, WORLD_R, found, audio, env, quality,
    player: { get x() { return P.pos.x; }, get z() { return P.pos.z; }, get yaw() { return P.yaw; } },
    markSeen(id) { if (!seen.has(id) && spotIds.includes(id)) { seen.add(id); store.set('seen', [...seen]); progress(); } },
    setPaused(v) { paused = v; },
    travel, goHome: () => travel(town.zones.find(z => z.id === 'welcome')),
    use, toggleSound() { audio.set(!audio.on); store.set('sound', audio.on); ui.syncMenu(); },
    toggleTime() {
      const order = ['auto', 'day', 'sunset', 'night'], next = order[(order.indexOf(env.mode) + 1) % 4];
      env.setMode(next); store.set('timeMode', next); ui.syncMenu();
      ui.toast(next === 'auto' ? `Time follows your clock (${env.time})` : 'Time of day: ' + next, '', { day: '☀️', sunset: '🌇', night: '🌙' }[env.time]);
    },
    quick,
    cycleQuality() {
      const order = ['auto', 'low', 'mid', 'high'], cur = quality.auto ? 'auto' : quality.level, next = order[(order.indexOf(cur) + 1) % 4];
      store.set('quality', next); applyQuality(next === 'auto' ? autoLevel : next, next === 'auto');
    },
    startHobby, stopHobby, ride: (m, f, to) => startRide(m, f, to),
    resetProgress() { found.clear(); seen.clear(); store.set('found', []); store.set('seen', []); progress(); },
  };
  const ui = createUI({ content, town, game });
  ui.onPanelClose = () => { if (P.seat) standUp(); else avatar.setPose('pockets'); if (pendingCarry) { giveCarry(pendingCarry); pendingCarry = null; } };

  /* Jimmy the dog */
  const jimmy = createJimmy({ shadows: quality.shadows });
  scene.add(jimmy.root); jimmy.root.position.set(P.pos.x + 1, 0, P.pos.z + 1.5);
  const lines = content.petLines.length ? content.petLines : ['Woof!'];
  let chatT = 14, lineI = Math.floor(Math.random() * lines.length);
  const jimmyIt = { id: 'jimmy', label: 'Pet Jimmy 🐶', action: 'jimmy', r: 1.9, x: 0, z: 0 };
  function petJimmy() { jimmy.pet(); audio.bark(); ui.dogSay(lines[lineI++ % lines.length], 4.5); chatT = 18; }

  function applyQuality(level, auto = quality.auto) {
    const shadowsBefore = quality.shadows;
    Object.assign(quality, TIERS[level], { level, auto });
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality.dpr));
    renderer.setSize(innerWidth, innerHeight, false);
    post.setLevel(level); post.setSize(innerWidth, innerHeight);
    lampLights.forEach((l, i) => { l.visible = i < quality.lamps; });
    if (shadowsBefore !== quality.shadows) {
      renderer.shadowMap.enabled = quality.shadows; env.sun.castShadow = quality.shadows;
      scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    }
    if (quality.shadows) { env.sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap); if (env.sun.shadow.map) { env.sun.shadow.map.dispose(); env.sun.shadow.map = null; } }
    blob.material.opacity = quality.shadows ? .3 : 1;
    ui.syncMenu();
  }
  blob.material.opacity = quality.shadows ? .3 : 1;
  post.setLevel(quality.level);

  function progress() {
    ui.setProgress(mainIds.filter(id => found.has(id)).length, mainIds.length, spotIds.filter(id => seen.has(id)).length, spotIds.length);
  }
  progress();
  env.setMode(store.get('timeMode', 'auto'), true);

  /* ---------- input ---------- */
  const keys = new Set(); let jumpQueued = false;
  const joy = { x: 0, y: 0, id: null };
  const isTyping = e => /input|textarea|select/i.test(e.target.tagName);
  addEventListener('keydown', e => {
    if (!started || isTyping(e)) return;
    const k = e.code;
    if (k === 'Escape') { e.preventDefault(); if (ui.panelOpen) ui.close(); else if (ui.menuOpen) ui.closeMenu(); else ui.openMenu(); return; }
    if (ui.menuOpen) { if (k === 'KeyM') ui.closeMenu(); return; }
    if (ui.panelOpen) {
      if (k === 'KeyE') { e.preventDefault(); ui.close(); }
      else if (P.seat && /^(Key[WASD]|Arrow)/.test(k)) { e.preventDefault(); standUp(); }
      return;
    }
    if (k === 'KeyM') return ui.openMenu();
    if (k === 'KeyT') return game.toggleTime();
    if (k === 'KeyN') return game.toggleSound();
    if (k === 'KeyH') return game.goHome();
    if (/^Digit[1-8]$/.test(k)) return quick(ui.QUICK[+k.slice(5) - 1].id);
    if (k === 'KeyE' || k === 'Enter' && e.target === canvas) { e.preventDefault(); return use(); }
    if (k === 'Space') { e.preventDefault(); if (!e.repeat) jumpQueued = true; return; }
    if (/^(Key[WASD]|Arrow|Shift)/.test(k)) { if (k.startsWith('Arrow')) e.preventDefault(); keys.add(k); }
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); joy.x = joy.y = 0; });

  // look around: drag with the mouse, or with a finger anywhere outside the joystick
  let look = null;
  // click / tap on a sign, screen, kiosk, building or Jimmy to open it
  const pv = new Vector3(), pr = new Ray(), hitP = new Vector3();
  function pick(cx, cy) {
    let best = null, bd = Infinity;
    const cands = [...town.interacts, jimmyIt];
    for (const it of cands) {
      if (it.id === 'jimmy' && (P.seat || P.room)) continue;
      if ((it.room || null) !== P.room) continue;
      const y = (it.y || 0) + (it.id === 'jimmy' ? .5 : 1.6);
      pv.set(it.x, y, it.z); const dist = pv.distanceTo(camera.position); if (dist > 55) continue;
      pv.project(camera); if (pv.z > 1 || Math.abs(pv.x) > 1 || Math.abs(pv.y) > 1) continue;
      const sx = (pv.x * .5 + .5) * innerWidth, sy = (-pv.y * .5 + .5) * innerHeight;
      const reach = Math.max(34, (it.id === 'jimmy' ? 600 : 1500) / dist);
      const d = Math.hypot(sx - cx, (sy - cy) * .7) / reach; if (d > 1 || d >= bd) continue;
      // hidden behind a building?
      pr.origin.copy(camera.position); pr.direction.set(it.x, y, it.z).sub(camera.position).normalize();
      if (town.blockers.some(b => !b.containsPoint(pv.set(it.x, y, it.z)) && pr.intersectBox(b, hitP) && hitP.distanceTo(camera.position) < dist - 1.5)) continue;
      best = it; bd = d;
    }
    return best;
  }
  function clickOpen(it) {
    if (!it || paused || ui.panelOpen) return;
    if (it.id === 'jimmy') return petJimmy();
    if (P.seat) standUp();
    near = it; use();
  }
  const hoverTag = $('#hoverTag'); let hoverT = 0;
  canvas.addEventListener('pointermove', e => {
    if (look || e.pointerType === 'touch' || !started || paused || ui.panelOpen) return;
    const now = performance.now(); if (now - hoverT < 120) return; hoverT = now;
    const it = pick(e.clientX, e.clientY);
    canvas.style.cursor = it ? 'pointer' : '';
    hoverTag.hidden = !it; if (it) { hoverTag.textContent = it.label + ' · click'; hoverTag.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 12}px)`; }
  });
  canvas.addEventListener('pointerleave', () => { hoverTag.hidden = true; });
  canvas.addEventListener('pointerdown', e => {
    if (look || e.button > 2) return;
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t0: performance.now() }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', e => {
    if (!look || e.pointerId !== look.id) return;
    const s = e.pointerType === 'touch' ? .008 : .0055;
    cam.yaw -= (e.clientX - look.x) * s; cam.pitch = MathUtils.clamp(cam.pitch + (e.clientY - look.y) * s * .8, -.12, 1.15);
    look.x = e.clientX; look.y = e.clientY; cam.lastDrag = t;
  });
  const endLook = e => { if (look && e.pointerId === look.id) { look = null; canvas.classList.remove('drag'); } };
  canvas.addEventListener('pointerup', e => {
    if (look && e.pointerId === look.id && e.button === 0 && Math.hypot(e.clientX - look.sx, e.clientY - look.sy) < 8 && performance.now() - look.t0 < 450) {
      const it = pick(e.clientX, e.clientY); if (it) { hoverTag.hidden = true; canvas.style.cursor = ''; setTimeout(() => clickOpen(it), 0); }
    }
    endLook(e);
  }); canvas.addEventListener('pointercancel', endLook);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = MathUtils.clamp(cam.dist * (1 + Math.sign(e.deltaY) * .1), 3.2, 13); }, { passive: false });

  const stick = $('#stick'), knob = stick.querySelector('i');
  const stickMove = e => {
    const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, max = r.width * .42;
    let dx = e.clientX - cx, dy = e.clientY - cy; const l = Math.hypot(dx, dy); if (l > max) { dx *= max / l; dy *= max / l; }
    joy.x = dx / max; joy.y = -dy / max; knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  stick.addEventListener('pointerdown', e => { joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); e.preventDefault(); });
  stick.addEventListener('pointermove', e => { if (e.pointerId === joy.id) stickMove(e); });
  const stickEnd = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);
  $('#jumpBtn').addEventListener('pointerdown', e => { e.preventDefault(); jumpQueued = true; });
  $('#useBtn').addEventListener('click', () => use());

  /* ---------- interactions ---------- */
  let near = null;
  function use() {
    if (!near || paused || ui.panelOpen) return;
    const it = near, data = { ...it };
    if (it.action === 'jimmy') { petJimmy(); return; }
    if (it.action === 'enterOffice') { enterOffice(it.key); return; }
    if (it.action === 'exitOffice') { exitOffice(); return; }
    if (it.action === 'snack') { snack(); return; }
    if (it.action === 'about') pendingCarry = 'cup';
    if (it.action === 'hire') {
      const seat = town.hireSeat; P.seat = seat; P.pos.set(seat.x, 0, seat.z); P.vel.set(0, 0, 0); P.yaw = seat.yaw;
      avatar.root.rotation.y = seat.yaw; cam.yaw = seat.yaw - .5; cam.pitch = .18; cam.savedDist = cam.dist; cam.dist = 4.6;
      ui.open('hire'); game.markSeen('hire'); audio.chime('open'); avatar.setPose('talk'); return;
    }
    P.yaw = Math.atan2(it.x - P.pos.x, it.z - P.pos.z); P.vel.set(0, 0, 0);
    if (it.action === 'photo') {
      flash(); post.render(0);
      data.img = renderer.domElement.toDataURL('image/jpeg', .85); audio.chime('photo');
    }
    if (it.action === 'water') { const st = Math.min(store.get('plant', 0) + 1, 5); store.set('plant', st); town.plant.set(Math.min(st, 4)); data.stage = st; }
    if (ui.open(it.action, data)) {
      game.markSeen(it.id); audio.chime('open');
      avatar.setPose(it.action === 'contact' ? 'wave' : it.action === 'photo' ? 'point' : it.action === 'welcome' ? 'wave' : 'present');
    }
  }
  function standUp() {
    if (!P.seat) return; const s = P.seat; P.seat = null;
    P.pos.set(s.x + .9, 0, s.z + 1.1); cam.dist = cam.savedDist || 7.5;
    if (ui.panelOpen) ui.close();
    avatar.setPose('pockets');
    giveCarry('cup');   // she finished her coffee at the table
  }
  // shortcut panels (quick bar, ⚡ button and keys 1-7)
  function quick(id) {
    if (ui.menuOpen) ui.closeMenu();
    if (id === 'cv') { const a = document.createElement('a'); a.href = content.cv; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); ui.toast('Downloading my CV', content.cv, '📄'); return; }
    if (id === 'hire') { if (P.seat || trip) return; const it = town.interacts.find(i => i.id === 'hire'); travel(town.zones.find(z => z.id === 'cafes'), () => { near = it; use(); }); return; }
    const map = { experience: ['experience'], skills: ['skills', { group: 0 }], projects: ['projects'], education: ['education'], contact: ['contact', {}], hobbies: ['hobbies'] }[id];
    if (map && ui.open(map[0], map[1] || {})) audio.chime('open');
  }
  /* hobbies: she keeps doing one while the visitor walks around */
  const HOBBY = {
    photo: ['📱', 'Stop walking and I\'ll snap a photo'], write: ['✍️', 'Writing in my notebook as we walk'],
    garden: ['🪴', 'Stop and I\'ll water the plants'], freelance: ['💻', 'Stop and I\'ll open my laptop and code'],
  };
  let hobbyNow = null, snapT = 0, snapPending = false;
  const snapCanvas = document.createElement('canvas'); snapCanvas.width = 480; snapCanvas.height = 270;
  function startHobby(kind, title) {
    if (!HOBBY[kind]) return;
    if (P.seat) standUp();
    hobbyNow = kind; avatar.setHobby(kind); snapT = 1.2;
    $('#hobbyIco').textContent = HOBBY[kind][0]; $('#hobbyName').textContent = title || kind; $('#hobbyTip').textContent = HOBBY[kind][1];
    $('#hobbyChip').hidden = false; audio.chime('open');
    if (kind === 'photo') ui.dogSay('Smile! She is taking photos 📸', 3.5);
  }
  function stopHobby() { hobbyNow = null; avatar.setHobby(null); $('#hobbyChip').hidden = true; }
  $('#hobbyStop').addEventListener('click', () => { stopHobby(); canvas.focus({ preventScroll: true }); });
  // standing still with the phone up: a photo every few seconds, kept in a little gallery
  function updateHobby(dt) {
    if (hobbyNow !== 'photo' || P.seat || ui.panelOpen) return;
    const still = Math.hypot(P.vel.x, P.vel.z) < .3 && P.onGround;
    snapT = still ? snapT - dt : Math.max(snapT, 1.2);
    if (snapT <= 0) { snapT = 4; avatar.snap(); audio.chime('photo'); snapPending = .45; }
  }
  function grabSnap() {   // called right after a frame is drawn, so the canvas still holds the picture
    const g = snapCanvas.getContext('2d'), c = renderer.domElement, k = Math.max(c.width / 480, c.height / 270);
    const w = 480 * k, h = 270 * k; g.drawImage(c, (c.width - w) / 2, (c.height - h) / 2, w, h, 0, 0, 480, 270);
    const img = snapCanvas.toDataURL('image/jpeg', .82), b = document.createElement('button');
    b.type = 'button'; b.title = 'Open this photo'; b.innerHTML = `<img src="${img}" alt="A photo Preethi took of the town">`;
    b.addEventListener('click', () => { if (ui.open('photo', { img })) audio.chime('open'); });
    const box = $('#snaps'); box.appendChild(b); while (box.children.length > 4) box.firstChild.remove();
  }
  /* ---------- going inside an internship office ----------
     the door takes you into the office; she tells you when she joined, opens her laptop and
     explains what she did there (from the Journey timeline), and on the way out says when she
     finished, or that she still works there. */
  const C = content || {};
  let office = null, doorUntil = 0;
  const sayEl = $('#say'), sayText = $('#sayText'), sayMeta = $('#sayMeta'), headP = new Vector3();
  let sayT = 0;
  function say(text, secs, meta = '') { sayText.textContent = text; sayMeta.textContent = meta; sayEl.classList.add('on'); sayT = secs; }
  const firstPerson = s => { const w = (s.match(/^[A-Za-z]+/) || [''])[0];
    return /ed$/.test(w) || /^(Built|Led|Made|Wrote|Ran|Set|Took|Got|Won|Did)$/.test(w) ? 'I ' + s[0].toLowerCase() + s.slice(1) : s; };
  const splitDates = d => { const [from, to = ''] = d.split(/\s*[—–-]\s*/); return { from, to }; };
  function roomCollide(p) {
    const r = town.rooms[P.room], R = P.R;
    p.x = MathUtils.clamp(p.x, r.x - r.w / 2 + R + .15, r.x + r.w / 2 - R - .15); p.z = MathUtils.clamp(p.z, r.z - r.d / 2 + R + .15, r.z + r.d / 2 - R - .15);
    for (const c of r.circles) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + R; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
  }
  function fadeSwap(fn) {
    const f = $('#fade'); f.classList.add('on'); trip = { fade: true };
    setTimeout(() => { fn(); trip = null; f.classList.remove('on'); }, 400);
  }
  function enterOffice(key) {
    const r = town.rooms && town.rooms[key], it = C.internships && C.internships[key];
    if (!r || trip || !it || it.pending) { if (it && it.pending) ui.open('internship', { key }); return; }
    if (P.seat) standUp();
    audio.chime('open'); game.markSeen(key);
    fadeSwap(() => {
      P.room = key; P.floor = r.y; P.pos.set(r.spawn.x, r.y, r.spawn.z); P.vel.set(0, 0, 0); P.yaw = r.spawn.yaw; avatar.root.rotation.y = P.yaw;
      cam.yaw = P.yaw + Math.PI; cam.pitch = .14; cam.savedDist = cam.dist; cam.dist = 4.2; cam.cur = 3; cam.target.set(P.pos.x, r.y + 1.55, P.pos.z);
      env.setIndoor(true); jimmy.root.visible = false; doorUntil = performance.now() + 1500;
      const org = it.org.split(',')[0].replace(/ Pvt\. Ltd\.| \(.*\)/g, ''), { from } = splitDates(it.dates), an = /^[AEIOU]/i.test(it.role) ? 'an' : 'a';
      const lines = [`Welcome to ${org}! I joined here in ${from} as ${an} ${it.role}. Let me show you what I worked on 💻`, ...it.points.map(firstPerson)];
      if (it.projects.length) lines.push(`What I built here: ${it.projects.map(p => p.title).join(', ')}. You'll find ${it.projects.length > 1 ? 'them' : 'it'} at the Project Exhibition!`);
      office = { key, lines, i: -1, t: 1.4, talk: false, hobby: hobbyNow };
      if (hobbyNow) { avatar.setHobby(null); $('#hobbyChip').hidden = true; }
      ui.toast(`Inside ${org}`, `Joined ${from}`, '🏢', true);
    });
  }
  function nextLine() {
    if (!office) return;
    office.i++;
    if (office.i >= office.lines.length) { office.talk = false; say('That was my time here! Walk back out through the door whenever you are ready 🚪', 6); office.t = 1e9; return; }
    const line = office.lines[office.i];
    office.talk = true; office.t = Math.max(5, line.split(/\s+/).length * .38);
    say(line, office.t + .4, `${office.i + 1} / ${office.lines.length} · click for next`);
    if (office.i === 0) { P.yaw = cam.yaw; cam.yaw = P.yaw + .5; cam.pitch = .1; cam.dist = 5.4; }   // turn to face you
  }
  sayEl.addEventListener('click', () => { if (office && office.talk) nextLine(); canvas.focus({ preventScroll: true }); });
  function leaveRoom() {
    P.room = null; P.floor = 0; env.setIndoor(false); jimmy.root.visible = true; cam.dist = cam.savedDist || 7.5;
    if (office && office.hobby) startHobby(office.hobby, $('#hobbyName').textContent);
    office = null; sayEl.classList.remove('on');
  }
  function exitOffice() {
    if (!P.room || trip) return;
    const key = P.room, r = town.rooms[key], it = C.internships[key], { to } = splitDates(it.dates);
    const org = it.org.split(',')[0].replace(/ Pvt\. Ltd\.| \(.*\)/g, ''), still = /present/i.test(to);
    audio.chime('close');
    fadeSwap(() => {
      leaveRoom();
      P.pos.set(r.out.x, 0, r.out.z); P.vel.set(0, 0, 0); P.yaw = r.out.yaw; avatar.root.rotation.y = P.yaw;
      cam.yaw = P.yaw + .55; cam.pitch = .16; cam.cur = 3; cam.target.set(P.pos.x, 1.55, P.pos.z); doorUntil = performance.now() + 2500;
      jimmy.root.position.set(P.pos.x - 1.2, 0, P.pos.z + 1.2);
      say(still ? `I'm still working here at ${org}! Meanwhile, let's explore my other world! 🌍` : `I completed my internship at ${org} in ${to} 🎓 Let's explore the rest of my world!`, 7);
      ui.toast(still ? `Still working at ${org}` : `Internship completed · ${to}`, still ? `Since ${splitDates(it.dates).from}` : it.role, still ? '💚' : '🎓');
      avatar.setPose('wave');
    });
  }
  function updateOffice(dt) {
    sayT -= dt;
    if (sayT <= 0) sayEl.classList.remove('on');
    if (office && !trip && !ui.panelOpen && (office.t -= dt) <= 0) nextLine();
    // walking right up to a door uses it, no key needed
    if (performance.now() > doorUntil && !trip && !ui.panelOpen && near && (near.action === 'enterOffice' || near.action === 'exitOffice')) {
      const sp = Math.hypot(P.vel.x, P.vel.z), d = Math.hypot(P.pos.x - near.x, P.pos.z - near.z);
      const toward = (near.x - P.pos.x) * P.vel.x + (near.z - P.pos.z) * P.vel.z > 0;
      if (sp > .3 && toward && d < (near.action === 'exitOffice' ? 1.1 : 2.4)) { doorUntil = performance.now() + 3000; near.action === 'enterOffice' ? enterOffice(near.key) : exitOffice(); }
    }
    // the bubble floats above her head
    if (sayEl.classList.contains('on')) {
      headP.set(P.pos.x, P.pos.y + 2.05, P.pos.z).project(camera);
      const vis = headP.z < 1, x = (headP.x * .5 + .5) * innerWidth, y = (-headP.y * .5 + .5) * innerHeight;
      sayEl.style.transform = `translate(${MathUtils.clamp(x, 160, innerWidth - 160)}px, ${Math.max(y, 90)}px) translate(-50%, -100%)`; sayEl.style.visibility = vis ? 'visible' : 'hidden';
    }
  }
  /* ---------- riding a BMTC bus or the metro ---------- */
  let ride = null;
  const rideP = new Vector3(), rideF = new Vector3(), rideSide = new Vector3(), camWant = new Vector3(), rideLook = new Vector3(), lookWant = new Vector3();
  const stopZone = { techpark: 'techpark', college: 'college', avenue: 'internships', expo: 'expo', cafes: 'cafes' };
  function startRide(mode, from, to) {
    const T = town.transit, list = mode === 'bus' ? T.stops : T.metro.stations, dest = list.find(s => s.id === to);
    if (ride || trip || !dest || from === to) return;
    if (P.seat) standUp();
    if (P.room) leaveRoom();
    audio.chime('open');
    fadeSwap(() => {
      const job = mode === 'bus' ? traffic.rideBusFrom(from, to) : traffic.rideTrain(from, to);
      ride = { mode, to: dest, job, end: 0 };
      avatar.root.visible = false; jimmy.root.visible = false; blob.visible = false; sayEl.classList.remove('on');
      traffic.rideView(mode, rideP, rideF);
      rideSide.set(rideF.z, 0, -rideF.x);
      camera.position.copy(rideP).addScaledVector(rideF, mode === 'bus' ? -12 : -21).addScaledVector(rideSide, mode === 'bus' ? 3.6 : -8); camera.position.y = rideP.y + (mode === 'bus' ? 3.9 : 4.5);
      rideLook.copy(rideP);
      $('#rideIco').textContent = mode === 'bus' ? '🚌' : '🚇';
      $('#rideName').textContent = mode === 'bus' ? `BMTC bus via Chandapura · to ${dest.name}` : `Metro · to ${dest.name}`;
      $('#rideChip').hidden = false;
      ui.toast(mode === 'bus' ? 'All aboard the BMTC bus!' : 'All aboard the metro!', `Next stop: ${dest.name}`, mode === 'bus' ? '🚌' : '🚇');
    });
  }
  function updateRide(dt) {
    traffic.rideView(ride.mode, rideP, rideF);
    P.pos.set(rideP.x, 0, rideP.z); P.vel.set(0, 0, 0);
    rideSide.set(rideF.z, 0, -rideF.x);
    const bus = ride.mode === 'bus';
    camWant.copy(rideP).addScaledVector(rideF, bus ? -12 : -21).addScaledVector(rideSide, bus ? 3.6 : -8); camWant.y = rideP.y + (bus ? 3.9 : 4.5);
    lookWant.copy(rideP).addScaledVector(rideF, 9); lookWant.y = rideP.y + 1.6;
    const k = 1 - Math.exp(-2.5 * dt);
    camera.position.lerp(camWant, k); rideLook.lerp(lookWant, k); camera.lookAt(rideLook);
    if (ride.job.done && (ride.end += dt) > .7 && !trip) fadeSwap(arriveRide);
  }
  function arriveRide() {
    const d = ride.to, mode = ride.mode, z = town.zones.find(zz => zz.id === stopZone[d.id]);
    P.pos.set(d.ix, 0, d.iz); P.floor = 0; P.vel.set(0, 0, 0);
    P.yaw = z ? Math.atan2(z.x - d.ix, z.z - d.iz) : P.yaw; avatar.root.rotation.y = P.yaw;
    cam.yaw = P.yaw + Math.PI + .35; cam.pitch = .25; cam.cur = cam.dist; cam.target.set(d.ix, 1.55, d.iz);
    avatar.root.visible = true; blob.visible = true; jimmy.root.visible = true; jimmy.root.position.set(d.ix + Math.sin(P.yaw + 1.4) * 1.3, 0, d.iz + Math.cos(P.yaw + 1.4) * 1.3);
    $('#rideChip').hidden = true; ride = null;
    say(mode === 'bus' ? `Thank you, BMTC! 🚌 This is ${d.name}: ${d.near}.` : `The metro is so quick! 🚇 This is ${d.name}: ${d.near}.`, 6);
  }
  $('#rideSkip').addEventListener('click', () => { if (ride) traffic.skipRide(ride.mode); canvas.focus({ preventScroll: true }); });

  /* ---------- road safety: vehicles stop for you, but please use the footpath ---------- */
  let warnCool = 0, zebraThanked = false;
  function roadSafety(ts, dt) {
    warnCool -= dt;
    if (ts.honk) audio.chime('horn');
    if (!ts.blocked || warnCool > 0 || ui.panelOpen || trip) return;
    warnCool = 9;
    if (ts.onZebra) { if (!zebraThanked) { zebraThanked = true; say('The traffic stopped for me at the zebra crossing 🦓 Always cross here!', 5); } return; }
    const n = store.get('roadWarn', 0) + 1; store.set('roadWarn', n);
    if (n === 1) {
      ui.toast('Careful, a vehicle is coming! ⚠️', 'Please walk on the footpath, and cross the road only at a zebra crossing 🚸', '⚠️', true);
      say("Oops! The road is for vehicles. I'll walk on the footpath next time 🚶‍♀️", 6);
    } else {
      ui.toast(`On the road again! (warning ${n})`, "Please don't walk on the road next time. Footpaths are safer 🚸", '⚠️', true);
      say('Sorry! Back to the footpath. Next time I will stay off the road 🙏', 6);
    }
  }

  /* ---------- café manners: empty cups and paper plates go in a dustbin ---------- */
  let carry = null, carryT = 0, carryNag = false, pendingCarry = null, toss = null;
  const tossPos = new Vector3(), cupFly = new Mesh(new CylinderGeometry(.06, .045, .14, 10), new MeshStandardMaterial({ color: '#f4efe6', roughness: .8 }));
  cupFly.visible = false; scene.add(cupFly);
  function giveCarry(kind) {
    if (carry) return;
    carry = kind; carryT = 0; carryNag = false; avatar.setCarry(kind);
    $('#carryIco').textContent = kind === 'cup' ? '🥤' : '🥟'; $('#carryName').textContent = kind === 'cup' ? 'Done with my coffee!' : 'Done with my chai & samosa!';
    $('#carryChip').hidden = false;
    say(kind === 'cup' ? 'That was a lovely coffee ☕ Now let me find a dustbin for the cup 🗑️' : 'Yum! Now the paper plate and cup go in a dustbin 🗑️', 5);
  }
  function snack() {
    if (carry) { say('Let me throw this one away first 🗑️', 3.5); return; }
    P.yaw = Math.atan2(-40 - P.pos.x, 32 - P.pos.z); P.vel.set(0, 0, 0);
    audio.chime('open'); ui.toast('Masala chai & a hot samosa', 'From the coffee cart', '☕');
    say('Chai and samosa, the best combo in Bengaluru! 😋', 3.5);
    setTimeout(() => giveCarry('plate'), 3800);
  }
  function updateCarry(dt) {
    if (toss) {
      toss.t += dt;
      if (!toss.launched && toss.t > .32) { toss.launched = true; avatar.handWorld(toss.from); avatar.setCarry(null); cupFly.visible = true; }
      if (toss.launched) {
        const u = Math.min((toss.t - .32) / .55, 1);
        tossPos.set(toss.bin[0], .95, toss.bin[1]); cupFly.position.lerpVectors(toss.from, tossPos, u); cupFly.position.y += Math.sin(u * Math.PI) * .7;
        cupFly.rotation.set(u * 9, 0, u * 5);
        if (u >= 1) {
          cupFly.visible = false; toss = null; carry = null; $('#carryChip').hidden = true; audio.chime('pick');
          ui.toast('Thanks for keeping Bengaluru clean! 💚', 'Litter goes in the dustbin, never on the street', '🗑️');
          say("Into the dustbin it goes! 🗑️ Let's keep our city clean.", 4.5);
        }
      }
      return;
    }
    if (!carry || ride || P.room || !town.bins) return;
    carryT += dt;
    let best = null, bd = 1e9;
    for (const b of town.bins) { const d = Math.hypot(P.pos.x - b[0], P.pos.z - b[1]); if (d < bd) { bd = d; best = b; } }
    $('#carryTip').textContent = best ? `Walk up to a dustbin to throw it away · nearest ${Math.max(1, Math.round(bd))} m` : 'Find a dustbin';
    if (best && bd < 1.5 && !ui.panelOpen && !P.seat && P.onGround) {
      P.yaw = Math.atan2(best[0] - P.pos.x, best[1] - P.pos.z); P.vel.set(0, 0, 0);
      avatar.toss(); toss = { t: 0, bin: best, from: new Vector3(), launched: false };
    } else if (carryT > 45 && !carryNag) { carryNag = true; say("I'm still holding my rubbish. I'll find a dustbin, never the roadside 🗑️", 5); }
  }

  function flash() { const f = $('#fade'); f.style.transition = 'none'; f.classList.add('on'); requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.classList.remove('on'); }); }

  // fast travel: a cinematic crane shot that rises over the town, glides across and settles behind her
  // (a quick fade instead for visitors who prefer reduced motion)
  let trip = null;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const qp = new Vector3(), ql = new Vector3();
  const bez = (out, a, b, c, u) => out.copy(a).multiplyScalar((1 - u) * (1 - u)).addScaledVector(b, 2 * (1 - u) * u).addScaledVector(c, u * u);
  function arrive(tr) {
    if (P.room) leaveRoom();
    P.pos.copy(tr.dest); P.vel.set(0, 0, 0); P.yaw = tr.yaw; avatar.root.rotation.y = tr.yaw;
    cam.yaw = tr.yaw + Math.PI; cam.pitch = .3; jimmy.root.position.set(P.pos.x + 1.2, 0, P.pos.z + 1.2);
  }
  function travel(z, done) {
    if (!z || trip || ride) return;
    if (P.seat) standUp();
    ui.close();
    const dest = new Vector3(z.spawn[0], 0, z.spawn[1]);
    const yaw = Math.atan2(z.x - dest.x, z.z - dest.z) || P.yaw;
    if (reduceMotion || !started || P.room) {
      const f = $('#fade'); f.classList.add('on'); trip = { fade: true };
      setTimeout(() => { arrive({ dest, yaw }); cam.target.set(dest.x, 1.55, dest.z); cam.cur = cam.dist; f.classList.remove('on'); trip = null; done && done(); }, 380);
      return;
    }
    const l0 = cam.target.clone(), p0 = camera.position.clone(), l1 = new Vector3(dest.x, 1.55, dest.z);
    const cy = yaw + Math.PI, cp = Math.cos(.3);
    const p1 = l1.clone().add(new Vector3(Math.sin(cy) * cp, Math.sin(.3), Math.cos(cy) * cp).multiplyScalar(cam.dist));
    const dist = l0.distanceTo(l1), lm = l0.clone().lerp(l1, .5), pm = p0.clone().lerp(p1, .5);
    pm.y = Math.max(p0.y, p1.y) + 10 + dist * .35;
    trip = { t: 0, D: MathUtils.clamp(1.3 + dist / 50, 1.6, 3.2), l0, lm, l1, p0, pm, p1, dest, yaw, moved: false, done };
    audio.chime('open');
  }
  function updateTrip(dt) {
    const tr = trip; tr.t += dt;
    const u = Math.min(tr.t / tr.D, 1), e = u * u * u * (u * (u * 6 - 15) + 10);
    bez(qp, tr.p0, tr.pm, tr.p1, e); bez(ql, tr.l0, tr.lm, tr.l1, e);
    camera.position.copy(qp); camera.lookAt(ql);
    if (!tr.moved && e >= .5) { arrive(tr); tr.moved = true; }
    if (u >= 1) { cam.target.copy(tr.l1); cam.cur = cam.dist; trip = null; tr.done && tr.done(); }
  }

  /* ---------- physics ---------- */
  const { boxes, circles } = town.colliders;
  function collide(p, R) {
    R = R || P.R;
    for (let it = 0; it < 2; it++) {
      for (const b of boxes) {
        const hx = b.w / 2, hz = b.d / 2;
        if (Math.abs(p.x - b.x) > hx + R || Math.abs(p.z - b.z) > hz + R) continue;
        const cx = MathUtils.clamp(p.x, b.x - hx, b.x + hx), cz = MathUtils.clamp(p.z, b.z - hz, b.z + hz);
        let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d === 0) { // centre inside the box: push out through the nearest face
          const ox = hx - Math.abs(p.x - b.x), oz = hz - Math.abs(p.z - b.z);
          if (ox < oz) p.x = b.x + Math.sign(p.x - b.x || 1) * (hx + R); else p.z = b.z + Math.sign(p.z - b.z || 1) * (hz + R);
        } else if (d < R) { p.x = cx + dx / d * R; p.z = cz + dz / d * R; }
      }
      for (const c of circles) {
        const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + R;
        if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
        const d = Math.hypot(dx, dz); if (d < rr) { const k = d > 1e-4 ? rr / d : 0; p.x = c.x + (d > 1e-4 ? dx * k : rr); p.z = c.z + dz * k; }
      }
      const r = Math.hypot(p.x, p.z); if (r > WORLD_R) { p.x *= WORLD_R / r; p.z *= WORLD_R / r; }
    }
  }

  let lastStep = 0;
  function updatePlayer(dt) {
    let ix = 0, iy = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    ix += joy.x; iy += joy.y;
    let len = Math.hypot(ix, iy); if (len > 1) { ix /= len; iy /= len; len = 1; }
    if (P.seat && len > .2 && !paused) standUp();
    if (paused || ui.panelOpen || P.seat || trip || ride) { ix = iy = len = 0; jumpQueued = false; }
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(joy.x, joy.y) > .92;
    const speed = len * (run ? 8.2 : 4.3);
    const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
    let wx = -s * iy + c * ix, wz = -c * iy - s * ix; const wl = Math.hypot(wx, wz) || 1; wx = wx / wl * speed; wz = wz / wl * speed;
    const acc = P.onGround ? 11 : 2.5;
    P.vel.x = damp(P.vel.x, wx, acc, dt); P.vel.z = damp(P.vel.z, wz, acc, dt);
    if (speed > .2) P.yaw = dampAngle(P.yaw, Math.atan2(wx, wz), 11, dt);
    if (jumpQueued && P.onGround) { P.vel.y = 7.2; P.onGround = false; audio.chime('jump'); }
    jumpQueued = false;
    P.vel.y -= 20 * dt;
    P.pos.addScaledVector(P.vel, dt);
    if (P.pos.y <= P.floor) { if (!P.onGround && P.vel.y < -4) { P.landed = .25; audio.step(true); } P.pos.y = P.floor; P.vel.y = 0; P.onGround = true; }
    if (P.room) roomCollide(P.pos); else { collide(P.pos); traffic.collide(P.pos, P.R); }
    // camera follows behind when walking forward and the player hasn't moved it recently
    const hs = Math.hypot(P.vel.x, P.vel.z);
    if (hs > 1 && t - cam.lastDrag > 1.6 && iy > .3) cam.yaw = dampAngle(cam.yaw, P.yaw + Math.PI, .9 * Math.min(hs / 6, 1), dt);

    // animation
    const st = avatar.state;
    st.phase += dt * (hs * 1.55 + (hs > .3 ? 3.6 : 0));
    if (!ui.panelOpen) {
      if (!P.onGround) { avatar.setPose(P.vel.y > 0 ? 'gJump' : 'gFall'); st.poseSpeed = 10; }
      else if (hs > 5.4) { avatar.setPose('gRun'); st.poseSpeed = 16; }
      else if (hs > .35) { avatar.setPose('gWalk'); st.poseSpeed = 16; }
      else if (office && office.talk) { avatar.setPose('explain'); st.poseSpeed = 8; }
      else { P.idle += dt; avatar.setPose(P.idle > 1.2 ? 'pockets' : 'idle'); st.poseSpeed = 8; }
      if (hs > .35 || !P.onGround) P.idle = 0;
    } else st.poseSpeed = P.seat ? 6 : 8;
    // footsteps on each stride
    const half = Math.floor(st.phase / Math.PI);
    if (P.onGround && hs > .6 && half !== lastStep) audio.step(hs > 5.4);
    lastStep = half;
    // place the rig
    P.landed = Math.max(0, P.landed - dt);
    avatar.root.position.set(P.pos.x, P.pos.y + (P.onGround ? Math.abs(Math.sin(st.phase)) * Math.min(hs / 8, 1) * .07 - P.landed * .25 : 0), P.pos.z);
    if (P.seat) avatar.root.position.y = P.seat.seatY - .75;   // hips on the chair
    avatar.root.rotation.y = dampAngle(avatar.root.rotation.y, P.yaw, 18, dt);
    avatar.root.rotation.x = damp(avatar.root.rotation.x, hs > 5.4 ? .08 : 0, 6, dt);
    blob.position.set(P.pos.x, P.floor + .05, P.pos.z); blob.scale.setScalar(1 / (1 + (P.pos.y - P.floor) * .35));
  }

  /* ---------- camera with collision ---------- */
  const ray = new Ray(), hit = new Vector3(), dir = new Vector3(), want = new Vector3();
  function updateCamera(dt) {
    // a soft spring that leads slightly in the direction of travel
    want.set(P.pos.x + P.vel.x * .12, P.floor + (P.pos.y - P.floor) * .6 + 1.55, P.pos.z + P.vel.z * .12);
    cam.target.x = damp(cam.target.x, want.x, 9, dt); cam.target.z = damp(cam.target.z, want.z, 9, dt); cam.target.y = damp(cam.target.y, want.y, 5, dt);
    const fov = baseFov + (Math.hypot(P.vel.x, P.vel.z) > 5.4 ? 4 : 0);
    if (Math.abs(camera.fov - fov) > .01) { camera.fov = damp(camera.fov, fov, 3, dt); camera.updateProjectionMatrix(); }
    const cp = Math.cos(cam.pitch);
    dir.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp).normalize();
    ray.set(cam.target, dir);
    let allowed = cam.dist;
    for (const b of town.blockers) {
      if (b.distanceToPoint(cam.target) > allowed) continue;
      if (b.containsPoint(cam.target)) continue;
      if (ray.intersectBox(b, hit)) allowed = Math.min(allowed, Math.max(.3, hit.distanceTo(cam.target) - .3));
    }
    cam.cur = allowed < cam.cur ? damp(cam.cur, allowed, 25, dt) : damp(cam.cur, allowed, 3, dt);
    camera.position.copy(cam.target).addScaledVector(dir, cam.cur);
    if (camera.position.y < P.floor + .35) camera.position.y = P.floor + .35;
    camera.lookAt(cam.target);
    avatar.root.visible = cam.cur > .9;   // don't fill the screen with hair when squeezed against a wall
    // look at whatever you're next to, otherwise the way you're heading
    avatar.lookAt(near ? MathUtils.clamp(Math.sin(Math.atan2(near.x - P.pos.x, near.z - P.pos.z) - P.yaw) * 1.4, -1, 1) : 0, near ? .15 : 0);
  }

  /* ---------- zones + interaction points ---------- */
  let zoneNow = null;
  function updateZones() {
    let best = null, bestK = 1;
    for (const z of town.zones) { const k = Math.hypot(P.pos.x - z.x, P.pos.z - z.z) / z.r; if (k < bestK) { bestK = k; best = z; } }
    if (P.room) best = town.zones.find(z => z.id === P.room) || best;
    if (best !== zoneNow) {
      zoneNow = best; ui.setZone(best);
      if (best && !found.has(best.id)) {
        found.add(best.id); store.set('found', [...found]); progress();
        if (started) { ui.toast(best.name, best.sub, best.icon, true); audio.chime('discover'); }
        if (mainIds.every(id => found.has(id)) && started) setTimeout(() => ui.toast('You found every place!', 'Thanks for exploring my world 💛', '🏆', true), 3800);
      }
    }
    let n = null, nd = 1e9;
    for (const it of town.interacts) { if ((it.room || null) !== P.room) continue; const d = Math.hypot(P.pos.x - it.x, P.pos.z - it.z); if (d < it.r && d < nd) { nd = d; n = it; } }
    jimmyIt.x = jimmy.root.position.x; jimmyIt.z = jimmy.root.position.z;
    { const d = Math.hypot(P.pos.x - jimmyIt.x, P.pos.z - jimmyIt.z); if (!n && d < jimmyIt.r && !P.seat && !P.room) n = jimmyIt; }
    if (ride) n = null;
    near = n; ui.setPrompt(paused || ui.panelOpen ? null : n);
  }

  /* ---------- resize ---------- */
  function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); post.setSize(innerWidth, innerHeight); }
  addEventListener('resize', resize);

  /* ---------- warm up and wait for the player ---------- */
  setLoad(90, 'Almost there…'); await nextFrame();
  updatePlayer(0); updateCamera(1); updateZones();
  try { renderer.compile(scene, camera); } catch (e) { /* not fatal */ }
  post.render(0);
  setLoad(100, 'Ready!');
  // real 3D furniture models arrive in the background
  const propsReady = loadProps(scene, town.props, quality).catch(e => console.warn('[world] props', e));
  const startBtn = $('#startBtn'); startBtn.disabled = false; startBtn.focus({ preventScroll: true });

  let last = performance.now(), frames = 0, fpsT = 0, mapTick = 0, lowFor = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(Math.max((now - last) / 1000, 0), .1); last = Math.max(now, last);
    if (ui.menuOpen) return;                      // the menu covers the world: save the GPU
    t += dt;
    if (!ride) { updatePlayer(dt); updateHobby(dt); }
    updateOffice(dt); updateCarry(dt);
    roadSafety(traffic.update(dt, { x: P.pos.x, z: P.pos.z, onStreet: !P.room && !ride && !P.seat && P.pos.y < .6 }), dt);
    if (ride) updateRide(dt); else if (trip && !trip.fade) updateTrip(dt); else updateCamera(dt);
    updateZones();
    const focus = trip && !trip.fade ? ql : P.pos;
    env.update(dt, t, focus); updateLamps(dt, focus); post.setNight(env.night);
    for (const f of town.anim) f(dt, t);
    avatar.update(dt, t, { worldVelY: P.vel.y });
    jimmy.update(dt, t, { target: P.seat ? { x: P.seat.x + 1.2, z: P.seat.z + .8 } : P.pos, targetYaw: P.yaw, playerSpeed: Math.hypot(P.vel.x, P.vel.z), collide });
    if ((chatT -= dt) <= 0 && jimmy.resting) { ui.dogSay(lines[lineI++ % lines.length], 4.5); chatT = 22 + Math.random() * 14; }
    { const hp = jimmy.headPos; hp.y = 1.05; hp.project(camera);
      ui.dogBubble((hp.x * .5 + .5) * innerWidth, (-hp.y * .5 + .5) * innerHeight, hp.z < 1 && Math.abs(hp.x) < 1.1 && Math.abs(hp.y) < 1.1, dt); }
    if (++mapTick % 2 === 0) ui.drawMini(P.pos.x, P.pos.z, P.yaw, cam.yaw, found);
    audio.update(Math.hypot(P.pos.x, P.pos.z), Math.hypot(P.pos.x + 46, P.pos.z - 44), Math.hypot(P.vel.x, P.vel.z));
    post.render(dt);
    if (snapPending !== false && (snapPending -= dt) <= 0) { snapPending = false; grabSnap(); }
    // adaptive quality: step down if the frame rate stays low
    frames++; fpsT += dt;
    if (fpsT > 3) {
      const fps = frames / fpsT; frames = 0; fpsT = 0;
      lowFor = fps < 28 && !document.hidden ? lowFor + 1 : 0;
      if (quality.auto && lowFor >= 2) {
        lowFor = 0;
        if (quality.level !== 'low') { applyQuality(quality.level === 'high' ? 'mid' : 'low', true); ui.toast('Graphics lowered', 'to keep things smooth', '⚙️'); }
        else if (renderer.getPixelRatio() > .7) { renderer.setPixelRatio(Math.max(.7, renderer.getPixelRatio() - .15)); renderer.setSize(innerWidth, innerHeight, false); }
      }
    }
  }
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  startBtn.addEventListener('click', () => {
    if (started) return; started = true;
    $('#loader').classList.add('out'); setTimeout(() => { $('#loader').hidden = true; }, 700);
    $('#hud').hidden = false; canvas.focus({ preventScroll: true });
    if (store.get('sound', true)) audio.set(true);
    ui.syncMenu(); progress();
    const z = town.zones.find(z => z.id === 'welcome');
    ui.toast("Hey! I'm Preethi. Welcome to my world!", touch ? 'Use the joystick to walk around' : 'WASD to walk · drag to look · E to interact', '👋', false);
    if (!found.has('welcome')) { found.add('welcome'); store.set('found', [...found]); progress(); }
    setTimeout(() => ui.setZone(z), 0);
    setTimeout(() => ui.dogSay(content.petIntro, 5), 2500);
    setTimeout(() => $('#hint').classList.add('fade'), 25000);
  });
  requestAnimationFrame(frame);

  // handy for testing (and curious visitors in the console)
  window.__game = { traffic, pick, jimmy, quick, standUp, env, P, cam, town, ui, found, seen, quality, renderer, scene, camera, use, travel, keys, joy, applyQuality, post, propsReady,
    get trip() { return trip; },
    teleport(x, z, yaw = P.yaw) { P.pos.set(x, 0, z); P.vel.set(0, 0, 0); P.yaw = yaw; cam.yaw = yaw + Math.PI; cam.target.set(x, 1.5, z); },
    get near() { return near; }, get zone() { return zoneNow; } };
}

boot().catch(e => { console.error('[world]', e); const m = $('#loadMsg'); if (m) m.textContent = 'Something went wrong loading the world. The classic portfolio still has everything.'; });
