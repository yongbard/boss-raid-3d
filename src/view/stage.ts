// 3D 무대: 화면 전체에 깔리는 Three.js 캔버스 한 장. 그 위에 투명한 Phaser 캔버스(메뉴·HUD·조작)가 겹친다.
// 게임 좌표(투기장 가운데 0,0, 오른쪽 +x, 아래 +y) → 3D (x·S, 높이, y·S). 카메라는 돌지 않아서 화면 위 = 게임 -y 그대로
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { BossId } from '../core/bosses';
import { buildEnv, type Env } from './env';

export const S = 0.01;
const VIEW_W = 1280, VIEW_H = 720, RAD = Math.PI / 180;
/** 전투 카메라: 내려다보는 각도, 화각. dist 는 follow 가 정한다 */
const BATTLE = { pitch: 52 * RAD, fov: 30 };
const params = new URLSearchParams(location.search);

class Stage {
  scene = new THREE.Scene();
  /** 화면 전체용. hud 는 Phaser 화면(16:9)만 보는 같은 자리의 카메라라 좌표 바꾸기에 쓴다 */
  camera = new THREE.PerspectiveCamera(BATTLE.fov, VIEW_W / VIEW_H, 0.5, 90);
  private hud = new THREE.PerspectiveCamera(BATTLE.fov, VIEW_W / VIEW_H, 0.5, 90);
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private back = new THREE.DirectionalLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private models = new Map<string, Promise<GLTF | undefined>>();
  private ready = new Map<string, GLTF>();
  private textures = new Map<string, THREE.Texture>();
  private envs = new Map<BossId, Promise<Env>>();
  private env?: Env;
  private want?: BossId;
  private rect = { left: 0, top: 0, width: VIEW_W, height: VIEW_H };
  private quality = params.has('q') ? Math.min(2, Math.max(0, Number(params.get('q')) | 0)) : 0;
  private slow = { t: 0, n: 0 };
  private shakes: { until: number; from: number; amp: number }[] = [];
  private now = 0;
  private goal = { target: new THREE.Vector3(), pitch: BATTLE.pitch, yaw: 0, dist: 13, snap: true };
  private at = { target: new THREE.Vector3(), pitch: BATTLE.pitch, yaw: 0, dist: 13 };
  /** 거리 1 에서 길이 1 이 화면에서 몇 픽셀인지 (알갱이 크기) */
  pixels = { value: 1000 };
  /** 매 프레임 그리기 직전에 부름 (메뉴 장면의 인물 움직임) */
  onFrame?: (dt: number, now: number) => void;

  constructor() {
    const canvas = document.getElementById('view') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.38, 0.5, 1);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    const c = this.sun.shadow.camera;
    c.left = -11; c.right = 11; c.top = 9; c.bottom = -9; c.near = 1; c.far = 40;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target, this.back, this.back.target, this.hemi);
    addEventListener('resize', () => this.resize());
  }

  /** Phaser 캔버스가 놓인 자리. 그 밖(위아래·양옆 여백)에도 같은 3D 장면이 이어진다 */
  fit(r: { left: number; top: number; width: number; height: number }) { this.rect = r; this.resize(); }

  private resize() {
    const w = innerWidth, h = innerHeight, r = this.rect;
    if (!r.width || !r.height) return;
    this.bloom.enabled = this.quality < 2;
    const ratio = Math.min(devicePixelRatio, [2, 1.3, 1][this.quality]);
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    this.pixels.value = r.height * ratio / (2 * Math.tan(BATTLE.fov * RAD / 2));
    this.camera.setViewOffset(r.width, r.height, -r.left, -r.top, w, h);
  }

  /** 모델을 받는다 (이미 받은 것은 그대로). 못 받은 것은 undefined → 부른 쪽이 도형으로 */
  load(ids: string[]): Promise<unknown> {
    return Promise.all(ids.map(id => {
      let p = this.models.get(id);
      if (!p) {
        p = this.loader.loadAsync(`3d/${id}.glb`).then(g => { this.ready.set(id, g); return g; }, e => { console.warn('모델을 못 받음', id, e); this.models.delete(id); return undefined; });
        this.models.set(id, p);
      }
      return p;
    }));
  }
  model(id: string) { return this.ready.get(id); }

  /** art/fx 의 효과 그림 */
  tex(key: string): THREE.Texture {
    let t = this.textures.get(key);
    if (!t) {
      t = new THREE.TextureLoader().load(`art/fx/${key.replace('fx_', '')}.svg`);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      this.textures.set(key, t);
    }
    return t;
  }

  /** 보스마다 다른 투기장(숲·사막·바다)으로 바꾼다 */
  async setTheme(id: BossId) {
    this.want = id;
    let p = this.envs.get(id);
    if (!p) { p = buildEnv(id, this.renderer, async n => { await this.load([n]); return this.model(n); }); this.envs.set(id, p); }
    const env = await p;
    if (this.want !== id || this.env === env) return;
    if (this.env) this.scene.remove(this.env.group);
    this.env = env;
    this.scene.add(env.group);
    this.scene.fog = env.fog; this.scene.background = env.fog.color;
    this.scene.environment = env.map; this.scene.environmentIntensity = env.ambient;
    this.sun.color.set(env.sun); this.sun.intensity = env.sunPower;
    this.hemi.color.set(env.sky); this.hemi.groundColor.set(env.ground); this.hemi.intensity = env.hemi;
    this.renderer.toneMappingExposure = env.exposure;
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => { /* 첫 프레임에 만든다 */ });
  }

  /** 전투: (x, y) 를 가운데 두고 따라간다. spread = 나와 보스 사이 거리(게임 좌표), 멀면 조금 물러남 */
  follow(x: number, y: number, spread = 0) {
    const g = this.goal;
    g.target.set(x * S, 0, y * S);
    g.pitch = BATTLE.pitch; g.yaw = 0; this.menu = false;
    g.dist = 12.8 + Math.min(4.5, Math.max(0, spread - 330) * 0.012);
  }
  private menu = false;
  /** 메뉴: 낮은 자리에서 본다. 이때는 테두리 빛을 앞쪽 조명으로 돌려 얼굴이 보이게 */
  shot(x: number, h: number, z: number, pitch: number, yaw: number, dist: number, snap = false) {
    this.goal.target.set(x, h, z);
    this.menu = true;
    Object.assign(this.goal, { pitch, yaw, dist, snap: this.goal.snap || snap });
  }
  /** 다음 프레임에 카메라를 바로 그 자리로 (장면이 바뀔 때) */
  cut() { this.goal.snap = true; }

  shake(ms: number, amp: number) { this.shakes.push({ from: this.now, until: this.now + ms / 1000, amp }); }

  /** 게임 좌표 + 높이(게임 단위) → Phaser 화면 좌표 */
  toScreen(x: number, y: number, h = 0): { x: number; y: number } {
    const v = tmp.set(x * S, h * S, y * S).project(this.hud);
    return { x: (v.x + 1) / 2 * VIEW_W, y: (1 - v.y) / 2 * VIEW_H };
  }
  /** Phaser 화면 좌표 → 바닥의 게임 좌표 (마우스 조준) */
  toGround(px: number, py: number): { x: number; y: number } {
    const o = this.hud.position, d = tmp.set(px / VIEW_W * 2 - 1, 1 - py / VIEW_H * 2, 0.5).unproject(this.hud).sub(o), k = o.y / Math.max(1e-3, -d.y);
    return { x: (o.x + d.x * k) / S, y: (o.z + d.z * k) / S };
  }

  render(ms: number) {
    const dt = Math.min(0.05, Math.max(0, ms / 1000)), g = this.goal, a = this.at;
    this.now += dt;
    const k = g.snap ? 1 : 1 - Math.exp(-9 * dt);
    g.snap = false;
    a.target.lerp(g.target, k); a.pitch += (g.pitch - a.pitch) * k; a.yaw += (g.yaw - a.yaw) * k; a.dist += (g.dist - a.dist) * (k === 1 ? 1 : k * 0.35);
    this.shakes = this.shakes.filter(s => s.until > this.now);
    const amp = this.shakes.reduce((m, s) => Math.max(m, s.amp * (s.until - this.now) / (s.until - s.from)), 0) * a.dist * 0.9;
    const c = this.camera;
    c.position.set(a.target.x + Math.sin(a.yaw) * Math.cos(a.pitch) * a.dist, a.target.y + Math.sin(a.pitch) * a.dist, a.target.z + Math.cos(a.yaw) * Math.cos(a.pitch) * a.dist);
    c.lookAt(a.target);
    if (amp) { c.position.x += Math.sin(this.now * 97) * amp; c.position.y += Math.sin(this.now * 83 + 1) * amp; }
    this.hud.position.copy(c.position); this.hud.quaternion.copy(c.quaternion); this.hud.updateMatrixWorld();
    this.sun.target.position.copy(a.target);
    this.back.target.position.copy(a.target);
    if (this.env) {
      this.sun.position.copy(this.env.sunDir).multiplyScalar(20).add(a.target);
      if (this.menu) this.back.position.set(a.target.x + 3, 3.4, a.target.z + 8); else this.back.position.set(a.target.x - 5, 7, a.target.z - 9);
      this.back.color.set(this.menu ? 0xfff0dc : this.env.rim); this.back.intensity = this.menu ? 2.6 : this.env.rimPower;
      this.env.tick(this.now, a.target);
    }
    this.onFrame?.(dt, this.now);
    this.composer.render();
    this.pace(ms);
  }

  /** 2초 평균이 22ms 를 넘으면 화질을 한 단계 내린다 (?q= 로 고정하면 안 내림) */
  private pace(ms: number) {
    if (params.has('q') || this.quality === 2 || ms > 200) return;
    this.slow.t += ms; this.slow.n++;
    if (this.slow.t < 2000) return;
    if (this.slow.t / this.slow.n > 22 && this.now > 4) { this.quality++; this.resize(); }
    this.slow = { t: 0, n: 0 };
  }
}
const tmp = new THREE.Vector3();
export const stage = new Stage();
