// Jimmy, Preethi's dog: a little cartoon beagle that trots after her, sits when she stops,
// wags his tail and now and then says something about her (lines from the classic page).
import { Group, Mesh, SphereGeometry, CapsuleGeometry, CylinderGeometry, ConeGeometry, BoxGeometry, MeshStandardMaterial, MathUtils, Vector3 } from 'three';

const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const dampAngle = (a, b, k, dt) => { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * (1 - Math.exp(-k * dt)); };

export function createJimmy({ shadows = true } = {}) {
  const M = {
    cream: new MeshStandardMaterial({ color: '#f6e6cc', roughness: .8 }),
    orange: new MeshStandardMaterial({ color: '#d98a3d', roughness: .75 }),
    dark: new MeshStandardMaterial({ color: '#2a1d18', roughness: .4 }),
    collar: new MeshStandardMaterial({ color: '#2f6fd6', roughness: .5 }),
    tag: new MeshStandardMaterial({ color: '#f2c14e', metalness: .8, roughness: .3 }),
    tongue: new MeshStandardMaterial({ color: '#e8707a', roughness: .5 }),
  };
  const m = (geo, mat, x = 0, y = 0, z = 0) => { const o = new Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = shadows; return o; };

  const root = new Group(), body = new Group(); root.add(body);
  // torso with an orange saddle patch
  const torso = m(new CapsuleGeometry(.17, .36, 8, 16), M.cream, 0, .42, 0); torso.rotation.x = Math.PI / 2; body.add(torso);
  const saddle = m(new SphereGeometry(.17, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), M.orange, 0, .47, -.02); saddle.scale.set(1.03, .9, 1.55); body.add(saddle);
  // legs (pivot at the hip so they can swing)
  const legs = [];
  for (const [x, z] of [[.1, .2], [-.1, .2], [.1, -.2], [-.1, -.2]]) {
    const hip = new Group(); hip.position.set(x, .38, z); body.add(hip);
    hip.add(m(new CapsuleGeometry(.055, .2, 4, 10).translate(0, -.17, 0), M.cream));
    hip.add(m(new SphereGeometry(.065, 10, 8), M.cream, 0, -.31, .02));
    legs.push({ hip, front: z > 0, side: x > 0 ? 1 : -1 });
  }
  // head
  const neck = new Group(); neck.position.set(0, .58, .26); body.add(neck);
  const head = m(new SphereGeometry(.16, 20, 16), M.cream, 0, .1, .04); head.scale.set(1, .95, 1.05); neck.add(head);
  const cap = m(new SphereGeometry(.163, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2.6), M.orange, 0, .12, .02); neck.add(cap);
  const snout = m(new SphereGeometry(.09, 16, 12), M.cream, 0, .04, .2); snout.scale.set(1, .8, 1.15); neck.add(snout);
  neck.add(m(new SphereGeometry(.035, 12, 10), M.dark, 0, .08, .3));                    // nose
  const tongue = m(new SphereGeometry(.035, 10, 8), M.tongue, 0, -.02, .25); tongue.scale.set(1, .5, 1.3); neck.add(tongue);
  for (const s of [1, -1]) {
    neck.add(m(new SphereGeometry(.026, 10, 8), M.dark, .065 * s, .15, .17));            // eyes
    const ear = new Group(); ear.position.set(.14 * s, .16, 0); neck.add(ear);
    const lobe = m(new SphereGeometry(.08, 12, 10), M.orange, .02 * s, -.09, 0); lobe.scale.set(.45, 1.25, .9); ear.add(lobe);
    legs.push({ ear, side: s });
  }
  const collar = m(new CylinderGeometry(.13, .14, .05, 18), M.collar, 0, -.02, .02); collar.rotation.x = .35; neck.add(collar);
  neck.add(m(new CylinderGeometry(.03, .03, .01, 12).rotateX(Math.PI / 2), M.tag, 0, -.08, .13));
  // tail
  const tail = new Group(); tail.position.set(0, .5, -.34); body.add(tail);
  const tailMesh = m(new ConeGeometry(.04, .26, 8).translate(0, .13, 0), M.cream); tail.add(tailMesh);
  tail.add(m(new SphereGeometry(.035, 8, 6), M.cream, 0, .26, 0));
  tail.rotation.x = -.7;

  const st = { phase: 0, sit: 0, yaw: 0, speed: 0, hop: 0, wag: 0, look: 0 };
  const pos = root.position, vel = new Vector3();

  // follow a point behind and beside the player
  function update(dt, t, { target, targetYaw, playerSpeed, collide }) {
    const side = .9, back = 1.5;
    const gx = target.x - Math.sin(targetYaw) * back + Math.cos(targetYaw) * side;
    const gz = target.z - Math.cos(targetYaw) * back - Math.sin(targetYaw) * side;
    let dx = gx - pos.x, dz = gz - pos.z, d = Math.hypot(dx, dz);
    if (Math.hypot(target.x - pos.x, target.z - pos.z) > 28) { pos.set(gx, 0, gz); d = 0; }   // got lost: catch up
    const want = d > .35 ? Math.min(d * 2.6, Math.max(playerSpeed + 1.5, 3.2), 10) : 0;
    const vx = d > 1e-3 ? dx / d * want : 0, vz = d > 1e-3 ? dz / d * want : 0;
    vel.x = damp(vel.x, vx, 7, dt); vel.z = damp(vel.z, vz, 7, dt);
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    if (collide) collide(pos, .3);
    st.speed = Math.hypot(vel.x, vel.z);
    // face where he's going, or look up at Preethi when resting
    const face = st.speed > .3 ? Math.atan2(vel.x, vel.z) : Math.atan2(target.x - pos.x, target.z - pos.z);
    st.yaw = dampAngle(st.yaw, face, st.speed > .3 ? 10 : 3, dt); root.rotation.y = st.yaw;
    // gait
    st.phase += dt * (st.speed * 3.2 + (st.speed > .3 ? 4 : 0));
    const gait = Math.min(st.speed / 4, 1);
    st.sit = damp(st.sit, st.speed < .25 ? 1 : 0, 5, dt);
    for (const l of legs) {
      if (l.ear) { l.ear.rotation.z = (.25 + Math.sin(st.phase * 2) * .25 * gait) * l.side; continue; }
      const sw = Math.sin(st.phase + (l.front ? 0 : Math.PI) + (l.side > 0 ? 0 : Math.PI * .5)) * .7 * gait;
      l.hip.rotation.x = l.front ? sw - st.sit * .15 : sw + st.sit * -1.2;
    }
    // sitting tilts the body back
    body.rotation.x = damp(body.rotation.x, -st.sit * .42, 8, dt);
    body.position.y = -st.sit * .1 + Math.abs(Math.sin(st.phase)) * .03 * gait;
    neck.rotation.x = -st.sit * -.35 + Math.sin(t * 1.3) * .04;
    // tail wags faster when he's happy (hop) or trotting
    st.wag = damp(st.wag, st.hop > 0 ? 1 : st.sit > .5 ? .55 : .35, 4, dt);
    tail.rotation.z = Math.sin(t * (8 + st.wag * 10)) * .55 * st.wag;
    tongue.visible = st.speed > 2 || st.hop > 0;
    // a happy hop when petted
    if (st.hop > 0) { st.hop = Math.max(0, st.hop - dt); body.position.y += Math.sin((1 - st.hop / .6) * Math.PI) * .35; }
  }
  return { root, update, pet() { st.hop = .6; }, get headPos() { return new Vector3(pos.x, .95, pos.z); }, get resting() { return st.sit > .8; } };
}
