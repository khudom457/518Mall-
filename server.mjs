import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const distServerPath = path.resolve('dist/server/index.js');
if (!fs.existsSync(distServerPath)) {
  await import('./scripts/build.mjs');
}

const { default: worker } = await import(pathToFileURL(distServerPath).href);

const db = new DatabaseSync(process.env.DB_PATH || ':memory:');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY);');

const applied = new Set(
  db.prepare('SELECT name FROM _migrations').all().map((row) => row.name),
);
const drizzleDir = path.resolve('drizzle');
if (fs.existsSync(drizzleDir)) {
  for (const file of fs.readdirSync(drizzleDir).filter((f) => f.endsWith('.sql')).sort()) {
    if (applied.has(file)) continue;
    const sqlText = fs
      .readFileSync(path.join(drizzleDir, file), 'utf8')
      .replaceAll('--> statement-breakpoint', ';');
    db.exec(sqlText);
    db.prepare('INSERT INTO _migrations(name) VALUES(?)').run(file);
  }
}

const normalizeArg = (v) => (v === undefined ? null : v);
const normalizeRow = (row) => (row ? { ...row } : null);

class BoundStatement {
  constructor(sqlText, args = []) {
    this.sqlText = sqlText;
    this.args = args;
  }
  async first() {
    const row = db.prepare(this.sqlText).get(...this.args);
    return normalizeRow(row);
  }
  async all() {
    const rows = db.prepare(this.sqlText).all(...this.args);
    return { results: rows.map((r) => ({ ...r })), success: true, meta: {} };
  }
  async run() {
    const info = db.prepare(this.sqlText).run(...this.args);
    return {
      success: true,
      meta: {
        changes: Number(info.changes),
        last_row_id: Number(info.lastInsertRowid),
      },
    };
  }
}

const d1 = {
  prepare(sqlText) {
    return {
      bind: (...args) => new BoundStatement(sqlText, args.map(normalizeArg)),
      first: () => new BoundStatement(sqlText, []).first(),
      all: () => new BoundStatement(sqlText, []).all(),
      run: () => new BoundStatement(sqlText, []).run(),
    };
  },
  async batch(statements) {
    const results = [];
    db.exec('BEGIN');
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      db.exec('COMMIT');
      return results;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
};

const MIME_TYPES = {
  '.bin': 'application/octet-stream',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const clientRoot = path.resolve('dist/client');
const assets = {
  async fetch(request) {
    const url = new URL(request.url);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    const rel = pathname.replace(/^\/+/, '');
    const filePath = path.resolve(clientRoot, rel);
    if (filePath !== clientRoot && !filePath.startsWith(clientRoot + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return new Response('Not found', { status: 404 });
    }
    if (!stat.isFile()) {
      return new Response('Not found', { status: 404 });
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const body = request.method === 'HEAD' ? null : fs.readFileSync(filePath);
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(stat.size),
      },
    });
  },
};

const env = { DB: d1, ASSETS: assets };

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const port = Number(process.env.PORT || 3000);
const host = '0.0.0.0';

const server = http.createServer(async (req, res) => {
  try {
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto =
      (typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : '') ||
      'http';
    const rawHost =
      req.headers['x-forwarded-host'] || req.headers.host || `localhost:${port}`;
    const reqHost =
      (Array.isArray(rawHost) ? rawHost[0] : rawHost).split(',')[0].trim() ||
      `localhost:${port}`;
    const fullUrl = new URL(req.url || '/', `${proto}://${reqHost}`).href;

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, value);
      }
    }
    if (!headers.has('cf-connecting-ip')) {
      const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
      headers.set('cf-connecting-ip', forwarded || req.socket.remoteAddress || 'local');
    }

    const hasBody = !['GET', 'HEAD'].includes(req.method || 'GET');
    const body = hasBody ? await readBody(req) : undefined;
    const webRequest = new Request(fullUrl, {
      method: req.method,
      headers,
      body,
    });

    const webResponse = await worker.fetch(webRequest, env);

    res.statusCode = webResponse.status;
    const setCookies = webResponse.headers.getSetCookie?.() || [];
    for (const [key, value] of webResponse.headers.entries()) {
      if (key.toLowerCase() === 'set-cookie') continue;
      res.setHeader(key, value);
    }
    if (setCookies.length) {
      res.setHeader('Set-Cookie', setCookies);
    }

    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const buf = Buffer.from(await webResponse.arrayBuffer());
    res.end(buf);
  } catch (err) {
    console.error('[server] request error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    }
    res.end('Internal server error');
  }
});

server.listen(port, host, () => {
  console.log(`518 Mall Orders listening on http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
