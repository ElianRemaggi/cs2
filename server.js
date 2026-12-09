import { createServer } from 'node:http';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parserImages } from './parser-images.js';

const workspace = fileURLToPath(new URL('../', import.meta.url));
const assets = '\\.(png|webp|jpe?g|gif|avif|svg)$';
const local = [
  ['api', 'CSGO-API/public/api/en', /^[a-z_]+\.json$/],
  ['tracker', 'counter-strike-image-tracker/static', /^images\.json$/],
  ['imagenes', 'counter-strike-image-tracker/static', new RegExp(assets, 'i')],
  ['schema', 'cs2-items-schema/schemas', /^[a-z_]+\.json$/],
  ['parser', 'items-parser/output', /\.json$/i]
];
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.json':'application/json',
  '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.avif':'image/avif', '.svg':'image/svg+xml'};

async function list(folder, pattern, prefix = '') {
  const entries = await readdir(folder, {withFileTypes: true}).catch(() => []);
  const files = [];
  for (const entry of entries) {
    const key = prefix + entry.name;
    if (entry.isDirectory()) files.push(...await list(resolve(folder, entry.name), pattern, key + '/'));
    else if (entry.isFile() && pattern.test(key)) files.push(key);
  }
  return files;
}

function sendJson(res, data) {
  res.writeHead(200, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (path === '/local.json') {
      const sources = await Promise.all(local.map(async ([id, dir, pattern]) =>
        [id, await list(resolve(workspace, dir), pattern)]));
      return sendJson(res, Object.fromEntries(sources));
    }
    const game = /^\/parser-input\/(cs2|csgo)\.json$/.exec(path)?.[1];
    if (game) {
      const folder = resolve(workspace, 'items-parser/parser');
      const [items, language] = await Promise.all(['items','lang'].map(dir => readFile(resolve(folder, dir, game + '.txt'), 'utf8')));
      return sendJson(res, parserImages(items, language));
    }
    const [, source, ...parts] = path.split('/');
    const mapping = local.find(([id]) => id === source);
    const file = parts.join('/');
    const publicFile = path === '/' ? 'index.html' : source;
    const root = mapping ? resolve(workspace, mapping[1]) : fileURLToPath(new URL('./public', import.meta.url));
    if (mapping ? !mapping[2].test(file) : !['index.html','style.css','app.js','catalog.js'].includes(publicFile) || parts.length) {
      return res.writeHead(404).end();
    }
    const target = await realpath(resolve(root, mapping ? file : publicFile));
    if (!target.startsWith(await realpath(root) + sep)) return res.writeHead(404).end();
    const info = await stat(target);
    if (!info.isFile()) return res.writeHead(404).end();
    const extension = extname(target).toLowerCase();
    const headers = {'Content-Type':types[extension], 'Content-Length':info.size, 'X-Content-Type-Options':'nosniff'};
    if (extension === '.svg') headers['Content-Security-Policy'] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
    res.writeHead(200, headers);
    createReadStream(target).on('error', () => res.destroy()).pipe(res);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 400).end();
  }
});
const host = process.env.HOST || '127.0.0.1';
server.listen(Number(process.env.PORT || 4173), host, () => console.log('http://' + host + ':' + server.address().port));
