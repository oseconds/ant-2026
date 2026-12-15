// The graph compares pressures fixed to the two actual seeds. Both panels
// cover six seconds on the same scales. These are not audio waveforms.
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Verso } from '../../static/verso/world.js';

const out = resolve(process.argv[2] || 'dist/verso');
const scenes = [
  { seed: 81, key: 71, t: 509, tick: 30738, name: '분홍 꽃', interval: '0.85' },
  { seed: 5009, key: 81, t: 665, tick: 40190, name: '노란 꽃', interval: '3.57' }
];
const colours = { front: '#372d27', back: '#b0502e', felt: '#006562' };
const width = 910, scale = 150;
const fmt = n => n.toFixed(3);
const csv = ['world,seed,time,front,back,depth,strain,felt'];
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 630" role="img" aria-labelledby="title">
<title id="title">두 꽃의 앞뒷면 압력과 개미가 느끼는 떨림. 각 그림은 세계 시간 6초입니다.</title>
<rect width="1000" height="630" fill="#fff"/>
<g fill="#302c29" font-family="sans-serif" font-size="17">
`;
function text(x, y, label, extra = '') {
  svg += `<text x="${x}" y="${y}" ${extra}>${label}</text>\n`;
}
for (const [j, key] of ['front', 'back', 'felt'].entries()) {
  const x = 53 + j * 234;
  svg += `<path d="M${x} 27 h44" stroke="${colours[key]}" stroke-width="3" ${j === 1 ? 'stroke-dasharray="7 4"' : ''}/>\n`;
  text(x + 53, 33, ['앞면', '뒷면', '개미가 느끼는 떨림'][j]);
}
for (const [j, scene] of scenes.entries()) {
  const { seed, key, t, tick } = scene;
  const v = new Verso(seed), data = [];
  while (v.world.time < t + 6) {
    const f = v.step();
    if (f.time < t) continue;
    const film = f.bodies.get(key).film;
    data.push(film);
    csv.push([seed, key, f.time, film.front, film.back, film.depth, film.strain, film.felt].map(n => +n.toFixed(8)).join(','));
  }
  const i = (tick - 60 * t) / 2, p = data[i];
  const x = i => +(53 + width * i / 180).toFixed(2);
  const base = 262 + j * 288, y = n => +(base - scale * n).toFixed(2);
  const event = (tick / 60).toFixed(2);
  text(53, base - 180, scene.name + ' · ' + scene.interval + '초 간격', 'font-size="21" font-weight="bold"');
  text(961, base - 180, `${event}초　앞 ${fmt(p.front)}　뒤 ${fmt(p.back)}　떨림 ${fmt(p.felt)}`, 'text-anchor="end"');
  for (const n of [0, 0.5, 1]) {
    svg += `<path d="M53 ${y(n)} h${width}" stroke="#dedbd7"/>\n`;
    text(41, y(n) + 6, String(n), 'fill="#716961" text-anchor="end"');
  }
  for (let s = t; s <= t + 6; s++) text(x(30 * (s - t)), base + 26, s + '초', 'fill="#716961" text-anchor="middle"');
  svg += `<path d="M${x(i)} ${base} v-159" stroke="#92877e" stroke-width="1.4"/>\n`;
  for (const k of ['felt', 'front', 'back']) {
    const d = data.map((p, z) => x(z) + ',' + y(p[k])).join(' ');
    if (k === 'felt') svg += `<polygon fill="#e1efea" points="53,${base} ${d} 963,${base}"/>\n`;
    svg += `<polyline stroke="${colours[k]}" stroke-width="${k === 'felt' ? 3 : 2.1}" fill="none" points="${d}" ${k === 'back' ? 'stroke-dasharray="7 4"' : ''}/>\n`;
    svg += `<circle cx="${x(i)}" cy="${y(p[k])}" r="4.6" fill="${colours[k]}"/>\n`;
  }
}
text(53, 610, '세로선은 각 꽃에서 압력을 비교한 시각입니다. 두 그림의 가로축과 세로축은 같은 눈금입니다.', 'fill="#716961"');
await writeFile(resolve(out, 'moments.svg'), svg + '</g></svg>\n');
await writeFile(resolve(out, 'moments.csv'), csv.join('\n') + '\n');
