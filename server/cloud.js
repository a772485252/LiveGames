import { createServer } from 'node:http';
import { interaction, verify } from './douyin.js';

const port = Number(process.env.PORT) || 8000;
const room = process.env.TEST_ROOM_ID || '1000000000000000001';
if (!/^1\d{18}$/.test(room)) throw new Error('TEST_ROOM_ID 必须是 1 开头的 19 位数字');

const secrets = new Map([
  ['live_gift', process.env.TEST_GIFT_SECRET || 'default'],
  ['live_comment', process.env.TEST_COMMENT_SECRET || 'default'],
  ['live_like', process.env.TEST_LIKE_SECRET || 'default'],
]);
const eventsToken = process.env.EVENTS_TOKEN || '';

const windowMs = 5 * 60 * 1000;
const pollTimeoutMs = 15000;
const maxQueue = 500;
const seen = new Map();
const queue = [];
const waiters = new Set();
let seq = 0;

function sendJson(res, status, data, cors = false) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (cors) {
    headers['Access-Control-Allow-Origin'] = '*';
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'x-events-token';
  }
  res.writeHead(status, headers).end(JSON.stringify(data));
}

function enqueue(type, batch, timestamp) {
  const now = Date.now();
  for (const [key, expires] of seen) {
    if (expires > now) break;
    seen.delete(key);
  }
  let added = 0;
  for (const item of batch) {
    const event = interaction(type, item, timestamp);
    if (!event) continue;
    const key = type + ':' + item.msg_id;
    if (seen.has(key)) continue;
    if (seen.size >= 50000) seen.delete(seen.keys().next().value);
    seen.set(key, now + 2 * windowMs);
    queue.push({ seq: ++seq, event });
    if (queue.length > maxQueue) queue.shift();
    added++;
  }
  if (added > 0) {
    for (const wake of [...waiters]) wake();
  }
  console.info(type, '收到', batch.length, '入队', added, '当前序号', seq);
}

function handleEvents(req, res, url) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'x-events-token',
    }).end();
    return;
  }
  if (req.method !== 'GET') return res.writeHead(405).end();
  if (eventsToken) {
    const provided = url.searchParams.get('token') || req.headers['x-events-token'] || '';
    if (provided !== eventsToken) return sendJson(res, 401, { error: 'unauthorized' }, true);
  }

  const rawSince = url.searchParams.get('since');
  const since = rawSince === null ? seq : Number(rawSince);
  if (!Number.isSafeInteger(since) || since < 0) {
    return sendJson(res, 400, { error: 'invalid since' }, true);
  }

  const collect = () => queue.filter(item => item.seq > since).map(item => item.event);
  const immediate = collect();
  if (immediate.length > 0) return sendJson(res, 200, { seq, events: immediate }, true);

  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    waiters.delete(finish);
    sendJson(res, 200, { seq, events: collect() }, true);
  };
  const timer = setTimeout(finish, pollTimeoutMs);
  waiters.add(finish);
  req.on('close', () => {
    settled = true;
    clearTimeout(timer);
    waiters.delete(finish);
  });
}

async function handleCallback(req, res) {
  const reply = status => {
    console.info('callback', req.method, status);
    res.writeHead(status).end();
  };
  if (req.method === 'HEAD') return reply(200);
  if (req.method !== 'POST') return reply(405);

  const headers = req.headers;
  const type = headers['x-msg-type'];
  const secret = secrets.get(type);
  const timestamp = Number(headers['x-timestamp']);
  if (!secret || headers['x-roomid'] !== room || !Number.isSafeInteger(timestamp) ||
      Math.abs(Date.now() - timestamp) > windowMs) {
    return reply(403);
  }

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

  enqueue(type, batch, timestamp);
  // 云端始终返回 200，避免前端暂未连接时触发抖音推送熔断。
  return reply(200);
}

createServer({ requestTimeout: 30000 }, (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;

  if (pathname === '/' || pathname === '/health' || pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'live-server', room, seq }, true);
  }
  if (pathname === '/api/events') {
    return handleEvents(req, res, url);
  }
  if (pathname === '/live_data_callback' || pathname === '/api/live_data_callback') {
    return void handleCallback(req, res);
  }
  res.writeHead(404).end();
}).listen(port, '0.0.0.0', () => {
  console.info('抖音云服务已启动，端口', port, '房间', room);
});
