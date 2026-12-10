// 联机测试客户端：SSE 收广播，POST 上报
const listeners = { players: [], chat: [], trade: [], tradeResult: [], leave: [], inv: [] };

let es = null;
let myId = null;
let myName = '蜘蛛';
let throttle = 0;

function emit(kind, data) {
  for (const fn of listeners[kind] || []) fn(data);
}

async function post(path, body) {
  try {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return r.ok ? r.json() : null;
  } catch {
    return null;
  }
}

export function on(kind, fn) {
  (listeners[kind] || (listeners[kind] = [])).push(fn);
}

export function myPlayerId() {
  return myId;
}

export async function connect(name) {
  myName = name || myName;
  myId = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)).slice(0, 8);
  await post('/api/join', { id: myId, name: myName });

  es = new EventSource('/api/stream');
  es.addEventListener('players', (e) => emit('players', JSON.parse(e.data)));
  es.addEventListener('chat', (e) => emit('chat', JSON.parse(e.data)));
  es.addEventListener('trade', (e) => emit('trade', JSON.parse(e.data)));
  es.addEventListener('tradeResult', (e) => emit('tradeResult', JSON.parse(e.data)));
  es.addEventListener('leave', (e) => emit('leave', JSON.parse(e.data)));
  es.addEventListener('inv', (e) => emit('inv', JSON.parse(e.data)));
  es.onerror = () => {
    setTimeout(() => {
      try {
        es.close();
      } catch {}
    }, 100);
  };
  return myId;
}

export function sendState(state) {
  const now = performance.now();
  if (now - throttle < 100) return;
  throttle = now;
  const s = state.spider;
  post('/api/state', { id: myId, name: myName, x: Math.round(s.x), z: Math.round(s.z), h: Math.round(s.h), form: state.formId });
}

export function sendChat(text) {
  if (!text) return;
  post('/api/chat', { name: myName, text });
}

export function buy(item) {
  return post('/api/shop/buy', { id: myId, item });
}
export function sendEarn(silk) {
  return post('/api/earn', { id: myId, silk });
}

export function close() {
  if (es) es.close();
}
