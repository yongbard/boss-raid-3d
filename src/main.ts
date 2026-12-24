import Phaser from 'phaser';
import { ArenaScene } from './game/ArenaScene';
import { TitleScene } from './game/TitleScene';
import { CampScene } from './game/CampScene';
import { RoomScene } from './game/RoomScene';
import { stage } from './view/stage';

// ?perf=1, ?pattern=N 은 판 없이 바로 투기장 (1단계 확인용)
const q = new URLSearchParams(location.search);
const direct = q.has('perf') || q.has('pattern') || q.has('boss');

function start() {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    transparent: true, // 뒤에 3D 캔버스(#view)가 비친다
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: 1280, height: 720 },
    input: { activePointers: 3 }, // 조이스틱 + Q + 아이템
    scene: direct ? [ArenaScene, TitleScene, CampScene, RoomScene] : [TitleScene, CampScene, ArenaScene, RoomScene],
  });
  const fit = () => stage.fit(game.canvas.getBoundingClientRect());
  game.events.once(Phaser.Core.Events.READY, fit);
  game.scale.on(Phaser.Scale.Events.RESIZE, fit);
  addEventListener('resize', () => setTimeout(fit, 60)); // Phaser 가 자리를 옮긴 다음
  game.events.on(Phaser.Core.Events.POST_RENDER, (_r: unknown, _t: number, delta: number) => stage.render(delta));
  if (import.meta.env.DEV) Object.assign(window, { game, stage }); // 개발 중 콘솔 확인용
}

// 글자는 처음 그릴 때 캔버스에 찍혀서, 글꼴이 오기 전에 띄우면 시스템 글꼴로 굳는다. 3초 안에 못 받으면 그냥 시작
Promise.race([document.fonts.load('700 24px "Gowun Batang"'), new Promise(r => setTimeout(r, 3000))]).then(start, start);
