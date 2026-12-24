// 보스마다 다른 투기장: 버섯왕 = 이끼 낀 숲 유적, 모래 여왕 = 해 질 녘 사막 신전, 심해 군주 = 가라앉은 유적
// 바닥은 돌(안쪽)과 흙·모래(바깥)를 셰이더로 섞은 판 한 장. 앞쪽(화면 아래)에는 키 작은 것만 두어 사람을 가리지 않게 한다
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BossId } from '../core/bosses';
import { lathe, rough, seeded, tube } from './shapes';

export interface Env {
  group: THREE.Group; map: THREE.Texture; fog: THREE.Fog; sunDir: THREE.Vector3; ambient: number;
  sun: number; sunPower: number; rim: number; rimPower: number; sky: number; ground: number; hemi: number; exposure: number;
  tick(now: number, eye: THREE.Vector3): void;
}
const R = 6; // 투기장 반지름 (ARENA_R × 0.01)

interface Look {
  floor: [string, string]; tint: [number, number]; size: [number, number]; patch: number; dapple: number; caustic: number;
  fog: [number, number, number]; skyTop: number; skyLow: number; sunDir: [number, number, number]; mote: number; moteUp: number; curb: number;
  light: Omit<Env, 'group' | 'map' | 'fog' | 'sunDir' | 'tick'>;
}
const LOOK: Record<BossId, Look> = {
  mushroom: {
    floor: ['mossy_cobblestone', 'forrest_ground_01'], tint: [0xcfd6c4, 0xb8c49a], size: [3.4, 4], patch: 0.9, dapple: 0.55, caustic: 0,
    fog: [0x1a2a22, 15, 38], skyTop: 0x9fc4b0, skyLow: 0x26331f, sunDir: [-0.5, 1, 0.12], mote: 0xe8ff9a, moteUp: 0.12, curb: 0x8b8f7c,
    light: { sun: 0xffe3b0, sunPower: 5.2, rim: 0x8fd0ff, rimPower: 2.4, sky: 0xaecbbd, ground: 0x33402a, hemi: 0.75, ambient: 0.6, exposure: 1.08 },
  },
  queen: {
    floor: ['red_sandstone_pavement', 'sand_03'], tint: [0xffe2c0, 0xffdcae], size: [4, 5], patch: 1, dapple: 0, caustic: 0,
    fog: [0xb27a4c, 18, 48], skyTop: 0xe8d8c8, skyLow: 0x8a6444, sunDir: [-0.85, 0.75, -0.25], mote: 0xffe0a8, moteUp: 0.03, curb: 0xffe6c4,
    light: { sun: 0xffdca8, sunPower: 4.8, rim: 0xffa870, rimPower: 1.5, sky: 0xcfe0ff, ground: 0x8a6a4a, hemi: 0.95, ambient: 0.65, exposure: 0.98 },
  },
  deep: {
    floor: ['rock_pitted_mossy', 'coral_ground_02'], tint: [0x8fa8b8, 0x7f8fb0], size: [4.2, 4.4], patch: 0.8, dapple: 0, caustic: 1,
    fog: [0x052430, 13, 34], skyTop: 0x4ac0dc, skyLow: 0x04202c, sunDir: [0.3, 1, -0.25], mote: 0xa8f0ff, moteUp: 0.5, curb: 0x5f8590,
    light: { sun: 0x9fe4ff, sunPower: 2.8, rim: 0x40e0ff, rimPower: 2.4, sky: 0x4ca8d0, ground: 0x0c2a40, hemi: 0.7, ambient: 0.55, exposure: 1.05 },
  },
};

const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
float fbm(vec2 p){ return vnoise(p)*.55+vnoise(p*2.1+3.)*.3+vnoise(p*4.3+9.)*.15; }`;

const texLoader = new THREE.TextureLoader();
async function floorTex(id: string, m: string) {
  const t = await texLoader.loadAsync(`3d/${id}_${m}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (m === 'Diffuse') t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function floorMesh(L: Look, tex: THREE.Texture[], time: { value: number }) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = s => {
    ['dA', 'nA', 'rA', 'dB', 'nB', 'rB'].forEach((n, i) => { s.uniforms[n] = { value: tex[i] }; });
    Object.assign(s.uniforms, {
      cA: { value: new THREE.Color(L.tint[0]) }, cB: { value: new THREE.Color(L.tint[1]) }, uSz: { value: new THREE.Vector2(...L.size) },
      uPatch: { value: L.patch }, uDapple: { value: L.dapple }, uCaustic: { value: L.caustic }, uTime: time,
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; uniform sampler2D dA,nA,rA,dB,nB,rB; uniform vec3 cA,cB; uniform vec2 uSz; uniform float uPatch,uDapple,uCaustic,uTime; float gK; vec2 gA,gB;${NOISE}`)
      .replace('#include <map_fragment>', `
        vec2 p=vW.xz; float n=fbm(p*.75+4.), rr=length(p);
        gA=vec2(p.x,-p.y)/uSz.x; gB=vec2(p.x,-p.y)/uSz.y;
        gK=smoothstep(5.7,6.7,rr+(n-.5)*2.2);
        gK=max(gK, smoothstep(.56,.72,n)*uPatch*(.35+.65*smoothstep(1.,6.,rr)));
        diffuseColor.rgb=mix(texture2D(dA,gA).rgb*cA, texture2D(dB,gB).rgb*cB, gK)*(.62+.72*fbm(p*.22+7.));
        diffuseColor.rgb*=1.-uDapple*smoothstep(.42,.62,fbm(p*.55+vec2(uTime*.02,sin(uTime*.4)*.05)));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(texture2D(rA,gA).g,texture2D(rB,gB).g,gK);')
      .replace('#include <normal_fragment_maps>', `
        vec3 tn=mix(texture2D(nA,gA).xyz,texture2D(nB,gB).xyz,gK)*2.-1.; tn.xy*=1.35;
        normal=normalize((viewMatrix*vec4(tn.x,tn.z,-tn.y,0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', `
        if(uCaustic>0.){ vec2 q=mod(vW.xz*2.1,6.2832)-250., i=q; float a=1.;
          for(int n=0;n<4;n++){ float t=uTime*.5*(1.-3.5/float(n+1)); i=q+vec2(cos(t-i.x)+sin(t+i.y),sin(t-i.y)+cos(t+i.x)); vec2 e=vec2(sin(i.x+t),cos(i.y+t)); e=vec2(abs(e.x)<1e-3?1e-3:e.x,abs(e.y)<1e-3?1e-3:e.y); a+=1./max(1e-3,length(q/e*.005))*1.; }
          a=1.17-pow(a/5.,1.4); totalEmissiveRadiance+=diffuseColor.rgb*vec3(.5,1.,1.1)*min(1.5,pow(abs(a),8.))*.6; }`);
  };
  const m = new THREE.Mesh(new THREE.CircleGeometry(45, 64).rotateX(-Math.PI / 2), mat);
  m.receiveShadow = true;
  return m;
}

type Put = { x: number; z: number; size: number; yaw: number; y?: number; tilt?: number };
/** 받은 모델을 여러 자리에. each = 모델 안 메시를 자리마다 하나씩 돌려 씀(돌 6개 묶음), 아니면 통째로. size = 가장 긴 변 */
function scatter(gltf: GLTF | undefined, puts: Put[], each = false, tint?: number, shadow = true): THREE.Object3D[] {
  if (!gltf) return [];
  gltf.scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const whole = new THREE.Box3().setFromObject(gltf.scene);
  return meshes.map((m, i) => {
    const mine = each ? puts.filter((_, j) => j % meshes.length === i) : puts;
    const box = each ? new THREE.Box3().setFromObject(m) : whole, dim = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = 1 / Math.max(dim.x, dim.y, dim.z);
    const base = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z)).multiply(m.matrixWorld);
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    if (tint !== undefined) mat.color.set(tint);
    if (mat.transparent) { mat.transparent = false; mat.alphaTest = 0.4; }
    const inst = new THREE.InstancedMesh(m.geometry, mat, mine.length), o = new THREE.Object3D();
    mine.forEach((p, j) => {
      o.position.set(p.x, p.y ?? -0.05, p.z); o.rotation.set(p.tilt ?? 0, p.yaw, 0); o.scale.setScalar(p.size); o.updateMatrix();
      inst.setMatrixAt(j, o.matrix.clone().multiply(base));
    });
    inst.castShadow = shadow; inst.receiveShadow = true; inst.frustumCulled = false;
    return inst;
  });
}
function plant(g: THREE.BufferGeometry, mat: THREE.Material, puts: (Put & { sy?: number })[]): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(g, mat, puts.length), o = new THREE.Object3D();
  puts.forEach((p, j) => {
    o.position.set(p.x, p.y ?? 0, p.z); o.rotation.set(p.tilt ?? 0, p.yaw, (p.tilt ?? 0) * 0.6); o.scale.set(p.size, p.size * (p.sy ?? 1), p.size); o.updateMatrix();
    inst.setMatrixAt(j, o.matrix);
  });
  inst.castShadow = inst.receiveShadow = true; inst.frustumCulled = false;
  return inst;
}

/** 떠다니는 홀씨·먼지·물방울: 카메라를 따라 도는 점들, 위로 천천히 */
function motes(color: number, up: number, big: boolean, time: { value: number }) {
  const N = 260, rnd = seeded(5), pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos.set([rnd() * 18, rnd() * 5, rnd() * 18], i * 3); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const eye = { value: new THREE.Vector3() };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uUp: { value: up }, uCol: { value: new THREE.Color(color) }, uEye: eye, uBig: { value: big ? 1 : 0 } },
    vertexShader: `attribute float seed; uniform float uTime,uUp,uBig; uniform vec3 uEye; varying float vA;
      void main(){ vec3 p=position; p.y=mod(p.y+uTime*uUp*(.5+seed),5.); p.xz+=vec2(sin(uTime*.4+seed*40.),cos(uTime*.3+seed*70.))*.4;
      p.xz=uEye.xz+mod(p.xz-uEye.xz,18.)-9.; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v;
      gl_PointSize=(uBig>.5?90.:55.)*(.4+seed)*2./-v.z*1.4; vA=(.35+.65*sin(uTime*1.3+seed*50.))*smoothstep(0.,.6,p.y)*smoothstep(5.,3.6,p.y); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uBig; varying float vA;
      void main(){ float d=length(gl_PointCoord-.5)*2.; float a=uBig>.5 ? smoothstep(1.,.86,d)*smoothstep(.55,.95,d)*.7+smoothstep(.22,0.,length(gl_PointCoord-vec2(.35,.32)))*.8 : pow(max(0.,1.-d),2.);
      gl_FragColor=vec4(uCol*1.3,max(0.,vA)*a*.55); }`,
  }));
  m.frustumCulled = false;
  return { m, eye };
}

/** 비스듬히 내려오는 빛기둥 */
function shafts(color: number, dir: THREE.Vector3, power: number, time: { value: number }) {
  const g = new THREE.CylinderGeometry(0.7, 1.5, 12, 20, 1, true).translate(0, 5, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uCol: { value: new THREE.Color(color) }, uP: { value: power } },
    vertexShader: 'varying vec2 vU; varying vec3 vN,vV; varying float vS; void main(){ vU=uv; vec4 w=instanceMatrix*vec4(position,1.); vS=instanceMatrix[3][0]; vN=normalize(mat3(viewMatrix)*mat3(instanceMatrix)*normal); vec4 v=viewMatrix*w; vV=normalize(-v.xyz); gl_Position=projectionMatrix*v; }',
    fragmentShader: 'uniform float uTime,uP; uniform vec3 uCol; varying vec2 vU; varying vec3 vN,vV; varying float vS; void main(){ float e=pow(abs(dot(vN,vV)),2.5); gl_FragColor=vec4(uCol,e*uP*smoothstep(0.,.25,vU.y)*(1.-vU.y)*(.7+.3*sin(uTime*.5+vS))); }',
  });
  const rnd = seeded(31), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const inst = new THREE.InstancedMesh(g, mat, 7), o = new THREE.Object3D();
  for (let i = 0; i < 7; i++) { o.position.set((rnd() - 0.5) * 17, 0, -3 - rnd() * 6); o.quaternion.copy(q); o.scale.setScalar(0.6 + rnd() * 0.8); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); }
  inst.frustumCulled = false;
  return inst;
}

/** 둘레의 자리들: a0 ~ a1 각도, 반지름 r0 ~ r1. 화면 아래쪽(z > 0)이면 크기를 low 배로 */
function around(n: number, r0: number, r1: number, size: [number, number], seed: number, low = 1): Put[] {
  const rnd = seeded(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + rnd() * 0.8) / n) * Math.PI * 2, r = r0 + (r1 - r0) * rnd(), z = Math.sin(a) * r;
    return { x: Math.cos(a) * r, z, yaw: rnd() * 7, size: (size[0] + (size[1] - size[0]) * rnd()) * (z > 2 ? low : 1) };
  });
}

/** 하늘·바닥 색만 있는 작은 장면으로 반사광 */
function envMap(L: Look, renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene(), top = new THREE.Color(L.skyTop), low = new THREE.Color(L.skyLow);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { a: { value: top }, b: { value: low }, d: { value: new THREE.Vector3(...L.sunDir).normalize() } },
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 a,b,d; varying vec3 p; void main(){ gl_FragColor=vec4(mix(b,a,smoothstep(-.3,.7,p.y))+a*pow(max(0.,dot(normalize(p),d)),24.)*6.,1.); }',
  })));
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.03).texture;
  p.dispose();
  return t;
}

export async function buildEnv(id: BossId, renderer: THREE.WebGLRenderer, get: (n: string) => Promise<GLTF | undefined>): Promise<Env> {
  const L = LOOK[id], group = new THREE.Group(), time = { value: 0 }, sunDir = new THREE.Vector3(...L.sunDir).normalize();
  const maps = ['Diffuse', 'nor_gl', 'arm'];
  const [tex, boulder, rock] = await Promise.all([
    Promise.all(L.floor.flatMap(f => maps.map(m => floorTex(f, m)))), get(id === 'queen' ? 'namaqualand_boulder_04' : 'boulder_01'), get('rock_moss_set_01'),
  ]);
  group.add(floorMesh(L, tex, time));
  const stone = new THREE.MeshStandardMaterial({ map: tex[0], normalMap: tex[1], color: L.curb, roughness: 0.95 });

  // 투기장 테두리: 낮은 돌 블록 (군데군데 빠지고 비뚤어짐)
  const rnd = seeded(77), curb: (Put & { sy?: number })[] = [];
  for (let i = 0; i < 84; i++) if (rnd() > 0.1) { const a = (i / 84) * Math.PI * 2, r = R + 0.16 + rnd() * 0.05; curb.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: -a + (rnd() - 0.5) * 0.12, size: 1, sy: 0.7 + rnd() * 0.6, tilt: (rnd() - 0.5) * 0.12 }); }
  group.add(plant(rough(new THREE.BoxGeometry(0.3, 0.26, 0.42, 2, 2, 2), 0.05), stone, curb));

  if (id === 'mushroom') {
    const [stump, fern, trunk] = await Promise.all([get('tree_stump_01'), get('fern_02'), get('dead_quiver_trunk')]);
    group.add(
      ...scatter(trunk, [...around(26, 9, 17, [9, 13], 3).filter(p => p.z < 1.5)], false, 0x6f5a42),
      ...scatter(stump, [{ x: -6.9, z: -4.4, yaw: 1, size: 3 }, { x: 7.6, z: -2.6, yaw: 3, size: 3.2 }, { x: 2.6, z: -8.6, yaw: 5, size: 3.6 }, { x: -8.6, z: 3.4, yaw: 2, size: 2.4 }]),
      ...scatter(rock, around(34, 6.7, 10, [0.6, 1.7], 9, 0.7), true),
      ...scatter(boulder, [{ x: -3.4, z: -9.4, yaw: 0, size: 5, y: -0.7 }, { x: 8.8, z: -7, yaw: 2, size: 5, y: -0.6 }, { x: -10, z: -6, yaw: 4, size: 4.5, y: -0.6 }], false, 0x9aa88a),
      ...scatter(fern, around(70, 6.5, 11, [0.7, 1.4], 21), true, 0xbfd89a),
    );
    // 빛나는 큰 버섯
    const cap = lathe([[0, 0.62], [0.16, 0.6], [0.34, 0.5], [0.46, 0.36], [0.5, 0.26], [0.42, 0.28], [0.2, 0.33], [0.05, 0.34]], 40), stem = lathe([[0.1, 0], [0.07, 0.15], [0.06, 0.36]], 12);
    const cc = new Float32Array(cap.attributes.position.count * 3), cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) { const r = Math.hypot(cp.getX(i), cp.getZ(i)), spot = Math.sin(Math.atan2(cp.getZ(i), cp.getX(i)) * 6) * Math.sin(r * 22) > 0.45; cc.set(spot ? [0.75, 1, 0.85] : [0.02 + r * 0.5, 0.2 + r * 0.95, 0.26 + r * 0.75], i * 3); }
    cap.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const spots = [...around(12, 6.7, 8.6, [0.7, 2], 13, 0.45), ...around(26, 6.4, 9.6, [0.25, 0.55], 17)];
    group.add(plant(stem, new THREE.MeshStandardMaterial({ color: 0xd8d0b4, roughness: 0.8, emissive: 0x2a5a4a, emissiveIntensity: 0.5 }), spots),
      plant(cap, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: 0x0e6a5c, emissiveIntensity: 0.9, side: THREE.DoubleSide }), spots));
    group.add(shafts(0xffe9b0, sunDir, 0.13, time));
  } else if (id === 'queen') {
    // 부러진 신전 기둥
    const col = mergeGeometries([rough(new THREE.CylinderGeometry(0.34, 0.4, 1, 18, 8).translate(0, 0.5, 0), 0.025, 9)])!, foot = new THREE.BoxGeometry(1.1, 0.24, 1.1).translate(0, 0.12, 0);
    const cols: (Put & { sy: number })[] = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2 + 0.2, z = Math.sin(a) * 7.3; return { x: Math.cos(a) * 7.3, z, yaw: a, size: 1, sy: z > 1 ? 0.5 + (i % 3) * 0.25 : 1.8 + ((i * 7) % 5) * 0.55 }; });
    group.add(plant(col, stone, cols), plant(foot, stone, cols.map(c => ({ ...c, sy: 1 }))), plant(foot, stone, cols.filter(c => c.sy > 3).map(c => ({ ...c, sy: 1.2, y: c.sy, size: 0.95 }))),
      plant(col, stone, [{ x: -5.6, z: -7.6, yaw: 0.5, size: 1, sy: 2.6, tilt: 1.5, y: 0.35 }, { x: 8.8, z: 1.6, yaw: 2.4, size: 1, sy: 1.8, tilt: 1.5, y: 0.35 }]));
    group.add(...scatter(boulder, around(15, 9.4, 14, [1.6, 4.4], 41, 0.35), false, 0xffd0a0), ...scatter(rock, around(30, 6.8, 10.5, [0.3, 1], 43), true, 0xffc890));
    // 화로 (불은 tick 에서 일렁임)
    const bowls = [-2.5, -1.95, -1.2, -0.65, 0.35, 2.8].map(a => ({ x: Math.cos(a) * 6.65, z: Math.sin(a) * 6.65, yaw: 0, size: 1 }));
    group.add(plant(lathe([[0.14, 0], [0.1, 0.1], [0.07, 0.5], [0.26, 0.68], [0.29, 0.78], [0.22, 0.74], [0, 0.7]]), new THREE.MeshStandardMaterial({ color: 0x7a5a30, metalness: 0.8, roughness: 0.45 }), bowls));
    group.add(flames(bowls, time));
  } else {
    const statue = await get('gothic_statue');
    group.add(
      ...scatter(boulder, around(17, 8.8, 14, [2.4, 5.5], 51, 0.35), false, 0x5f8894), ...scatter(rock, around(36, 6.7, 10, [0.5, 1.6], 53, 0.6), true, 0x7fb0b8),
      ...scatter(statue, [{ x: -5.6, z: -5.6, yaw: 0.6, size: 3.6 }, { x: 5.6, z: -5.6, yaw: -0.6, size: 3.6 }, { x: 0.4, z: -9, yaw: 0, size: 5 }], false, 0x6fa8a8),
    );
    // 가지 산호·해초
    const branch = (a: number, l: number, r: number, bend: number) => tube(t => new THREE.Vector3(Math.cos(a) * l * 0.5 * t + Math.sin(t * 5 + a) * bend, l * t, Math.sin(a) * l * 0.5 * t), t => r * (1 - 0.7 * t) + (t > 0.94 ? r * 0.25 : 0), 10, 7);
    const coral = mergeGeometries([0, 1, 2, 3, 4, 5, 6].map(i => branch(i * 0.9, 0.55 + (i % 3) * 0.2, 0.075, 0.05)))!;
    const weed = mergeGeometries([0, 1, 2, 3].map(i => branch(i * 1.6, 1 + (i % 2) * 0.4, 0.028, 0.12)))!;
    [0xff6f91, 0xffa24a, 0xb07aff].forEach((c, i) => group.add(plant(coral, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.35 }), around(11, 6.6, 9.5, [0.6, 1.5], 61 + i, 0.6))));
    group.add(plant(weed, new THREE.MeshStandardMaterial({ color: 0x3aa070, roughness: 0.7, emissive: 0x0c4a38 }), around(34, 6.6, 10, [0.7, 1.7], 71, 0.6)));
    group.add(shafts(0x8fe8ff, sunDir, 0.13, time));
  }
  const m = motes(L.mote, L.moteUp, id === 'deep', time);
  group.add(m.m);
  return {
    group, map: envMap(L, renderer), fog: new THREE.Fog(L.fog[0], L.fog[1], L.fog[2]), sunDir, ...L.light,
    tick(now, eye) { time.value = now; m.eye.value.copy(eye); },
  };
}

/** 화로 불꽃: 카메라를 보는 판에 셰이더 */
function flames(at: Put[], time: { value: number }) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time },
    vertexShader: 'varying vec2 vU; varying float vS; void main(){ vU=uv; vS=instanceMatrix[3][0]; vec4 v=viewMatrix*vec4(instanceMatrix[3].xyz,1.); v.xy+=position.xy; gl_Position=projectionMatrix*v; }',
    fragmentShader: `uniform float uTime; varying vec2 vU; varying float vS; ${NOISE}
      void main(){ vec2 u=vU*2.-1.; u.y=vU.y; float n=fbm(vec2(u.x*2.5+vS,u.y*2.6-uTime*2.2)); float w=(1.-u.y)*.75; float f=smoothstep(w,w*.2,abs(u.x+(n-.5)*u.y*1.3))*smoothstep(1.,.35,u.y+n*.5)*smoothstep(0.,.08,u.y);
      gl_FragColor=vec4(mix(vec3(3.2,.7,.1),vec3(3.4,2.3,.9),f*(1.-u.y))*f,f); }`,
  });
  return plantBare(new THREE.PlaneGeometry(0.62, 1).translate(0, 0.42, 0), mat, at.map(p => ({ ...p, y: 0.7 })));
}
const plantBare = (g: THREE.BufferGeometry, m: THREE.Material, p: Put[]) => { const i = plant(g, m, p); i.castShadow = i.receiveShadow = false; return i; };
