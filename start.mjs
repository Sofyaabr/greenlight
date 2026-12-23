// Runs Greenlight on this computer: refreshes jobs if they're stale, then opens it.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const site = fileURLToPath(new URL('site', import.meta.url)), port = +process.env.PORT || 4321, url = `http://localhost:${port}`;
const age = await stat(join(site, 'data/jobs.json')).then(s => Date.now() - s.mtimeMs, () => Infinity);
if (age > 20 * 36e5 && !process.env.NO_SWEEP) {
  console.log('Checking for new jobs. This takes about half a minute.\n');
  spawnSync(process.execPath, [fileURLToPath(new URL('sweep/sweep.mjs', import.meta.url))], { stdio: 'inherit' });
}
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const open = () => { if (process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [url]); };
createServer(async (q, r) => {
  try {
    const p = normalize(join(site, decodeURIComponent(new URL(q.url, url).pathname)));
    if (p !== site && !p.startsWith(site + sep)) throw 0;
    const f = extname(p) ? p : join(p, 'index.html'), body = await readFile(f);
    r.writeHead(200, { 'content-type': type[extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
  } catch { r.writeHead(404).end('Not found'); }
}).on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log(`Greenlight is already running at ${url}`); open(); } else throw e;
}).listen(port, '127.0.0.1', () => { console.log(`\nGreenlight is running at ${url}\nClose this window to stop it.`); open(); });
