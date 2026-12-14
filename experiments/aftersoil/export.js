import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../static/aftersoil/', import.meta.url));
const out = resolve(process.argv[2] || 'dist/silk-aftersoil.html');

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
for (const view of ['first', 'return', 'garden']) {
  const alternate = resolve(dirname(out), parse(out).name + '-' + view + '.html');
  await writeFile(alternate, html.replace('data-view="forest"', 'data-view="' + view + '"'));
  console.log(alternate);
}
