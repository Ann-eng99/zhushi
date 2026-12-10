// 静态服务 + 联机测试后端（SSE 广播 + POST 上报）
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(process.cwd());
const port = Number(process.argv[2] || 5188);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.fbx': 'application/octet-stream',
  '.ico': 'image/x-icon'
};

/* ---------- 联机状态 ---------- */
const players = new Map(); // id -> {id, name, x, z, h, form, seen}
const clients = new Set(); // SSE 响应流
const SHOP = {
  heal: { name: '血囊', price: 20, desc: '立刻回复 50 生命' },
  venom: { name: '毒囊', price: 30, desc: '本局攻击 +2' },
  silk: { name: '丝囊', price: 25, desc: '本局网的耐久 +1' }
};

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function snapshot() {
  return [...players.values()].map(({ id, name, x, z, h, form, inv }) => ({ id, name, x, z, h, form, inv }));
}

// 5Hz 广播位置，让客户端能互相看到移动
setInterval(() => {
  if (clients.size) broadcast('players', snapshot());
}, 200);

setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [id, p] of players) {
    if (now - p.seen > 12000) {
      players.delete(id);
      changed = true;
      broadcast('leave', { id });
    }
  }
  if (changed) broadcast('players', snapshot());
}, 3000);

/* ---------- HTTP ---------- */
async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const path = url.pathname;

  // --- 联机接口 ---
  if (path === '/api/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive'
    });
    res.write('retry: 2000\n\n');
    clients.add(res);
    res.write(`event: players\ndata: ${JSON.stringify(snapshot())}\n\n`);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (path === '/api/join' && req.method === 'POST') {
    const body = await readJson(req);
    const id = String(body.id || Math.random().toString(36).slice(2, 9));
    players.set(id, { id, name: String(body.name || '蜘蛛').slice(0, 12), x: 0, z: 0, h: 0, form: 'hatchling', seen: Date.now(), inv: { silk: 45, items: {} } });
    broadcast('players', snapshot());
    broadcast('chat', { system: true, text: `${players.get(id).name} 进入了后院` });
    return json(res, 200, { id });
  }

  if (path === '/api/state' && req.method === 'POST') {
    const b = await readJson(req);
    const p = players.get(b.id);
    if (p) {
      p.x = Number(b.x) || 0;
      p.z = Number(b.z) || 0;
      p.h = Number(b.h) || 0;
      p.form = b.form || p.form;
      p.name = String(b.name || p.name).slice(0, 12);
      p.seen = Date.now();
    }
    return json(res, 200, { ok: true });
  }

  if (path === '/api/earn' && req.method === 'POST') {
    const b = await readJson(req);
    const p = players.get(b.id);
    if (p && p.inv) {
      p.inv.silk = Math.min(999, p.inv.silk + Math.max(0, Math.min(5, Number(b.silk) || 0)));
      broadcast('inv', { id: p.id, inv: p.inv });
    }
    return json(res, 200, { ok: true, inv: p && p.inv });
  }

  if (path === '/api/chat' && req.method === 'POST') {
    const b = await readJson(req);
    const t = String(b.text || '').slice(0, 120);
    if (t) broadcast('chat', { name: String(b.name || '蜘蛛').slice(0, 12), text: t });
    return json(res, 200, { ok: true });
  }

  if (path === '/api/shop' && req.method === 'GET') {
    return json(res, 200, SHOP);
  }

  if (path === '/api/shop/buy' && req.method === 'POST') {
    const b = await readJson(req);
    const p = players.get(b.id);
    const item = SHOP[b.item];
    if (!p || !p.inv) return json(res, 404, { error: 'no player' });
    if (!item) return json(res, 400, { error: 'no item' });
    if ((p.inv.silk || 0) < item.price) return json(res, 200, { ok: false, reason: '蛛丝不够' });
    p.inv.silk -= item.price;
    p.inv.items = p.inv.items || {};
    p.inv.items[b.item] = (p.inv.items[b.item] || 0) + 1;
    broadcast('inv', { id: p.id, inv: p.inv });
    return json(res, 200, { ok: true, inv: p.inv, item: b.item });
  }

  if (path === '/api/ping') return json(res, 200, { ok: true, players: players.size });

  // --- 静态文件 ---
  try {
    let file = normalize(join(root, path === '/' ? 'index.html' : decodeURIComponent(path)));
    if (!file.startsWith(root)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    const info = await stat(file).catch(() => null);
    if (!info || info.isDirectory()) file = join(root, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  } catch {
    res.writeHead(500).end('error');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`蛛噬 running → http://127.0.0.1:${port}  (联机: ?multi=1)`);
});
