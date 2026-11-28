// Serves a built `dist/` (or any folder) on a free port, for the scripts that drive a browser.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.glb': 'model/gltf-binary',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.xml': 'application/xml',
    '.txt': 'text/plain',
};

/** Resolves with the listening server; its port is `server.address().port`. */
export function serve(root) {
    const server = createServer((request, response) => {
        const pathname = decodeURIComponent(new URL(request.url, 'http://x').pathname);
        let file = join(root, normalize(pathname));
        if (!file.startsWith(root)) return response.writeHead(403).end();
        if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
        if (!existsSync(file)) return response.writeHead(404).end();
        response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
        createReadStream(file).pipe(response);
    });
    return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}
