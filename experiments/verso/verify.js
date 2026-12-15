// Decode both editions, including the last frame. Matching compressed
// pictures alone would not catch a bad cut at a stream-loop boundary.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { cuts } from './score.js';

const root = process.argv[2] || 'dist/verso';
const inspect = path => JSON.parse(execFileSync('ffprobe', [
  '-v', 'error', '-of', 'json', '-show_streams', path
]));
const decode = (file, ...args) => execFileSync('ffmpeg', [
  '-nostdin', '-loglevel', 'error', '-xerror', '-threads', '2', '-i', file, ...args, '-'
], { maxBuffer: 64 * 1024 * 1024 });

function listen(data) {
  const pcm = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
  const rms = [0, 11, 22].map(t => {
    const u = Math.round((t + 5.30) * 48000) * 2, length = 28800 * 2;
    let sum = 0;
    for (const x of pcm.subarray(u, u + length)) sum += x * x;
    return +(10 * Math.log10(sum / length)).toFixed(3);
  });
  assert.ok(rms[1] - rms[2] > 9);
  console.log('dBFS from 5.3 s to 5.9 s of each passage', rms);
}

listen(readFileSync(join(root, 'inside.f32')));
for (const edition of ['mobile', 'archive']) for (const [name, ranges] of Object.entries(cuts)) {
  const file = join(root, edition, name + '.mp4');
  const size = statSync(file).size;
  assert.ok(size < (edition === 'mobile' ? 11100000 : 20000000));
  const [video, sound] = inspect(file).streams;
  const seconds = ranges.reduce((acc, [a, b]) => acc + b - a, 0) * (name === 'inside' ? 3 : 1);
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.r_frame_rate, '30/1');
  assert.equal(+video.nb_frames, 30 * seconds);
  assert.equal(video.color_space, 'bt709');
  assert.equal(sound.codec_name, 'aac');
  assert.equal(+sound.sample_rate, 48000);
  assert.equal(sound.channels, 2);
  assert.ok(Math.abs(+sound.duration - seconds) < 0.001);
  const decoded = decode(file, '-an', '-f', 'framemd5').toString().trim().split('\n')
    .filter(line => !line.startsWith('#')).map(line => line.split(',').at(-1));
  assert.equal(decoded.length, 30 * seconds);
  if (name === 'inside') {
    assert.deepEqual(decoded.slice(0, 330), decoded.slice(330, 660));
    assert.deepEqual(decoded.slice(0, 330), decoded.slice(660));
  }
  const pcm = decode(file, '-vn', '-f', 'f32le');
  assert.ok(Math.abs(pcm.length / 8 - seconds * 48000) < 1024);
  if (name === 'inside') listen(pcm);
  console.log(name, edition, size, video.width, video.height, seconds);
}
const file = join(root, 'archive/inside.flac');
const [audio] = inspect(file).streams;
assert.equal(audio.bits_per_raw_sample, '24');
assert.equal(audio.channels, 2);
assert.equal(+audio.duration, 33);
listen(decode(file, '-f', 'f32le'));
