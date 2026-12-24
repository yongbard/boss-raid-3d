// 화면 캡처: node src/tools/shot.mjs {폴더} {이름=주소?옵션@초} ...  (개발 서버 5180). 주소마다 탭 하나씩 동시에 연다. 초를 여러 개(@2,3,4) 주면 여러 장
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import sharp from 'sharp';
const [out, ...jobs] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const files = [];
for (const j of jobs) { // 탭 하나씩 (가려진 탭은 화면을 안 그려서)
  const [, name, url, at] = j.match(/^([^=]+)=(.*?)@([\d.,]+)$/), p = await b.newPage();
  p.on('console', m => { if (['error', 'warn'].includes(m.type())) console.log(name, m.type(), m.text().slice(0, 600)); });
  p.on('pageerror', e => console.log(name, 'ERR', e.stack?.slice(0, 500)));
  await p.setViewport({ width: 1280, height: 720 });
  await p.goto('http://localhost:5180/' + url, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game?.scene.getScenes(true).some(s => s.sys.settings.key !== 'arena' || s.drawer), { timeout: 20000 });
  const keys = new URL('http://x/' + url).searchParams.get('keys'); // ?keys=w : 0.35초마다 누름
  if (keys) await p.evaluate(k => { let i = 0; setInterval(() => { const c = window.game.scene.getScene('arena').controls; c.cast = k[i++ % k.length]; }, 350); }, keys);
  for (const t of at.split(',')) { // 전투는 세계 시각, 메뉴는 지난 시간
    await p.waitForFunction((t, t0) => { const w = window.game.scene.getScene('arena')?.w; if (w && !location.search.includes('die')) for (const p of w.players) p.hp = p.maxHp; return w ? w.t >= t || w.result !== 'playing' : performance.now() - t0 > t * 1000; }, { timeout: 40000, polling: 'raf' }, Number(t), await p.evaluate(() => performance.now()));
    const f = `${out}/${name}_${t}.png`; await p.screenshot({ path: f }); files.push(f);
  }
  await p.close();
}
await b.close();
const W = 900, H = 506, cols = Math.min(2, files.length);
await sharp({ create: { width: cols * W, height: Math.ceil(files.length / cols) * H, channels: 3, background: '#000' } })
  .composite(await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(W, H).toBuffer(), left: (i % cols) * W, top: Math.floor(i / cols) * H })))).jpeg({ quality: 88 }).toFile(`${out}/sheet.jpg`);
