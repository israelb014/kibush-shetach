// GPU-light particle system (one Points draw call) and the neon line ribbon.
import * as THREE from 'three';

export class Particles {
  readonly points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private base: Float32Array;
  private grav: Float32Array;
  private next = 0;
  private geo: THREE.BufferGeometry;

  constructor(n = 1600) {
    this.n = n;
    this.pos = new Float32Array(n * 3).fill(-9999);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.base = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uScale/max(1.0,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.0,length(d)); a*=a; gl_FragColor=vec4(vC*a,a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(px: number): void { (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = px; }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number, gravity = 0): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.life[i] = life; this.max[i] = life; this.base[i] = size; this.grav[i] = gravity;
  }

  burst(x: number, y: number, z: number, count: number, color: THREE.Color, speed: number, size = 0.35, life = 0.9, up = 1, gravity = -4): void {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.emit(x, y, z, Math.cos(a) * s, (0.4 + Math.random()) * speed * 0.6 * up, Math.sin(a) * s, color, size * (0.5 + Math.random()), life * (0.6 + Math.random() * 0.6), gravity);
    }
  }

  clear(): void { this.life.fill(0); this.pos.fill(-9999); this.size.fill(0); }

  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { if (this.size[i] !== 0) { this.size[i] = 0; } continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] += this.grav[i] * dt;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < 0.05) { this.pos[k + 1] = 0.05; this.vel[k + 1] *= -0.3; }
      const f = Math.max(0, this.life[i] / this.max[i]);
      this.size[i] = this.base[i] * Math.min(1, f * 2.5);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

/** Flat glowing ribbon through a polyline on the floor (the line being drawn). */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private posA: Float32Array;
  private uvA: Float32Array;
  private maxPts: number;
  private width: number;
  constructor(color: THREE.Color, width: number, opacity: number, profile: THREE.Texture | null, maxPts = 1200, y = 0.06) {
    this.maxPts = maxPts;
    this.width = width;
    this.geo = new THREE.BufferGeometry();
    this.posA = new Float32Array(maxPts * 2 * 3);
    this.uvA = new Float32Array(maxPts * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i < maxPts - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.posA, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uvA, 2).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uOpacity: { value: opacity }, uProfile: { value: profile }, uHas: { value: profile ? 1 : 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; uniform sampler2D uProfile; uniform float uHas; uniform float uTime; varying vec2 vUv;
        void main(){ float d=abs(vUv.y*2.0-1.0); float a=pow(max(0.0,1.0-d),1.6);
          vec3 c=uColor;
          if(uHas>0.5){ vec3 t=texture2D(uProfile, vec2(0.85, 0.36+vUv.y*0.28)).rgb; vec3 p=max(t-vec3(0.27),vec3(0.0))/0.73; float pl=max(p.r,max(p.g,p.b)); c=mix(uColor, p*1.5, 0.7); a=max(pl, a*0.35); }
          float pulse=0.85+0.15*sin(vUv.x*0.8-uTime*10.0);
          gl_FragColor=vec4(c*a*uOpacity*pulse, a*uOpacity); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.position.y = y;
    this.mesh.renderOrder = 3;
    this.set([]);
  }

  setProfile(t: THREE.Texture): void { const u = (this.mesh.material as THREE.ShaderMaterial).uniforms; u.uProfile.value = t; u.uHas.value = 1; }
  setTime(t: number): void { (this.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = t; }
  setColor(c: THREE.Color): void { ((this.mesh.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).copy(c); }

  /** pts: [x, z] world coordinates. */
  set(pts: Array<[number, number]>): void {
    const n = Math.min(pts.length, this.maxPts);
    const hw = this.width / 2;
    let len = 0;
    for (let i = 0; i < n; i++) {
      const [x, z] = pts[i];
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)];
      let tx = q[0] - p[0], tz = q[1] - p[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      // miter at corners
      let nx = -tz, nz = tx, scale = 1;
      if (i > 0 && i < n - 1) {
        const ax = x - p[0], az = z - p[1], al = Math.hypot(ax, az) || 1;
        const bx = q[0] - x, bz = q[1] - z, bl = Math.hypot(bx, bz) || 1;
        const n1x = -az / al, n1z = ax / al, n2x = -bz / bl, n2z = bx / bl;
        nx = n1x + n2x; nz = n1z + n2z;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl; nz /= nl;
        scale = 1 / Math.max(0.5, nx * n1x + nz * n1z);
      }
      if (i > 0) len += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const k = i * 6;
      this.posA[k] = x + nx * hw * scale; this.posA[k + 1] = 0; this.posA[k + 2] = z + nz * hw * scale;
      this.posA[k + 3] = x - nx * hw * scale; this.posA[k + 4] = 0; this.posA[k + 5] = z - nz * hw * scale;
      const u = i * 4;
      this.uvA[u] = len; this.uvA[u + 1] = 0; this.uvA[u + 2] = len; this.uvA[u + 3] = 1;
    }
    this.geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.mesh.visible = n >= 2;
  }
}

/** Camera-facing tapered trail behind a moving object (comet tails of the energy balls). */
export class Trail3D {
  readonly mesh: THREE.Mesh;
  private pts: THREE.Vector3[] = [];
  private pos: Float32Array;
  private geo: THREE.BufferGeometry;
  constructor(color: THREE.Color, private width: number, private n = 16, private spacing = 0.32) {
    this.pos = new Float32Array(n * 2 * 3);
    const k = new Float32Array(n * 2 * 2);
    for (let i = 0; i < n; i++) { const f = i / (n - 1); k.set([f, -1, f, 1], i * 4); }
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('k', new THREE.BufferAttribute(k, 2));
    this.geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: color } },
      vertexShader: 'attribute vec2 k; varying vec2 vK; void main(){ vK=k; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uC; varying vec2 vK; void main(){ float e=1.0-abs(vK.y); float a=pow(1.0-vK.x,1.3)*e*e*(3.0-2.0*e); vec3 c=mix(uC,vec3(1.0),pow(1.0-vK.x,5.0)*0.7*e); gl_FragColor=vec4(c*a*1.5,1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  push(p: THREE.Vector3): void {
    const P = this.pts;
    if (P[0] && P[0].distanceToSquared(p) > 25) P.length = 0; // teleported: restart
    if (!P.length) { P.push(p.clone(), p.clone()); return; }
    // the head follows the object; a new fixed point is dropped every `spacing` units
    P[0].copy(p);
    if (P[0].distanceToSquared(P[1]) > this.spacing * this.spacing) { P.unshift(p.clone()); if (P.length > this.n) P.length = this.n; }
  }
  update(cam: THREE.Vector3): void {
    const n = this.n, P = this.pts;
    const d = new THREE.Vector3(), v = new THREE.Vector3(), side = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = P[Math.min(i, P.length - 1)];
      if (!p) { this.pos.fill(0); break; }
      const a = P[Math.max(0, Math.min(i, P.length - 1) - 1)], b = P[Math.min(P.length - 1, i + 1)];
      d.subVectors(a, b); if (d.lengthSq() < 1e-6) d.set(1, 0, 0);
      v.subVectors(cam, p);
      side.crossVectors(d, v).normalize().multiplyScalar(this.width * 0.5 * (1 - (i / n) * 0.75));
      this.pos.set([p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z], i * 6);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
