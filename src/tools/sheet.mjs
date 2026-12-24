// 그림 여러 장을 한 장으로: node src/tools/sheet.mjs {나올 파일} {한 줄 장수} {그림 ...}
import sharp from 'sharp';
const [out, cols, ...f] = process.argv.slice(2), n = Number(cols), w = Math.floor(1800 / n), h = Math.round(w * 9 / 16);
await sharp({ create: { width: w * n, height: Math.ceil(f.length / n) * h, channels: 3, background: '#000' } })
  .composite(await Promise.all(f.map(async (x, i) => ({ input: await sharp(x).resize(w, h, { fit: 'contain', background: '#000' }).toBuffer(), left: (i % n) * w, top: Math.floor(i / n) * h })))).jpeg({ quality: 88 }).toFile(out);
