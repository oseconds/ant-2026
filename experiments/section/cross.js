// The same twenty seconds four times. Only one of the two senses switches
// at each cut, including the cut back to the start when the film loops.
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const first = process.argv[2] || 'dist/loam/lineage.mp4';
const second = process.argv[3] || 'dist/section/lineage.mp4';
const file = resolve(process.argv[4] || 'dist/section/cross.mp4');
await mkdir(dirname(file), { recursive: true });
const take = path => ['-ss', '194', '-t', '20', '-i', path];
const streams = [0, 1].flatMap(i => [
  '[' + i + ':v]trim=end_frame=600,setpts=PTS-STARTPTS,split[v' + i + '][again' + i + ']',
  '[' + i + ':a]atrim=end_sample=960000,asetpts=PTS-STARTPTS,volume=2,' +
    'afade=t=in:d=0.025,afade=t=out:st=19.96:d=0.04,asplit[a' + i + '][echo' + i + ']'
]);
const order = '[v0][a0][v1][echo0][again1][a1][again0][echo1]concat=n=4:v=1:a=1[v][a]';
const cmd = spawnSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', ...take(first), ...take(second),
  '-filter_complex', [...streams, order].join(';'), '-map', '[v]', '-map', '[a]', '-c:v', 'libx264',
  '-r', '30', '-fps_mode', 'cfr', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-force_key_frames', '0,20,40,60', '-threads', '3',
  '-c:a', 'aac', '-b:a', '224k', '-movflags', '+faststart', file], { stdio: 'inherit' });
if (cmd.error) throw cmd.error;
if (cmd.status !== 0) throw Error('FFmpeg failed');
console.log(file);
