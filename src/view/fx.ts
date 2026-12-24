// 전투 효과(3D): 바닥 장판 셰이더, 효과 그림 판, 여러 개를 한 번에 그리는 물체(탄·기둥·파편), 촉수, 알갱이, 번쩍이는 빛
// 자리·크기는 모두 게임 좌표로 받는다. begin() → 그리기 → end() 가 이번 프레임에 안 쓴 것을 숨긴다
import * as THREE from 'three';
import type { BossId } from '../core/bosses';
import { lathe, rough, tube } from './shapes';
import { S, stage } from './stage';

export interface ImgOpt { rot?: number; tint?: number; alpha?: number; depth?: number; ox?: number; add?: boolean; up?: number }
/** 장판 무늬: 없음, 도는 룬(계속 아픈 자리), 빨려 드는 소용돌이, 앞으로 흐르는 화살 */
export type TeleStyle = 0 | 1 | 2 | 3;
const FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const UP = new THREE.PlaneGeometry(1, 1);

const TELE_FRAG = /* glsl */`
uniform float uKind,uAlpha,uP,uOn,uTime,uStyle; uniform vec2 uHalf; uniform vec3 uColor; uniform vec2 uT[3]; uniform vec3 uC[8]; varying vec2 vP;
float sdBox(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float sdTri(vec2 p, vec2 a, vec2 b, vec2 c){ vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c; vec2 q0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.,1.),q1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.,1.),q2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.,1.);
  float s=sign(e0.x*e2.y-e0.y*e2.x); vec2 d=min(min(vec2(dot(q0,q0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),s*(v2.x*e2.y-v2.y*e2.x))); return -sqrt(d.x)*sign(d.y); }
void main(){
  float d, fill=0., deco=0.; vec2 p=vP;
  if(uKind<.5){ float r=uHalf.x, l=length(p); d=l-r; float a=atan(p.y,p.x);
    fill=mix(.12+.34*smoothstep(r*uP+.02,r*uP-.02,l)+.5*smoothstep(.07,0.,abs(l-r*uP))*step(.02,uP), .42, uOn)*(.55+.6*l/r);
    if(uStyle>.5&&uStyle<1.5) deco=smoothstep(.04,.01,abs(l-r*.72))*.6+smoothstep(.04,.01,abs(l-r*.5))*step(.3,fract(a*1.273+uTime*.25))*.8+smoothstep(.86,.95,cos(a*8.-uTime*1.2))*smoothstep(r*.72,r*.76,l)*smoothstep(r*.96,r*.9,l);
    if(uStyle>1.5&&uStyle<2.5) deco=smoothstep(.25,1.,sin(a*3.+log(max(l,.02)/r)*7.+uTime*5.))*.75*smoothstep(0.,.25,l/r);
  } else if(uKind<1.5){ d=sdBox(p,uHalf); float x=(p.x+uHalf.x)/(2.*uHalf.x);
    fill=mix(.12+.32*step(x,uP)+.6*smoothstep(.12,0.,abs(x-uP)*2.*uHalf.x)*step(uP,.99), .45, uOn);
    if(uStyle>2.5) deco=smoothstep(.72,.8,fract((p.x-abs(p.y)*.7)/.62-uTime*1.9))*.38*smoothstep(uHalf.y,uHalf.y*.55,abs(p.y));
  } else if(uKind<2.5){ d=sdTri(p,uT[0],uT[1],uT[2]); fill=.2; }
  else { float m=1e3; for(int i=0;i<8;i++) if(uC[i].z>0.) m=min(m,length(p-uC[i].xy)-uC[i].z); d=max(length(p)-uHalf.x,-m); fill=mix(.16+.34*uP,.6,uOn)*(.8+.2*sin(length(p)*5.-uTime*6.)); }
  float w=fwidth(d); float inside=smoothstep(w,-w,d);
  float edge=smoothstep(.055,.02,abs(d+.03)); float glow=exp(-max(0.,d)*11.)*.4*step(0.,d)+exp(min(0.,d)*7.)*.4*inside;
  float a=clamp((fill+deco)*inside+edge+glow,0.,1.)*uAlpha;
  vec3 c=uColor*(1.+edge*1.7+deco*1.1+.25*glow);
  gl_FragColor=vec4(c,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const TELE_VERT = 'uniform vec2 uSize; varying vec2 vP; void main(){ vec3 p=vec3(position.x*uSize.x,0.,position.z*uSize.y); vP=p.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }';

export type Solid = 'root' | 'pillar' | 'shard' | 'orb' | 'arrow' | 'star' | 'wave' | 'foam' | 'beetle' | 'bubble' | 'column';
const CAP: Record<Solid, number> = { root: 120, pillar: 60, shard: 240, orb: 420, arrow: 90, star: 90, wave: 80, foam: 260, beetle: 160, bubble: 8, column: 24 };

export class Fx {
  private group = new THREE.Group();
  private teles: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []; private nt = 0;
  private imgs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []; private ni = 0;
  private solids = new Map<Solid, { mesh: THREE.InstancedMesh; n: number }>();
  private arms: { mesh: THREE.Mesh; u: { uLen: { value: number }; uLift: { value: number }; uTime: { value: number }; uFat: { value: number } } }[] = []; private na = 0;
  private storms: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []; private ns = 0;
  private lights = [0, 1].map(() => new THREE.PointLight(0xffffff, 0, 7, 1.6)); private nl = 0;
  private fogM: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private bits: Bits;
  private o = new THREE.Object3D();
  private c = new THREE.Color();

  constructor(private boss: BossId) {
    stage.scene.add(this.group);
    this.group.add(...this.lights);
    this.bits = new Bits();
    this.group.add(this.bits.points);
    this.fogM = new THREE.Mesh(FLAT, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: { uSize: { value: new THREE.Vector2(60, 60) }, uR: { value: 2 }, uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
      vertexShader: TELE_VERT,
      fragmentShader: `uniform float uR,uTime; uniform vec3 uColor; varying vec2 vP; void main(){ float d=length(vP), a=atan(vP.y,vP.x); float n=sin(a*5.+uTime*1.7+d*2.)*.06+sin(a*9.-uTime*2.3+d*3.)*.04;
        gl_FragColor=vec4(uColor*(.8+n*3.),smoothstep(uR-.12,uR+.35,d+n)*.95); }`,
    }));
    this.fogM.renderOrder = 60; this.fogM.frustumCulled = false; this.fogM.visible = false;
    this.group.add(this.fogM);
  }

  begin(time: number, dt: number) {
    this.nt = this.ni = this.na = this.ns = 0;
    for (const s of this.solids.values()) s.n = 0;
    this.fogM.visible = false; this.fogM.material.uniforms.uTime.value = time;
    for (const l of this.lights) l.intensity *= Math.exp(-9 * dt);
    this.bits.step(dt);
  }
  end() {
    for (let i = this.nt; i < this.teles.length; i++) this.teles[i].visible = false;
    for (let i = this.ni; i < this.imgs.length; i++) this.imgs[i].visible = false;
    for (let i = this.na; i < this.arms.length; i++) this.arms[i].mesh.visible = false;
    for (let i = this.ns; i < this.storms.length; i++) this.storms[i].visible = false;
    for (const s of this.solids.values()) { s.mesh.count = s.n; s.mesh.visible = s.n > 0; s.mesh.instanceMatrix.needsUpdate = true; if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true; }
  }

  private tele(kind: number, x: number, y: number, w: number, h: number, rot: number, color: number, o: { alpha?: number; p?: number; on?: boolean; time?: number; style?: TeleStyle; lift?: number }) {
    if (this.nt === this.teles.length) {
      const m = new THREE.Mesh(FLAT, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, vertexShader: TELE_VERT, fragmentShader: TELE_FRAG,
        uniforms: { uKind: { value: 0 }, uAlpha: { value: 1 }, uP: { value: 0 }, uOn: { value: 0 }, uTime: { value: 0 }, uStyle: { value: 0 }, uHalf: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color() },
          uT: { value: [0, 1, 2].map(() => new THREE.Vector2()) }, uC: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) } },
      }));
      m.frustumCulled = false; this.teles.push(m); this.group.add(m);
    }
    const m = this.teles[this.nt], u = m.material.uniforms;
    m.visible = true; m.renderOrder = 2 + (o.lift ?? 0);
    m.position.set(x * S, 0.012 + this.nt * 0.0004 + (o.lift ?? 0) * 0.004, y * S); m.rotation.y = -rot;
    this.nt++;
    u.uKind.value = kind; u.uAlpha.value = o.alpha ?? 1; u.uP.value = o.p ?? 1; u.uOn.value = o.on ? 1 : 0; u.uTime.value = o.time ?? 0; u.uStyle.value = o.style ?? 0;
    u.uHalf.value.set(w * S / 2, h * S / 2); u.uSize.value.set(w * S + 0.8, h * S + 0.8); u.uColor.value.set(color);
    return u;
  }
  circle(x: number, y: number, r: number, color: number, o: Parameters<Fx['tele']>[7]) { this.tele(0, x, y, r * 2, r * 2, 0, color, o); }
  /** (x, y) 에서 rot 쪽으로 len, 폭 w */
  rect(x: number, y: number, len: number, w: number, rot: number, color: number, o: Parameters<Fx['tele']>[7]) {
    this.tele(1, x + Math.cos(rot) * len / 2, y + Math.sin(rot) * len / 2, len, w, rot, color, o);
  }
  tri(pts: { x: number; y: number }[], color: number, o: Parameters<Fx['tele']>[7]) {
    const cx = (pts[0].x + pts[1].x + pts[2].x) / 3, cy = (pts[0].y + pts[1].y + pts[2].y) / 3, r = Math.max(...pts.map(p => Math.hypot(p.x - cx, p.y - cy)));
    const u = this.tele(2, cx, cy, r * 2, r * 2, 0, color, o);
    pts.forEach((p, i) => u.uT.value[i].set((p.x - cx) * S, (p.y - cy) * S));
  }
  /** 투기장(반지름 r)에서 원들 밖이 모두 위험 */
  field(r: number, holes: { x: number; y: number; r: number }[], color: number, o: Parameters<Fx['tele']>[7]) {
    const u = this.tele(3, 0, 0, r * 2, r * 2, 0, color, o);
    for (let i = 0; i < 8; i++) { const c = holes[i]; u.uC.value[i].set(c ? c.x * S : 0, c ? c.y * S : 0, c ? c.r * S : 0); }
  }

  /** 효과 그림 한 장. up(높이)이 없으면 바닥에 눕히고, 있으면 그 높이에서 카메라를 본다 */
  img(key: string, x: number, y: number, w: number, h: number, o: ImgOpt = {}) {
    if (this.ni === this.imgs.length) {
      const m = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(FLAT, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: stage.tex(key), fog: false }));
      m.frustumCulled = false; this.imgs.push(m); this.group.add(m);
    }
    const m = this.imgs[this.ni++], stand = o.up !== undefined;
    m.visible = true; m.geometry = stand ? UP : FLAT;
    m.material.map = stage.tex(key); m.material.color.set(o.tint ?? 0xffffff); m.material.opacity = o.alpha ?? 1;
    if (o.add) m.material.color.multiplyScalar(1.5);
    m.material.blending = o.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    m.renderOrder = stand ? 30 : 8 + (o.depth ?? 2);
    const rot = o.rot ?? 0, off = (0.5 - (o.ox ?? 0.5)) * w;
    if (stand) {
      m.position.set(x * S, o.up! * S, y * S); m.quaternion.copy(stage.camera.quaternion); m.rotateZ(-rot); m.scale.set(w * S, h * S, 1);
    } else {
      m.rotation.set(0, -rot, 0); m.position.set((x + Math.cos(rot) * off) * S, 0.03 + (o.depth ?? 2) * 0.006, (y + Math.sin(rot) * off) * S); m.scale.set(w * S, 1, h * S);
    }
  }

  private solid(kind: Solid) {
    let s = this.solids.get(kind);
    if (!s) {
      const [g, m, shadow] = solidParts(kind, this.boss);
      const mesh = new THREE.InstancedMesh(g, m, CAP[kind]);
      mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = shadow;
      if (!shadow && (m as THREE.Material).transparent) mesh.renderOrder = 20;
      s = { mesh, n: 0 };
      this.solids.set(kind, s); this.group.add(mesh);
    }
    return s;
  }
  /** 물체 하나. h = 바닥에서 높이, yaw = 게임 좌표 각도(0 = 오른쪽), size = 배율 또는 [x, y, z] */
  put(kind: Solid, x: number, y: number, h: number, size: number | [number, number, number], yaw = 0, pitch = 0, roll = 0, color?: number) {
    const s = this.solid(kind), o = this.o;
    if (s.n >= CAP[kind]) return;
    o.position.set(x * S, h * S, y * S); o.rotation.set(roll, -yaw, pitch, 'YZX');
    if (typeof size === 'number') o.scale.setScalar(size); else o.scale.set(...size);
    o.updateMatrix(); s.mesh.setMatrixAt(s.n, o.matrix);
    if (color !== undefined) s.mesh.setColorAt(s.n, this.c.set(color));
    s.n++;
  }

  /** (x, y) 에서 rot 쪽으로 뻗는 촉수. lift 0 = 바닥에 누움, 1 = 치켜듦 */
  tentacle(x: number, y: number, rot: number, len: number, w: number, lift: number, time: number) {
    if (this.na === this.arms.length) {
      const u = { uLen: { value: 1 }, uLift: { value: 0 }, uTime: { value: 0 }, uFat: { value: 1 } };
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x141040, emissiveIntensity: 0.6, vertexColors: true });
      mat.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLen,uLift,uTime,uFat;')
        .replace('#include <beginnormal_vertex>', 'float aT=uLift*(1.25-.5*position.x)+uLift*sin(position.x*4.+uTime*3.)*.25; float cT=cos(aT), sT=sin(aT); vec3 objectNormal=vec3(normal.x*cT-normal.y*sT,normal.x*sT+normal.y*cT,normal.z);')
        .replace('#include <begin_vertex>', 'float yy=position.y*uFat, tl=position.x*uLen; vec3 transformed=vec3(tl*cT-yy*sT, tl*sT+yy*cT, position.z*uFat+sin(position.x*9.+uTime*4.)*.07*uFat*position.x*3.);'); };
      const mesh = new THREE.Mesh(armGeo(), mat);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.arms.push({ mesh, u }); this.group.add(mesh);
    }
    const a = this.arms[this.na++];
    a.mesh.visible = true; a.mesh.position.set(x * S, 0, y * S); a.mesh.rotation.y = -rot;
    a.u.uLen.value = len * S; a.u.uFat.value = w * S; a.u.uLift.value = lift; a.u.uTime.value = time;
  }

  /** 회오리 */
  storm(x: number, y: number, r: number, time: number, color: number) {
    if (this.ns === this.storms.length) {
      const m = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(lathe([[0.25, 0], [0.32, 0.3], [0.5, 0.9], [0.8, 1.7], [1.25, 2.6]], 32), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color() } },
        vertexShader: 'uniform float uTime; varying vec2 vU; varying float vF; void main(){ vU=uv; vec3 p=position; p.xz+=vec2(sin(uTime*4.+p.y*2.),cos(uTime*3.4+p.y*2.3))*.1*p.y; vec4 v=modelViewMatrix*vec4(p,1.); vF=abs(dot(normalize(normalMatrix*normal+1e-5),normalize(-v.xyz))); gl_Position=projectionMatrix*v; }',
        fragmentShader: 'uniform float uTime; uniform vec3 uColor; varying vec2 vU; varying float vF; void main(){ float a=.5+.5*sin(vU.x*25.+vU.y*14.-uTime*13.); a=a*.6+.4*sin(vU.x*12.6-vU.y*22.-uTime*9.); gl_FragColor=vec4(uColor*mix(vec3(.12,.1,.08),vec3(1.9),smoothstep(-.2,.9,a)),(.5+.45*max(0.,a))*(.45+.55*vF)*smoothstep(1.,.6,vU.y)); }',
      }));
      m.frustumCulled = false; m.renderOrder = 22; this.storms.push(m); this.group.add(m);
    }
    const m = this.storms[this.ns++];
    m.visible = true; m.position.set(x * S, 0, y * S); m.scale.setScalar(r * S * 1.5); m.material.uniforms.uTime.value = time; m.material.uniforms.uColor.value.set(color);
  }

  /** 알갱이 n 개를 터뜨린다. h 높이, up 위로 튀는 세기, add 빛나는 것 */
  burst(x: number, y: number, h: number, n: number, o: { color: number; speed?: number; up?: number; size?: number; life?: number; grav?: number; add?: boolean; spread?: number }) { this.bits.emit(x * S, h * S, y * S, n, o); }

  /** 잠깐 번쩍이는 빛 */
  light(x: number, y: number, h: number, color: number, power: number) {
    const l = this.lights[this.nl++ % this.lights.length];
    l.position.set(x * S, h * S, y * S); l.color.set(color); l.intensity = power;
  }

  /** 모래 폭풍·먹물: (x, y) 둘레 r 밖을 가린다 */
  fog(x: number, y: number, r: number, color: number) {
    this.fogM.visible = true; this.fogM.position.set(x * S, 0.05, y * S);
    this.fogM.material.uniforms.uR.value = r * S; this.fogM.material.uniforms.uColor.value.set(color);
  }

  dispose() {
    stage.scene.remove(this.group);
    for (const m of [...this.teles, ...this.imgs, ...this.storms]) m.material.dispose();
    for (const s of this.solids.values()) s.mesh.dispose();
    for (const a of this.arms) (a.mesh.material as THREE.Material).dispose();
    this.bits.dispose();
  }
}

/** +x 로 뻗는 길이 1 촉수 (굵기 1 배율), 아래쪽에 밝은 빨판 */
let arm: THREE.BufferGeometry | undefined;
function armGeo() {
  if (arm) return arm;
  arm = tube(t => new THREE.Vector3(t, 0.3 * (1 - 0.8 * t), 0), t => 0.4 * (1 - 0.82 * t) + 0.02, 70, 14);
  const p = arm.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color(0.16, 0.09, 0.34), b = new THREE.Color(0.85, 0.5, 0.75), spotC = new THREE.Color(0.1, 0.62, 0.72), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i), side = Math.abs(p.getZ(i)) / (0.4 * (1 - 0.82 * t) + 0.02), spot = Math.sin(t * 130) > 0 ? 1 : 0.4;
    c.copy(a).lerp(b, side > 0.8 ? spot : 0).lerp(spotC, side < 0.55 && Math.sin(t * 74) * Math.cos(side * 5 + 0.4) > 0.72 ? 0.9 : 0).multiplyScalar(0.85 + 0.25 * Math.sin(t * 45)); col.set([c.r, c.g, c.b], i * 3);
  }
  arm.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return arm;
}

const sand = () => { const t = new THREE.TextureLoader().load('3d/sand_03_Diffuse.webp'); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); return t; };

/** 모양·재질·그림자 */
function solidParts(kind: Solid, boss: BossId): [THREE.BufferGeometry, THREE.Material, boolean] {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  switch (kind) {
    case 'root': return [rough(tube(t => new THREE.Vector3(Math.sin(t * 2.6) * 0.22, t * 1, Math.sin(t * 4) * 0.06), t => 0.15 * (1 - t) ** 0.8 + 0.004, 18, 8), 0.12, 11), std({ color: 0x6a4a30, roughness: 0.9, emissive: 0x3a1450, emissiveIntensity: 0.6 }), true];
    case 'pillar': return [rough(lathe([[0.7, 0], [0.46, 0.08], [0.38, 0.22], [0.42, 0.34], [0.33, 0.46], [0.38, 0.6], [0.28, 0.74], [0.3, 0.84], [0.16, 0.94], [0, 1]], 40), 0.1, 9), std({ map: sand(), color: 0xffe2b4, roughness: 1 }), true];
    case 'column': return [new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vU=uv; vC=vec3(1.); \n#ifdef USE_INSTANCING_COLOR\n vC=instanceColor;\n#endif\n gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor=vec4(vC*1.6,pow(max(0.,1.-vU.y),1.6)*.75); }' }), false];
    case 'shard': return [new THREE.TetrahedronGeometry(0.12), std({ color: 0xffffff, roughness: 0.9, flatShading: true }), true];
    case 'orb': return [new THREE.IcosahedronGeometry(1, 2), std({ color: 0xffffff, roughness: 0.25, emissive: boss === 'deep' ? 0x18a0ff : 0x9030ff, emissiveIntensity: 0.75 }), true];
    case 'arrow': return [new THREE.ConeGeometry(0.035, 0.62, 6).rotateZ(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.1, 1.2) }), false];
    case 'star': return [new THREE.OctahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.4, 4) }), false];
    case 'foam': return [new THREE.IcosahedronGeometry(0.1, 1), std({ color: 0xffffff, roughness: 0.6, emissive: 0x9fdcff, emissiveIntensity: 0.55 }), false];
    case 'bubble': return [new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      vertexShader: 'varying float vF; void main(){ vec4 v=viewMatrix*instanceMatrix*vec4(position,1.); vF=max(0.,1.-abs(dot(normalize(mat3(viewMatrix)*mat3(instanceMatrix)*normal),normalize(-v.xyz)))); gl_Position=projectionMatrix*v; }',
      fragmentShader: 'varying float vF; void main(){ gl_FragColor=vec4(mix(vec3(.3,.75,1.),vec3(1.6),pow(vF,3.)),.14+.85*pow(vF,2.2)); }' }), false];
    case 'wave': { // 앞(+x)으로 말린 물 벽 한 조각, 폭(z) 1
      const s = new THREE.Shape(); s.moveTo(-0.75, 0); s.quadraticCurveTo(-0.25, 0.25, -0.12, 0.85); s.quadraticCurveTo(-0.02, 1.32, 0.42, 1.12); s.quadraticCurveTo(0.1, 1.0, 0.14, 0.6); s.quadraticCurveTo(0.2, 0.2, 0.55, 0); s.lineTo(-0.75, 0);
      return [new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.5), waveMat(), true];
    }
    case 'beetle': {
      const g = stage.model('beetle'), out = { g: undefined as THREE.BufferGeometry | undefined, m: undefined as THREE.Material | undefined };
      g?.scene.updateMatrixWorld(true);
      g?.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !out.g) { out.g = dequantize(m.geometry).applyMatrix4(m.matrixWorld).rotateY(Math.PI / 2); out.m = m.material as THREE.Material; } }); // 정면 +z → +x
      if (!out.g) return [new THREE.IcosahedronGeometry(1, 1), std({ color: 0x3a8a6a, roughness: 0.3, metalness: 0.5 }), true];
      out.g.computeBoundingBox(); // 가로 가장 긴 변을 2 로 (반지름 배율로 쓰게)
      const b = out.g.boundingBox!, k = 2 / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
      return [out.g.scale(k, k, k), out.m!, true];
    }
  }
}
/** 아래는 짙고 위로 갈수록 맑은 물, 흐르는 줄무늬 */
function waveMat() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, transparent: true, opacity: 0.82 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=vec3((instanceMatrix*vec4(position,1.)).xz,position.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <color_fragment>', 'float st=sin(vL.x*9.+vL.z*5.)*sin(vL.y*9.-vL.z*4.)*.5+.5; diffuseColor.rgb=mix(vec3(.01,.09,.2),vec3(.12,.62,.78),smoothstep(0.,1.1,vL.z)+st*.18); diffuseColor.a*=mix(1.,.8,vL.z);');
  };
  return m;
}
/** meshopt 로 줄인 정수 좌표를 실수로 (행렬을 곱할 수 있게) */
function dequantize(g: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'uv']) {
    const a = g.attributes[n]; if (!a) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j);
    out.setAttribute(n, new THREE.BufferAttribute(f, a.itemSize));
  }
  return out.setIndex(g.index);
}

/** 알갱이: 점 한 덩어리로 그린다. 오래된 것부터 다시 씀 */
const NB = 900;
class Bits {
  private pos = new Float32Array(NB * 3); private col = new Float32Array(NB * 4); private size = new Float32Array(NB * 2); // col 의 넷째 = 진하기, size 의 둘째 = 더하기(빛)
  private v = new Float32Array(NB * 3); private life = new Float32Array(NB); private max = new Float32Array(NB).fill(1); private grav = new Float32Array(NB); private base = new Float32Array(NB);
  private next = 0; private c = new THREE.Color();
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor() {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.pos, 3)).setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)).setAttribute('aSize', new THREE.BufferAttribute(this.size, 2));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uH: stage.pixels },
      vertexShader: 'uniform float uH; attribute vec4 aCol; attribute vec2 aSize; varying vec4 vC; varying float vG; void main(){ vC=aCol; vG=aSize.y; vec4 v=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=aSize.x*uH/-v.z; }',
      fragmentShader: 'varying vec4 vC; varying float vG; void main(){ float a=pow(max(0.,1.-length(gl_PointCoord-.5)*2.),1.3)*vC.a; gl_FragColor=vec4(vC.rgb*a*(1.+vG),a*(1.-vG)); }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 25;
  }
  emit(x: number, h: number, z: number, n: number, o: { color: number; speed?: number; up?: number; size?: number; life?: number; grav?: number; add?: boolean; spread?: number }) {
    this.c.set(o.color);
    for (let i = 0; i < n; i++) {
      const k = this.next++ % NB, a = Math.random() * 6.283, s = (o.speed ?? 1.5) * (0.3 + Math.random() * 0.7), r = (o.spread ?? 0) * S * Math.sqrt(Math.random()), m = 0.75 + Math.random() * 0.5;
      this.pos.set([x + Math.cos(a) * r, h, z + Math.sin(a) * r], k * 3);
      this.v.set([Math.cos(a) * s, (o.up ?? 1.5) * (0.3 + Math.random()), Math.sin(a) * s], k * 3);
      this.life[k] = this.max[k] = (o.life ?? 0.6) * (0.6 + Math.random() * 0.6);
      this.grav[k] = o.grav ?? 4; this.base[k] = (o.size ?? 0.16) * (0.6 + Math.random() * 0.8); this.size[k * 2 + 1] = o.add ? 1 : 0;
      this.col.set([this.c.r * m, this.c.g * m, this.c.b * m, 1], k * 4);
    }
  }
  step(dt: number) {
    const { pos, v, col, size, life, max } = this;
    for (let k = 0; k < NB; k++) {
      if (life[k] <= 0) { size[k * 2] = 0; continue; }
      life[k] -= dt;
      v[k * 3 + 1] -= this.grav[k] * dt;
      for (let j = 0; j < 3; j++) pos[k * 3 + j] += v[k * 3 + j] * dt;
      if (pos[k * 3 + 1] < 0.03) { pos[k * 3 + 1] = 0.03; v[k * 3] *= 0.9; v[k * 3 + 2] *= 0.9; }
      const a = Math.max(0, life[k] / max[k]);
      col[k * 4 + 3] = a;
      size[k * 2] = this.base[k] * (size[k * 2 + 1] ? 0.4 + 0.6 * a : 1.7 - 0.7 * a);
    }
    for (const n of ['position', 'aCol', 'aSize']) this.points.geometry.attributes[n].needsUpdate = true;
  }
  dispose() { this.points.geometry.dispose(); this.points.material.dispose(); }
}
