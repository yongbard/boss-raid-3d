// 같이 하기 확인: 창 둘로 방 만들기 → 들어가기 → 시작 → 준비 → 같은 전투. window.game 이 있는 개발 서버로 돌린다: VITE_SERVER_URL=wss://boss-raid.dydqkem.workers.dev npx vite
// node src/tools/multi.mjs [주소]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const url = process.argv[2] ?? 'http://localhost:5180/', out = 'data/shots/multi';
fs.mkdirSync(out, { recursive: true });
const errs = [], wait = ms => new Promise(r => setTimeout(r, ms)), bs = [];
const open = async u => { // 창마다 브라우저를 따로: 뒤에 있는 탭은 멈추므로
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  bs.push(b); const p = await b.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.setViewport({ width: 1280, height: 720 }); await p.goto(u, { waitUntil: 'load' });
  return p;
};
const scene = (p, k) => p.waitForFunction(k => window.game?.scene.isActive(k), { timeout: 20000 }, k);
const tap = async (p, x, y) => { await p.mouse.click(x, y, { delay: 60 }); await wait(400); };
try {
  const a = await open(url); await scene(a, 'title'); await wait(1500);
  await tap(a, 790, 628); await scene(a, 'room'); await tap(a, 640, 260);
  await a.waitForFunction(() => window.game.scene.getScene('room').s?.net.code, { timeout: 15000 });
  const code = await a.evaluate(() => window.game.scene.getScene('room').s.net.code);
  const b = await open(`${url}?room=${code}`); await scene(b, 'room'); await wait(1500);
  await tap(b, 340, 420); await wait(500);
  await a.screenshot({ path: `${out}/1_room.png` });
  await tap(a, 1150, 640); await Promise.all([scene(a, 'camp'), scene(b, 'camp')]); await wait(1200);
  for (const p of [a, b]) {
    for (let i = 0; i < 8 && await p.evaluate(() => window.game.scene.getScene('camp').children.list.some(o => /룬 고르기|판 카드/.test(o.text ?? '') && o.depth >= 300)); i++) await tap(p, 640, 380);
    await tap(p, 1154, 670);
  }
  await Promise.all([scene(a, 'arena'), scene(b, 'arena')]); await wait(3500);
  const st = p => p.evaluate(() => { const w = window.game.scene.getScene('arena').w; return { t: w.t, n: w.players.length, boss: [w.bosses[0].x, w.bosses[0].y].map(Math.round), xs: w.players.map(q => Math.round(q.x)) }; });
  await b.keyboard.down('ArrowRight'); await wait(500); await b.keyboard.up('ArrowRight'); await wait(500);
  const [x, y] = await Promise.all([st(a), st(b)]);
  console.log(JSON.stringify(x), JSON.stringify(y));
  if (x.n !== 2 || y.n !== 2 || Math.abs(x.t - y.t) > 1 || Math.abs(x.xs[1] - y.xs[1]) > 20) errs.push('두 창이 다름');
  await a.screenshot({ path: `${out}/2_host.png` }); await b.screenshot({ path: `${out}/3_guest.png` });
} catch (e) { errs.push(String(e).slice(0, 300)); }
await Promise.all(bs.map(b => b.close()));
console.log(errs.length ? '실패\n' + errs.join('\n') : '통과');
process.exit(errs.length ? 1 : 0);
