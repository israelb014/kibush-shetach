// Models built in code: drones, balls, crawler segments, power-up capsules, wall blocks.
import * as THREE from 'three';
import type { PowerKind } from '../core/sim';

export type DroneId = 'basic' | 'fast' | 'armored' | 'gold' | 'neon' | 'ufo';

const std = (color: string | number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.32, ...o });
const glow = (color: string | number, intensity = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false });

let softTex: THREE.Texture | null = null;
/** Soft round sprite used for halos and blob shadows. */
export function softDot(): THREE.Texture {
  if (softTex) return softTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  softTex = new THREE.CanvasTexture(c);
  return softTex;
}

export function halo(color: string, size: number, opacity = 0.8): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(color), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}

export function blobShadow(size: number, opacity = 0.55): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

function rotor(ring: string | number, hub: string | number, glowColor: string | number | null, r = 0.32): THREE.Group {
  const g = new THREE.Group();
  const torus = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 8, 24), std(ring, { metalness: 0.7, roughness: 0.25 }));
  torus.rotation.x = Math.PI / 2;
  g.add(torus);
  const blades = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.02, 20), new THREE.MeshBasicMaterial({ color: 0x9aa8b4, transparent: true, opacity: 0.35, depthWrite: false }));
  g.add(blades);
  const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10), std(hub));
  g.add(hubM);
  if (glowColor !== null) {
    const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(r + 0.04, 0.02, 6, 24), glow(glowColor, 1.6));
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.y = -0.04;
    g.add(ringGlow);
  }
  g.userData.spin = blades;
  return g;
}

function quad(body: THREE.Object3D, ring: string | number, hub: string | number, glowColor: string | number | null, arm: string | number, spread = 0.72, r = 0.32): THREE.Group {
  const g = new THREE.Group();
  g.add(body);
  const rotors: THREE.Group[] = [];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const ro = rotor(ring, hub, glowColor, r);
    ro.position.set(sx * spread, 0.08, sz * spread);
    g.add(ro);
    rotors.push(ro);
    const a = new THREE.Mesh(new THREE.BoxGeometry(spread * 1.25, 0.07, 0.1), std(arm));
    a.position.set((sx * spread) / 2, 0.04, (sz * spread) / 2);
    a.rotation.y = Math.atan2(-sz, sx);
    g.add(a);
  }
  g.userData.rotors = rotors;
  return g;
}

/** A drone model, about 1.9 units across, facing +x. */
export function makeDrone(id: DroneId): THREE.Group {
  let g: THREE.Group;
  if (id === 'fast') {
    g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), std('#f2b21b', { metalness: 0.5, roughness: 0.3 }));
    body.scale.set(1.7, 0.6, 0.75);
    g.add(body);
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10), std('#1b2430', { metalness: 0.9, roughness: 0.1 }));
    cockpit.scale.set(1.3, 0.7, 0.8);
    cockpit.position.set(0.2, 0.17, 0);
    g.add(cockpit);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 1.7), std('#e0a010'));
    wing.position.set(-0.1, 0, 0);
    g.add(wing);
    for (const s of [1, -1]) {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.7, 14), std('#3a3f46'));
      eng.rotation.z = Math.PI / 2;
      eng.position.set(-0.15, 0.02, s * 0.62);
      g.add(eng);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 12), glow('#5fe0ff', 2.6));
      flame.rotation.z = Math.PI / 2;
      flame.position.set(-0.72, 0.02, s * 0.62);
      g.add(flame);
    }
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.05), std('#e0a010'));
    fin.position.set(-0.5, 0.2, 0);
    g.add(fin);
  } else if (id === 'armored') {
    const body = new THREE.Group();
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), std('#3b3f45', { metalness: 0.8, roughness: 0.35, flatShading: true }));
    body.add(core);
    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.47, 0), glow('#ff3a2a', 2.2));
    body.add(inner);
    g = quad(body, '#2c3036', '#4a4f57', '#ff3a2a', '#2a2e33', 0.78, 0.3);
  } else if (id === 'gold') {
    const body = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 16), std('#e8b830', { metalness: 1, roughness: 0.18 }));
    core.scale.set(1.15, 0.8, 1);
    body.add(core);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), glow('#fff2b0', 2));
    eye.position.set(0.48, 0.02, 0);
    body.add(eye);
    g = quad(body, '#d8a422', '#f3d26a', '#ffd76a', '#c9961c');
  } else if (id === 'neon') {
    const body = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.44, 24, 16), new THREE.MeshStandardMaterial({ color: '#7a5cff', emissive: '#5a2cff', emissiveIntensity: 0.9, transparent: true, opacity: 0.8, metalness: 0.2, roughness: 0.2 }));
    core.scale.set(1.2, 0.75, 0.9);
    body.add(core);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 8, 32), glow('#ff4fd8', 2.4));
    band.rotation.x = Math.PI / 2;
    body.add(band);
    g = quad(body, '#55e0ff', '#ffffff', '#ff4fd8', '#9a7cff');
    const cols = ['#ff4fd8', '#55e0ff', '#7dff6a', '#ffd84f'];
    (g.userData.rotors as THREE.Group[]).forEach((r, i) => {
      const rg = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 24), glow(cols[i], 2.6));
      rg.rotation.x = Math.PI / 2;
      r.add(rg);
    });
  } else if (id === 'ufo') {
    g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 12), std('#8d969e', { metalness: 0.85, roughness: 0.25 }));
    disc.scale.set(1, 0.22, 1);
    g.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.06, 8, 40), std('#5a636b'));
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4fe0d0', transparent: true, opacity: 0.6, metalness: 0.1, roughness: 0.05, emissive: '#1a7a70', emissiveIntensity: 0.6 }));
    dome.position.y = 0.12;
    g.add(dome);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), glow('#5fffe6', 2.6));
      l.position.set(Math.cos(a) * 0.7, -0.02, Math.sin(a) * 0.7);
      g.add(l);
    }
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#5fffe6', transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = -0.5;
    g.add(beam);
    g.userData.spinBody = disc;
  } else {
    const body = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16), std('#e9eef2', { metalness: 0.35, roughness: 0.28 }));
    core.scale.set(1.15, 0.82, 1);
    body.add(core);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.05, 8, 32), std('#6d7a86', { metalness: 0.8 }));
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.12, 1, 1);
    body.add(band);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), glow('#4fe3ff', 2.6));
    eye.position.set(0.47, 0.03, 0);
    body.add(eye);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.12, 12), std('#c9d2da'));
    top.position.y = 0.38;
    body.add(top);
    g = quad(body, '#dfe6ec', '#9aa6b1', '#4fe3ff', '#c4ccd4');
  }
  // glowing ring under every drone (as in the mockups)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 6, 40), glow(id === 'armored' ? '#ff4a3a' : id === 'gold' ? '#ffd76a' : id === 'neon' ? '#ff4fd8' : '#4fe3ff', 2.2));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.42;
  g.add(ring);
  g.userData.ring = ring;
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  return g;
}

export function animateDrone(g: THREE.Object3D, t: number, dt: number): void {
  const rotors = g.userData.rotors as THREE.Group[] | undefined;
  if (rotors) for (const r of rotors) (r.userData.spin as THREE.Object3D).rotation.y += dt * 40;
  const sb = g.userData.spinBody as THREE.Object3D | undefined;
  if (sb) sb.rotation.y += dt * 2;
  const ring = g.userData.ring as THREE.Mesh | undefined;
  if (ring) ring.scale.setScalar(1 + Math.sin(t * 5) * 0.06);
}

export function makeBall(color: string, glowColor: string): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshStandardMaterial({ color, emissive: glowColor, emissiveIntensity: 0.32, metalness: 0.25, roughness: 0.28 }));
  g.add(core);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(glowColor).multiplyScalar(1.2), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(shell);
  const h = halo(glowColor, 2.0, 0.22);
  g.add(h);
  const veins = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), wireframe: true, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  g.add(veins);
  g.userData.veins = veins;
  return g;
}

export function makeCrawlerSegment(head: boolean): THREE.Group {
  const g = new THREE.Group();
  const s = head ? 0.5 : 0.36;
  const body = new THREE.Mesh(new THREE.SphereGeometry(s, 14, 10), std('#7a6070', { metalness: 0.7, roughness: 0.35, emissive: '#3a0610', emissiveIntensity: 0.6 }));
  body.scale.set(1.1, 0.75, 1);
  g.add(body);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(s * 0.95, 0.05, 6, 20), glow('#ff2a2a', 2.4));
  stripe.rotation.y = Math.PI / 2;
  stripe.scale.set(1, 0.75, 1);
  g.add(stripe);
  if (head) {
    for (const z of [0.18, -0.18]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), glow('#ff3020', 3));
      eye.position.set(0.42, 0.12, z);
      g.add(eye);
    }
    for (const z of [0.22, -0.22]) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.35, 6), std('#9aa0a8'));
      m.rotation.z = -Math.PI / 2;
      m.position.set(0.6, -0.08, z);
      g.add(m);
    }
  } else {
    for (const z of [0.36, -0.36]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.3), std('#3a3f46'));
      leg.position.set(0, -0.15, z);
      g.add(leg);
    }
  }
  return g;
}

export const POWER_COLORS: Record<PowerKind, string> = { shield: '#3d8bff', slow: '#3fe07a', life: '#ff4a5e', speed: '#38e8ff' };
export const POWER_NAMES: Record<PowerKind, string> = { shield: 'מגן', slow: 'האטה', life: 'חיים', speed: 'מהירות' };

function symbolTexture(kind: PowerKind): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffffff';
  g.lineWidth = 10;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.shadowColor = POWER_COLORS[kind];
  g.shadowBlur = 16;
  g.beginPath();
  if (kind === 'shield') {
    g.moveTo(64, 18); g.lineTo(104, 32); g.quadraticCurveTo(104, 86, 64, 110); g.quadraticCurveTo(24, 86, 24, 32); g.closePath(); g.stroke();
  } else if (kind === 'slow') {
    g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 38); g.moveTo(64, 64); g.lineTo(84, 74); g.stroke();
  } else if (kind === 'life') {
    g.moveTo(64, 104); g.bezierCurveTo(10, 66, 22, 18, 64, 42); g.bezierCurveTo(106, 18, 118, 66, 64, 104); g.fill();
  } else {
    g.moveTo(72, 14); g.lineTo(34, 72); g.lineTo(62, 72); g.lineTo(52, 114); g.lineTo(94, 52); g.lineTo(66, 52); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeCapsule(kind: PowerKind): THREE.Group {
  const g = new THREE.Group();
  const col = POWER_COLORS[kind];
  const glass = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.55, 8, 20), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, transparent: true, opacity: 0.55, metalness: 0.1, roughness: 0.05, depthWrite: false }));
  glass.position.y = 0.85;
  g.add(glass);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.22, 20), std('#4a525c', { metalness: 0.85 }));
  base.position.y = 0.11;
  g.add(base);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.1, 20), std('#6a737d', { metalness: 0.85 }));
  capTop.position.y = 1.62;
  g.add(capTop);
  const sym = new THREE.Sprite(new THREE.SpriteMaterial({ map: symbolTexture(kind), transparent: true, depthWrite: false, toneMapped: false }));
  sym.scale.setScalar(0.62);
  sym.position.y = 0.85;
  g.add(sym);
  const h = halo(col, 3.2, 0.55);
  h.position.y = 0.8;
  g.add(h);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2), transparent: true, opacity: 0.8, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  return g;
}

/** Geometry + materials for the wall-block obstacle (instanced). 2x2 cells. */
export function blockParts(accent: string): Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; y: number }> {
  const out: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; y: number }> = [];
  out.push({ geo: new THREE.BoxGeometry(1.8, 1.8, 1.8), mat: std('#8a97a3', { metalness: 0.7, roughness: 0.35 }), y: 0.95 });
  out.push({ geo: new THREE.BoxGeometry(1.98, 0.22, 1.98), mat: std('#3a434c', { metalness: 0.8 }), y: 1.86 });
  out.push({ geo: new THREE.BoxGeometry(1.98, 0.22, 1.98), mat: std('#3a434c', { metalness: 0.8 }), y: 0.11 });
  out.push({ geo: new THREE.BoxGeometry(1.86, 0.08, 1.86), mat: glow(accent, 1.6), y: 1.0 });
  for (const [x, z] of [[0.92, 0.92], [-0.92, 0.92], [0.92, -0.92], [-0.92, -0.92]]) {
    const g = new THREE.BoxGeometry(0.22, 1.95, 0.22); g.translate(x, 0, z);
    out.push({ geo: g, mat: std('#3a434c', { metalness: 0.8 }), y: 0.97 });
  }
  return out;
}
