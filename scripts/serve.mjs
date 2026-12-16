import {createServer} from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.txt': 'text/plain', '.jpg': 'image/jpeg', '.ttf': 'font/ttf'
};

export async function serve(directory) {
  const root = await realpath(directory);
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = resolve(root, '.' + pathname.replace(/\/$/, '/index.html'));
      if (file.startsWith(root + sep)) {
        const target = await realpath(file);
        if (target.startsWith(root + sep) && Object.hasOwn(types, extname(target))) {
          const data = await readFile(target);
          res.writeHead(200, {'Content-Type': types[extname(target)]});
          return res.end(data);
        }
      }
    } catch {
      // Keep malformed URLs and filesystem errors indistinguishable from missing files.
    }
    res.writeHead(404);
    res.end('Not found');
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  (await serve('dist')).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173'));
}
