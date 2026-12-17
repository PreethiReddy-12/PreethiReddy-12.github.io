// Physically based sky (Preetham scattering + procedural clouds from three's Sky), extended
// with a night sky (stars, moon, a faint city glow on the horizon). The same sky is captured
// into a PMREM environment map that lights and reflects off every PBR surface.
import { Scene, Vector3, PMREMGenerator } from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export function createSky(renderer) {
  const sky = new Sky(); sky.scale.setScalar(900); sky.frustumCulled = false; sky.renderOrder = -10;
  const u = sky.material.uniforms;
  u.uNight = { value: 0 }; u.uGain = { value: 1 }; u.uMoonDir = { value: new Vector3(.3, .7, -.6).normalize() };
  sky.material.fragmentShader = sky.material.fragmentShader
    .replace('uniform float time;', `uniform float time; uniform float uNight; uniform float uGain; uniform vec3 uMoonDir;
      float h31( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }`)
    .replace('gl_FragColor = vec4( texColor, 1.0 );', `vec3 col = texColor * uGain;
      // night: deep blue gradient, a faint glow of city light on the horizon, stars and the moon
      vec3 night = mix( vec3( 0.05, 0.065, 0.12 ), vec3( 0.008, 0.012, 0.035 ), clamp( direction.y * 1.5, 0.0, 1.0 ) );
      night += vec3( 0.03, 0.028, 0.035 ) * pow( 1.0 - abs( direction.y ), 8.0 );
      vec3 cell = floor( direction * 260.0 );
      float star = step( 0.9968, h31( cell ) ) * smoothstep( 0.02, 0.2, direction.y ) * ( 0.35 + 0.65 * h31( cell + 7.3 ) );
      night += vec3( star ) * 0.8;
      float md = dot( direction, normalize( uMoonDir ) );
      night += vec3( 0.95, 0.93, 0.86 ) * smoothstep( 0.99955, 0.99972, md ) + vec3( 0.04, 0.05, 0.08 ) * pow( max( md, 0.0 ), 40.0 );
      col = mix( col, night + col * 0.06, uNight );
      gl_FragColor = vec4( col, 1.0 );`);
  u.cloudCoverage.value = .38; u.cloudDensity.value = .5; u.cloudElevation.value = .55; u.cloudScale.value = .00018;

  // a second copy, small enough for the PMREM cube camera, renders the environment map
  const envScene = new Scene(), envSky = new Sky(); envSky.material = sky.material; envSky.scale.setScalar(40); envScene.add(envSky);
  const pmrem = new PMREMGenerator(renderer);
  let envRT = null;
  function captureEnv() {
    const t = u.time.value; u.time.value = 0;
    const rt = pmrem.fromScene(envScene, 0, .1, 100);
    u.time.value = t;
    if (envRT) envRT.dispose(); envRT = rt; return rt.texture;
  }
  return { sky, uniforms: u, captureEnv };
}
