// A self-contained video for phones which can retrieve HTML attachments.
// Decode in small pieces to bound transient memory on mobile browsers.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const labels = {
  crossing: ['두 송이 사이', '약 9초가 지나면 개미 한 마리가 첫 꽃을 가로지릅니다. 그다음은 조금 떨어진 곳에서 피고 있는 다른 꽃입니다.'],
  seed: ['가만히 있던 씨앗', '같은 8초를 세 번 봅니다. 처음엔 전부, 다음 두 번은 왼쪽 아래 씨앗만 들립니다. 두 번째에는 개미가 물고 가는 씨앗과의 연결이 잠시 끊깁니다. 세 번째에는 이어집니다.'],
  pair: ['두 개미 사이', '위아래는 같은 시각입니다. 위에서만 4초부터 6.5초까지 두 개미가 물고 가는 씨앗 사이의 연결을 끊었습니다. 소리는 아래에서 들립니다.'],
  colony: ['모이는 자리', '한 자리에서 2분 동안 봅니다.'],
  studies: ['같은 장면, 세 번', '00:00 꽃이 지나간 자리　00:20 뿌리실　00:40 공명']
};
const [name, source = 'dist/understory', destination = source] = process.argv.slice(2);
if (!Object.hasOwn(labels, name)) throw Error(Object.keys(labels).join(', '));
const [title, caption] = labels[name];
const bytes = await readFile(join(source, name + '.mp4'));
const chunks = [];
for (let i = 0; i < bytes.length; i += 196608) {
  const b64 = bytes.subarray(i, i + 196608).toString('base64');
  chunks.push('<script>chunks.push(Uint8Array.from(atob("' + b64 + '"),c=>c.charCodeAt(0)))</script>');
}
const html = `<!doctype html>
<html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>박편 · ${title}</title><link rel="icon" href="data:,">
<body style="max-width:54rem;margin:2rem auto;padding:0 1rem;line-height:1.5">
<h2>박편 · ${title}</h2>
<video controls playsinline style="display:block;width:100%;max-height:73vh"></video>
<p>${caption}</p>
<p><a download="silk-${name}.mp4">MP4 저장 (${(bytes.length / 1e6).toFixed(1)} MB)</a></p>
<script>const chunks=[];</script>
${chunks.join('\n')}
<script>
const url=URL.createObjectURL(new Blob(chunks,{type:'video/mp4'}));
chunks.length=0;
document.querySelector('a').href=url;
document.querySelector('video').src=url;
</script></body></html>`;
const size = Buffer.byteLength(html);
if (size >= 40000000) throw Error('Over the 40 MB HTML limit');
const file = resolve(destination, 'silk-' + name + '.html');
await mkdir(destination, { recursive: true });
await writeFile(file, html);
console.log(file, size, 'bytes');
