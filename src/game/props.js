// Real 3D models (CC0, Poly Haven; see assets/CREDITS.md), optimised with glTF-Transform:
// meshopt-compressed geometry and WebP textures. They load after the world is shown, and each
// model is drawn as instanced meshes, so ten café sets cost the same draw calls as one.
import { InstancedMesh, Matrix4, Quaternion, Vector3, Euler } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const FILES = {
  cafe_set: 'assets/models/cafe_set.glb', coffee_cart: 'assets/models/coffee_cart.glb', cafe_table: 'assets/models/cafe_table.glb',
  office_desk: 'assets/models/office_desk.glb', armchair: 'assets/models/armchair.glb', plant_a: 'assets/models/plant_a.glb',
};

// placements: [{ name, x, z, ry, s, high }] ('high' ones only on the High setting)
export async function loadProps(scene, placements, quality) {
  const list = placements.filter(p => FILES[p.name] && (!p.high || quality.level === 'high'));
  const byName = new Map(); list.forEach(p => { if (!byName.has(p.name)) byName.set(p.name, []); byName.get(p.name).push(p); });
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const made = [];
  await Promise.all([...byName].map(async ([name, ps]) => {
    let gltf;
    try { gltf = await loader.loadAsync(FILES[name]); } catch (e) { console.warn('[world] model failed', name, e); return; }
    const root = gltf.scene; root.updateMatrixWorld(true);
    const P = new Matrix4(), q = new Quaternion(), e = new Euler(), M = new Matrix4();
    root.traverse(o => {
      if (!o.isMesh) return;
      [].concat(o.material).forEach(m => { m.envMapIntensity = 1; if (m.map) m.map.anisotropy = 4; });
      const im = new InstancedMesh(o.geometry, o.material, ps.length);
      ps.forEach((p, i) => {
        e.set(0, p.ry || 0, 0); q.setFromEuler(e);
        P.compose(new Vector3(p.x, p.y || 0, p.z), q, new Vector3().setScalar(p.s || 1));
        im.setMatrixAt(i, M.multiplyMatrices(P, o.matrixWorld));
      });
      im.castShadow = quality.shadows; im.receiveShadow = true;
      im.computeBoundingSphere(); scene.add(im); made.push(im);
    });
  }));
  return made;
}
