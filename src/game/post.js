// Post-processing by quality level:
//   High:   N8AO ambient occlusion (full res) -> bloom -> tone mapping -> SMAA
//   Medium: N8AO ambient occlusion (half res, fast) -> bloom -> tone mapping -> FXAA
//   Low:    direct rendering, no extra passes (the renderer does the tone mapping)
import { Vector2, HalfFloatType, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { N8AOPass } from 'n8ao';

export function createPost(renderer, scene, camera) {
  let composer = null, ao = null, bloom = null, level = 'low';
  function dispose() {
    if (!composer) return;
    composer.passes.forEach(p => p.dispose && p.dispose()); composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer = null; ao = bloom = null;
  }
  function setLevel(l) {
    dispose(); level = l;
    if (l === 'low') return;
    const size = renderer.getDrawingBufferSize(new Vector2());
    const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType });
    composer = new EffectComposer(renderer, rt);
    const w = innerWidth, h = innerHeight;
    ao = new N8AOPass(scene, camera, w, h);
    ao.setQualityMode(l === 'high' ? 'Medium' : 'Performance');
    Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: .6, intensity: 2.2, halfRes: l !== 'high', gammaCorrection: false, screenSpaceRadius: false });
    composer.addPass(ao);
    bloom = new UnrealBloomPass(new Vector2(w / 2, h / 2), .32, .55, .95);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.addPass(l === 'high' ? new SMAAPass() : new FXAAPass());
    composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
  }
  return {
    setLevel,
    get level() { return level; },
    render(dt) { if (composer) composer.render(dt); else renderer.render(scene, camera); },
    setSize(w, h) { if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); } },
    // bloom a little stronger at night, when lamps and windows glow
    setNight(k) { if (bloom) { bloom.strength = .18 + k * .3; bloom.threshold = 3 - k * 2.2; } },
  };
}
