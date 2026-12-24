// 코드로 만드는 모양: 굵기가 변하는 관(뿌리·촉수·산호)과 돌려 만든 것(버섯·기둥)
import * as THREE from 'three';

/** path(0 ~ 1) 를 따라 반지름 radius(0 ~ 1) 인 관 */
export function tube(path: (t: number) => THREE.Vector3, radius: (t: number) => number, seg = 24, rad = 8): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const up = new THREE.Vector3(0.13, 0.31, 0.94), n = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = path(t), r = radius(t);
    d.copy(path(Math.min(1, t + 0.01))).sub(path(Math.max(0, t - 0.01))).normalize();
    n.crossVectors(up, d).normalize(); b.crossVectors(d, n);
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r;
      pos.push(p.x + n.x * c + b.x * s, p.y + n.y * c + b.y * s, p.z + n.z * c + b.z * s);
      uv.push(j / rad, t * 4);
      if (i < seg && j < rad) { const k = i * (rad + 1) + j; idx.push(k, k + 1, k + rad + 1, k + 1, k + rad + 2, k + rad + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** [반지름, 높이] 점들을 돌려 만든 것 */
export const lathe = (pts: [number, number][], seg = 20) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** 꼭짓점을 안팎으로 흔들어 돌처럼 (같은 자리는 같게) */
export function rough(g: THREE.BufferGeometry, amp: number, freq = 5): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = Math.sin(v.x * freq + v.y * 3.1) * Math.sin(v.y * freq * 1.3 + v.z * 2.7) + Math.sin(v.z * freq * 0.9 + v.x * 4.3) * 0.6;
    p.setXYZ(i, v.x * (1 + k * amp), v.y + k * amp * 0.4, v.z * (1 + k * amp));
  }
  g.computeVertexNormals();
  return g;
}

/** 씨앗 하나로 늘 같은 무작위 */
export const seeded = (seed: number) => () => { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; };
