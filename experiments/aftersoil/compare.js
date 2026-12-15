// Compare the same responses in two independent sets of replays.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { CELL } from '../../static/loam/soil.js';

async function read(name) {
  // The generated tables contain only numbers, hex, spaces and slashes.
  const file = new URL(name + '.csv', import.meta.url);
  const [header, ...rows] = (await readFile(file, 'utf8')).trimEnd().split('\n');
  const labels = header.split(',');
  return rows.map(row => {
    const columns = row.split(',');
    assert.equal(columns.length, labels.length);
    return Object.fromEntries(labels.map((field, i) => [field, columns[i]]));
  });
}
const count = (rows, field) => rows.filter(r => +r[field] > 0).length;
function median(rows) {
  const times = rows.filter(r => r.firstCell).map(r => +r.firstCell).sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  return times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2;
}

const [study, omit, small] = await Promise.all(['study', 'omit', 'small'].map(read));
const worlds = study.filter(r => +r.returnGain === 1);
const id = r => [r.seed, r.reading, r.time, r.age, r.ant, r.receivers, r.firstPressure].join(',');
assert.deepEqual(omit.map(id), small.map(id));
const total = omit.length;
assert.equal(new Set(omit.map(id)).size, total);
assert.equal(total, worlds.reduce((sum, r) => sum + Number(r.goneConnected), 0));
console.log('condition seed n moved paired changed other medianSeconds by3s');
for (const [name, runs] of [['omit', omit], ['small', small]]) {
  for (const row of runs) {
    assert.equal(row.receivers, row.adjusted);
    assert.equal(+row.moved > 0, +row.largestShift >= CELL);
    assert.equal(Boolean(row.firstCell), +row.moved > 0);
    assert.ok(+row.firstCell <= 15 && +row.changed <= +row.paired);
    const picks = row.picks.split(' ').filter(Boolean).map(p => p.split('/'));
    assert.equal(+row.changed, picks.length);
    assert.equal(+row.other, picks.filter(([ant]) => ant !== row.ant).length);
    assert.ok(picks.every(([, a, b]) => a && b && a !== b));
  }
  for (const w of [...worlds, { seed: 'all', goneConnected: total }]) {
    const sample = w.seed === 'all' ? runs : runs.filter(r => r.seed === w.seed);
    assert.equal(+w.goneConnected, sample.length);
    console.log(name, w.seed, sample.length, ...['moved', 'paired', 'changed', 'other'].map(k => count(sample, k)),
      median(sample).toFixed(2), sample.filter(r => r.firstCell && +r.firstCell <= 3).length);
  }
}
const hero = r => r.seed === '2026' && r.reading === '297/2';
assert.ok(omit.find(hero).picks.includes('13/75/72'));
assert.equal(small.find(hero).picks, '');
const common = omit.flatMap((r, i) => +r.paired && +small[i].paired ? [i] : []);
console.log('comparable under both', common.length, 'changed cases', ...[omit, small].map(rows =>
  count(common.map(i => rows[i]), 'changed')));
console.log('changed under both', omit.filter((r, i) => +r.changed && +small[i].changed).length);
console.log('hero', omit.find(hero), small.find(hero));

const left = 59, floor = 305, width = 450, height = 225;
const y = n => (floor - n / total * height).toFixed(2);
function line(rows, colour, name) {
  const times = rows.filter(r => r.firstCell).map(r => +r.firstCell).sort((a, b) => a - b);
  let d = 'M' + left + ' ' + floor;
  for (const [i, t] of times.entries()) d += 'H' + (left + t / 15 * width).toFixed(2) + 'V' + y(i + 1);
  return '<path d="' + d + 'H' + (left + width) + '" fill="none" stroke="' + colour + '" stroke-width="2.8"/>' +
    '<text x="519" y="' + (+y(times.length) + 6) + '" fill="' + colour + '">' + name + ' ' + times.length + '</text>';
}
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 390" role="img">',
  '<title>귀환 세기와 경로가 달라지는 시간</title>',
  '<rect width="680" height="390" fill="#faf8f2"/>',
  '<g font-family="sans-serif" font-size="20" fill="#3a3833">',
  '<text x="22" y="38" font-size="22">한 마리 이상이 원래 경로에서 흙 한 칸만큼 벗어난 실험 수</text>'
];
for (const n of [0, 45, 90, 135, total]) {
  svg.push('<path stroke="#d6d1c6" d="M' + left + ' ' + y(n) + 'h' + width + '"/>',
    '<text text-anchor="end" x="48" y="' + (+y(n) + 6) + '">' + n + '</text>');
}
for (let t = 0; t <= 15; t += 3) {
  svg.push('<text x="' + (left + t / 15 * width) + '" text-anchor="middle" y="338">' + t + '</text>');
}
svg.push(line(omit, '#88341d', '차단'), line(small, '#3c625e', '0.1% 감소'),
  '<text x="284" text-anchor="middle" y="373">귀환 직후부터 흐른 시간 (초)</text></g></svg>');
await writeFile(new URL('response.svg', import.meta.url), svg.join('\n') + '\n');
