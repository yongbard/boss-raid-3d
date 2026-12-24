// 3D 에셋 만들기: Poly Haven(CC0) 바닥·소품을 data/ph 에 받고, data/glb(우리 캐릭터·보스, models.sh)와 함께 줄여 src/public/3d 에 넣는다
// node src/tools/assets.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const H = { 'User-Agent': 'asset-fetch/1.0' }, RAW = 'data/ph', OUT = 'src/public/3d';
const FLOORS = ['mossy_cobblestone', 'forrest_ground_01', 'red_sandstone_pavement', 'sand_03', 'rock_pitted_mossy', 'coral_ground_02'];
/** 소품: [남길 삼각형 비율, 텍스처 크기] */
const PROPS = { tree_stump_01: [.5, 1024], rock_moss_set_01: [.25, 1024], fern_02: [1, 512], namaqualand_boulder_04: [.15, 1024], boulder_01: [.12, 1024], dead_quiver_trunk: [.6, 512], gothic_statue: [.5, 512] };
/** 우리 모델: 같은 뜻 */
const OURS = { mushroom: [.8, 2048], queen: [.8, 2048], deep: [.8, 2048], archer: [.45, 1024], guard: [.45, 1024], astro: [.45, 1024], beetle: [.03, 256] };

async function save(url, file) {
  if (fs.existsSync(file)) return;
  const r = await fetch(url, { headers: H });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}
const files = async id => (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: H })).json();
await Promise.all([
  ...FLOORS.map(async id => { const f = await files(id); await Promise.all(['Diffuse', 'nor_gl', 'arm'].map(m => save(f[m]['1k'].jpg.url, `${RAW}/${id}/${m}.jpg`))); }),
  ...Object.keys(PROPS).map(async id => {
    const g = (await files(id)).gltf['1k'].gltf;
    await Promise.all([save(g.url, `${RAW}/${id}/${id}.gltf`), ...Object.entries(g.include).map(([p, v]) => save(v.url, `${RAW}/${id}/${p}`))]);
  }),
]);

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
fs.mkdirSync(OUT, { recursive: true });
async function shrink(from, id, [ratio, tex]) {
  const doc = await io.read(from);
  await doc.transform(prune(), dedup(), weld(), ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: ratio < .1 ? .05 : .01 })] : []), resample(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 84 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/${id}.glb`, doc);
}
await Promise.all([
  ...FLOORS.flatMap(id => ['Diffuse', 'nor_gl', 'arm'].map(m => sharp(`${RAW}/${id}/${m}.jpg`).webp({ quality: m === 'nor_gl' ? 86 : 78 }).toFile(`${OUT}/${id}_${m}.webp`))),
  ...Object.entries(PROPS).map(([id, o]) => shrink(`${RAW}/${id}/${id}.gltf`, id, o)),
  ...Object.entries(OURS).map(([id, o]) => shrink(`data/glb/${id}.glb`, id, o)),
]);
const all = fs.readdirSync(OUT).map(f => [f, fs.statSync(`${OUT}/${f}`).size]);
for (const [f, s] of all) if (f.endsWith('.glb')) console.log(f, Math.round(s / 1024) + 'KB');
console.log('합계', (all.reduce((a, [, s]) => a + s, 0) / 1048576).toFixed(1) + 'MB');
