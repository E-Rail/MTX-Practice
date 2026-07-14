import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT) || 3000;

const contentTypes = new Map([
    ['.css', 'text/css; charset=utf-8'],
    ['.html', 'text/html; charset=utf-8'],
    ['.jpg', 'image/jpeg'],
    ['.jpeg', 'image/jpeg'],
    ['.js', 'text/javascript; charset=utf-8'],
    ['.json', 'application/json; charset=utf-8'],
    ['.mjs', 'text/javascript; charset=utf-8'],
    ['.mp3', 'audio/mpeg'],
    ['.png', 'image/png'],
    ['.svg', 'image/svg+xml'],
    ['.webp', 'image/webp'],
]);

function resolveRequestPath(requestUrl) {
    const pathname = decodeURIComponent(new URL(requestUrl, `http://${host}:${port}`).pathname);
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = normalize(join(root, relative));
    if (resolved !== root && !resolved.startsWith(`${root}${sep}`)) return null;
    return resolved;
}

const server = createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' });
        response.end();
        return;
    }

    const filePath = resolveRequestPath(request.url || '/');
    if (!filePath) {
        response.writeHead(403);
        response.end('Forbidden');
        return;
    }

    try {
        const fileStat = await stat(filePath);
        if (!fileStat.isFile()) throw new Error('Not a file');
        const body = request.method === 'HEAD' ? null : await readFile(filePath);
        response.writeHead(200, {
            'Content-Type': contentTypes.get(extname(filePath).toLowerCase()) || 'application/octet-stream',
            'Content-Length': fileStat.size,
            'Cache-Control': 'no-store, max-age=0',
            'X-Content-Type-Options': 'nosniff',
        });
        response.end(body);
    } catch (error) {
        response.writeHead(404, {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store, max-age=0',
        });
        response.end('Not found');
    }
});

server.listen(port, host, () => {
    console.log(`LINE//SHIFT running at http://${host}:${port}`);
});
