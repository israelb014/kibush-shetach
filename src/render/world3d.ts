// Three.js view of the game: room, floor (shader driven by the capture grid), models, effects, bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BLOCK, CAPT, Grid, H, TRAIL, W } from '../core/grid';
import { WORLDS, type WorldDef } from '../core/levels';
import type { Sim, SimEvent } from '../core/sim';
import { A } from '../assets';
import { Particles, Ribbon, Trail3D } from './fx';
import { instanced, loadProps, m4, propBox } from './props';
import { animateDrone, blobShadow, blockParts, halo, makeBall, makeCapsule, makeCrawlerSegment, makeDrone, POWER_COLORS, type DroneId } from './models';

export type Quality = 'low' | 'medium' | 'high';
export type ViewMode = 'menu' | 'game' | 'garage';
const HX = W / 2, HZ = H / 2;
const NOT_YET = 1e9;
const BALL_SLOTS = 8;

/** sim cell coordinates (x right, y down) -> world x/z */
export const wx = (x: number) => x - HX;
export const wz = (y: number) => y - HZ;

function loadTex(url: string, srgb = true): Promise<THREE.Texture> {
  return new Promise((res) => {
    new THREE.TextureLoader().load(url, (t) => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
      t.anisotropy = 4;
      res(t);
    }, undefined, () => res(new THREE.Texture()));
  });
}

const FLOOR_VS = `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FLOOR_FS = `
uniform sampler2D uCap; uniform sampler2D uTexC; uniform sampler2D uTexU;
uniform vec3 uColor; uniform vec3 uTint; uniform float uTintMix; uniform float uTime; uniform vec2 uSize;
uniform vec3 uWave; uniform vec3 uDrone; uniform vec3 uBalls[${BALL_SLOTS}]; uniform vec3 uBallColor; uniform float uDim; uniform float uGloss; uniform vec3 uBase;
varying vec2 vUv; varying vec3 vW;
float capAt(ivec2 c){
  if(c.x<0||c.y<0||c.x>=int(uSize.x)||c.y>=int(uSize.y)) return 1.0;
  vec2 v=texelFetch(uCap,c,0).rg; return (v.g<0.5 && uTime>=v.r)?1.0:0.0;
}
float gridLine(vec2 p, float w){ vec2 f=fract(p); vec2 fw=fwidth(p)*w; vec2 g=smoothstep(vec2(0.0),fw,min(f,1.0-f)); return 1.0-min(g.x,g.y); }
void main(){
  vec2 p=vec2(vUv.x*uSize.x,(1.0-vUv.y)*uSize.y);
  ivec2 c=ivec2(floor(p)); vec2 f=fract(p);
  vec2 v=texelFetch(uCap,c,0).rg;
  bool capt=v.g<0.5 && uTime>=v.r;
  vec2 tuv=p/vec2(12.0,3.84);
  float minor=gridLine(p,1.2);
  float major=gridLine(p/4.0,1.4);
  vec3 col;
  if(capt){
    vec3 ca=texture2D(uTexC,tuv).rgb;
    float l=dot(ca,vec3(0.3,0.59,0.11));
    ca=mix(ca,l*uTint*1.7,uTintMix);
    col=ca*0.62+uColor*0.08;
    col+=uColor*minor*0.05+mix(uColor,vec3(1.0),0.55)*major*0.30;
    // bevelled tile look: lighter top-left, darker bottom-right inside each 2x2 tile
    vec2 t2=fract(p/4.0);
    col*=0.9+0.14*(1.0-t2.y)-0.05*t2.x;
    col=mix(col,col*0.45,gridLine(p/4.0,1.3));
    float e=0.0;
    if(capAt(c+ivec2(1,0))<0.5) e=max(e,smoothstep(0.55,1.0,f.x));
    if(capAt(c-ivec2(1,0))<0.5) e=max(e,smoothstep(0.55,1.0,1.0-f.x));
    if(capAt(c+ivec2(0,1))<0.5) e=max(e,smoothstep(0.55,1.0,f.y));
    if(capAt(c-ivec2(0,1))<0.5) e=max(e,smoothstep(0.55,1.0,1.0-f.y));
    col+=mix(uColor,vec3(1.0),0.4)*e*e*1.3;
    float age=uTime-v.r;
    if(age<1.5){ float fl=exp(-age*4.0); col+=(uColor*0.8+vec3(0.3))*fl*0.45; }
  } else {
    vec3 un=texture2D(uTexU,tuv).rgb;
    float ul=dot(un,vec3(0.3,0.59,0.11));
    col=uBase*uDim+mix(un,vec3(ul),0.6)*0.09*uDim;
    col+=uColor*minor*0.012+uColor*major*0.05;
    float e=0.0;
    if(capAt(c+ivec2(1,0))>0.5) e=max(e,smoothstep(0.6,1.0,f.x));
    if(capAt(c-ivec2(1,0))>0.5) e=max(e,smoothstep(0.6,1.0,1.0-f.x));
    if(capAt(c+ivec2(0,1))>0.5) e=max(e,smoothstep(0.6,1.0,f.y));
    if(capAt(c-ivec2(0,1))>0.5) e=max(e,smoothstep(0.6,1.0,1.0-f.y));
    col+=uColor*e*e*0.30;
    if(v.g>1.5) col+=uColor*0.12;
    // dark seams between the 2x2 floor plates + a faint top bevel
    vec2 t2=fract(p/4.0);
    float seam=gridLine(p/4.0,1.6);
    col*=1.0-0.6*seam;
    col+=uBase*0.9*(1.0-t2.y)*(1.0-t2.x*0.5)*uDim;
  }
  // glossy floor: key-light highlight + fresnel sheen (moves with the camera like a real reflection)
  vec3 V=normalize(cameraPosition-vW);
  vec3 R=reflect(-V,vec3(0.0,1.0,0.0));
  float spec=pow(max(dot(R,normalize(vec3(-0.35,1.0,0.55))),0.0),28.0);
  float fres=pow(1.0-clamp(V.y,0.0,1.0),3.0);
  vec3 sheen=mix(uColor,vec3(1.0),capt?0.55:0.35);
  col+=sheen*(spec*(capt?0.22:0.14)+fres*0.08)*uGloss;
  // light pools under the drone and the balls
  float dd=length(p-uDrone.xy); col+=vec3(0.45,0.85,1.0)*exp(-dd*dd*0.35)*0.35*uDrone.z;
  for(int i=0;i<${BALL_SLOTS};i++){ vec3 b=uBalls[i]; if(b.z>0.0){ float d=length(p-b.xy); col+=uBallColor*exp(-d*d*0.25)*0.32*b.z; } }
  // capture wave ring
  float wt=uTime-uWave.z;
  if(wt>0.0 && wt<2.5){ float d=length(p-uWave.xy); float r=wt*34.0; float ring=exp(-pow((d-r)/1.6,2.0))*exp(-wt*1.4); col+=mix(uColor,vec3(1.0),0.6)*ring*(capt?1.4:0.35); }
  gl_FragColor=vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Final pass: per-world color grading (lift/gain/saturation/contrast), vignette and full-screen flash. Runs after tone mapping. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uVig: { value: 0.42 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) },
    uSat: { value: 1.08 }, uContrast: { value: 1.06 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(1, 1, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig,uSat,uContrast,uFlash; uniform vec3 uLift,uGain,uFlashColor; varying vec2 vUv;
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec3 col=c.rgb;
      col=(col-0.5)*uContrast+0.5;
      float l=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(l),col,uSat);
      col=col*uGain+uLift*(1.0-col);
      vec2 d=vUv-0.5; d.x*=1.3; float v=smoothstep(0.82,0.28,length(d)); col*=mix(1.0-uVig,1.0,v);
      col+=uFlashColor*uFlash*(0.6+0.4*v);
      gl_FragColor=vec4(clamp(col,0.0,1.0),c.a); }`,
};
/** GTAO computed from opaque geometry only: halos, blob shadows, trails and particles would otherwise darken the floor. */
class OpaqueGTAOPass extends GTAOPass {
  private hidden: THREE.Object3D[] = [];
  override render(...a: Parameters<GTAOPass['render']>): void {
    const hid = this.hidden; hid.length = 0;
    this.scene.traverseVisible((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if ((o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (m && !Array.isArray(m) && (m.transparent || !m.depthWrite))) hid.push(o);
    });
    for (const o of hid) o.visible = false;
    super.render(...a);
    for (const o of hid) o.visible = true;
  }
}

/** Grading per world, matched to the mockup palettes. */
const GRADE: Record<string, { lift: [number, number, number]; gain: [number, number, number]; sat: number; con: number }> = {
  lab: { lift: [0.0, 0.012, 0.03], gain: [0.97, 1.02, 1.06], sat: 1.1, con: 1.06 },
  factory: { lift: [0.025, 0.012, 0.0], gain: [1.07, 1.0, 0.9], sat: 1.08, con: 1.07 },
  space: { lift: [0.02, 0.0, 0.035], gain: [1.03, 0.95, 1.08], sat: 1.12, con: 1.08 },
  ice: { lift: [0.0, 0.02, 0.025], gain: [0.95, 1.04, 1.04], sat: 1.06, con: 1.05 },
  fire: { lift: [0.03, 0.006, 0.0], gain: [1.08, 0.97, 0.86], sat: 1.14, con: 1.1 },
};
/** Game camera pitch (radians down from horizontal); lower than top-down for a stronger perspective like the mockups. */
const TILT = 0.9;
const DRONE_SCALE = 2.5;
const BALL_SCALE = 2.0;
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);

interface Env { group: THREE.Group; update: (t: number, dt: number) => void; bg: THREE.Color; fog: number }

/**
 * Pick a quality level from the GPU: software renderers and old mobile GPUs -> low,
 * other phones/tablets and integrated laptop GPUs -> medium, the rest -> high.
 */
export function detectQuality(r: THREE.WebGLRenderer): Quality {
  const gl = r.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
  const mobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 4;
  if (/swiftshader|llvmpipe|software|softpipe|basic render/.test(gpu)) return 'low';
  if (mobile) {
    if (/mali-[g]?[0-9]{2}\b|mali-4|mali-t|adreno \(tm\) [3-5]\d\d|powervr|sgx/.test(gpu) || cores <= 4) return 'low';
    return 'medium';
  }
  if (/intel|uhd|hd graphics|iris|mali|adreno|apple gpu/.test(gpu) || cores <= 4) return 'medium';
  return 'high';
}

export class World3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 800);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private grade: ShaderPass | null = null;
  private renderPass: RenderPass | null = null;
  private gtao: GTAOPass | null = null;
  private shadowCatcher: THREE.Mesh;
  private ballTrails: Trail3D[] = [];
  private flash = 0;
  private flashColor = new THREE.Color(1, 1, 1);
  private punch = 0;
  private squash = 0;
  private camBlend = 1;
  private camFrom = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  quality: Quality = 'high';
  mode: ViewMode = 'menu';
  worldIdx = -1;
  world: WorldDef = WORLDS[0];
  time = 0;
  private tex: Record<'lab' | 'space' | 'fire' | 'uncaptured', THREE.Texture> | null = null;
  private capData = new Float32Array(W * H * 2);
  private capTex: THREE.DataTexture;
  private floorMat: THREE.ShaderMaterial;
  private floor: THREE.Mesh;
  private rim = new THREE.Group();
  private env: Env | null = null;
  private dyn = new THREE.Group();
  private droneObj: THREE.Group | null = null;
  private droneShadow = blobShadow(2.2, 0.6);
  droneId: DroneId = 'basic';
  private balls: Array<{ g: THREE.Group; shadow: THREE.Mesh; phase: number }> = [];
  private crawler: THREE.Group[] = [];
  private crawlerPath: THREE.Vector3[] = [];
  private powers = new Map<number, THREE.Group>();
  private blocks: THREE.InstancedMesh[] = [];
  private trailCore: Ribbon;
  private trailGlow: Ribbon;
  readonly particles = new Particles(1800);
  private droneHeading = 0;
  private shieldBubble: THREE.Mesh;
  private garage: { scene: THREE.Scene; drone: THREE.Group | null; id: DroneId | null; cam: THREE.PerspectiveCamera } | null = null;
  private fitDist = 60;
  private lastDronePos = new THREE.Vector3();
  private hemi = new THREE.HemisphereLight(0x9fd8ff, 0x10141c, 1.1);
  private dir = new THREE.DirectionalLight(0xffffff, 2.2);
  private dronePt = new THREE.PointLight(0x7fe6ff, 6, 9, 1.6);
  private shake = 0;
  private envTex: THREE.Texture;
  /** test hook: render resolution override (e.g. 0.5 on software-rendered CI browsers) */
  resScale = Number(new URLSearchParams(location.search).get('res')) || 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.55;
    this.capTex = new THREE.DataTexture(this.capData, W, H, THREE.RGFormat, THREE.FloatType);
    this.capTex.magFilter = this.capTex.minFilter = THREE.NearestFilter;
    this.capTex.needsUpdate = true;
    const balls = Array.from({ length: BALL_SLOTS }, () => new THREE.Vector3(0, 0, 0));
    this.floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uCap: { value: this.capTex }, uTexC: { value: null }, uTexU: { value: null },
        uColor: { value: new THREE.Color() }, uTint: { value: new THREE.Color() }, uTintMix: { value: 0 },
        uTime: { value: 0 }, uSize: { value: new THREE.Vector2(W, H) }, uWave: { value: new THREE.Vector3(0, 0, -99) },
        uDrone: { value: new THREE.Vector3() }, uBalls: { value: balls }, uBallColor: { value: new THREE.Color() }, uDim: { value: 1 }, uGloss: { value: 1 }, uBase: { value: new THREE.Color() },
      },
      vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.scene.add(this.floor, this.rim, this.dyn, this.hemi, this.dir);
    this.dir.position.set(-20, 60, 30);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = this.dir.shadow.camera;
    sc.left = -HX - 8; sc.right = HX + 8; sc.top = HZ + 12; sc.bottom = -HZ - 12; sc.near = 20; sc.far = 130;
    this.dir.shadow.bias = -0.0006;
    this.dir.shadow.normalBias = 0.04;
    // the floor is a custom shader; a transparent ShadowMaterial plane on top of it catches the soft shadows
    this.shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(W + 3, H + 3), new THREE.ShadowMaterial({ opacity: 0.5, color: 0x000206 }));
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.position.y = 0.015;
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.renderOrder = 1;
    this.scene.add(this.shadowCatcher);
    this.trailGlow = new Ribbon(new THREE.Color('#3cc8ff'), 1.15, 0.55, null, 1400, 0.05);
    this.trailCore = new Ribbon(new THREE.Color('#e8fbff'), 0.6, 1.0, null, 1400, 0.07);
    this.dyn.add(this.trailGlow.mesh, this.trailCore.mesh, this.particles.points, this.droneShadow, this.dronePt);
    this.shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#5aa8ff').multiplyScalar(1.4), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.shieldBubble.visible = false;
    this.dyn.add(this.shieldBubble);
    this.resetCap(null);
  }

  async load(): Promise<void> {
    const [lab, space, fire, uncaptured, trail] = await Promise.all([loadTex(A.surface.lab), loadTex(A.surface.space), loadTex(A.surface.fire), loadTex(A.surface.uncaptured), loadTex(A.trail)]);
    this.tex = { lab, space, fire, uncaptured };
    trail.wrapS = trail.wrapT = THREE.ClampToEdgeWrapping;
    this.trailCore.setProfile(trail);
    await loadProps();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.resScale || (q === 'low' ? Math.min(1, dpr) : q === 'medium' ? Math.min(1.5, dpr) : Math.min(2, dpr)));
    this.scene.environment = q === 'low' ? null : this.envTex;
    this.hemi.intensity = q === 'low' ? 1.8 : 1.1;
    // soft shadow maps on medium/high (blob shadows stay as contact shadows)
    const sh = q !== 'low';
    if (this.renderer.shadowMap.enabled !== sh) {
      this.renderer.shadowMap.enabled = sh;
      this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) m.needsUpdate = true; });
    }
    this.dir.castShadow = sh;
    this.shadowCatcher.visible = sh;
    const ms = q === 'high' ? 2048 : 1024;
    if (this.dir.shadow.mapSize.x !== ms) { this.dir.shadow.mapSize.set(ms, ms); this.dir.shadow.map?.dispose(); this.dir.shadow.map = null; }
    this.composer?.dispose(); this.composer = null; this.bloom = null; this.grade = null; this.gtao?.dispose(); this.gtao = null;
    if (q !== 'low') {
      const size = this.renderer.getSize(new THREE.Vector2());
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.renderPass);
      if (q === 'high' && !this.resScale) {
        this.gtao = new OpaqueGTAOPass(this.scene, this.camera, size.x, size.y);
        this.gtao.blendIntensity = 0.85;
        this.gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 2.0, scale: 1.0, samples: 12 });
        this.composer.addPass(this.gtao);
      }
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.4, 0.35, 0.88);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      this.grade = new ShaderPass(GradeShader);
      this.composer.addPass(this.grade);
      this.applyGrade();
    }
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.bloom!.strength = q === 'medium' ? 0.36 : 0.42;
    }
    this.resize();
  }

  private applyGrade(): void {
    if (!this.grade) return;
    const g = GRADE[this.world.id] ?? GRADE.lab;
    const u = this.grade.uniforms;
    (u.uLift.value as THREE.Vector3).set(...g.lift);
    (u.uGain.value as THREE.Vector3).set(...g.gain);
    u.uSat.value = g.sat; u.uContrast.value = g.con;
  }

  /** Full-screen flash (capture = world-tinted white, hit = red); fades in update(). */
  flashScreen(color: THREE.ColorRepresentation, strength: number): void {
    this.flashColor.set(color);
    this.flash = Math.max(this.flash, strength);
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    if (this.bloom) this.bloom.resolution.set(w * (this.quality === 'medium' ? 0.5 : 1), h * (this.quality === 'medium' ? 0.5 : 1));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.setScale(h * this.renderer.getPixelRatio() * 0.9);
    this.fitCamera();
    if (this.garage) { this.garage.cam.aspect = w / h; this.garage.cam.updateProjectionMatrix(); this.garageOffset(); }
  }

  // ---------------- camera ----------------
  /** Distance along a fixed tilted view so the whole arena (with its walls) fits under the HUD. */
  private fitCamera(): void {
    const cam = this.camera;
    const dir = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT));
    const target = new THREE.Vector3(0, 0, 1.6);
    const corners = [[-HX - 1.4, 0, -HZ - 1.4], [HX + 1.4, 0, -HZ - 1.4], [-HX - 1.4, 0, HZ + 1.4], [HX + 1.4, 0, HZ + 1.4], [-HX - 1.4, 2.2, -HZ - 1.4], [HX + 1.4, 2.2, -HZ - 1.4]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const portrait = cam.aspect < 1.2;
    const top = portrait ? 0.62 : 0.80, bottom = -0.97, side = 0.985;
    let lo = 20, hi = 400;
    for (let k = 0; k < 30; k++) {
      const d = (lo + hi) / 2;
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let ok = true;
      for (const c of corners) {
        const p = c.clone().project(cam);
        if (Math.abs(p.x) > side || p.y > top || p.y < bottom) { ok = false; break; }
      }
      if (ok) hi = d; else lo = d;
    }
    this.fitDist = hi;
    this.placeGameCamera();
  }

  private placeGameCamera(): void {
    const dir = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT));
    const target = new THREE.Vector3(0, 0, 1.6);
    // capture "punch": a short push towards the arena
    this.camera.position.copy(target).addScaledVector(dir, this.fitDist * (1 - 0.03 * this.punch));
    this.camera.lookAt(target);
    if (this.camBlend < 1) {
      const k = easeOutCubic(this.camBlend);
      this.camera.position.lerpVectors(this.camFrom.p, this.camera.position, k);
      this.camera.quaternion.slerpQuaternions(this.camFrom.q, this.camera.quaternion, k);
    }
  }

  // ---------------- worlds ----------------
  setWorld(i: number): void {
    if (i === this.worldIdx) return;
    this.worldIdx = i;
    const w = WORLDS[i];
    this.world = w;
    const t = this.tex!;
    const u = this.floorMat.uniforms;
    u.uTexC.value = w.surface === 'space' ? t.space : w.surface === 'fire' ? t.fire : t.lab;
    u.uTexU.value = t.uncaptured;
    (u.uColor.value as THREE.Color).set(w.color);
    (u.uTint.value as THREE.Color).set(w.tint ?? w.color);
    u.uTintMix.value = w.tint ? (w.id === 'lab' ? 0.8 : 0.85) : 0;
    (u.uBallColor.value as THREE.Color).set(w.ballGlow);
    u.uDim.value = w.id === 'fire' ? 1.1 : 1;
    // uncaptured plate color per world (navy lab, warm steel factory, violet-black space, teal ice, charcoal basalt)
    (u.uBase.value as THREE.Color).set(({ lab: '#0b1826', factory: '#17110c', space: '#0f0a1c', ice: '#08191c', fire: '#161112' } as Record<string, string>)[w.id] ?? '#0b1826');
    this.trailGlow.setColor(new THREE.Color(w.color).multiplyScalar(1.3));
    this.buildRim(w);
    if (this.env) { this.scene.remove(this.env.group); disposeTree(this.env.group); }
    this.env = buildEnv(w);
    this.scene.add(this.env.group);
    this.scene.background = this.env.bg;
    this.scene.fog = new THREE.Fog(this.env.bg, this.env.fog, this.env.fog * 3.2);
    this.hemi.color.set(w.accent);
    this.hemi.groundColor.set('#0c1018');
    this.applyGrade();
  }

  private buildRim(w: WorldDef): void {
    disposeTree(this.rim);
    this.rim.clear();
    const metal = new THREE.MeshStandardMaterial({ color: w.id === 'fire' ? '#2a2422' : w.id === 'factory' ? '#3a3632' : '#2b3540', metalness: 0.75, roughness: 0.38 });
    const dark = new THREE.MeshStandardMaterial({ color: '#161c24', metalness: 0.7, roughness: 0.5 });
    const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color(w.color).multiplyScalar(2.0), toneMapped: false });
    const glowDim = new THREE.MeshBasicMaterial({ color: new THREE.Color(w.color).multiplyScalar(1.1), toneMapped: false });
    const T = 1.3, Hh = 1.7;
    const sides: Array<[number, number, number, number]> = [
      [0, -HZ - T / 2, W + 2 * T, T], [0, HZ + T / 2, W + 2 * T, T], [-HX - T / 2, 0, T, H], [HX + T / 2, 0, T, H],
    ];
    for (const [x, z, sx, sz] of sides) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, Hh, sz), metal);
      wall.position.set(x, Hh / 2 - 0.05, z);
      this.rim.add(wall);
      const capM = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.1, 0.18, sz + 0.1), dark);
      capM.position.set(x, Hh + 0.04, z);
      this.rim.add(capM);
    }
    // inner neon edge right along the floor border
    const edge = (x: number, z: number, sx: number, sz: number, y: number, m: THREE.Material) => {
      const e = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.08, sz), m);
      e.position.set(x, y, z);
      this.rim.add(e);
    };
    edge(0, -HZ - 0.05, W, 0.12, 0.05, glowM); edge(0, HZ + 0.05, W, 0.12, 0.05, glowM);
    edge(-HX - 0.05, 0, 0.12, H, 0.05, glowM); edge(HX + 0.05, 0, 0.12, H, 0.05, glowM);
    edge(0, -HZ - T + 0.02, W + 2 * T, 0.1, Hh + 0.14, glowDim); edge(0, HZ + T - 0.02, W + 2 * T, 0.1, Hh + 0.14, glowDim);
    // light dashes on the inner wall faces + pillars
    const dashGeo = new THREE.BoxGeometry(2.2, 0.16, 0.06);
    const dashes: THREE.Matrix4[] = [];
    const pillars: THREE.Matrix4[] = [];
    const m4 = (x: number, y: number, z: number, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
    for (let x = -HX + 4; x < HX; x += 8) {
      dashes.push(m4(x, 1.0, -HZ - 0.02), m4(x, 1.0, HZ + 0.02));
      pillars.push(m4(x + 4, 1.1, -HZ - T / 2), m4(x + 4, 1.1, HZ + T / 2));
    }
    for (let z = -HZ + 4; z < HZ; z += 8) {
      dashes.push(m4(-HX - 0.02, 1.0, z, Math.PI / 2), m4(HX + 0.02, 1.0, z, Math.PI / 2));
      pillars.push(m4(-HX - T / 2, 1.1, z + 4), m4(HX + T / 2, 1.1, z + 4));
    }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pillars.push(m4(x * (HX + T / 2), 1.1, z * (HZ + T / 2)));
    const di = new THREE.InstancedMesh(dashGeo, glowM, dashes.length);
    dashes.forEach((m, i) => di.setMatrixAt(i, m));
    di.frustumCulled = false;
    const pi = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 2.5, 1.7), dark, pillars.length);
    pillars.forEach((m, i) => pi.setMatrixAt(i, m));
    pi.frustumCulled = false;
    const pl = new THREE.InstancedMesh(new THREE.BoxGeometry(1.74, 0.14, 1.74), glowDim, pillars.length);
    pillars.forEach((m, i) => { const mm = m.clone(); mm.elements[13] = 2.1; pl.setMatrixAt(i, mm); });
    pl.frustumCulled = false;
    this.rim.add(di, pi, pl);
    // platform under the floor
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * T + 1, 3, H + 2 * T + 1), dark);
    slab.position.y = -1.55;
    this.rim.add(slab);
    const under = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * T + 1.2, 0.12, H + 2 * T + 1.2), glowDim);
    under.position.y = -1.2;
    this.rim.add(under);
    castShadows(this.rim);
    // block material colors depend on the world
    for (const b of this.blocks) { this.dyn.remove(b); }
    this.blocks = [];
  }

  // ---------------- level ----------------
  private resetCap(grid: Grid | null): void {
    for (let i = 0; i < W * H; i++) {
      const v = grid ? grid.cells[i] : (i % W < 2 || i % W >= W - 2 || i < 2 * W || i >= (H - 2) * W ? CAPT : 0);
      this.capData[i * 2] = v === CAPT ? -1000 : NOT_YET;
      this.capData[i * 2 + 1] = v === BLOCK ? 1 : v === TRAIL ? 2 : 0;
    }
    this.capTex.needsUpdate = true;
  }

  setDrone(id: DroneId): void {
    if (this.droneObj && this.droneId === id) return;
    this.droneId = id;
    if (this.droneObj) { this.dyn.remove(this.droneObj); disposeTree(this.droneObj); }
    this.droneObj = makeDrone(id);
    this.droneObj.scale.setScalar(DRONE_SCALE);
    castShadows(this.droneObj);
    this.dyn.add(this.droneObj);
    const c = id === 'armored' ? '#ff6a5a' : id === 'gold' ? '#ffd76a' : id === 'neon' ? '#ff7ae0' : '#7fe6ff';
    this.dronePt.color.set(c);
  }

  startLevel(sim: Sim): void {
    this.setWorld(sim.cfg.world);
    const fromMenu = this.mode !== 'game';
    this.mode = 'game';
    this.camFrom.p.copy(this.camera.position); this.camFrom.q.copy(this.camera.quaternion);
    this.camBlend = fromMenu ? 0 : 1;
    this.placeGameCamera();
    this.resetCap(sim.grid);
    this.floorMat.uniforms.uWave.value.set(0, 0, -99);
    this.particles.clear();
    for (const b of this.balls) { this.dyn.remove(b.g, b.shadow); disposeTree(b.g); }
    this.balls = sim.balls.map(() => {
      const g = makeBall(this.world.ball, this.world.ballGlow);
      g.scale.setScalar(BALL_SCALE);
      castShadows(g);
      const shadow = blobShadow(1.8, 0.6);
      this.dyn.add(g, shadow);
      return { g, shadow, phase: Math.random() * 6 };
    });
    for (const tr of this.ballTrails) { this.dyn.remove(tr.mesh); tr.dispose(); }
    this.ballTrails = this.quality === 'low' ? [] : sim.balls.map(() => {
      const tr = new Trail3D(new THREE.Color(this.world.ballGlow).multiplyScalar(1.6), 1.5, 22, 0.36);
      this.dyn.add(tr.mesh);
      return tr;
    });
    for (const s of this.crawler) { this.dyn.remove(s); disposeTree(s); }
    this.crawler = [];
    this.crawlerPath = [];
    if (sim.crawler) {
      for (let i = 0; i < 10; i++) { const s = makeCrawlerSegment(i === 0); s.scale.setScalar(1.55); castShadows(s); this.crawler.push(s); this.dyn.add(s); }
    }
    for (const g of this.powers.values()) { this.dyn.remove(g); disposeTree(g); }
    this.powers.clear();
    for (const b of this.blocks) { this.dyn.remove(b); if (!b.userData.sharedGeo) b.geometry.dispose(); b.dispose(); }
    this.blocks = [];
    if (sim.cfg.blocks.length) {
      const box = propBox('crate');
      if (!box.isEmpty()) {
        // CC0 sci-fi crate, recolored: steel body, world-colored glowing accents
        const sc = 1.95 / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
        const col = new THREE.Color(this.world.color);
        const mats: Record<string, THREE.Material> = {
          Main: new THREE.MeshStandardMaterial({ color: '#8d9aa6', metalness: 0.75, roughness: 0.32 }),
          DarkGrey: new THREE.MeshStandardMaterial({ color: '#3a444e', metalness: 0.8, roughness: 0.4 }),
          Black: new THREE.MeshStandardMaterial({ color: '#12161b', metalness: 0.6, roughness: 0.5 }),
          Accent: new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.7), toneMapped: false }),
          DarkAccent: new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.35), emissive: col, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.4 }),
        };
        const ms = sim.cfg.blocks.map(([x, y, bw, bh], i) => m4(wx(x + bw / 2), -box.min.y * sc, wz(y + bh / 2), (i % 4) * Math.PI / 2, sc));
        const g = instanced('crate', ms, (n) => mats[n] ?? mats.Main);
        g.children.forEach((c) => this.blocks.push(c as THREE.InstancedMesh));
        this.dyn.add(...g.children);
      } else {
        for (const part of blockParts(this.world.color)) {
          const im = new THREE.InstancedMesh(part.geo, part.mat, sim.cfg.blocks.length);
          sim.cfg.blocks.forEach(([x, y, bw, bh], i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(wx(x + bw / 2), part.y, wz(y + bh / 2))));
          im.frustumCulled = false; // instanced meshes: bounding sphere is of one instance only
          im.castShadow = true;
          this.blocks.push(im);
          this.dyn.add(im);
        }
      }
    }
    this.trailCore.set([]);
    this.trailGlow.set([]);
    this.dyn.visible = true;
    if (this.droneObj) this.droneObj.visible = true;
    const [px, py] = sim.dronePos();
    this.lastDronePos.set(wx(px), 0, wz(py));
  }

  /** Menu mode: empty arena of a world, the drone hovering, slow camera drift. */
  showMenu(worldIdx = 0): void {
    this.setWorld(worldIdx);
    this.mode = 'menu';
    this.resetCap(null);
    for (const b of this.balls) b.g.visible = b.shadow.visible = false;
    for (const tr of this.ballTrails) tr.mesh.visible = false;
    for (const s of this.crawler) s.visible = false;
    for (const g of this.powers.values()) g.visible = false;
    for (const b of this.blocks) b.visible = false;
    this.trailCore.set([]);
    this.trailGlow.set([]);
    this.particles.clear();
  }

  /** Apply simulation events to the view (capture wave, particles, hit flash...). */
  onEvents(evts: SimEvent[], sim: Sim): void {
    for (const e of evts) {
      if (e.type === 'capture') {
        const now = this.time;
        const [dx, dy] = sim.dronePos();
        for (const i of e.cells) {
          const x = i % W, y = Math.floor(i / W);
          const d = Math.hypot(x + 0.5 - dx, y + 0.5 - dy);
          this.capData[i * 2] = now + d / 34;
          this.capData[i * 2 + 1] = 0;
        }
        this.capTex.needsUpdate = true;
        this.floorMat.uniforms.uWave.value.set(dx, dy, now);
        const col = new THREE.Color(this.world.color).multiplyScalar(1.4);
        const white = new THREE.Color(1.4, 1.6, 1.8);
        const n = Math.min(this.quality === 'low' ? 60 : 160, 30 + e.cells.length / 6);
        for (let k = 0; k < n; k++) {
          const i = e.cells[Math.floor(Math.random() * e.cells.length)];
          const x = wx((i % W) + 0.5), z = wz(Math.floor(i / W) + 0.5);
          this.particles.emit(x, 0.2, z, (Math.random() - 0.5) * 2, 3 + Math.random() * 5, (Math.random() - 0.5) * 2, Math.random() < 0.5 ? col : white, 0.3 + Math.random() * 0.4, 0.7 + Math.random() * 0.8, -3);
        }
        this.particles.burst(wx(dx), 0.6, wz(dy), 40, white, 7, 0.35, 0.7);
        // vertical light column at the closure centre
        this.particles.burst(wx(e.cx), 0.3, wz(e.cy), 30, col, 1.5, 0.5, 1.6, 6, 0);
        this.particles.burst(wx(e.cx), 0.3, wz(e.cy), 24, white, 0.6, 0.35, 1.2, 14, 0);
        const big = Math.min(1, e.cells.length / 400);
        this.punch = Math.max(this.punch, 0.5 + big * 0.5);
        this.flashScreen(new THREE.Color(this.world.accent).lerp(new THREE.Color(1, 1, 1), 0.5), 0.12 + big * 0.18);
      } else if (e.type === 'hit') {
        const c = new THREE.Color(this.world.ballGlow).multiplyScalar(1.6);
        this.particles.burst(wx(e.x), 0.8, wz(e.y), 90, c, 9, 0.45, 1.0);
        this.particles.burst(wx(e.x), 0.8, wz(e.y), 40, new THREE.Color(2, 2, 2), 6, 0.3, 0.6);
        this.shake = 0.6;
        this.flashScreen('#ff3a2a', 0.18);
        for (let i = 0; i < W * H; i++) if (this.capData[i * 2 + 1] === 2) this.capData[i * 2 + 1] = 0;
        this.capTex.needsUpdate = true;
      } else if (e.type === 'power') {
        this.particles.burst(wx(e.x + 0.5), 1, wz(e.y + 0.5), 60, new THREE.Color(POWER_COLORS[e.kind]).multiplyScalar(1.6), 6, 0.4, 0.9);
        this.squash = 1;
      } else if (e.type === 'win') {
        this.floorMat.uniforms.uWave.value.set(W / 2, H / 2, this.time);
        this.punch = 1;
        this.flashScreen('#ffffff', 0.3);
      }
    }
  }

  /** Per-frame sync of models with the simulation. */
  update(dt: number, sim: Sim | null): void {
    this.time += dt;
    const t = this.time;
    const u = this.floorMat.uniforms;
    u.uTime.value = t;
    this.env?.update(t, dt);
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.punch = Math.max(0, this.punch - dt * 2.2);
    this.squash = Math.max(0, this.squash - dt * 4);
    if (this.camBlend < 1) this.camBlend = Math.min(1, this.camBlend + dt / 0.9);
    if (this.grade) { this.grade.uniforms.uFlash.value = this.flash; (this.grade.uniforms.uFlashColor.value as THREE.Color).copy(this.flashColor); }
    this.trailCore.setTime(t);
    this.trailGlow.setTime(t);
    if (this.mode === 'menu' || !sim) {
      if (this.droneObj) {
        const d = this.droneObj;
        d.position.set(9 + Math.sin(t * 0.5) * 1.5, 7.5 + Math.sin(t * 1.7) * 0.4, 22 + Math.cos(t * 0.37) * 1);
        d.rotation.y = 2.6 + Math.sin(t * 0.6) * 0.5;
        animateDrone(d, t, dt);
        this.droneShadow.position.set(d.position.x, 0.03, d.position.z);
        this.dronePt.position.set(d.position.x, 1.5, d.position.z);
        u.uDrone.value.set(d.position.x + HX, d.position.z + HZ, 1);
      }
      for (let i = 0; i < BALL_SLOTS; i++) u.uBalls.value[i].z = 0;
      const a = Math.sin(t * 0.08) * 0.12;
      this.camera.position.set(Math.sin(a) * 60, 21, Math.cos(a) * 58);
      this.camera.lookAt(0, 6, -4);
      this.particles.update(dt);
      return;
    }
    // ---- drone ----
    const [px, py] = sim.dronePos();
    const X = wx(px), Z = wz(py);
    const d = this.droneObj!;
    const moved = Math.hypot(X - this.lastDronePos.x, Z - this.lastDronePos.z);
    if (moved > 0.001) {
      const target = Math.atan2(-(Z - this.lastDronePos.z), X - this.lastDronePos.x);
      let diff = target - this.droneHeading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.droneHeading += diff * Math.min(1, dt * 14);
      if (Math.abs(diff) > 1.2) this.squash = Math.max(this.squash, 0.8);
    }
    this.lastDronePos.set(X, 0, Z);
    const blink = sim.invuln > 0 && Math.floor(t * 12) % 2 === 0;
    d.visible = !blink && sim.state !== 'lost';
    d.position.set(X, 1.0 + Math.sin(t * 3) * 0.12, Z);
    d.rotation.set(0, this.droneHeading, 0);
    d.rotation.z = -Math.min(0.25, moved * 2);
    // squash & stretch on turns and pickups (elastic settle)
    const sq = this.squash * Math.cos((1 - this.squash) * 9);
    d.scale.set(DRONE_SCALE * (1 + 0.16 * sq), DRONE_SCALE * (1 - 0.22 * sq), DRONE_SCALE * (1 + 0.16 * sq));
    animateDrone(d, t, dt);
    this.droneShadow.position.set(X, 0.03, Z);
    this.dronePt.position.set(X, 1.6, Z);
    u.uDrone.value.set(px, py, 1);
    this.shieldBubble.visible = sim.shield > 0 && (sim.shield > 1.2 || Math.floor(t * 8) % 2 === 0);
    this.shieldBubble.position.copy(d.position);
    if (sim.drawing() && moved > 0.001 && this.quality !== 'low') {
      const c = new THREE.Color(this.world.color).multiplyScalar(1.5);
      this.particles.emit(X + (Math.random() - 0.5) * 0.3, 0.2, Z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 1.5, 1 + Math.random() * 2, (Math.random() - 0.5) * 1.5, c, 0.22, 0.45, -3);
    }
    if (sim.speed > 0 && moved > 0.001) {
      this.particles.emit(X, 0.9, Z, (Math.random() - 0.5), 0.3, (Math.random() - 0.5), new THREE.Color(0.6, 1.6, 2.0), 0.35, 0.35, 0);
    }
    // ---- line ----
    if (sim.drawing() && sim.trailStart) {
      const pts: Array<[number, number]> = [[wx(sim.trailStart[0] + 0.5), wz(sim.trailStart[1] + 0.5)]];
      const tr = sim.trail;
      for (let i = 0; i < tr.length - 1; i++) {
        const [x, y] = tr[i];
        const prev = i === 0 ? sim.trailStart : tr[i - 1];
        const next = tr[i + 1];
        // keep only corners
        if ((next[0] - x) !== (x - prev[0]) || (next[1] - y) !== (y - prev[1])) pts.push([wx(x + 0.5), wz(y + 0.5)]);
      }
      const last = tr[tr.length - 1];
      const prevL = tr.length > 1 ? tr[tr.length - 2] : sim.trailStart;
      if (sim.drone.moving && (last[0] !== sim.drone.tx || last[1] !== sim.drone.ty)) pts.push([wx(last[0] + 0.5), wz(last[1] + 0.5)]);
      else if (!sim.drone.moving) pts.push([wx(last[0] + 0.5), wz(last[1] + 0.5)]);
      void prevL;
      pts.push([X, Z]);
      this.trailCore.set(pts);
      this.trailGlow.set(pts);
    } else { this.trailCore.set([]); this.trailGlow.set([]); }
    // mark trail cells for the floor glow
    let dirty = false;
    for (const [x, y] of sim.trail) { const k = (y * W + x) * 2 + 1; if (this.capData[k] !== 2) { this.capData[k] = 2; dirty = true; } }
    if (dirty) this.capTex.needsUpdate = true;
    // ---- balls ----
    const slow = sim.slow > 0 ? 0.5 : 1;
    sim.balls.forEach((b, i) => {
      const v = this.balls[i];
      if (!v) return;
      v.phase += dt * 5.5 * slow;
      const hgt = 1.05 + Math.abs(Math.sin(v.phase)) * 1.8;
      v.g.visible = v.shadow.visible = true;
      v.g.position.set(wx(b.x), hgt, wz(b.y));
      const sq = 1 - Math.max(0, 0.2 - Math.abs(Math.sin(v.phase))) * 1.2;
      v.g.scale.set(BALL_SCALE / Math.sqrt(sq), BALL_SCALE * sq, BALL_SCALE / Math.sqrt(sq));
      (v.g.userData.veins as THREE.Object3D).rotation.y += dt * 2;
      v.shadow.position.set(wx(b.x), 0.04, wz(b.y));
      const s = 1.6 - hgt * 0.3;
      v.shadow.scale.setScalar(s);
      ((v.shadow.material as THREE.MeshBasicMaterial)).opacity = 0.7 - hgt * 0.18;
      if (this.quality !== 'low' && Math.random() < 0.6) {
        this.particles.emit(wx(b.x) + (Math.random() - 0.5) * 0.4, hgt, wz(b.y) + (Math.random() - 0.5) * 0.4, -b.vx * 0.08, 0.2, -b.vy * 0.08, new THREE.Color(this.world.ballGlow).multiplyScalar(1.3), 0.3, 0.45, 0);
      }
      u.uBalls.value[i].set(b.x, b.y, 1);
      const tr = this.ballTrails[i];
      if (tr) { tr.mesh.visible = true; tr.push(v.g.position); tr.update(this.camera.position); }
    });
    for (let i = sim.balls.length; i < BALL_SLOTS; i++) u.uBalls.value[i].z = 0;
    // ---- crawler ----
    if (sim.crawler && this.crawler.length) {
      const [cx, cy] = sim.moverPos(sim.crawler);
      const head = new THREE.Vector3(wx(cx), 0.45, wz(cy));
      const lastP = this.crawlerPath[0];
      if (!lastP || lastP.distanceTo(head) > 3) this.crawlerPath = [head.clone()];
      else if (lastP.distanceTo(head) > 0.08) this.crawlerPath.unshift(head.clone());
      if (this.crawlerPath.length > 200) this.crawlerPath.length = 200;
      // place segments along the path every 0.62 units
      let seg = 0, acc = 0;
      const place = (p: THREE.Vector3, dirV: THREE.Vector3) => {
        const s = this.crawler[seg];
        s.visible = true;
        s.position.set(p.x, 0.62 + Math.sin(t * 8 - seg) * 0.06, p.z);
        if (dirV.lengthSq() > 1e-6) s.rotation.y = Math.atan2(-dirV.z, dirV.x);
        seg++;
      };
      const path = this.crawlerPath;
      place(path[0], path.length > 1 ? path[0].clone().sub(path[1]) : new THREE.Vector3(1, 0, 0));
      for (let i = 1; i < path.length && seg < this.crawler.length; i++) {
        acc += path[i].distanceTo(path[i - 1]);
        if (acc >= 0.95 * seg) place(path[i], path[i - 1].clone().sub(path[i]));
      }
      for (; seg < this.crawler.length; seg++) this.crawler[seg].visible = false;
    }
    // ---- power-ups ----
    const alive = new Set<number>();
    for (const p of sim.powers) {
      alive.add(p.id);
      let g = this.powers.get(p.id);
      if (!g) {
        g = makeCapsule(p.kind);
        castShadows(g);
        this.powers.set(p.id, g);
        this.dyn.add(g);
        this.particles.burst(wx(p.x + 0.5), 0.5, wz(p.y + 0.5), 25, new THREE.Color(POWER_COLORS[p.kind]).multiplyScalar(1.5), 3, 0.3, 0.7);
      }
      const appear = Math.min(1, p.age * 4);
      g.position.set(wx(p.x + 0.5), Math.sin(t * 2.5 + p.id) * 0.12, wz(p.y + 0.5));
      g.rotation.y = t * 1.2;
      g.scale.setScalar(appear * 2.1);
      g.visible = p.age < 6 || Math.floor(t * 8) % 2 === 0;
    }
    for (const [id, g] of this.powers) if (!alive.has(id)) { this.dyn.remove(g); disposeTree(g); this.powers.delete(id); }
    this.particles.update(dt);
    // camera shake on hits
    this.placeGameCamera();
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const s = this.shake * 0.6;
      // smooth (not white-noise) shake: two detuned sines, fading out
      this.camera.position.x += Math.sin(t * 61) * s * 0.5;
      this.camera.position.y += Math.sin(t * 47 + 1.3) * s * 0.5;
    }
  }

  render(): void {
    if (this.mode === 'garage' && this.garage) {
      // hangar goes through bloom + grading too (no AO: it is a separate scene)
      if (this.composer && this.renderPass) {
        const rp = this.renderPass;
        rp.scene = this.garage.scene; rp.camera = this.garage.cam;
        if (this.gtao) this.gtao.enabled = false;
        const bs = this.bloom!.strength, bt = this.bloom!.threshold;
        this.bloom!.strength = 0.28; this.bloom!.threshold = 0.97; // the white drone must not bloom out
        this.composer.render();
        this.bloom!.strength = bs; this.bloom!.threshold = bt;
        rp.scene = this.scene; rp.camera = this.camera;
        if (this.gtao) this.gtao.enabled = true;
      } else this.renderer.render(this.garage.scene, this.garage.cam);
      return;
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Screen position (CSS px) of a world point. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  }
  cellToScreen(cx: number, cy: number, y = 0): { x: number; y: number } { return this.toScreen(wx(cx), y, wz(cy)); }

  // ---------------- garage showcase ----------------
  showGarage(id: DroneId): void {
    if (!this.garage) {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#08121c');
      scene.environment = this.envTex;
      scene.environmentIntensity = 0.6;
      scene.fog = new THREE.Fog('#08121c', 18, 60);
      scene.add(new THREE.HemisphereLight(0xaee8ff, 0x0a0e14, 1.0));
      const dl = new THREE.DirectionalLight(0xffffff, 2.0); dl.position.set(4, 10, 6); scene.add(dl);
      const metal = new THREE.MeshStandardMaterial({ color: '#2a3642', metalness: 0.8, roughness: 0.35 });
      const glowC = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3cd6ff').multiplyScalar(2), toneMapped: false });
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.7, 48), metal); ped.position.y = -0.35; scene.add(ped);
      const ped2 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.2, 48), metal); ped2.position.y = 0.08; scene.add(ped2);
      for (const [r, y] of [[3.25, -0.05], [2.45, 0.2]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 8, 64), glowC); ring.rotation.x = Math.PI / 2; ring.position.y = y; scene.add(ring);
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 5, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#3cd6ff', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 2.6; scene.add(beam);
      // hangar: floor, back wall panels with light strips
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: '#141c26', metalness: 0.6, roughness: 0.5 }));
      floor.rotation.x = -Math.PI / 2; floor.position.y = -0.7; scene.add(floor);
      for (let i = -3; i <= 3; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(3.6, 9, 0.4), metal); p.position.set(i * 4, 3.8, -9); scene.add(p);
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.15, 5, 0.1), glowC); s.position.set(i * 4 + 1.9, 4, -8.75); scene.add(s);
      }
      for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 3.6), metal); p.position.set(sx * 13, 3.8, -6 + i * 4); scene.add(p);
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 5, 0.15), glowC); s.position.set(sx * 12.75, 4, -4.1 + i * 4); scene.add(s);
      }
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 1.2), glowC); ceil.position.set(0, 8.5, -3); scene.add(ceil);
      const cam = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
      this.garage = { scene, drone: null, id: null, cam };
    }
    const g = this.garage;
    if (g.id !== id) {
      if (g.drone) { g.scene.remove(g.drone); disposeTree(g.drone); }
      g.drone = makeDrone(id);
      g.drone.scale.setScalar(2.2);
      g.drone.position.y = 2.6;
      g.scene.add(g.drone);
      g.id = id;
    }
    this.mode = 'garage';
    this.garageOffset();
  }

  private garageOffset(): void {
    const g = this.garage!;
    const w = window.innerWidth, h = window.innerHeight;
    g.cam.position.set(0, 4.6, 11);
    g.cam.lookAt(0, 2.2, 0);
    // shift the picture so the pedestal sits in the right part of the screen
    g.cam.setViewOffset(w, h, -w * 0.24, 0, w, h);
    g.cam.updateProjectionMatrix();
  }

  updateGarage(dt: number): void {
    const g = this.garage;
    if (!g || !g.drone) return;
    this.time += dt;
    g.drone.rotation.y += dt * 0.6;
    g.drone.position.y = 2.6 + Math.sin(this.time * 1.6) * 0.15;
    animateDrone(g.drone, this.time, dt);
  }

  /** Small preview image of a world's arena for the level select cards. */
  async thumbnail(worldIdx: number, w = 420, h = 260): Promise<string> {
    const prevMode = this.mode;
    this.setWorld(worldIdx);
    this.mode = 'game';
    // fake partial capture: left third + bottom-left notch
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const capt = x < 2 || y < 2 || x >= W - 2 || y >= H - 2 || (x < 24 && y > 12) || (x < 36 && y > 28);
      this.capData[(y * W + x) * 2] = capt ? -1000 : NOT_YET;
      this.capData[(y * W + x) * 2 + 1] = 0;
    }
    this.capTex.needsUpdate = true;
    this.floorMat.uniforms.uTime.value = 100;
    this.floorMat.uniforms.uDrone.value.z = 0;
    for (let i = 0; i < BALL_SLOTS; i++) this.floorMat.uniforms.uBalls.value[i].z = 0;
    const vis = this.dyn.visible;
    this.dyn.visible = false;
    // diorama like the mockup cards: the arena plus a few world props right around it
    const iceEnv = this.world.id === 'ice';
    if (this.env) {
      this.env.group.visible = iceEnv;
      this.env.group.children.forEach((c) => { if (c.userData.bg) c.visible = false; });
    }
    const dio = buildDiorama(this.world);
    this.scene.add(dio);
    const cam = new THREE.PerspectiveCamera(34, w / h, 1, 800);
    cam.position.set(-58, 62, 78);
    cam.lookAt(0, -3, 0);
    const rt = new THREE.WebGLRenderTarget(w * 2, h * 2, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const prevTarget = this.renderer.getRenderTarget();
    const bg = this.scene.background;
    this.scene.background = null;
    this.renderer.setRenderTarget(rt);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    const buf = new Uint8Array(w * 2 * h * 2 * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, w * 2, h * 2, buf);
    this.renderer.setRenderTarget(prevTarget);
    this.scene.background = bg;
    rt.dispose();
    this.dyn.visible = vis;
    this.scene.remove(dio);
    disposeTree(dio);
    if (this.env) { this.env.group.visible = true; this.env.group.children.forEach((c) => { c.visible = true; }); }
    this.mode = prevMode;
    const c = document.createElement('canvas');
    c.width = w * 2; c.height = h * 2;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w * 2, h * 2);
    for (let y = 0; y < h * 2; y++) img.data.set(buf.subarray((h * 2 - 1 - y) * w * 2 * 4, (h * 2 - y) * w * 2 * 4), y * w * 2 * 4);
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/webp', 0.85);
  }
}

/** Lit meshes cast shadows; glow/additive parts don't. */
function castShadows(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) m.castShadow = true;
  });
}

function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !m.userData.sharedGeo) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else if (mat && !(mat as THREE.Material & { userData: { keep?: boolean } }).userData.keep) mat.dispose();
  });
}

// ---------------- level-select dioramas ----------------
function buildDiorama(w: WorldDef): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Color(w.color);
  const strip = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.3), toneMapped: false });
  const metal = new THREE.MeshStandardMaterial({ color: w.id === 'factory' ? '#4a3e34' : '#3a4654', metalness: 0.7, roughness: 0.4 });
  const wallRow = () => {
    const wb = propBox('wall2');
    if (wb.isEmpty()) return;
    const sc = 1.7, step = (wb.max.x - wb.min.x) * sc;
    const back: THREE.Matrix4[] = [], side: THREE.Matrix4[] = [];
    for (let x = -HX - 1 + step / 2; x < HX + 2; x += step) back.push(m4(x, -wb.min.y * sc - 0.2, -HZ - 2.6, 0, sc));
    for (let z = -HZ - 1 + step / 2; z < HZ + 2; z += step) side.push(m4(-HX - 2.6, -wb.min.y * sc - 0.2, z, Math.PI / 2, sc));
    const paint = (n: string) => (n === 'Ground2' ? strip : metal);
    g.add(instanced('wall2', back, paint, false), instanced('wall3', side, paint, false));
  };
  if (w.id === 'lab') {
    wallRow();
    const cb = propBox('computer');
    if (!cb.isEmpty()) {
      const screen = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.9), toneMapped: false });
      g.add(instanced('computer', [-18, 0, 18].map((x) => m4(x, -cb.min.y * 2.4, -HZ - 1.4, 0, 2.4)), (n) => (n === 'Screen' ? screen : metal), false));
    }
  } else if (w.id === 'factory') {
    wallRow();
    const pb = propBox('pipes');
    if (!pb.isEmpty()) {
      const ps = 2.6, len = (pb.max.z - pb.min.z) * ps;
      const ms: THREE.Matrix4[] = [];
      for (let x = -HX + len / 2; x < HX; x += len) ms.push(m4(x, 1.2, -HZ - 1.2, Math.PI / 2, ps), m4(x, 4.2, -HZ - 1.6, Math.PI / 2, ps));
      for (let z = -HZ + len / 2; z < HZ; z += len) ms.push(m4(-HX - 1.2, 1.2, z, 0, ps));
      const pipe = new THREE.MeshStandardMaterial({ color: '#8a6a4a', metalness: 0.8, roughness: 0.35 });
      g.add(instanced('pipes', ms, () => pipe, false));
    }
  } else if (w.id === 'space' || w.id === 'fire') {
    const rb = propBox('rock');
    if (!rb.isEmpty()) {
      const space = w.id === 'space';
      const rock = new THREE.MeshStandardMaterial({ color: space ? '#5a4c68' : '#2c201b', roughness: 0.9, metalness: 0.1, flatShading: true });
      const ms: THREE.Matrix4[] = [];
      const spots: Array<[number, number]> = [[-HX - 4, -HZ - 4], [-HX + 8, -HZ - 5], [HX - 6, -HZ - 5], [-HX - 5, 6], [-HX - 4, HZ - 6], [8, -HZ - 6], [HX + 3, -HZ + 4]];
      spots.forEach(([x, z], i) => {
        const s = space ? 2.5 + (i % 3) : 3 + (i % 2) * 1.5;
        ms.push(space ? m4(x, 3 + (i % 3) * 2.5, z, i, s, i * 0.7) : m4(x, -rb.min.y * s - 0.5, z, i, new THREE.Vector3(s, s * (1.8 + (i % 3) * 0.5), s)));
      });
      g.add(instanced('rock', ms, () => rock, false));
      if (!space) {
        // the arena sits on an island in a lava lake
        const lava = new THREE.Mesh(new THREE.BoxGeometry(W + 16, 0.6, H + 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a14').multiplyScalar(1.3), toneMapped: false }));
        lava.position.y = -2.2;
        g.add(lava);
      } else {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(4, 0.35, 8, 40), strip);
        ring.position.set(HX - 2, 5, -HZ - 3);
        g.add(ring);
      }
    }
  }
  return g;
}

// ---------------- environments around the arena ----------------
function buildEnv(w: WorldDef): Env {
  const g = new THREE.Group();
  const upd: Array<(t: number, dt: number) => void> = [];
  const col = new THREE.Color(w.color);
  const glowM = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.8), toneMapped: false });
  const glowSoft = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.8), toneMapped: false });
  let bg = new THREE.Color('#0a1420');
  let fog = 120;
  const room = (wallColor: string) => {
    const metal = new THREE.MeshStandardMaterial({ color: wallColor, metalness: 0.7, roughness: 0.45 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), new THREE.MeshStandardMaterial({ color: '#10161e', metalness: 0.6, roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -3.1; floor.receiveShadow = true; g.add(floor);
    // back wall + side walls: CC0 sci-fi wall panels (two variants), strips recolored to the world neon
    const mats: THREE.Matrix4[] = [], mats3: THREE.Matrix4[] = [], strips: THREE.Matrix4[] = [], wins: THREE.Matrix4[] = [];
    const q = (ry: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    const wb = propBox('wall2');
    const ws = wb.isEmpty() ? 1 : 8 / (wb.max.x - wb.min.x);
    const wy = wb.isEmpty() ? 4 : -3.1 - wb.min.y * ws;
    const wsv = new THREE.Vector3(ws, ws * 1.17, ws);
    for (let i = -8; i <= 8; i++) {
      (i % 2 ? mats3 : mats).push(m4(i * 8, wy, -36, 0, wsv));
      strips.push(new THREE.Matrix4().compose(new THREE.Vector3(i * 8 + 4, 4, -35.4), q(0), new THREE.Vector3(1, 1, 1)));
      if (i % 2 === 0) wins.push(new THREE.Matrix4().compose(new THREE.Vector3(i * 8, 5.5, -35.3), q(0), new THREE.Vector3(1, 1, 1)));
    }
    for (const sx of [-1, 1]) for (let i = -4; i <= 5; i++) {
      (i % 2 ? mats3 : mats).push(m4(sx * 52, wy, i * 8, -sx * Math.PI / 2, wsv));
      strips.push(new THREE.Matrix4().compose(new THREE.Vector3(sx * 51.4, 4, i * 8 + 4), q(Math.PI / 2), new THREE.Vector3(1, 1, 1)));
    }
    if (wb.isEmpty()) {
      const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(7.6, 14, 1), metal, mats.length + mats3.length); [...mats, ...mats3].forEach((m, i) => pm.setMatrixAt(i, m)); pm.frustumCulled = false; g.add(pm);
    } else {
      const stripM = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.2), toneMapped: false });
      const paint = (n: string) => (n === 'Ground2' ? stripM : metal);
      g.add(instanced('wall2', mats, paint, false), instanced('wall3', mats3, paint, false));
    }
    const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 10, 0.25), glowM, strips.length); strips.forEach((m, i) => sm.setMatrixAt(i, m)); sm.frustumCulled = false; g.add(sm);
    const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 3.2, 0.1), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.35), toneMapped: false }), wins.length); wins.forEach((m, i) => wm.setMatrixAt(i, m)); wm.frustumCulled = false; g.add(wm);
    // floor light lines around the platform
    for (const [x, z, sx, sz] of [[0, -27, 90, 0.3], [0, 29, 90, 0.3], [-42, 0, 0.3, 56], [42, 0, 0.3, 56]] as const) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.05, sz), glowSoft); l.position.set(x, -3.05, z); g.add(l);
    }
  };
  if (w.id === 'lab') {
    bg = new THREE.Color('#0b1622'); room('#27323e');
    // lab consoles along the back wall (CC0 computer model), screens glow in the world color
    const cb = propBox('computer');
    if (!cb.isEmpty()) {
      const cs = 3.2;
      const ms: THREE.Matrix4[] = [];
      for (let i = -6; i <= 6; i += 2) ms.push(m4(i * 8 + 4, -3.1 - cb.min.y * cs, -33.2, 0, cs));
      for (const sx of [-1, 1]) for (let i = -3; i <= 3; i += 3) ms.push(m4(sx * 49, -3.1 - cb.min.y * cs, i * 8, -sx * Math.PI / 2, cs));
      const screen = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.9), toneMapped: false });
      const body = new THREE.MeshStandardMaterial({ color: '#3a4652', metalness: 0.7, roughness: 0.4 });
      const dark = new THREE.MeshStandardMaterial({ color: '#1c242c', metalness: 0.6, roughness: 0.5 });
      const accent = new THREE.MeshStandardMaterial({ color: '#244a60', emissive: col, emissiveIntensity: 0.25, metalness: 0.6, roughness: 0.4 });
      g.add(instanced('computer', ms, (n) => (n === 'Screen' ? screen : n === 'Orange' ? accent : n === 'Grey' ? dark : body), false));
    }
  } else if (w.id === 'factory') {
    bg = new THREE.Color('#1a120c'); room('#352c25');
    const pipeM = new THREE.MeshStandardMaterial({ color: '#5a4a3c', metalness: 0.8, roughness: 0.4 });
    const pb = propBox('pipes');
    if (!pb.isEmpty()) {
      // CC0 pipe runs along the back wall
      const ps = 4.2, len = (pb.max.z - pb.min.z) * ps;
      const ms: THREE.Matrix4[] = [];
      for (let row = 0; row < 3; row++) for (let x = -64; x < 64; x += len) ms.push(m4(x + len / 2, -1.5 + row * 3.4, -33 + (row % 2) * 0.8, Math.PI / 2, ps));
      const pipe2 = new THREE.MeshStandardMaterial({ color: '#2a221c', metalness: 0.7, roughness: 0.5 });
      g.add(instanced('pipes', ms, (n) => (n === 'Grey' ? pipeM : pipe2), false));
    } else for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 120, 16), pipeM); p.rotation.z = Math.PI / 2; p.position.set(0, -1 + i * 2.4, -33 + (i % 2)); g.add(p);
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 20, 16), pipeM); p.position.set(sx * (44 + i * 2), 5, -20 + i * 16); g.add(p);
      const ringG = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.12, 8, 20), glowM); ringG.rotation.x = Math.PI / 2; ringG.position.set(sx * (44 + i * 2), 2 + i, -20 + i * 16); g.add(ringG);
    }
  } else if (w.id === 'space') {
    bg = new THREE.Color('#0b0618'); fog = 260;
    const n = 1400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 220 + Math.random() * 60;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(a) * s * r; pos[i * 3 + 1] = Math.abs(u) * r * 0.8 - 40; pos[i * 3 + 2] = Math.sin(a) * s * r;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#e8dcff', size: 1.4, sizeAttenuation: true, fog: false }));
    stars.frustumCulled = false; g.add(stars);
    const neb = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uA: { value: new THREE.Color('#2a0e4a') }, uB: { value: new THREE.Color('#06030e') } },
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uA; uniform vec3 uB; varying vec3 vP; void main(){ float n=sin(vP.x*7.0+vP.y*3.0)*sin(vP.z*5.0-vP.y*4.0); float m=smoothstep(-0.3,0.9,n)*0.7+0.3*(1.0-abs(vP.y)); gl_FragColor=vec4(mix(uB,uA,m),1.0); }',
    }));
    neb.renderOrder = -1; g.add(neb);
    const rock = new THREE.MeshStandardMaterial({ color: '#4a4050', roughness: 0.95, metalness: 0.05, flatShading: true });
    const rocks: THREE.Mesh[] = [];
    const rb = propBox('rock');
    if (!rb.isEmpty()) {
      // CC0 low-poly rocks as drifting asteroids (one instanced draw call, matrices animated)
      const n = 16;
      const st = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return { p: new THREE.Vector3(Math.cos(a) * (50 + Math.random() * 22), -6 + Math.random() * 18, Math.sin(a) * (36 + Math.random() * 16) - 8), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), s: 4 + Math.random() * 7, w: 0.05 + Math.random() * 0.12 };
      });
      const grp = instanced('rock', st.map((o) => m4(o.p.x, o.p.y, o.p.z, o.r.y, o.s, o.r.x)), () => rock, false);
      g.add(grp);
      const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), sv = new THREE.Vector3();
      upd.push((t, dt) => {
        st.forEach((o, i) => {
          o.r.x += dt * o.w; o.r.y += dt * o.w * 0.7;
          qq.setFromEuler(o.r);
          mm.compose(sv.set(o.p.x, o.p.y + Math.sin(t * 0.4 + i) * 0.6, o.p.z), qq, new THREE.Vector3(o.s, o.s, o.s));
          grp.children.forEach((c) => (c as THREE.InstancedMesh).setMatrixAt(i, mm));
        });
        grp.children.forEach((c) => { (c as THREE.InstancedMesh).instanceMatrix.needsUpdate = true; });
      });
    } else for (let i = 0; i < 14; i++) {
      const geo = new THREE.IcosahedronGeometry(1 + Math.random() * 2.6, 1);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (0.75 + Math.random() * 0.5), p.getY(k) * (0.75 + Math.random() * 0.5), p.getZ(k) * (0.75 + Math.random() * 0.5));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, rock);
      const a = (i / 14) * Math.PI * 2;
      m.position.set(Math.cos(a) * (48 + Math.random() * 20), -6 + Math.random() * 16, Math.sin(a) * (34 + Math.random() * 16) - 8);
      g.add(m); rocks.push(m);
    }
    upd.push((t, dt) => rocks.forEach((r, i) => { r.rotation.x += dt * 0.1 * (1 + i % 3); r.rotation.y += dt * 0.07; r.position.y += Math.sin(t * 0.5 + i) * dt * 0.3; }));
    // purple glass rails around the platform
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W + 5, 3.2, H + 5), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.35), transparent: true, opacity: 0.12, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending }));
    glass.position.y = 1.4; g.add(glass);
  } else if (w.id === 'ice') {
    bg = new THREE.Color('#06161a'); fog = 150;
    const ice = new THREE.MeshStandardMaterial({ color: '#7fe8e0', emissive: '#1a6a66', emissiveIntensity: 0.6, transparent: true, opacity: 0.78, metalness: 0.1, roughness: 0.08, flatShading: true });
    const mats: THREE.Matrix4[] = [];
    for (let i = 0; i < 90; i++) {
      const side = i % 4;
      const tpos = Math.random() * 2 - 1;
      const x = side < 2 ? tpos * (HX + 6) : (side === 2 ? -1 : 1) * (HX + 3 + Math.random() * 5);
      const z = side < 2 ? (side === 0 ? -1 : 1) * (HZ + 3 + Math.random() * 5) : tpos * (HZ + 6);
      const s = 1.2 + Math.random() * 3.2;
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -3 + s * 1.2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.6, Math.random() * 6, (Math.random() - 0.5) * 0.6)), new THREE.Vector3(s * 0.5, s * 1.8, s * 0.5)));
    }
    const cr = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), ice, mats.length); mats.forEach((m, i) => cr.setMatrixAt(i, m)); cr.frustumCulled = false; g.add(cr);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(300, 240), new THREE.MeshStandardMaterial({ color: '#0d2a30', metalness: 0.3, roughness: 0.25 }));
    base.rotation.x = -Math.PI / 2; base.position.y = -3.2; base.userData.bg = true; g.add(base);
    const n = 600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 140; pos[i * 3 + 1] = Math.random() * 40; pos[i * 3 + 2] = (Math.random() - 0.5) * 100; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dffffb', size: 0.35, transparent: true, opacity: 0.8, depthWrite: false }));
    snow.frustumCulled = false; snow.userData.bg = true; g.add(snow);
    upd.push((_t, dt) => { for (let i = 0; i < n; i++) { pos[i * 3 + 1] -= dt * (1.5 + (i % 5) * 0.3); if (pos[i * 3 + 1] < -3) pos[i * 3 + 1] = 40; } sg.attributes.position.needsUpdate = true; });
  } else {
    bg = new THREE.Color('#1a0805'); fog = 140;
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(300, 240), new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 } }, fog: false,
      vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float uT; varying vec2 vP;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 p=vP*0.045; float v=n(p+uT*0.05)*0.6+n(p*2.3-uT*0.08)*0.3+n(p*5.0+uT*0.1)*0.1;
          float cr=smoothstep(0.45,0.5,v)-smoothstep(0.5,0.58,v);
          vec3 c=mix(vec3(0.035,0.006,0.0),vec3(0.32,0.07,0.008),smoothstep(0.45,0.85,v)); c+=vec3(0.55,0.18,0.03)*cr;
          gl_FragColor=vec4(c,1.0); }`,
    }));
    lava.rotation.x = -Math.PI / 2; lava.position.y = -4; g.add(lava);
    upd.push((t) => { (lava.material as THREE.ShaderMaterial).uniforms.uT.value = t; });
    const rock = new THREE.MeshStandardMaterial({ color: '#2a1d18', roughness: 0.9, metalness: 0.2, flatShading: true });
    const fb = propBox('rock');
    if (!fb.isEmpty()) {
      // basalt spires from the CC0 rock model, stretched tall, around the lava lake
      const ms: THREE.Matrix4[] = [];
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2, s = 5 + Math.random() * 5;
        ms.push(m4(Math.cos(a) * (54 + Math.random() * 14), -4 - fb.min.y * s, -Math.abs(Math.sin(a)) * (34 + Math.random() * 10) - 4, Math.random() * 6, new THREE.Vector3(s, s * (1.6 + Math.random() * 1.4), s)));
      }
      g.add(instanced('rock', ms, () => rock, false));
    } else for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.5 + Math.random() * 2, 3 + Math.random() * 2, 8 + Math.random() * 14, 7), rock);
      m.position.set(Math.cos(a) * (54 + Math.random() * 14), -2, -Math.abs(Math.sin(a)) * (34 + Math.random() * 10) - 4);
      g.add(m);
    }
    const n = 220, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 140; pos[i * 3 + 1] = Math.random() * 30 - 4; pos[i * 3 + 2] = (Math.random() - 0.5) * 100; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const em = new THREE.Points(sg, new THREE.PointsMaterial({ color: new THREE.Color(2, 0.7, 0.2), size: 0.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    em.frustumCulled = false; g.add(em);
    upd.push((_t, dt) => { for (let i = 0; i < n; i++) { pos[i * 3 + 1] += dt * (2 + (i % 4)); pos[i * 3] += Math.sin(pos[i * 3 + 1] * 0.3 + i) * dt; if (pos[i * 3 + 1] > 26) pos[i * 3 + 1] = -4; } sg.attributes.position.needsUpdate = true; });
  }
  // point lights for a bit of colored ambience on metal
  const pl = new THREE.PointLight(col, 60, 90, 1.5); pl.position.set(0, 18, -10); g.add(pl);
  return { group: g, update: (t, dt) => upd.forEach((f) => f(t, dt)), bg, fog };
}

export { halo };
