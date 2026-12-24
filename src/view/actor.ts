// 뼈대 있는 인물 하나(사람·보스). 동작 이름과 진행(0 ~ 1)을 받아 이전 동작에서 부드럽게 넘어간다. 모델을 못 받았으면 알약 모양
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { stage } from './stage';

/** 3D 키(m = 게임 100). 원화의 비율에 맞춘 값 */
export const TALL: Record<string, number> = { archer: 1.42, guard: 1.48, astro: 1.48, mushroom: 2.7, queen: 2.9, deep: 2.9 };

export class Actor {
  root = new THREE.Group();
  /** 기울기·들썩임은 여기에 (root 는 자리와 방향) */
  body = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private acts = new Map<string, { a: THREE.AnimationAction; w: number }>();
  private mats: THREE.MeshStandardMaterial[] = [];
  private rim = { value: new THREE.Color(0) };
  private facing = 0;

  constructor(name: string) {
    this.root.add(this.body);
    const g = stage.model(name), tall = TALL[name] ?? 1.3;
    if (g) {
      const m = clone(g.scene);
      m.scale.setScalar(tall / 2); // 모델 키는 모두 2
      this.body.add(m);
      this.mixer = new THREE.AnimationMixer(m);
      for (const c of g.animations) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); this.acts.set(c.name, { a, w: 0 }); }
    } else this.body.add(new THREE.Mesh(new THREE.CapsuleGeometry(tall * 0.2, tall * 0.6).translate(0, tall / 2, 0), new THREE.MeshStandardMaterial({ color: 0x8b6a4a })));
    this.body.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.roughness = name === 'guard' ? 0.42 : 0.72; mat.metalness = name === 'guard' ? 0.35 : 0;
      mat.bumpMap = mat.map; mat.bumpScale = 1.6; // 그림의 밝고 어두움을 잔주름으로
      mat.onBeforeCompile = s => {
        s.uniforms.uRim = this.rim;
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
          .replace('#include <opaque_fragment>', 'outgoingLight+=uRim*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.6);\n#include <opaque_fragment>');
      };
      m.material = mat; this.mats.push(mat);
    });
    stage.scene.add(this.root);
  }

  /** anim 을 phase(0 ~ 1) 자리로. dt 로 앞 동작과 섞음 */
  pose(anim: string, phase: number, dt: number) {
    if (!this.mixer) return;
    const want = this.acts.has(anim) ? anim : 'idle';
    let sum = 0;
    for (const [n, o] of this.acts) { o.w += ((n === want ? 1 : 0) - o.w) * (1 - Math.exp(-16 * dt)); sum += o.w; }
    for (const [n, o] of this.acts) {
      if (n === want) o.a.time = Math.min(0.9999, phase) * o.a.getClip().duration;
      o.a.setEffectiveWeight(o.w / (sum || 1));
    }
    this.mixer.update(0);
  }

  /** 게임 좌표 방향을 본다 (돌아가는 데 조금 걸림) */
  face(dx: number, dy: number, dt: number) {
    if (dx || dy) { const a = Math.atan2(dx, dy); this.facing += Math.atan2(Math.sin(a - this.facing), Math.cos(a - this.facing)) * (1 - Math.exp(-14 * dt)); }
    this.root.rotation.y = this.facing;
  }

  /** 바탕색 밝기, 덧칠 빛(번쩍임·카운터), 테두리 빛 */
  paint(shade: number, glow: number, power: number, rim: number, rimPower: number) {
    for (const m of this.mats) { m.color.setScalar(shade); m.emissive.set(glow); m.emissiveIntensity = power; }
    this.rim.value.set(rim).multiplyScalar(rimPower);
  }

  dispose() { stage.scene.remove(this.root); this.mixer?.stopAllAction(); for (const m of this.mats) m.dispose(); }
}
