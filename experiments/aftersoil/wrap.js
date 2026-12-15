// Keep each mobile download self-contained. Decode in bounded chunks so a
// phone need not build a second large string for a media URL.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const labels = {
  hanji: ['한지 · 1초의 간격', '16초에 같은 자리의 훨씬 나중으로 건너갑니다. 개미가 놓고 간 씨앗의 왼쪽에 두 번째 먹이 번집니다.'],
  aftersoil: ['남은 간격 · 네 세대 뒤', '처음 두 개미가 밟은 뿌리는 사라집니다. 52초 무렵, 회녹색 꽃 위에서 같은 간격이 거꾸로 돌아옵니다.'],
  listening: ['한 장면, 세 가지 소리', '같은 16초를 세 번 듣습니다.　00:00 뿌리실　00:16 씨앗 껍질　00:32 한지'],
  fork: ['한 번의 도착', '오른쪽에서만 5.42초에 아래쪽 꽃에 닿는 떨림 한 번을 막았습니다. 13초부터 어느 꽃에서 씨앗이 나오는지 보세요. 소리는 왼쪽 장면입니다.'],
  distance: ['한지 · 듣는 거리', '같은 12초를 세 거리에서 봅니다.　00:00 발밑　00:12 꽃 한 송이　00:24 흙 전체'],
  audio: ['한지 · 소리만', '48 kHz · 24비트 스테레오 · 46초']
};
const [name, source = 'dist/aftersoil', destination = source] = process.argv.slice(2);
if (!Object.hasOwn(labels, name)) throw Error(Object.keys(labels).join(', '));
const [title, caption] = labels[name];
const sound = name === 'audio';
const filename = sound ? 'hanji.flac' : name + '.mp4';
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
  h2 { font-size: 1.2rem; line-height: 1.25; }
  video, audio { display: block; width: 100%; max-height: 72svh; }
  video { background: #e9e3d5; }
  ${name === 'aftersoil' ? 'video { max-width: 40.5svh; aspect-ratio: 9 / 16; }' : ''}
</style>
<h2>실의 숲 · ${title}</h2>
<${tag} controls playsinline preload="metadata"></${tag}>
<p>${caption}</p>
<p><a download="silk-${filename}">${sound ? 'FLAC' : 'MP4'} 저장 (${(bytes.length / 1e6).toFixed(1)} MB)</a></p>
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
const file = resolve(destination, 'silk-' + (name === 'aftersoil' ? 'portrait' : name) + '.html');
await mkdir(destination, { recursive: true });
await writeFile(file, html);
console.log(file, size, 'bytes');
