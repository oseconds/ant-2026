// Bundle the experiment for a local file:// tab. No server or network is needed to play it.
import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../static/silk/', import.meta.url));
const out = resolve(process.argv[2] || 'dist/silk-forest.html');
const bundle = await build({
  root, configFile: false, publicDir: false,
  build: {
    write: false, minify: false, target: 'es2022',
    rollupOptions: { input: resolve(root, 'app.js'), output: { format: 'iife' } }
  }
});
const html = await readFile(resolve(root, 'index.html'), 'utf8');
const css = await readFile(resolve(root, 'style.css'), 'utf8');
const script = bundle.output[0].code;
const page = html.replace('<link rel="stylesheet" href="./style.css">', () => '<style>\n' + css + '</style>')
  .replace('<script type="module" src="./app.js"></script>', () => '<script>\n' + script + '</script>');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, page);
console.log(out);
