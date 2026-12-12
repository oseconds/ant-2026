// Pack the same app as a single offline document, with no external assets.
import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../static/section/', import.meta.url));
const out = resolve(process.argv[2] || 'dist/silk-section.html');
const bundle = await build({
  root, configFile: false, publicDir: false,
  build: { write: false, minify: false, target: 'es2022',
    rollupOptions: { input: resolve(root, 'app.js'), output: { format: 'iife' } } }
});
const source = await readFile(resolve(root, 'index.html'), 'utf8');
const html = source.replace('<script type="module" src="./app.js"></script>',
  () => '<script>\n' + bundle.output[0].code + '</script>');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
const still = resolve(dirname(out), parse(out).name + '-still.html');
await writeFile(still, html.replace('data-view="forest"', 'data-view="still"'));
console.log(out, still);
