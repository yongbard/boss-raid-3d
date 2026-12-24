// 처음부터 끝까지 눌러 보기: 제목 → 시작 → 캠프 → 출발 → 전투(움직이고 스킬, 끌어 조준) → 승리 → 결과 → 캠프 → 다음 보스, 그리고 패배. 오류가 하나라도 나면 exit 1
// node src/tools/flow.mjs [주소] [가로x세로@배율] [폴더]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [url = 'http://localhost:5180/', size = '1280x720@1', out = 'data/shots/flow'] = process.argv.slice(2);
const [W, H, D] = size.split(/[x@]/).map(Number);
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage(), errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: W, height: H, deviceScaleFactor: D, hasTouch: W < 1000, isMobile: W < 1000 });
await p.goto(url, { waitUntil: 'load' });
const wait = ms => new Promise(r => setTimeout(r, ms)), scene = k => p.waitForFunction(k => window.game?.scene.isActive(k), { timeout: 12000 }, k);
const at = (x, y) => p.evaluate((x, y) => { const r = window.game.canvas.getBoundingClientRect(); return [r.left + x / 1280 * r.width, r.top + y / 720 * r.height]; }, x, y);
const tap = async (x, y) => { await p.mouse.click(...await at(x, y), { delay: 60 }); await wait(250); };
const shot = n => p.screenshot({ path: `${out}/${n}.png` });
const arena = f => p.evaluate(f);
await scene('title'); await wait(2500);
await tap(356, 380); await wait(700); await shot('1_title'); await tap(924, 380);
await tap(520, 628); await scene('camp'); await wait(1500); await shot('2_camp');
const go = async () => {
  for (let i = 0; i < 8 && await p.evaluate(() => window.game.scene.getScene('camp').children.list.some(o => /룬 고르기|판 카드/.test(o.text ?? '') && o.depth >= 300)); i++) { await tap(640, 380); await wait(350); } // 3택1
  const c = await p.evaluate(() => { const s = window.game.scene.getScene('camp'); const f = o => o.list?.some(t => /출발/.test(t.text ?? '')); const o = s.children.list.find(f); return o && [o.x, o.y]; });
  if (!c) throw new Error('출발 버튼 없음');
  await tap(...c); await scene('arena');
  await p.waitForFunction(() => window.game.scene.getScene('arena').w.t > 0.3, { timeout: 20000 });
};
await go();
// 조이스틱으로 움직이기 + Q
const before = await arena(() => ({ ...window.game.scene.getScene('arena').w.players[0] }).x);
await p.mouse.move(...await at(200, 560)); await p.mouse.down(); await p.mouse.move(...await at(290, 560), { steps: 4 }); await wait(500); await shot('3_move'); await p.mouse.up();
const after = await arena(() => window.game.scene.getScene('arena').w.players[0].x);
if (!(after > before + 30)) errs.push(`안 움직임 ${before} → ${after}`);
// 실제 조준: Q 를 왼쪽 위로 끌면 바닥에 띠, 화살이 그쪽으로
await arena(() => { localStorage.setItem('boss-raid-3d-aim', 'manual'); window.game.scene.getScene('arena').w.players[0].hp = 9e9; });
await wait(1500);
await p.mouse.move(...await at(1140, 590)); await p.mouse.down(); await p.mouse.move(...await at(1040, 540), { steps: 5 }); await wait(150);
if (!await arena(() => !!window.game.scene.getScene('arena').drawer.preview)) errs.push('조준 띠가 없음');
await shot('4_aim'); await p.mouse.up(); await wait(120);
const v = await arena(() => { const s = window.game.scene.getScene('arena').w.shots[0]; return s && [s.vx, s.vy]; });
if (!v || !(v[0] < 0 && v[1] < 0)) errs.push('화살 방향이 다름 ' + v);
// 바닥 좌표 바꾸기가 서로 맞는지
const back = await arena(() => { const q = window.stage.toScreen(123, -87), g = window.stage.toGround(q.x, q.y); return Math.hypot(g.x - 123, g.y + 87); });
if (back > 0.5) errs.push('화면↔바닥 좌표 어긋남 ' + back);
console.log('보스까지', await arena(() => { const w = window.game.scene.getScene('arena').w, p = w.players[0], b = w.bosses[0]; return Math.round(Math.hypot(p.x - b.x, p.y - b.y)); }));
await arena(() => { localStorage.setItem('boss-raid-3d-aim', 'auto'); });
for (let i = 0; i < 15 && await arena(() => window.game.scene.getScene('arena').w.result === 'playing'); i++) {
  await arena(() => { const w = window.game.scene.getScene('arena').w, p = w.players[0]; p.hp = p.maxHp; p.mana = p.spec.maxMana; if (w.bosses[0]) { p.x = w.bosses[0].x; p.y = w.bosses[0].y + 200; } for (const x of w.bosses) x.hp = 1; }); // 사거리 안에서
  await tap(1140, 590); await wait(300);
}
if (await arena(() => window.game.scene.getScene('arena').w.result) !== 'win') errs.push('이기지 못함');
await wait(700); await shot('5_fall'); await wait(1500); await shot('6_result');
await tap(640, 436); await scene('camp'); await wait(1000);
await shot('7_camp');
const stage2 = await arena(() => window.game.scene.getScene('camp').run.stage);
if (stage2 !== 1) errs.push('다음 스테이지로 안 감 ' + stage2);
await go(); await wait(600);
await arena(() => { const w = window.game.scene.getScene('arena').w; w.players[0].hp = 0; w.players[0].alive = false; });
await wait(1800); await shot('8_lose');
if (!await arena(() => window.game.scene.getScene('arena').children.list.some(o => o.text === '패배'))) errs.push('패배 화면 없음');
console.log(errs.length ? '실패\n' + errs.join('\n') : '통과', await arena(() => `fps ${window.game.loop.actualFps.toFixed(0)}`));
await b.close();
process.exit(errs.length ? 1 : 0);
