/**
 * RPC rotation proxy for Polygon: round-robins JSON-RPC requests across
 * multiple upstream RPC URLs; on 429/5xx/timeout tries the next until success.
 *
 * Usage: POLYGON_RPC_URLS="url1,url2,..." yarn rpc-proxy
 * Or:    npx ts-node rpc-proxy/index.ts
 */

import * as http from 'http';

const PORT = process.env.PORT ?? '8545';
const TIMEOUT_MS = Number(process.env.RPC_PROXY_TIMEOUT_MS) || 30_000;

function parseUrls(s: string): string[] {
  return s
    .split(',')
    .map((u) => u.trim())
    .filter((u) => u.length > 0);
}

function getUrls(): string[] {
  const env = (process.env.POLYGON_RPC_URLS ?? '').trim();
  if (!env) {
    console.error('POLYGON_RPC_URLS is required (comma-separated list of Polygon RPC URLs)');
    process.exit(1);
  }
  const urls = parseUrls(env);
  if (urls.length === 0) {
    console.error('No valid URLs in POLYGON_RPC_URLS');
    process.exit(1);
  }
  return urls;
}

const urls = getUrls();
let idx = 0;

function nextUrl(): string {
  const i = idx % urls.length;
  idx += 1;
  return urls[i];
}

function forward(
  body: Buffer,
  startUrlIndex: number,
  cb: (err: Error | null, res?: { statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }) => void,
): void {
  const tryOne = (i: number) => {
    if (i >= urls.length) {
      cb(new Error('all upstreams failed'));
      return;
    }
    const u = urls[(startUrlIndex + i) % urls.length];
    const parsed = new URL(u);
    const isHttps = parsed.protocol === 'https:';
    const options: http.RequestOptions = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(body.length),
      },
      timeout: TIMEOUT_MS,
    };
    const mod = isHttps ? require('https') : require('http');
    const req = mod.request(options, (res: http.IncomingMessage) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const bodyRes = Buffer.concat(chunks);
        if (res.statusCode === 429 || (res.statusCode && res.statusCode >= 500)) {
          console.warn(`upstream ${u}: ${res.statusCode}`);
          tryOne(i + 1);
          return;
        }
        cb(null, {
          statusCode: res.statusCode ?? 200,
          headers: res.headers,
          body: bodyRes,
        });
      });
    });
    req.on('error', (err: Error) => {
      console.warn(`upstream ${u}: ${err.message}`);
      tryOne(i + 1);
    });
    req.on('timeout', () => {
      req.destroy();
      console.warn(`upstream ${u}: timeout`);
      tryOne(i + 1);
    });
    req.write(body);
    req.end();
  };
  tryOne(0);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('method not allowed');
    return;
  }
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const startIndex = idx % urls.length;
    idx += 1;
    forward(body, startIndex, (err, result) => {
      if (err) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end('all upstreams failed');
        return;
      }
      if (!result) return;
      res.writeHead(result.statusCode, result.headers as http.OutgoingHttpHeaders);
      res.end(result.body);
    });
  });
});

server.listen(Number(PORT), () => {
  console.log(`RPC proxy: ${urls.length} upstreams, listen :${PORT}`);
});
