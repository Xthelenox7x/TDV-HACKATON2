import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const files = {
  '/': ['web/index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['web/styles.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['web/app.mjs', 'text/javascript; charset=utf-8'],
  '/tdv-logo.webp': ['web/tdv-logo.webp', 'image/webp', true],
  '/tdv-fabric.svg': ['web/tdv-fabric.svg', 'image/svg+xml']
};
const assets = {};
let page;
for (const [route, [file, type, binary]] of Object.entries(files)) {
  const body = await readFile(file, binary ? 'base64' : 'utf8');
  if (route === '/') {
    page = { body, type };
  } else if (route === '/app.mjs' || route === '/styles.css') {
    const id = createHash('sha256').update(body).digest('hex').slice(0, 12);
    const versionedRoute = route.replace(/\.(mjs|css)$/, '.' + id + '.$1');
    page.body = page.body.replace('./' + route.slice(1), '.' + versionedRoute);
    assets[versionedRoute] = { body, type };
  } else {
    assets[route] = { body, type, binary };
  }
}
assets['/'] = page;
const seeds = {};
for (const file of (await readdir('seeds')).filter(name => name.endsWith('.sql')).sort()) {
  const sql = await readFile('seeds/' + file, 'utf8');
  seeds[file] = sql.split('--> statement-breakpoint').map(statement => statement.trim()).filter(Boolean);
}
const modules = await Promise.all(['data.mjs','operations.mjs','requests.mjs','catalog.mjs','commercial.mjs','floor.mjs','index.js'].map(name => readFile('worker/' + name, 'utf8')));
await mkdir('dist/server', { recursive: true });
await writeFile('dist/server/index.js', [
  'const assets = ' + JSON.stringify(assets) + ';',
  'const seeds = ' + JSON.stringify(seeds) + ';',
  ...modules
].join('\n'));
