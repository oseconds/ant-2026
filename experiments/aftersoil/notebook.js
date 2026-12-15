// A single offline reading copy for phones. Pandoc and FFmpeg are needed
// to make it, but the finished document needs no scripts or network.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const output = resolve(process.argv[2] ?? 'dist/silk-notes.html');
const temp = mkdtempSync(join(tmpdir(), 'aftersoil-'));
const repo = 'https://github.com/oseconds/ant-2026/';
const branch = 'experiment/silk-aftersoil/';
const data = (file, type) => 'data:' + type + ';base64,' + readFileSync(resolve(cwd, file)).toString('base64');

function article(file) {
  const body = execFileSync('pandoc', ['-f', 'gfm', '-t', 'html5', '--no-highlight', '--wrap=none', file],
    { cwd, encoding: 'utf8' });
  return body.replace(/<img src="(.+?)"/g, (_, path) =>
    '<img src="' + data(path, path.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg') + '"')
    .replace(/href="(.+?)"/g, (_, path) => {
      if (path === './RUN.md') return 'href="#run"';
      if (path === './films/first.html') return 'download="silk-first.html" href="' +
        data(path, 'application/octet-stream') + '"';
      if (path.startsWith('../../static/')) return 'href="' + repo + 'tree/' + branch + path.slice(6) + '"';
      assert.ok(path.startsWith('./'));
      return 'href="' + repo + 'blob/' + branch + 'experiments/aftersoil/' + path.slice(2) + '"';
    });
}

function clip(i, label) {
  const path = join(temp, i + '.flac');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-nostdin', '-ss', String(13 * i),
    '-i', 'films/interval.flac', '-t', '13', '-c:a', 'flac', '-compression_level', '10', path], { cwd });
  return '<audio controls preload="metadata" aria-label="' + label + '" src="' + data(path, 'audio/flac') + '"></audio>';
}

try {
  let count = 0;
  const notes = article('README.md')
    .replace('개미가 떠난 자리에 왜 한 번 더 먹이 번질까.', '개미가 떠난 자리에 왜 한 번 더 먹이 번질까. <a href="#두-발과-한-발">네 소리 듣기</a>')
    .replace('GitHub에서 <code>first.html</code>을', '위의 첫 꽃 파일을')
    .replace('네 소리를 차례로 듣기', '네 소리의 원본 내려받기')
    .replace(/<li><strong>00:(\d+) · (.+?)<\/strong>(.*?)<\/li>/g, (_, time, label, desc) => {
      assert.equal(+time, 13 * count);
      return '<li><strong>' + label + '</strong>' + desc + clip(count++, label) + '</li>';
    });
  assert.equal(count, 4);
  const page = `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>실의 숲 · 남은 간격 · 관찰 기록</title>
<link rel="icon" href="data:,">
<style>
  :root { color-scheme: light; color: #222; background: white; line-height: 1.65; }
  body { max-width: 46rem; margin: 1.5rem auto; padding: 0 1rem 3rem; word-break: keep-all; overflow-wrap: anywhere; }
  header { font-size: 1.15rem; }
  hr { border: 0; border-top: 1px solid #bbb; margin: 1.25rem 0; }
  h1, h2, h3 { line-height: 1.35; }
  h1 { font-size: 1.5rem; } h2 { margin-top: 2.25rem; font-size: 1.25rem; } h3 { font-size: 1.05rem; }
  img, audio { display: block; width: 100%; }
  img { height: auto; } audio { max-width: 28rem; margin: .5rem 0 1rem; }
  ol, ul { padding-left: 1.45rem; }
  a { text-underline-offset: .18em; }
  li { margin: .6rem 0; }
  table, pre { display: block; max-width: 100%; overflow: auto; font-size: .91rem; }
  table { border-collapse: collapse; line-height: 1.5; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; vertical-align: top; padding: .5rem .55rem; border-bottom: 1px solid #ddd; }
  th { min-width: 4.5em; }
  pre { padding: .7rem 0; }
  @media (max-width: 540px) {
    body { margin-top: .85rem; } hr { margin: .85rem 0; }
    td, th { padding: .4rem; } th { min-width: 4em; }
    td:first-child { min-width: 5.2em; }
    table:has(th:nth-child(6)) { font-size: .85rem; }
    table:has(th:nth-child(6)) :is(th,td) { min-width: 0; padding-inline: .28rem; white-space: nowrap; }
    td[style] { white-space: nowrap; }
  }
  @media (max-width: 360px) {
    table:has(th:nth-child(6)) :is(th,td) { padding-inline: .15rem; font-size: .8rem; }
  }
</style>
<body>
<header>Lab</header>
<hr>
<main>
<article>
${notes}
</article>
<hr>
<article id="run">
${article('RUN.md')}
</article>
</main>
</body>
</html>\n`;
  const bytes = Buffer.byteLength(page);
  assert.ok(bytes < 15000000);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, page);
  console.log(output, bytes, 'bytes');
} finally {
  rmSync(temp, { recursive: true });
}
