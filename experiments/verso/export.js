import { build } from 'vite';
import { checkpoint } from './checkpoint.js';
import { views } from '../../static/verso/views.js';
import { LIFE } from '../../static/aftersoil/paper.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../static/verso/', import.meta.url));
const out = resolve(process.argv[2] || 'dist/silk-verso.html');

async function bundle(entry) {
  const result = await build({
    root, configFile: false, publicDir: false,
    build: { write: false, minify: false, target: 'es2022',
      rollupOptions: { input: resolve(root, entry), output: { format: 'iife' } } }
  });
  return result.output[0].code.replaceAll(/<\/script/ig, '<\\/script');
}

const worker = await bundle('worker.js'), app = await bundle('app.js');
const source = await readFile(resolve(root, 'index.html'), 'utf8');
const html = source.replace('<!-- microphone -->', () =>
  '<script type="text/plain" id="microphone">\n' + worker + '</script>')
  .replace('<script type="module" src="./app.js"></script>', () => '<script>\n' + app + '</script>');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
console.log(out);
for (const [name, { seed, start }] of Object.entries(views)) {
  if (!start) continue;
  const alternate = resolve(dirname(out), parse(out).name + '-' + name + '.html');
  const data = checkpoint(seed, start - LIFE);
  const close = html.replace('data-view="forest"', 'data-view="' + name + '"')
    .replace('<script type="text/plain"', () =>
      '<script type="application/json" id="checkpoint">' + data + '</script>\n<script type="text/plain"');
  await writeFile(alternate, close);
  console.log(alternate);
}
