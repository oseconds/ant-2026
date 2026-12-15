// Keep each mobile download self-contained. Decode in bounded chunks so a
// phone need not build a second large string for a media URL.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const labels = {
  verso: ['뒷면', '00:04 두 발　00:21 빈자리　00:32 끝이 흰 씨앗을 물고 가는 개미　01:03 새 꽃에서 소리가 가늘어지는 순간'],
  fork: ['한 번 늦춰 읽은 뒤', '위는 원래의 세계입니다. 아래에서는 4.3초에 분홍 꽃 오른쪽의 한 마리만 0.2초 더 오래된 압력을 한 번 느낍니다. 15초에 두 화면 모두 21초 뒤로 건너갑니다. 소리는 위에서 아래로 옮겨 갑니다.'],
  hollow: ['꽃에서 멀어진 뒤', '한 자리에 머물며 꽃 한 송이의 안쪽만 듣습니다. 25초와 35초에 오른쪽에서 온 개미가 뿌리를 밟습니다. 개미가 나간 뒤에도 그 자리를 조금 더 지켜보세요.'],
  inside: ['같은 열한 초', '한 씨앗의 소리를 세 번 듣습니다. 00:00 앞면만　00:11 뒷면에 1.05초 전 압력　00:22 뒷면에 원래의 0.85초 전 압력. 5초, 16초, 27초에 꽃 오른쪽 아래를 밟는 개미에 귀를 기울여 보세요.'],
  audio: ['같은 열한 초 · 소리만', '00:00 앞면만　00:11 뒷면에 1.05초 전 압력　00:22 뒷면에 원래의 0.85초 전 압력. 세 구간에 같은 녹음 설정을 썼습니다. 48 kHz · 24비트 스테레오']
};
const [name, source = 'dist/verso', destination = source] = process.argv.slice(2);
if (!Object.hasOwn(labels, name)) throw Error(Object.keys(labels).join(', '));
const [title, caption] = labels[name];
const sound = name === 'audio';
const filename = sound ? 'inside.flac' : name + '.mp4';
const type = sound ? 'audio/flac' : 'video/mp4';
const tag = sound ? 'audio' : 'video';
const bytes = await readFile(join(source, sound ? 'archive' : 'mobile', filename));
const chunks = [];
for (let i = 0; i < bytes.length; i += 196608) {
  const part = bytes.subarray(i, i + 196608).toString('base64');
  chunks.push('<script>chunks.push(Uint8Array.from(atob("' + part + '"), c => c.charCodeAt(0)))</script>');
}
const html = `<!doctype html>
<html lang="ko">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>실의 숲 · ${title}</title><link rel="icon" href="data:,">
<style>
  :root { color-scheme: light; color: #222; background: white; line-height: 1.5; }
  body { max-width: 54rem; margin: 1.4rem auto; padding: 0 1rem; }
  p { word-break: keep-all; }
  h2 { font-size: 1.2rem; line-height: 1.25; }
  video, audio { display: block; width: 100%; max-height: 69svh; }
  video { background: #e9e3d5; }
  ${name === 'verso' || name === 'inside' ? 'video { max-width: 38.8125svh; aspect-ratio: 9 / 16; }' : ''}
</style>
<h2>실의 숲 · ${title}</h2>
<${tag} controls playsinline preload="metadata"></${tag}>
<p>${caption}</p>
<p><a download="silk-${name === 'verso' ? '' : 'verso-'}${filename}">${sound ? 'FLAC' : 'MP4'} 저장 (${(bytes.length / 1e6).toFixed(1)} MB)</a></p>
<script>const chunks=[];</script>
${chunks.join('\n')}
<script>
const url = URL.createObjectURL(new Blob(chunks, { type: '${type}' }));
chunks.length = 0;
document.querySelector('a').href = url;
document.querySelector('${tag}').src = url;
</script></html>`;
const size = Buffer.byteLength(html);
if (size >= 15000000) throw Error('Mobile HTML would exceed 15 MB');
const file = resolve(destination, 'silk-verso-' + (name === 'verso' ? 'portrait' : name) + '.html');
await mkdir(destination, { recursive: true });
await writeFile(file, html);
console.log(file, size, 'bytes');
