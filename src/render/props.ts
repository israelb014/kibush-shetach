// CC0 low-poly models (see CREDITS.md), embedded as data URLs so they load the same on the web, in Electron (file://) and in the APK.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import wall2 from '../models/scifi_wall2.glb?inline';
import wall3 from '../models/scifi_wall3.glb?inline';
import crate from '../models/scifi_crate.glb?inline';
import rock from '../models/rock.glb?inline';
import pipes from '../models/pipes.glb?inline';
import computer from '../models/computer.glb?inline';

const SRC = { wall2, wall3, crate, rock, pipes, computer };
export type PropId = keyof typeof SRC;

/** One sub-mesh of a model with its node transform baked into the geometry. */
interface Part { geo: THREE.BufferGeometry; mat: string }
const parts: Partial<Record<PropId, Part[]>> = {};

export async function loadProps(): Promise<void> {
  const loader = new GLTFLoader();
  await Promise.all((Object.keys(SRC) as PropId[]).map(async (id) => {
    try {
      const g = await loader.loadAsync(SRC[id]);
      g.scene.updateMatrixWorld(true);
      const out: Part[] = [];
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (mats.length === 1) out.push({ geo, mat: mats[0].name });
        else for (const gr of geo.groups) { const sub = geo.clone(); sub.clearGroups(); sub.setDrawRange(gr.start, gr.count); out.push({ geo: sub, mat: mats[gr.materialIndex ?? 0].name }); }
      });
      parts[id] = out;
    } catch { parts[id] = []; }
  }));
}

export const propsReady = (): boolean => Object.keys(parts).length === Object.keys(SRC).length;

/** Size of a model's bounding box (model units). */
export function propBox(id: PropId): THREE.Box3 {
  const b = new THREE.Box3();
  for (const p of parts[id] ?? []) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); }
  return b;
}

/**
 * Instanced copies of a model. `paint` maps each source material name to a material
 * (materials are recolored per world). Returns a group of InstancedMeshes (one per sub-mesh).
 */
export function instanced(id: PropId, matrices: THREE.Matrix4[], paint: (name: string) => THREE.Material, shadows = true): THREE.Group {
  const g = new THREE.Group();
  if (!matrices.length) return g;
  for (const p of parts[id] ?? []) {
    const mat = paint(p.mat);
    const im = new THREE.InstancedMesh(p.geo, mat, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.frustumCulled = false;
    const lit = (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial;
    im.castShadow = shadows && lit;
    im.receiveShadow = lit;
    im.userData.sharedGeo = true;
    g.add(im);
  }
  return g;
}

export const m4 = (x: number, y: number, z: number, ry = 0, s: number | THREE.Vector3 = 1, rx = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : s);
