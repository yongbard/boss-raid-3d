// 메뉴 그림 불러오기: 초상화(src/public/art/{이름}.json + {이름}_idle.webp, 2D 판에서 만든 것), 아이템, 룬. 없으면 글자로
import Phaser from 'phaser';
import { dir8 } from './look';
import { label } from './ui';

/** 시트 한 장 = 한 동작, 줄 = 방향 0 ~ 7, 칸 = 프레임. origin = 발 자리(바닥 중심) */
export interface ArtMeta { frameWidth: number; frameHeight: number; dirs: number; anims: Record<string, { frames: number }>; originX: number; originY: number }

/** json 을 먼저 읽고 그 크기로 동작별 시트를 자른다. 이미 있는 시트는 건너뜀 (다시 하기로 장면을 다시 열 때) */
export function loadArt(scene: Phaser.Scene, names: string[]): void {
  for (const name of names) {
    const key = 'art:' + name;
    const sheets = (m: ArtMeta) => {
      for (const anim in m.anims) if (!scene.textures.exists(`${name}_${anim}`))
        scene.load.spritesheet(`${name}_${anim}`, `art/${name}_${anim}.webp`, { frameWidth: m.frameWidth, frameHeight: m.frameHeight });
    };
    // json 만 받고 장면이 바뀌어 시트를 못 받은 채면(제목에서 바로 시작) 빠진 시트만 다시
    const have = scene.cache.json.get(key) as ArtMeta | undefined;
    if (have) { sheets(have); continue; }
    scene.load.json(key, `art/${name}.json`);
    scene.load.once(`filecomplete-json-${key}`, (_k: string, _t: string, m: ArtMeta) => sheets(m));
  }
}

export const itemKey = (id: string) => 'item_' + id;
export const runeKey = (id: string) => 'rune_' + id;

/** 룬 기호 그림 (art/runes/{id}.svg, 흰 기호). 못 받으면 이름 첫 글자 */
export function loadRunes(scene: Phaser.Scene, ids: readonly string[]): void {
  for (const id of ids) if (!scene.textures.exists(runeKey(id))) scene.load.image(runeKey(id), `art/runes/${id}.svg`);
}

/** 아이템 그림 (art/items/{id}.svg, 96px). 이미 있는 것은 건너뜀, 못 받으면 그림 없음 → 첫 글자.
 *  load.svg 가 아니라 load.image: load.svg 는 SVG 아닌 응답(개발 서버의 index.html)에 예외를 내 장면이 멈춤 */
export function loadItems(scene: Phaser.Scene, ids: readonly string[]): void {
  for (const id of ids) if (!scene.textures.exists(itemKey(id))) scene.load.image(itemKey(id), `art/items/${id}.svg`);
}

/** 모든 동작 시트가 있을 때만 */
export function artMeta(scene: Phaser.Scene, name: string): ArtMeta | undefined {
  const m = scene.cache.json.get('art:' + name) as ArtMeta | undefined;
  return m && Object.keys(m.anims).every(a => scene.textures.exists(`${name}_${a}`)) ? m : undefined;
}

/** 동그란 초상화 (가운데 x, y, 지름 d): 금테 원 안에 정면 대기 그림 첫 칸, 그림이 없으면 글자 하나 */
export function portrait(scene: Phaser.Scene, x: number, y: number, name: string, fallback: string, d: number, depth = 91): void {
  scene.add.graphics().setScrollFactor(0).setDepth(depth).fillStyle(0x1b130b, 1).fillCircle(x, y, d / 2);
  const m = artMeta(scene, name);
  if (m) scene.add.image(x, y + d * 0.04, `${name}_idle`, dir8(0, 1) * m.anims.idle.frames)
    .setScale((d * 0.86) / m.frameHeight).setScrollFactor(0).setDepth(depth);
  else label(scene, x, y, fallback, Math.round(d * 0.4)).setOrigin(0.5).setDepth(depth);
  scene.add.graphics().setScrollFactor(0).setDepth(depth).lineStyle(3, 0xb48c4c, 1).strokeCircle(x, y, d / 2);
}
