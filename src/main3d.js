// 《蛛噬 3D》入口
import { W, H, createRun, update, geneGain, formOptions, applyForm, mutationOptions, applyMutation } from './world3d.js';
import { createRenderer3D } from './render3d.js';
import { SCENE } from './terrains3d.js';
import { FORMS } from './data.js';
import * as ui from './ui.js';
import { sfx, unlock } from './audio.js';
import * as net from './net.js';

const canvas = document.getElementById('game');
const renderer3d = createRenderer3D(canvas);

let meta = ui.loadMeta();
let state = null;
let previewState = null;
let paused = false;
let evolveShown = false;
let ended = false;
let hudClock = 0;
let pendingUnlocks = [];
// 音效靠「序号变化」触发，而不是按帧判断：状态里 push 一次，这里播一次。
// 直接比较布尔量会在连续触发时漏掉中间那一次（比如连吃两口只响一声）。
let lastStrikeSeq = 0;
let lastBiteSeq = 0;
let lastWebSeq = 0;
let heartT = 0;
const keys = new Set();
const input = { up: false, down: false, left: false, right: false, stealth: false, strike: false, web: false, jump: false };

const terrains = { yard: { ...SCENE, tag: '可攀爬' } };

function startRun(terrainId) {
  unlock();
  state = createRun();
  renderer3d.build(state);
  paused = false;
  evolveShown = false;
  ended = false;
  lastStrikeSeq = 0;
  lastBiteSeq = 0;
  lastWebSeq = 0;
  heartT = 0;
  keys.clear();
  Object.keys(input).forEach((k) => (input[k] = false));
  if (ui.unlock(meta, 'terrains', 'yard')) pendingUnlocks.push(state.terrain.name);
  ui.hideOverlay();
  ui.toast(`${state.terrain.name} · ${state.envs.map((e) => e.name).join(' / ')}`, 2600);
}

function backToMenu() {
  ui.showMenu(meta, startRun, () => ui.showCodex(meta, backToMenu, terrains), terrains);
}

function finishRun(extracted) {
  const kind = state.egg ? 'egg' : extracted ? 'extract' : 'dead';
  const gene = geneGain(state, extracted);
  meta.gene += gene;
  meta.runs++;
  meta.best = Math.max(meta.best, Math.floor(state.totalBiomass));
  if (kind === 'egg') {
    meta.wins++;
    meta.generation = (meta.generation || 1) + 1;
  }
  ui.unlock(meta, 'forms', state.formId);
  for (const m of state.mutations) ui.unlock(meta, 'mutations', m.id);
  ui.saveMeta(meta);
  ui.showRunEnd(state, { kind, gene, unlocked: pendingUnlocks.splice(0), generation: meta.generation || 1 }, backToMenu);
}

function openEvolve() {
  if (!state) return;
  input.strike = false;
  input.web = false;
  input.devour = false;
  if (state.pendingEvolve === 'form' || state.pendingEvolve === 'variant') {
    const opts = formOptions(state);
    ui.showFormPick(
      opts,
      (id) => {
        applyForm(state, id);
        if (ui.unlock(meta, 'forms', id)) pendingUnlocks.push(FORMS[id].name);
        ui.hideOverlay();
        ui.toast((state.pendingEvolve === 'variant' ? '变体：' : '蜕变：') + FORMS[id].name, 2000);
      },
      state.pendingEvolve === 'variant' ? 'variant' : 'form'
    );
  } else {
    const opts = mutationOptions(state, 3);
    ui.showMutationPick(opts, (id) => {
      const m = opts.find((x) => x.id === id);
      applyMutation(state, m);
      if (ui.unlock(meta, 'mutations', m.id)) pendingUnlocks.push(m.name);
      ui.hideOverlay();
      ui.toast('词条：' + m.name, 2000);
    });
  }
}

function pauseGame() {
  if (!state || state.phase !== 'playing' || paused) return;
  paused = true;
  Object.keys(input).forEach((k) => (input[k] = false));
  keys.clear();
  ui.showPause(
    () => {
      paused = false;
      ui.hideOverlay();
    },
    () => {
      paused = false;
      state.extracted = true;
      state.phase = 'dead';
      ui.hideOverlay();
    }
  );
}

function extract() {
  if (!state || state.phase !== 'playing') return;
  state.extracted = true;
  state.phase = 'dead';
}

function syncInput() {
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.up = keys.has('KeyW') || keys.has('ArrowUp');
  input.down = keys.has('KeyS') || keys.has('ArrowDown');
  input.stealth = keys.has('KeyE');
  // 四向移动，方向相对镜头：W 永远是屏幕上方，A/D 左右平移
  const yaw = renderer3d.getCamYaw ? renderer3d.getCamYaw() : 0;
  const fwd = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  const str = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  input.mx = fwd * -Math.sin(yaw) + str * Math.cos(yaw);
  input.mz = fwd * -Math.cos(yaw) - str * Math.sin(yaw);
  // 只在按 W 前进时让镜头回正到蜘蛛头后方，避免 A/D 时镜头乱转
  if (renderer3d.setFollow) renderer3d.setFollow(!!input.up && !paused);
}

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (!state) return;
  if (e.code === 'Space' && state.phase === 'playing' && !paused) input.strike = true;
  if (e.code === 'KeyK' && state.phase === 'playing' && !paused) input.devour = true;
  if (e.code === 'KeyC' && state.phase === 'playing' && !paused) input.jump = true;
  if (e.code === 'KeyF' && state.phase === 'playing' && !paused) input.web = true;
  if (e.code === 'KeyQ' && state.phase === 'playing' && !paused) extract();
  if (e.code === 'KeyB' && MULTI) toggleShop();
  if (e.code === 'KeyP') {
    if (paused) {
      paused = false;
      ui.hideOverlay();
    } else pauseGame();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  if (state && state.phase === 'playing' && !paused) pauseGame();
});
window.addEventListener('resize', () => renderer3d.resize());

let last = performance.now();
function frame(now) {
  try {
    step(now);
  } catch (e) {
    // 旧版本只把栈写进 window.__frameErr：一旦渲染里抛错，画面就静默冻结，
    // 从外面看像是「卡住了」，分不清是异常还是卡死。这里把栈直接打到屏幕上。
    if (!window.__frameErr) {
      window.__frameErr = (e && e.stack ? e.stack : String(e));
      const el = document.createElement('div');
      el.id = 'errbar';
      el.style.cssText =
        'position:fixed;left:8px;bottom:8px;right:8px;max-height:40vh;overflow:auto;' +
        'background:#3a1010;color:#ffd7d7;font:12px/1.5 ui-monospace,Menlo,monospace;' +
        'padding:8px 10px;border:1px solid #a33;border-radius:6px;z-index:9999;white-space:pre-wrap';
      el.textContent = '运行时报错，画面已停止渲染：\n' + window.__frameErr;
      document.body.appendChild(el);
    }
  }
  requestAnimationFrame(frame);
}

/* ---------- 联机（?multi=1 时启用） ---------- */
const MULTI = location.search.includes('multi');
let remotePlayers = [];
let myNetId = null;
let myInv = { silk: 0, venom: 0 };
let lastTrade = null;

function initMulti() {
  const name = localStorage.getItem('zhushi-name') || '蜘蛛' + Math.floor(Math.random() * 90 + 10);
  localStorage.setItem('zhushi-name', name);
  document.getElementById('chatbar')?.classList.remove('hidden');
  document.getElementById('invbar')?.classList.remove('hidden');
  net.connect(name).then((id) => { myNetId = id; });

  net.on('players', (list) => {
    remotePlayers = list;
    const me = list.find((p) => p.id === myNetId);
    if (me && me.inv) { myInv = me.inv; renderInv(); }
  });
  net.on('chat', (m) => {
    const log = document.getElementById('chatlog');
    if (!log) return;
    const line = document.createElement('div');
    if (m.system) line.textContent = m.text;
    else line.innerHTML = '<b>' + esc(m.name) + '</b> ' + esc(m.text);
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 40) log.removeChild(log.firstChild);
  });
  /* 玩家交易已移除 */ if (false) net.on('trade', (tr) => {
    if (tr.to !== myNetId) return;
    lastTrade = tr;
    const bar = document.getElementById('tradebar');
    if (!bar) return;
    bar.classList.remove('hidden');
    bar.innerHTML = '<div>' + esc(tr.fromName) + ' 想给你 ' + tr.amount + ' 个「' + esc(tr.item) + '」</div><div style="margin-top:8px"><button id="tr-yes">接受</button><button id="tr-no">拒绝</button></div>';
    bar.querySelector('#tr-yes').onclick = () => { net.answerTrade(tr.id, true); bar.classList.add('hidden'); };
    bar.querySelector('#tr-no').onclick = () => { net.answerTrade(tr.id, false); bar.classList.add('hidden'); };
  });
  if (false) net.on('tradeResult', (tr) => {
    toast(tr.accepted ? tr.toName + ' 接受了交易' : tr.reason ? '交易失败：' + tr.reason : tr.toName + ' 拒绝了交易');
  });
  net.on('inv', (m) => {
    if (m.id === myNetId) {
      myInv = m.inv;
      renderInv();
    }
  });

  const input = document.getElementById('chatinput');
  input?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      net.sendChat(input.value.trim());
      input.value = '';
      input.blur();
    } else if (e.key === 'Escape') input.blur();
  });
}

function renderInv() {
  const el = document.getElementById('invbar');
  if (el) el.textContent = '蛛丝 ' + (myInv.silk || 0) + ' · 毒液 ' + (myInv.venom || 0);
}

const SHOP_ITEMS = [
  { id: 'heal', name: '血囊', price: 20, desc: '回复 50 生命' },
  { id: 'venom', name: '毒囊', price: 30, desc: '本局攻击 +2' },
  { id: 'silk', name: '丝囊', price: 25, desc: '本局网耐久 +1' }
];

function toggleShop() {
  if (!state) return;
  const el = document.getElementById('shopbar');
  if (!el) return;
  const open = !el.classList.contains('hidden');
  if (open) return el.classList.add('hidden');
  el.innerHTML =
    '<div class="shop-title">蛛丝商店 · 现有 ' + (myInv.silk || 0) + ' 蛛丝</div>' +
    SHOP_ITEMS.map((it) =>
      '<div class="shop-row"><span>' + it.name + '<em>' + it.desc + '</em></span>' +
      '<button data-buy="' + it.id + '"' + ((myInv.silk || 0) < it.price ? ' disabled' : '') + '>' + it.price + ' 蛛丝</button></div>'
    ).join('') +
    '<div class="shop-hint">按 B 关闭 · 蛛丝靠吃虫子攒</div>';
  el.classList.remove('hidden');
  el.querySelectorAll('[data-buy]').forEach((btn) => {
    btn.onclick = async () => {
      const r = await net.buy(btn.dataset.buy);
      if (r && r.ok) {
        applyShop(btn.dataset.buy);
        toast('买到' + (SHOP_ITEMS.find((i) => i.id === btn.dataset.buy) || {}).name);
        toggleShop();
        toggleShop();
      } else {
        toast('买不了：' + ((r && r.reason) || '失败'));
      }
    };
  });
}

function applyShop(id) {
  if (!state) return;
  if (id === 'heal') state.spider.hp = Math.min(state.stats.maxHp || 100, state.spider.hp + 50);
  if (id === 'venom') state.bonusAtk = (state.bonusAtk || 0) + 2;
  if (id === 'silk') state.bonusWeb = (state.bonusWeb || 0) + 1;
}
function tradeNearest() {
  if (!state || !remotePlayers.length) return toast('附近没有其他蜘蛛');
  let best = null;
  let bd = 260;
  for (const p of remotePlayers) {
    if (p.id === myNetId) continue;
    const d = Math.hypot(p.x - state.spider.x, p.z - state.spider.z);
    if (d < bd) { bd = d; best = p; }
  }
  if (!best) return toast('附近没有其他蜘蛛');
  net.sendTrade(best.id, '蛛丝', 'silk', 5);
  toast('已向 ' + best.name + ' 发请求：给 5 个蛛丝');
}
function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function toast(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2200);
}
function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state) {
    const bioBefore = state.biomass;
    const hpBefore = state.spider.hp;
    const phaseBefore = state.phase;
    const evBefore = state.event;

    if (state.phase === 'playing' && !paused) {
      syncInput();
      update(state, dt, input);
      input.strike = false;
      input.web = false;
      input.jump = false;
      input.devour = false;
    }

    // 音效：按状态变化触发，和渲染解耦
    if (state.biomass > bioBefore + 0.4) { sfx.eat(); if (MULTI) net.sendEarn(1); }
    if (state.spider.hp < hpBefore - 0.4) sfx.hurt();
    if (phaseBefore === 'playing' && state.phase === 'evolve') sfx.evolve();
    if (phaseBefore === 'playing' && state.phase === 'egg') sfx.egg();
    if (phaseBefore === 'playing' && state.phase === 'dead') sfx.death();
    // 鸟影：预警一声啼叫，落地一声闷响。这两声是玩家判断「还来不来得及跑」的主要依据
    if (!evBefore && state.event) sfx.alert();
    if (evBefore && !state.event) sfx.boom();
    // 突袭：命中 / 挥空必须能听出来，否则冷却中的静默按键和「打空了」混成一件事
    if ((state.strikeSeq || 0) !== lastStrikeSeq) {
      lastStrikeSeq = state.strikeSeq || 0;
      if (state.strikeHit) sfx.hit();
      else sfx.whiff();
    }
    if ((state.biteSeq || 0) !== lastBiteSeq) {
      lastBiteSeq = state.biteSeq || 0;
      sfx.bite();
    }
    if ((state.webSeq || 0) !== lastWebSeq) {
      lastWebSeq = state.webSeq || 0;
      sfx.web();
    }
    // 低饱食心跳：饿到 12 以下才开始，节奏 1.35 秒一次。
    // 没有这个提示，玩家会在「血量缓慢减少」里莫名其妙地死掉。
    if (state.phase === 'playing' && !paused && (state.hunger ?? 100) < 12) {
      heartT -= dt;
      if (heartT <= 0) {
        heartT = 1.35;
        sfx.heartbeat();
      }
    }

    if (state.phase === 'evolve') {
      if (!evolveShown) {
        evolveShown = true;
        openEvolve();
      }
    } else {
      evolveShown = false;
    }
    if ((state.phase === 'dead' || state.phase === 'egg') && !ended) {
      ended = true;
      finishRun(state.phase === 'egg' ? true : !!state.extracted);
    }
    hudClock += dt;
    if (hudClock > 0.1) {
      hudClock = 0;
      ui.updateHUD(state);
    }
    if (MULTI) {
      net.sendState(state);
      renderer3d.syncGhosts(remotePlayers, myNetId);
    }
    renderer3d.render(state, dt, now / 1000);
  } else {
    // 菜单背后放一局不参与计算的场景，让界面脚下就是这片草地
    if (!previewState) {
      previewState = createRun();
      renderer3d.build(previewState);
    }
    renderer3d.render(previewState, dt, now / 1000);
  }
}

if (MULTI) initMulti();

const gain = ui.offlineGain(meta);
meta.gene += gain;
ui.saveMeta(meta);
backToMenu();
if (gain > 0) setTimeout(() => ui.toast(`你不在的时候，窝里攒下 ${gain} 基因点`, 3200), 400);
if (location.search.includes('auto')) setTimeout(() => startRun('yard'), 60);
if (location.search.includes('debug')) {
  window.__zhu = {
    get state() { return state; },
    get meta() { return meta; }
  };
}
requestAnimationFrame(frame);
