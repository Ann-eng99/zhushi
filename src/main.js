// 入口：输入、主循环、流程调度
import { W, H, createRun, update, geneGain, formOptions, applyForm, mutationOptions, applyMutation } from './world.js';
import { createRenderer, drawFrame } from './render.js';
import { FORMS } from './data.js';
import * as ui from './ui.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const dpr = Math.min(2, window.devicePixelRatio || 1);
canvas.width = Math.round(W * dpr);
canvas.height = Math.round(H * dpr);
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

let meta = ui.loadMeta();
let state = null;
let renderer = null;
let previewState = null;
let previewRenderer = null;
let paused = false;
let evolveShown = false;
let ended = false;
let hudClock = 0;
const keys = new Set();
const input = { up: false, down: false, left: false, right: false, stealth: false, strike: false, web: false };

/* ---------- 开局 ---------- */

function startRun(terrainId) {
  state = createRun(terrainId);
  renderer = createRenderer(state);
  paused = false;
  evolveShown = false;
  ended = false;
  keys.clear();
  Object.keys(input).forEach((k) => (input[k] = false));
  if (ui.unlock(meta, 'terrains', terrainId)) pendingUnlocks.push(state.terrain.name);
  if (ui.unlock(meta, 'forms', 'hatchling')) pendingUnlocks.push(FORMS.hatchling.name);
  ui.hideOverlay();
  ui.toast(`${state.terrain.name} · ${state.envs.map((e) => e.name).join(' / ')}`, 2600);
}

let pendingUnlocks = [];

/* ---------- 结算 ---------- */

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
  const names = pendingUnlocks.splice(0);
  ui.showRunEnd(state, { kind, gene, unlocked: names, generation: meta.generation || 1 }, backToMenu);
}

function backToMenu() {
  ui.showMenu(meta, startRun, () => ui.showCodex(meta, backToMenu));
}

/* ---------- 进化弹窗 ---------- */

function openEvolve() {
  if (!state) return;
  input.strike = false;
  input.web = false;
  if (state.pendingEvolve === 'form' || state.pendingEvolve === 'variant') {
    const opts = formOptions(state);
    ui.showFormPick(opts, (id) => {
      applyForm(state, id);
      if (ui.unlock(meta, 'forms', id)) pendingUnlocks.push(FORMS[id].name);
      ui.hideOverlay();
      ui.toast((state.pendingEvolve === 'variant' ? '变体：' : '蜕变：') + FORMS[id].name, 2000);
    }, state.pendingEvolve === 'variant' ? 'variant' : 'form');
  } else {
    const opts = mutationOptions(state, 3);
    ui.showMutationPick(opts, (id) => {
      const m = opts.find((x) => x.id === id);
      applyMutation(state, m);
      if (ui.unlock(meta, 'mutations', m.id)) pendingUnlocks.push(m.name);
      ui.hideOverlay();
      ui.toast('词条：' + m.name, 2000);
      evolveShown = false;
    });
  }
}
/* ---------- 暂停 / 收工 ---------- */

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

/* ---------- 输入 ---------- */

function syncInput() {
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.up = keys.has('KeyW') || keys.has('ArrowUp');
  input.down = keys.has('KeyS') || keys.has('ArrowDown');
  input.stealth = keys.has('KeyE');
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (!state) return;

  if (e.code === 'Space' && state.phase === 'playing' && !paused) input.strike = true;
  if (e.code === 'KeyF' && state.phase === 'playing' && !paused) input.web = true;
  if (e.code === 'KeyQ' && state.phase === 'playing' && !paused) extract();
  if (e.code === 'KeyP') {
    if (paused) {
      paused = false;
      ui.hideOverlay();
    } else {
      pauseGame();
    }
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));

window.addEventListener('blur', () => {
  if (state && state.phase === 'playing' && !paused) pauseGame();
});

/* ---------- 主循环 ---------- */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state) {
    if (state.phase === 'playing' && !paused) {
      syncInput();
      update(state, dt, input);
      input.strike = false;
      input.web = false;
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
    if (hudClock > 0.08) {
      hudClock = 0;
      ui.updateHUD(state);
    }
    drawFrame(ctx, state, renderer, now / 1000);
  } else {
    // 菜单背后放一局不参与计算的场景，别让面板浮在纯黑上
    if (!previewState) {
      previewState = createRun('garden');
      previewRenderer = createRenderer(previewState);
    }
    drawFrame(ctx, previewState, previewRenderer, now / 1000);
  }
  requestAnimationFrame(frame);
}

/* ---------- 启动 ---------- */

const gain = ui.offlineGain(meta);
meta.gene += gain;
ui.saveMeta(meta);
backToMenu();
if (gain > 0) {
  setTimeout(() => ui.toast(`你不在的时候，窝里攒下 ${gain} 基因点`, 3200), 400);
}
if (location.search.includes('debug')) {
  window.__zhu = {
    get state() { return state; },
    get meta() { return meta; }
  };
}
requestAnimationFrame(frame);
