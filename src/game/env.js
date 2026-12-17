// Environment: physically based sky + environment lighting, sun/moon with soft shadows,
// atmospheric fog, textured terrain, vegetation, water and birds, and the time-of-day
// blend (day / sunset / night, following the visitor's clock by default).
import {
  Mesh, Color, HemisphereLight, DirectionalLight, FogExp2, PlaneGeometry, BufferAttribute, MeshStandardMaterial, Vector3,
  BufferGeometry, DoubleSide, MathUtils, CircleGeometry, ShaderMaterial, UniformsLib, UniformsUtils,
} from 'three';
import { setGlow } from './kit.js';
import { pbr, textureSet } from './tex.js';
import { createSky } from './sky.js';
import { createVegetation } from './veg.js';
import { glassLight } from './arch.js';

export const WORLD_R = 96;       // walkable radius

// cheap smooth value noise (also used by places.js)
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/* time-of-day presets: sky scattering, sun/moon light, ambient, fog and exposure */
const PRESETS = {
  day: { sunEl: .92, sunAz: .75, lightEl: .92, lightAz: .75, sunI: 3.1, sunCol: '#fff3e2', hemiI: .15, hemiSky: '#bcd6f0', hemiGround: '#5d6847', envI: .32,
    fog: '#bccddb', fogD: .0042, exposure: .92, turb: 2.6, ray: 1.1, mie: .004, mieG: .8, cloud: .36, glow: 0, gain: 1 },
  sunset: { sunEl: .045, sunAz: 2.3, lightEl: .16, lightAz: 2.3, sunI: 2.3, sunCol: '#ffae6a', hemiI: .12, hemiSky: '#e9b08c', hemiGround: '#4f4038', envI: .4,
    fog: '#d39b7f', fogD: .0052, exposure: 1.0, turb: 5.5, ray: 2.4, mie: .009, mieG: .86, cloud: .45, glow: .7, gain: 1 },
  night: { sunEl: -.3, sunAz: 1.2, lightEl: .9, lightAz: 1.9, sunI: 1.1, sunCol: '#b4c4ff', hemiI: .55, hemiSky: '#6a7cc0', hemiGround: '#2a2c3a', envI: 3,
    fog: '#1a2240', fogD: .0045, exposure: 1.35, turb: 2, ray: 1, mie: .005, mieG: .8, cloud: .3, glow: 1, gain: 1 },
};
// which look fits the visitor's clock: morning & afternoon = day, 5-7 PM = sunset, 7 PM-6 AM = night
export function timeForClock(d = new Date()) { const h = d.getHours(); return h >= 19 || h < 6 ? 'night' : h >= 17 ? 'sunset' : 'day'; }

export function createEnv(scene, renderer, quality) {
  /* sky + environment map */
  const { sky, uniforms: skyU, captureEnv } = createSky(renderer);
  scene.add(sky);

  /* lights */
  const hemi = new HemisphereLight(); scene.add(hemi);
  const sun = new DirectionalLight(); sun.castShadow = quality.shadows; scene.add(sun, sun.target);
  const EXT = quality.level === 'high' ? 42 : 32;
  sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap); sun.shadow.bias = -.00035; sun.shadow.normalBias = .035;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -EXT; sc.right = sc.top = EXT; sc.near = 1; sc.far = 200;
  scene.fog = new FogExp2('#bccddb', .0042);

  /* terrain: flat town, rolling wooded hills beyond the edge; textured grass with dirt patches */
  const SIZE = 460, SEG = quality.level === 'low' ? 90 : 140;
  const gg = new PlaneGeometry(SIZE, SIZE, SEG, SEG); gg.rotateX(-Math.PI / 2);
  const pos = gg.attributes.position, col = new Float32Array(pos.count * 3), uv = gg.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
    const hill = MathUtils.smoothstep(r, WORLD_R + 14, 200) * (16 + noise(x * .025, z * .025) * 26);
    pos.setY(i, hill - .02); uv.setXY(i, x / 3.5, z / 3.5);
    const f = MathUtils.smoothstep(r, WORLD_R + 10, 170);           // hills are darker, wooded
    col[i * 3] = 1 - f * .38; col[i * 3 + 1] = 1 - f * .25; col[i * 3 + 2] = 1 - f * .4;
  }
  gg.setAttribute('color', new BufferAttribute(col, 3)); gg.computeVertexNormals();
  const groundMat = new MeshStandardMaterial({ color: '#4d6a2b', vertexColors: true, roughness: 1 });
  const groundU = { uDirt: { value: null }, uHasDirt: { value: 0 } };
  groundMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, groundU);
    sh.vertexShader = 'varying vec3 vGW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vGW; uniform sampler2D uDirt; uniform float uHasDirt;
      float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(gh(i), gh(i + vec2(1, 0)), u.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), u.x), u.y); }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      #ifdef USE_MAP
        // break up the tiling: blend a second, rotated sample and add large-scale variation
        vec3 g1 = texture2D(map, vMapUv).rgb, g2 = texture2D(map, vec2(vMapUv.y, -vMapUv.x) * 0.37 + 0.31).rgb;
        float n1 = gn(vGW.xz * 0.045), n2 = gn(vGW.xz * 0.19 + 3.1), n3 = gn(vGW.xz * 0.9);
        vec3 c = mix(g1, g2, 0.35 + 0.3 * n3);
        float dm = smoothstep(0.6, 0.76, n1 * 0.65 + n2 * 0.35) * uHasDirt;
        c = mix(c, texture2D(uDirt, vMapUv * 0.8).rgb, dm * 0.85);
        c *= mix(0.82, 1.12, n2);
        c *= mix(vec3(1.0), vec3(1.12, 1.04, 0.8), smoothstep(0.5, 0.85, n1) * 0.55);
        diffuseColor.rgb = c * diffuse * vColor.rgb;
      #endif`);
  };
  const ground = new Mesh(gg, groundMat);
  ground.receiveShadow = true; scene.add(ground);

  /* vegetation */
  const veg = createVegetation(scene, quality);

  // grass blades + wild flowers wherever ok(x, z) says the ground is open lawn
  function scatter(count, ok) {
    const N = 256, half = 112, data = new Uint8Array(N * N), flowers = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) / N * half * 2 - half, z = (j + .5) / N * half * 2 - half;
      data[j * N + i] = Math.hypot(x, z) < WORLD_R + 8 && ok(x, z) ? 255 : 0;
    }
    veg.makeGrass(data, N, half);
    const want = Math.round(count * (quality.level === 'low' ? .08 : .18));
    for (let k = 0; k < want * 6 && flowers.length < want; k++) {
      const x = (Math.random() - .5) * WORLD_R * 2.1, z = (Math.random() - .5) * WORLD_R * 2.1;
      if (Math.hypot(x, z) < WORLD_R + 4 && ok(x, z) && noise(x * .08, z * .08) > .55) flowers.push([x, z]);
    }
    veg.scatterFlowers(flowers);
  }

  /* water: rippled, reflects the sky, sun glints */
  const waterU = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 }, uDeep: { value: new Color('#1f3d40') }, uShallow: { value: new Color('#3f6b62') },
    uSkyTop: { value: new Color() }, uSkyHor: { value: new Color() }, uSunDir: { value: new Vector3() }, uSunCol: { value: new Color() },
  }]);
  const waterMat = new ShaderMaterial({
    uniforms: waterU, transparent: true, fog: true,
    vertexShader: `varying vec3 vW; varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; uniform vec3 uDeep, uShallow, uSkyTop, uSkyHor, uSunDir, uSunCol; varying vec3 vW; varying vec2 vUv;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vW.xz;
        float dx = cos(p.x * 1.9 + uTime * 1.4) * 0.05 + cos(p.x * 4.3 + p.y * 2.1 - uTime * 2.3) * 0.025 + cos((p.x + p.y) * 7.0 + uTime * 3.1) * 0.012;
        float dz = cos(p.y * 1.7 - uTime * 1.1) * 0.05 + cos(p.y * 3.9 - p.x * 1.7 + uTime * 2.0) * 0.025 + cos((p.x - p.y) * 6.5 - uTime * 2.7) * 0.012;
        vec3 n = normalize(vec3(-dx, 1.0, -dz));
        vec3 v = normalize(cameraPosition - vW);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 sky = mix(uSkyHor, uSkyTop, clamp(r.y * 1.6, 0.0, 1.0));
        float edge = smoothstep(0.55, 1.0, length(vUv - 0.5) * 2.0);
        vec3 body = mix(uDeep, uShallow, edge * 0.7);
        vec3 c = mix(body, sky, clamp(fres + 0.15, 0.0, 1.0));
        c += uSunCol * pow(max(dot(r, normalize(uSunDir)), 0.0), 220.0) * 3.0;
        gl_FragColor = vec4(c, 0.93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  function water(x, y, z, r) { const m = new Mesh(new CircleGeometry(r, 64), waterMat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); return m; }
  function pond(x, z, r) {
    const m = water(x, .06, z, r);
    // a stone edge
    const rim = new Mesh(new CircleGeometry(r + .9, 64), pbr('curb', { tint: '#d9d2c4' })); rim.rotation.x = -Math.PI / 2; rim.position.set(x, .035, z); rim.receiveShadow = true;
    const u = rim.geometry.attributes.uv, p = rim.geometry.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / 2, p.getY(i) / 2);
    scene.add(rim);
    return m;
  }

  /* birds: small dark silhouettes circling high over the town */
  const birds = [];
  const birdGeo = new BufferGeometry();
  birdGeo.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, .2, -.6, 0, -.12, 0, 0, -.2, 0, 0, .2, 0, 0, -.2, .6, 0, -.12]), 3));
  birdGeo.computeVertexNormals();
  const birdMat = new MeshStandardMaterial({ color: '#23242a', side: DoubleSide, roughness: 1 });
  for (let i = 0; i < 7; i++) {
    const b = new Mesh(birdGeo.clone(), birdMat); b.userData = { a: Math.random() * 6, r: 30 + Math.random() * 50, h: 30 + Math.random() * 14, s: .12 + Math.random() * .08, cx: (Math.random() - .5) * 60, cz: (Math.random() - .5) * 60, f: Math.random() * 6 };
    scene.add(b); birds.push(b);
  }

  /* blending between the time-of-day looks */
  const ca = new Color(), cb = new Color(), dir = new Vector3(), lightDir = new Vector3();
  const W = { day: 1, sunset: 0, night: 0 }, WT = { day: 1, sunset: 0, night: 0 };
  const mix = key => { ca.setRGB(0, 0, 0); for (const n in W) if (W[n] > 0) ca.add(cb.set(PRESETS[n][key]).multiplyScalar(W[n])); return ca; };
  const num = key => { let v = 0; for (const n in W) v += PRESETS[n][key] * W[n]; return v; };
  const sph = (v, el, az) => v.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  let envDirty = true;
  let indoor = false;
  function apply() {
    sph(dir, num('sunEl'), num('sunAz')); skyU.sunPosition.value.copy(dir);
    skyU.turbidity.value = num('turb'); skyU.rayleigh.value = num('ray'); skyU.mieCoefficient.value = num('mie'); skyU.mieDirectionalG.value = num('mieG');
    skyU.cloudCoverage.value = num('cloud'); skyU.uNight.value = W.night; skyU.uGain.value = num('gain');
    sph(lightDir, num('lightEl'), num('lightAz'));
    sun.color.copy(mix('sunCol')); sun.intensity = indoor ? 0 : num('sunI');
    hemi.color.copy(mix('hemiSky')); hemi.groundColor.copy(mix('hemiGround')); hemi.intensity = num('hemiI');
    scene.fog.color.copy(mix('fog')); scene.fog.density = num('fogD');
    renderer.toneMappingExposure = num('exposure');
    scene.environmentIntensity = num('envI');
    skyU.uMoonDir.value.copy(sph(new Vector3(), .75, 1.9));
    waterU.uSkyHor.value.copy(mix('fog')); waterU.uSkyTop.value.copy(mix('hemiSky')).multiplyScalar(.8); waterU.uSunDir.value.copy(lightDir); waterU.uSunCol.value.copy(mix('sunCol')).multiplyScalar(Math.min(1, num('sunI') / 3));
    setGlow(num('glow'));
    glassLight.uNight.value = W.night; glassLight.uSkyTop.value.copy(mix('hemiSky')).multiplyScalar(.75 * (1 - W.night * .85));
    glassLight.uSkyHor.value.copy(mix('fog')).multiplyScalar(1 - W.night * .5); glassLight.uSunDir.value.copy(lightDir); glassLight.uSunCol.value.copy(mix('sunCol'));
    envDirty = true;
  }
  let envT = 0;
  function refreshEnv() { scene.environment = captureEnv(); envDirty = false; }
  apply();
  let mode = 'auto', look = timeForClock(), clockT = 0;
  function target(name) { look = name; for (const n in WT) WT[n] = n === name ? 1 : 0; }
  target(look); for (const n in W) W[n] = WT[n]; apply(); refreshEnv();

  const snap = new Vector3();
  function update(dt, t, focus) {
    if (mode === 'auto' && (clockT -= dt) <= 0) { clockT = 30; const want = timeForClock(); if (want !== look) target(want); }
    let moving = false;
    for (const n in W) { const d = WT[n] - W[n]; if (Math.abs(d) > .001) { W[n] += Math.sign(d) * Math.min(Math.abs(d), dt * .5); moving = true; } }
    if (moving) apply();
    // re-capture the environment map while the light changes (at most twice a second)
    if (envDirty && (envT -= dt) <= 0) { envT = moving ? .5 : 0; refreshEnv(); }
    skyU.time.value = t;
    waterU.uTime.value = t;
    veg.update(dt, t, focus);
    // the shadow box follows the player, snapped to its texel grid so shadow edges do not shimmer
    const texel = EXT * 2 / quality.shadowMap;
    snap.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    sun.position.copy(snap).addScaledVector(lightDir, 90); sun.target.position.copy(snap); sun.target.updateMatrixWorld();
    birds.forEach(b => {
      const u = b.userData; u.a += u.s * dt;
      b.position.set(u.cx + Math.cos(u.a) * u.r, u.h + Math.sin(u.a * 3) * 1.5, u.cz + Math.sin(u.a) * u.r);
      b.rotation.set(0, -u.a, 0);
      const flap = Math.sin(t * 8 + u.f) * .3; const p = b.geometry.attributes.position;
      p.setY(1, flap); p.setY(5, flap); p.needsUpdate = true;
    });
    sky.position.copy(focus);
  }

  // textures arrive after the world is built
  function applyTextures() {
    const g = textureSet('grass'), d = textureSet('dirt');
    if (g.c) { groundMat.map = g.c; groundMat.color.set('#ffffff'); if (g.n) { groundMat.normalMap = g.n; groundMat.normalScale.set(.8, .8); } groundMat.needsUpdate = true; }
    if (d.c) { groundU.uDirt.value = d.c; groundU.uHasDirt.value = 1; }
    veg.applyTextures();
  }

  return {
    sun, hemi, ground, scatter, pond, water, update, applyTextures, veg,
    addTree: veg.addTree, buildTrees: veg.buildTrees,
    // mode: 'auto' (follows the clock), 'day', 'sunset' or 'night'
    // instant: jump straight to the look (used on load) instead of fading
    setIndoor(v) { if (indoor !== v) { indoor = v; apply(); } },
    setMode(m, instant) { mode = PRESETS[m] || m === 'auto' ? m : 'auto'; target(mode === 'auto' ? timeForClock() : mode); if (instant) { for (const n in W) W[n] = WT[n]; apply(); refreshEnv(); } },
    get mode() { return mode; }, get time() { return look; }, get night() { return W.night; },
  };
}
