import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { WebSocket, WebSocketServer } from 'ws';
import { interaction, verify } from './douyin.js';

const host = '127.0.0.1';
const origin = process.env.CODESPACE_NAME
  ? 'https://' + process.env.CODESPACE_NAME + '-8788.' + process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
  : 'http://127.0.0.1:8788';
const validHost = req => req.headers.host === '127.0.0.1:8788' ||
  (process.env.CODESPACE_NAME && [new URL(origin).host, 'localhost:8788', 'localhost'].includes(req.headers.host));
const room = process.env.TEST_ROOM_ID || '1000000000000000001';
if (!/^1\d{18}$/.test(room)) throw new Error('TEST_ROOM_ID 必须是 1 开头的 19 位数字');
// 控制台仅允许填写域名时，临时启用根路径回调。
const path = process.argv.includes('--domain-only') ? '/' : '/test/' + randomBytes(16).toString('hex');
const secrets = new Map([
  ['live_gift', process.env.TEST_GIFT_SECRET || 'default'],
  ['live_comment', process.env.TEST_COMMENT_SECRET || 'default'],
  ['live_like', process.env.TEST_LIKE_SECRET || 'default'],
]);

// 只有回调端口需要 HTTPS 转发。游戏与 WebSocket 保持私有，只接受同源连接。
const page = readFileSync(new URL('../live-demo.html', import.meta.url));
const local = createServer((req, res) => {
  if (!validHost(req) || req.url !== '/' || req.method !== 'GET') {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page);
});
const ws = new WebSocketServer({
  server: local, path: '/events', maxPayload: 1024,
  verifyClient: ({ origin: source, req }) => source === origin && validHost(req),
});
ws.on('connection', client => {
  console.info('游戏已连接');
  client.on('error', err => console.warn(err.message));
  client.on('close', () => console.info('游戏已断开'));
});
local.listen(8788, host, () => console.info('本机游戏', origin));

const seen = new Map();
const windowMs = 5 * 60 * 1000;
function forward(type, batch, timestamp) {
  const now = Date.now();
  for (const [key, expires] of seen) {
    if (expires > now) break;
    seen.delete(key);
  }
  const clients = [...ws.clients].filter(client => client.readyState === WebSocket.OPEN);
  if (!clients.length) return false;
  let sent = 0;
  for (const item of batch) {
    const event = interaction(type, item, timestamp);
    if (!event) continue;
    const key = type + ':' + item.msg_id;
    if (seen.has(key)) continue;
    if (seen.size >= 50000) seen.delete(seen.keys().next().value);
    seen.set(key, now + 2 * windowMs);
    const data = JSON.stringify(event);
    for (const client of clients) client.send(data);
    sent++;
  }
  console.info(type, '收到', batch.length, '转发', sent);
  return true;
}

createServer({ requestTimeout: 10000 }, async (req, res) => {
  const reply = status => {
    console.info(req.method, status);
    res.writeHead(status).end();
  };
  if (req.method === 'HEAD' && (req.url === '/' || req.url === path)) return reply(200);
  if (req.url !== path || req.method !== 'POST') return reply(404);
  const headers = req.headers;
  const type = headers['x-msg-type'];
  const secret = secrets.get(type);
  const timestamp = Number(headers['x-timestamp']);
  if (!secret || headers['x-roomid'] !== room || !Number.isSafeInteger(timestamp) ||
      Math.abs(Date.now() - timestamp) > windowMs) return reply(403);

  let size = 0;
  const chunks = [];
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1024 * 1024) return reply(413);
      chunks.push(chunk);
    }
  } catch {
    return reply(400);
  }
  const raw = Buffer.concat(chunks);
  if (!verify(headers, raw, secret)) return reply(401);
  let batch;
  try {
    batch = JSON.parse(raw.toString('utf8'));
  } catch {
    return reply(400);
  }
  if (!Array.isArray(batch)) return reply(400);
  reply(forward(type, batch, timestamp) ? 200 : 503);
}).listen(8787, host, () => console.info('自测房间', room, '回调端口 8787，路径', path));
