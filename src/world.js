// 《蛛噬》v0.1 核心模拟。纯逻辑，不碰 DOM / Canvas。
import { FORMS, PREY, PREDATORS, THREAT, TERRAINS, MUTATIONS, ENV_MODS, RARITY_WEIGHT } from './data.js';

export const W = 960;
export const H = 600;

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const dist = (a, b) => Math.sqrt(dist2(a, b));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeStats(formId, mutations) {
  const f = FORMS[formId];
  const s = {
    ...f.stats,
    passive: f.passive || null,
    passiveText: f.passiveText || '',
    venom: 0,
    fragile: 0,
    extraLastStand: 0,
    biomassMul: 1,
    webRadius: 1,
    preyMul: 1,
    hazardMul: 1
  };
  const ADD = new Set(['webMax', 'venom', 'fragile', 'extraLastStand']);
  for (const m of mutations) {
    for (const [k, v] of Object.entries(m.mods)) {
      if (ADD.has(k)) s[k] = (s[k] || 0) + v;
      else if (k === 'biomass') s.biomassMul *= 1 + v;
      else if (k === 'webRadius') s.webRadius *= 1 + v;
      else if (k === 'preyMul') s.preyMul *= 1 + v;
      else if (k === 'hazardMul') s.hazardMul *= 1 + v;
      else s[k] = (s[k] || 0) * (1 + v);
    }
  }
  s.speed = Math.max(45, s.speed);
  s.hp = Math.max(24, s.hp);
  s.attack = Math.max(3, s.attack);
  s.range = Math.max(18, s.range);
  s.vision = Math.max(90, s.vision);
  s.stealth = clamp(s.stealth, 0.05, 0.98);
  s.strikeCd = clamp(s.strikeCd, 0.16, 2);
  return s;
}

function rollEnv(rand) {
  const pool = [...ENV_MODS];
  const out = [];
  for (let i = 0; i < 2 && pool.length; i++) {
    const idx = Math.floor(rand() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

export function createRun(terrainId, seed = Date.now()) {
  const rand = mulberry32(seed);
  const terrain = TERRAINS[terrainId] || TERRAINS.garden;
  const envs = rollEnv(rand);
  const mods = { speedMul: 1, webMul: 1, visionMul: 1, preyMul: 1, biomassMul: 1, hazardMul: 1, cdMul: 1 };
  for (const e of envs) {
    if (e.preyMul) mods.preyMul *= e.preyMul;
    if (e.webMul) mods.webMul *= e.webMul;
    if (e.speedMul) mods.speedMul *= e.speedMul;
    if (e.visionMul) mods.visionMul *= e.visionMul;
    if (e.biomassMul) mods.biomassMul *= e.biomassMul;
    if (e.hazardMul) mods.hazardMul *= e.hazardMul;
    if (e.cdMul) mods.cdMul *= e.cdMul;
  }

  const cover = [];
  for (let i = 0; i < terrain.coverCount; i++) {
    cover.push({
      x: 90 + rand() * (W - 180),
      y: 90 + rand() * (H - 180),
      r: 42 + rand() * 26,
      seed: rand() * 1000
    });
  }

  const stats = computeStats('hatchling', []);
  const state = {
    seed,
    rand,
    terrain,
    envs,
    mods,
    cover,
    time: 0,
    phase: 'playing',
    biomass: 0,
    totalBiomass: 0,
    mutations: [],
    formId: 'hatchling',
    stats,
    spider: {
      x: W / 2,
      y: H / 2,
      vx: 0,
      vy: 0,
      fx: 1,
      fy: 0,
      angle: 0,
      aimX: 1,
      aimY: 0,
      hp: stats.hp,
      maxHp: stats.hp,
      stealth: false,
      stealthT: 0,
      strikeCd: 0,
      webCd: 0,
      dashT: 0,
      dashVX: 0,
      dashVY: 0,
      legsLost: 0,
      lastStandUsed: 0,
      walkPhase: 0,
      hurtT: 0,
      sinceHurt: 0,
      venomT: 0,
      charge: 0,
      landLock: 0
    },
    webs: [],
    prey: [],
    predators: [],
    particles: [],
    slashes: [],
    texts: [],
    hazard: null,
    hazardTimer: THREAT.firstDelay,
    preyTimer: 0,
    shake: 0,
    pendingEvolve: null,
    evolved: 0,
    stage: 0,
    lastSize: 1,
    message: ''
  };
  spawnPrey(state, 4, true, true);
  spawnPrey(state, 2, false, false);
  if (terrain.id === 'garden') spawnPredator(state, 'mantis');
  else spawnPredator(state, 'bat');
  return state;
}

/* ---------- 生成 ---------- */

function edgePos(rand) {
  const side = Math.floor(rand() * 4);
  const m = 60;
  if (side === 0) return { x: m + rand() * (W - m * 2), y: m };
  if (side === 1) return { x: W - m, y: m + rand() * (H - m * 2) };
  if (side === 2) return { x: m + rand() * (W - m * 2), y: H - m };
  return { x: m, y: m + rand() * (H - m * 2) };
}

export function spawnPrey(state, n = 1, onlyEdible = false, nearCenter = false) {
  const { rand, terrain, mods, stats } = state;
  const edible = terrain.prey.filter((id) => PREY[id].size <= (stats?.size ?? 1));
  const totalW = terrain.prey.reduce((sum, id) => sum + (PREY[id].weight || 1), 0);
  for (let i = 0; i < n; i++) {
    let id;
    if (onlyEdible && edible.length) {
      id = edible[Math.floor(rand() * edible.length)];
    } else {
      let r = rand() * totalW;
      id = terrain.prey[0];
      for (const cand of terrain.prey) {
        r -= PREY[cand].weight || 1;
        if (r <= 0) {
          id = cand;
          break;
        }
      }
    }
    const def = PREY[id];
    const p = nearCenter
      ? { x: W / 2 + (rand() - 0.5) * 360, y: H / 2 + (rand() - 0.5) * 260 }
      : edgePos(rand);
    state.prey.push({
      type: id,
      def,
      x: Math.min(W - 40, Math.max(40, p.x)),
      y: Math.min(H - 40, Math.max(40, p.y)),
      vx: 0,
      vy: 0,
      hp: def.hp,
      r: def.r,
      edible: def.size <= (stats?.size ?? 1),
      stuck: false,
      touchCd: 0,
      wanderT: rand() * 2,
      wob: rand() * 6.28
    });
  }
}

// 天敌数值统一由 data.js 的 PREDATORS 提供，两版共用一套，避免各改各的之后漂移。
const PRED_DEF = PREDATORS;

export function spawnPredator(state, type) {
  const def = PRED_DEF[type];
  const p = edgePos(state.rand);
  state.predators.push({
    type,
    def,
    x: p.x,
    y: p.y,
    vx: 0,
    vy: 0,
    hp: def.hp,
    maxHp: def.hp,
    r: def.r,
    attackCd: 0,
    state: 'idle',
    wanderT: state.rand() * 2,
    lockT: 0,
    swoopT: 0,
    chaseT: 0,
    calm: 0,
    hurtT: 0
  });
}

/* ---------- 事件 ---------- */

function text(state, str, x, y, color = '#eaf6ee') {
  state.texts.push({ str, x, y, t: 1.1, color });
}

function burst(state, x, y, color, n = 8, spd = 90) {
  for (let i = 0; i < n; i++) {
    const a = state.rand() * Math.PI * 2;
    const s = spd * (0.4 + state.rand());
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.5 + state.rand() * 0.4, max: 0.9, color, size: 1.5 + state.rand() * 2 });
  }
}

function giveBio(state, amount, at) {
  const gain = amount * state.stats.biomassMul * state.mods.biomassMul;
  state.biomass += gain;
  state.totalBiomass += gain;
  if (gain >= 1) {
    text(state, `+${Math.round(gain)}`, at.x, at.y - 10, '#9df7c0');
    burst(state, at.x, at.y, '#9df7c0', 5, 70);
  }
}

function killPrey(state, p, silent = false) {
  if (p.dead) return;
  p.dead = true;
  giveBio(state, p.def.value, p);
  if (!silent) burst(state, p.x, p.y, p.def.color, 7, 110);
  state.shake = Math.max(state.shake, 4);
}

function hurtPredator(state, d, dmg) {
  d.hp -= dmg;
  d.hurtT = 0.12;
  burst(state, d.x, d.y, d.def.color, 6, 130);
  if (d.hp <= 0) {
    d.dead = true;
    giveBio(state, d.def.value, d);
    text(state, `击杀 ${d.def.name}`, d.x, d.y - 20, '#ffd27a');
    burst(state, d.x, d.y, '#ffd27a', 22, 190);
    state.shake = 10;
  }
}

function damageSpider(state, dmg, from) {
  const s = state.spider;
  if (s.hurtT > 0.25) return;
  const taken = state.stats.fragile ? dmg * 1.35 : dmg;
  s.hp -= taken;
  s.hurtT = 0.45;
  s.sinceHurt = 0;
  state.shake = Math.max(state.shake, 8);
  burst(state, s.x, s.y, '#ff6b6b', 10, 140);
  text(state, `-${Math.round(taken)}`, s.x, s.y - 22, '#ff8b8b');
  if (from) {
    const dx = s.x - from.x;
    const dy = s.y - from.y;
    const l = Math.hypot(dx, dy) || 1;
    s.vx += (dx / l) * 260;
    s.vy += (dy / l) * 260;
  }
  // 捕鸟蛛被动：跺脚震退周围天敌
  if (state.stats.passive === 'shock') {
    let hit = 0;
    for (const d of state.predators) {
      if (d.dead || dist(d, s) > 150) continue;
      const dx = d.x - s.x;
      const dy = d.y - s.y;
      const l = Math.hypot(dx, dy) || 1;
      d.vx += (dx / l) * 420;
      d.vy += (dy / l) * 420;
      d.attackCd = 1.3;
      d.state = 'idle';
      d.wanderT = 1.2;
      hit++;
    }
    if (hit) {
      state.shake = Math.max(state.shake, 12);
      burst(state, s.x, s.y, '#e6cba8', 18, 220);
      text(state, '跺脚', s.x, s.y - 30, '#ffd27a');
    }
  }
}

/* ---------- 行动 ---------- */

export function tryStrike(state) {
  const s = state.spider;
  const st = state.stats;
  if (s.strikeCd > 0) return;
  s.strikeCd = st.strikeCd * state.mods.cdMul;
  // 出手方向用实时输入（跟手），身体朝向另做平滑
  const ax = s.aimX ?? s.fx;
  const ay = s.aimY ?? s.fy;
  const cx = s.x + ax * st.range * 0.65;
  const cy = s.y + ay * st.range * 0.65;
  const rr = st.range * 0.95;
  const ambush = st.passive === 'ambush' && s.stealthT > 1.1;
  const dmg = st.attack * (ambush ? 3 : 1);
  if (ambush) {
    s.stealthT = 0;
    text(state, '伏击！', s.x, s.y - 32, '#ffd27a');
  }
  state.slashes.push({ x: cx, y: cy, r: rr, t: 0.18, max: 0.18, fx: ax, fy: ay });
  for (const p of state.prey) {
    if (p.dead) continue;
    if (dist(p, { x: cx, y: cy }) >= rr + p.r) continue;
    if (!p.edible) {
      // 太大咬不动：猎物被顶开，硬壳的还会反伤
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const l = Math.hypot(dx, dy) || 1;
      p.vx += (dx / l) * 220;
      p.vy += (dy / l) * 220;
      p.wanderT = 1.2;
      text(state, '咬不动', p.x, p.y - 14, '#ff9d6b');
      if (p.def.armor) {
        damageSpider(state, 5, p);
        text(state, '硬壳反伤', s.x, s.y - 28, '#ff9d6b');
      }
      continue;
    }
    // 改成「有血」：一口咬不死就要追第二口。
    // 旧版本是一击必杀，攻击力这个属性对猎物完全无效，只剩体型门槛一个变量。
    p.hp -= dmg;
    if (p.hp <= 0) killPrey(state, p);
    else {
      p.hurtT = 0.25;
      text(state, `${Math.max(1, Math.round(p.hp))}`, p.x, p.y - 12, '#ffe08a');
    }
  }
  for (const d of state.predators) {
    if (!d.dead && dist(d, { x: cx, y: cy }) < rr + d.r) hurtPredator(state, d, dmg);
  }
  if (st.dash > 26) {
    s.dashT = 0.14;
    s.dashVX = ax * st.dash / 0.14;
    s.dashVY = ay * st.dash / 0.14;
    if (st.passive === 'hardLanding') s.landLock = 0.35;
  }
}

export function tryWeb(state) {
  const s = state.spider;
  const st = state.stats;
  if (st.webMax <= 0 || s.webCd > 0) return false;
  const wide = st.passive === 'webWide';
  s.webCd = wide ? 0.34 : 0.45;
  const ax = s.aimX ?? s.fx;
  const ay = s.aimY ?? s.fy;
  const reach = 56;
  const w = {
    x: clamp(s.x + ax * reach, 30, W - 30),
    y: clamp(s.y + ay * reach, 30, H - 30),
    r: (58 + st.range * 0.45) * (st.webRadius || 1) * (wide ? 1.35 : 1),
    strength: st.webStrength * state.mods.webMul,
    rot: state.rand() * 3,
    pulses: []
  };
  state.webs.push(w);
  while (state.webs.length > Math.round(st.webMax)) state.webs.shift();
  burst(state, w.x, w.y, '#c9f7e0', 12, 60);
  return true;
}

function lastStand(state) {
  const s = state.spider;
  const allowed = 1 + Math.floor(state.stats.extraLastStand);
  if (s.lastStandUsed >= allowed) return false;
  s.lastStandUsed++;
  s.legsLost++;
  s.hp = s.maxHp * 0.45;
  s.hurtT = 1.2;
  state.biomass *= 0.5;
  const spot = safeSpot(state);
  s.x = spot.x;
  s.y = spot.y;
  s.vx = s.vy = 0;
  state.shake = 14;
  text(state, '断腿逃生！', s.x, s.y - 30, '#ffb24d');
  return true;
}

function safeSpot(state) {
  let best = { x: W / 2, y: H / 2 };
  let bestScore = -1;
  for (let i = 0; i < 12; i++) {
    const p = { x: 120 + state.rand() * (W - 240), y: 100 + state.rand() * (H - 200) };
    let score = 9999;
    for (const d of state.predators) if (!d.dead) score = Math.min(score, dist(p, d));
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/* ---------- 进化 ---------- */

export function formOptions(state) {
  const f = FORMS[state.formId];
  return f.next.map((id) => FORMS[id]);
}

export function applyForm(state, formId) {
  state.formId = formId;
  state.stats = computeStats(formId, state.mutations);
  const s = state.spider;
  const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
  s.maxHp = state.stats.hp;
  s.hp = Math.max(state.stats.hp * 0.6, s.maxHp * ratio);
  state.biomass = 0;
  state.evolved++;
  state.stage = Math.min(3, state.stage + 1);
  state.pendingEvolve = null;
  state.phase = 'playing';
}

// 词条池：按族系给。旧写法只出 tag=any，data.js 里 8 条 web/hunt 词条永远抽不到。
export function mutationOptions(state, n = 3) {
  const picked = [];
  const fam = FORMS[state.formId].family;
  const inPool = (m) => m.tag === 'any' || (fam !== 'any' && m.tag === fam);
  const pool = MUTATIONS.filter((m) => inPool(m) && !state.mutations.find((x) => x.id === m.id));
  const weighted = [...pool];
  while (picked.length < n && weighted.length > 0) {
    let total = 0;
    for (const m of weighted) total += RARITY_WEIGHT[m.rarity];
    let r = state.rand() * total;
    let idx = 0;
    for (; idx < weighted.length; idx++) {
      r -= RARITY_WEIGHT[weighted[idx].rarity];
      if (r <= 0) break;
    }
    const m = weighted.splice(Math.min(idx, weighted.length - 1), 1)[0];
    picked.push(m);
  }
  return picked;
}

export function applyMutation(state, mut) {
  state.mutations.push(mut);
  state.stats = computeStats(state.formId, state.mutations);
  const s = state.spider;
  const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
  s.maxHp = state.stats.hp;
  s.hp = clamp(s.maxHp * ratio, 1, s.maxHp);
  state.biomass = 0;
  state.stage = Math.min(3, state.stage + 1);
  state.pendingEvolve = null;
  state.phase = 'playing';
}

export function geneGain(state, extracted) {
  const tier = FORMS[state.formId].tier;
  if (extracted) return Math.floor(state.totalBiomass / 8) + tier * 3 + 2;
  return Math.floor(state.totalBiomass / 16) + tier;
}

/* ---------- 主更新 ---------- */

export function update(state, dt, input) {
  if (state.phase !== 'playing') return;
  dt = Math.min(dt, 0.05);
  state.time += dt;
  const s = state.spider;
  const st = state.stats;

  s.strikeCd = Math.max(0, s.strikeCd - dt);
  s.webCd = Math.max(0, s.webCd - dt);
  s.hurtT = Math.max(0, s.hurtT - dt);
  s.sinceHurt += dt;
  if (s.sinceHurt > 4 && s.hp > 0) s.hp = Math.min(s.maxHp, s.hp + 2.4 * dt);

  // 拟态：按住 E 且速度不高
  const speedNow = Math.hypot(s.vx, s.vy);
  const wantStealth = input.stealth;
  s.stealth = wantStealth && speedNow < 55;
  if (s.stealth) s.stealthT += dt;
  else s.stealthT = 0;
  const stealthPower = s.stealth ? st.stealth : 0;

  // 移动
  let ax = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let ay = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const len = Math.hypot(ax, ay);
  // 朝向：角速度受限地转向，避免 180° 瞬间掉头
  if (len > 0) {
    ax /= len;
    ay /= len;
    s.aimX = ax;
    s.aimY = ay;
    const target = Math.atan2(ay, ax);
    let diff = target - s.angle;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const maxTurn = 8 * dt;
    const ease = diff * Math.min(1, dt * 15);
    s.angle += Math.max(-maxTurn, Math.min(maxTurn, ease));
    s.fx = Math.cos(s.angle);
    s.fy = Math.sin(s.angle);
  }
  // 追击型越跑越快；爆发型跳完有硬直
  let spdMul = 1;
  if (st.passive === 'relentless') {
    const moving = Math.hypot(s.vx, s.vy) > 30;
    s.charge = clamp((s.charge || 0) + (moving ? dt / 2.2 : -dt / 1.1), 0, 1);
    spdMul *= 1 + 0.32 * s.charge;
  }
  if (s.landLock > 0) {
    s.landLock = Math.max(0, s.landLock - dt);
    spdMul *= 0.45;
  }
  const baseSpeed = st.speed * state.mods.speedMul * spdMul * (1 - 0.045 * s.legsLost) * (s.stealth ? 0.32 : 1);
  if (s.dashT > 0) {
    s.dashT -= dt;
    s.x += s.dashVX * dt;
    s.y += s.dashVY * dt;
    s.vx = s.dashVX * 0.35;
    s.vy = s.dashVY * 0.35;
  } else {
    const tx = ax * baseSpeed;
    const ty = ay * baseSpeed;
    s.vx += (tx - s.vx) * Math.min(1, dt * 8);
    s.vy += (ty - s.vy) * Math.min(1, dt * 8);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  const m = 16;
  s.x = clamp(s.x, m, W - m);
  s.y = clamp(s.y, m, H - m);
  if (Math.hypot(s.vx, s.vy) > 12) s.walkPhase += dt * 14;

  // 攻击 / 结网
  if (input.strike) tryStrike(state);
  if (input.web) tryWeb(state);

  // 网
  for (const w of state.webs) {
    w.strength -= dt * 0.011;
    for (const p of state.prey) {
      if (p.dead || p.stuck) continue;
      if (dist2(p, w) >= w.r * w.r) continue;
      if (!p.edible) {
        // 太大的猎物会撕网逃走
        w.strength -= 0.55;
        const dx = p.x - w.x;
        const dy = p.y - w.y;
        const l = Math.hypot(dx, dy) || 1;
        p.vx = (dx / l) * 180;
        p.vy = (dy / l) * 180;
        burst(state, p.x, p.y, '#c9f7e0', 8, 90);
        continue;
      }
      p.stuck = true;
      p.web = w;
      p.wob = state.rand() * 6.28;
    }
  }
  state.webs = state.webs.filter((w) => w.strength > 0.12);

  // 猎物
  // 体型门槛：只在体型变化时重算，避免逐帧比较导致边界闪烁
  if (state.lastSize !== st.size) {
    state.lastSize = st.size;
    for (const p of state.prey) {
      // 滞回：跨过 0.95 才算能吃，退到 1.05 才算不能吃，中间保持原状态
      if (p.def.size <= st.size * 0.95) p.edible = true;
      else if (p.def.size >= st.size * 1.05) p.edible = false;
      else p.edible = p.def.size <= st.size;
    }
  }

  for (const p of state.prey) {
    if (p.dead) continue;
    const def = p.def;
    if (p.stuck) {
      const w = p.web;
      const strength = (w && state.webs.includes(w) ? w.strength : 0.2) * (1 + stealthPower);
      // 网不再自动产出生物质：旧写法每帧 biomass += drain*dt*0.55，
      // 多只猎物同时被粘就叠乘，布网系只要撒网站着等就能碾压主动猎杀。
      // 现在网只负责「粘住 + 放血」，收益要玩家亲自过去收——和 3D 版同一条规则。
      p.hp -= strength * 4 * dt;
      p.wob += dt * 9;
      if (p.hp <= 0) {
        p.dead = true;
        const webMul = st.passive === 'webBonus' ? 1.35 : 1;
        giveBio(state, def.value * 0.3 * webMul, p);
        burst(state, p.x, p.y, def.color, 6, 80);
      }
      continue;
    }
    const d = dist(p, s);
    const flee = !s.stealth && d < def.flee * (1 + (state.time < 6 ? 0.4 : 0));
    p.wanderT -= dt;
    if (flee) {
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const l = Math.hypot(dx, dy) || 1;
      // 受伤减速：最多掉 40% 速度，咬一口没咬死不再是白打
      const wound = 1 - 0.4 * (1 - Math.max(0, p.hp) / def.hp);
      const fs = def.speed * 1.9 * wound;
      p.vx += ((dx / l) * fs - p.vx) * Math.min(1, dt * 6);
      p.vy += ((dy / l) * fs - p.vy) * Math.min(1, dt * 6);
    } else if (p.wanderT <= 0) {
      p.wanderT = 1 + state.rand() * 2.4;
      const a = state.rand() * Math.PI * 2;
      p.vx = Math.cos(a) * def.speed * 0.5;
      p.vy = Math.sin(a) * def.speed * 0.5;
    }
    if (def.flutter) p.wob += dt * 7;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.985;
    p.vy *= 0.985;
    if (p.x < 24 || p.x > W - 24) p.vx *= -1;
    if (p.y < 24 || p.y > H - 24) p.vy *= -1;
    p.x = clamp(p.x, 18, W - 18);
    p.y = clamp(p.y, 18, H - 18);
    // 回血 0.6 → 0.15：旧值打伤后跑掉十秒就回满，「打伤」这个状态不存在
    if (p.hp < def.hp) p.hp = Math.min(def.hp, p.hp + dt * 0.15);
    // 硬壳猎物被撞到会硌伤小蜘蛛
    p.touchCd = Math.max(0, (p.touchCd || 0) - dt);
    if (def.armor && !p.edible && !s.stealth && p.touchCd <= 0 && dist(p, s) < p.r + 18) {
      p.touchCd = 1.3;
      damageSpider(state, 3, p);
      text(state, '甲壳硌人', s.x, s.y - 26, '#ff9d6b');
    }
  }
  state.prey = state.prey.filter((p) => !p.dead);

  // 天敌
  for (const d of state.predators) {
    if (d.dead) continue;
    d.hurtT = Math.max(0, d.hurtT - dt);
    d.attackCd = Math.max(0, d.attackCd - dt);
    d.calm = Math.max(0, (d.calm || 0) - dt);
    const dd = dist(d, s);
    const sight = d.def.sight * (st.passive === 'mimic' ? 0.5 : 1);
    const canSee = d.calm <= 0 && dd < sight && !(s.stealth && dd > 70);
    if (d.type === 'bat') {
      if (canSee && !s.stealth) {
        d.lockT = Math.min(2.5, d.lockT + dt);
        d.state = 'chase';
      } else {
        d.lockT = Math.max(0, d.lockT - dt * 0.8);
        if (d.lockT <= 0) d.state = 'idle';
      }
    } else if (canSee) {
      d.state = 'chase';
    } else if (dd > sight * 1.4) {
      d.state = 'idle';
    }
    let tx = 0;
    let ty = 0;
    if (d.state === 'chase') {
      d.chaseT = (d.chaseT || 0) + dt;
      // 追太久没咬到就放弃一阵，避免一只螳螂把你锁死
      if (d.chaseT > 6) {
        d.chaseT = 0;
        d.calm = 4;
        d.state = 'idle';
        d.wanderT = 2;
      }
    } else {
      d.chaseT = 0;
    }
    if (d.state === 'chase') {
      const dx = s.x - d.x;
      const dy = s.y - d.y;
      const l = Math.hypot(dx, dy) || 1;
      const spd = d.def.speed * (d.type === 'bat' ? 1 + Math.min(0.5, d.lockT * 0.3) : 1);
      tx = (dx / l) * spd;
      ty = (dy / l) * spd;
    } else {
      d.wanderT -= dt;
      if (d.wanderT <= 0) {
        d.wanderT = 1.2 + state.rand() * 2;
        const a = state.rand() * Math.PI * 2;
        d.wanderDir = a;
      }
      const a = d.wanderDir || 0;
      tx = Math.cos(a) * d.def.speed * 0.32;
      ty = Math.sin(a) * d.def.speed * 0.32;
    }
    d.vx += (tx - d.vx) * Math.min(1, dt * 3);
    d.vy += (ty - d.vy) * Math.min(1, dt * 3);
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    if (d.x < 40 || d.x > W - 40) {
      d.vx *= -1;
      d.x = clamp(d.x, 40, W - 40);
    }
    if (d.y < 40 || d.y > H - 40) {
      d.vy *= -1;
      d.y = clamp(d.y, 40, H - 40);
    }
    if (dd < d.r + 12 && d.attackCd <= 0) {
      d.attackCd = 1.35;
      d.chaseT = 0;
      damageSpider(state, d.def.dmg, d);
      d.lockT = 0.8;
      d.state = 'idle';
      d.wanderT = 0.6;
    }
  }
  state.predators = state.predators.filter((d) => !d.dead);
  // 压力递增：和 3D 同一套上限与冷却。
  // 旧写法是「概率 0.08/帧」，等于平均 12 秒补一只，但上限只有 2 只、且 T1/T2 都是 1 只——
  // 第一阶段整局只有萤幕上那一只螳螂，打死就没了。
  state.predSpawnCd = Math.max(0, (state.predSpawnCd || 0) - dt);
  {
    const tier = FORMS[state.formId].tier;
    const wantPred = Math.min(3, 1 + (tier >= 2 ? 1 : 0) + (tier >= 3 ? 1 : 0));
    if (state.predators.length < wantPred && state.predSpawnCd <= 0) {
      spawnPredator(state, state.terrain.id === 'garden' ? 'mantis' : 'bat');
      state.predSpawnCd = Math.max(12, 30 - state.time * 0.05);
    }
  }

  // 灾害
  state.hazardTimer -= dt;
  if (state.terrain.hazards.length && !state.hazard && state.hazardTimer <= 0) {
    startHazard(state);
  }
  if (state.hazard) updateHazard(state, dt);

  // 猎物补充：能吃的太少时优先补能吃的
  state.preyTimer -= dt;
  const target = Math.round(state.terrain.preyCount * state.mods.preyMul * (st.preyMul || 1));
  const edibleCount = state.prey.filter((p) => p.def.size <= st.size).length;
  if (state.preyTimer <= 0 && state.prey.length < target) {
    state.preyTimer = 0.9;
    // < 3 → < 2：旧规则一直在保底补可食用猎物，体型升级没有感知。
    // 2D 只有 10 只常驻猎物，留一点保底避免真的断粮，但不再保到 3 只。
    spawnPrey(state, 1, edibleCount < 2);
  }

  // 粒子与文字
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.t -= dt;
  }
  state.particles = state.particles.filter((p) => p.t > 0);
  for (const t of state.texts) {
    t.y -= dt * 26;
    t.t -= dt;
  }
  state.texts = state.texts.filter((t) => t.t > 0);
  for (const sl of state.slashes) sl.t -= dt;
  state.slashes = state.slashes.filter((sl) => sl.t > 0);
  state.shake = Math.max(0, state.shake - dt * 30);

  // 生命
  if (s.hp <= 0) {
    if (!lastStand(state)) {
      s.hp = 0;
      state.phase = 'dead';
    }
  }

  // 进化 / 产卵：一局三个决策点 Lv3 / Lv5 / Lv7
  const f = FORMS[state.formId];
  if (state.stage < 3) {
    if (state.biomass >= f.bioNeeded) {
      state.biomass = f.bioNeeded;
      state.phase = 'evolve';
      state.pendingEvolve = state.stage === 0 ? 'form' : state.stage === 1 ? 'variant' : 'trait';
    }
  } else if (state.biomass >= (f.matureAt || 140)) {
    // 长成了：卵囊成熟，本代结束
    state.biomass = f.matureAt || 140;
    state.egg = true;
    state.extracted = true;
    state.phase = 'egg';
  }
}

function startHazard(state) {
  const s = state.spider;
  const type = state.terrain.hazards[0];
  const warn = 2.0 / Math.min(1.6, state.mods.hazardMul + 0.4);
  state.hazard = {
    type,
    warn,
    t: warn,
    x: s.x + (state.rand() - 0.5) * 90,
    y: s.y + (state.rand() - 0.5) * 90,
    r: type === 'bird' ? 82 : 70
  };
  text(state, type === 'bird' ? '鸟影掠过——找掩体！' : '头顶落石——快躲！', s.x, s.y - 40, '#ffcf6b');
}

function updateHazard(state, dt) {
  const hz = state.hazard;
  hz.t -= dt;
  if (hz.type === 'bird') {
    // 鸟的目标缓慢跟随
    const s = state.spider;
    hz.x += (s.x - hz.x) * Math.min(1, dt * 0.55);
    hz.y += (s.y - hz.y) * Math.min(1, dt * 0.55);
  }
  if (hz.t <= 0) {
    const s = state.spider;
    const inCover = state.cover.some((c) => dist2(c, s) < c.r * c.r * 0.72);
    const inside = dist2(s, hz) < hz.r * hz.r;
    if (inside && !inCover && !s.stealth) {
      damageSpider(state, hz.type === 'bird' ? 18 : 15, null);
    }
    burst(state, hz.x, hz.y, hz.type === 'bird' ? '#ff9f6b' : '#a8998a', 26, 220);
    state.shake = Math.max(state.shake, 9);
    state.hazard = null;
    // 节奏与 3D 的鸟影事件同一套：26 秒基准，随时间收紧到 15 秒下限
    state.hazardTimer = Math.max(THREAT.minGap, THREAT.baseGap - state.time * THREAT.shrink) / Math.max(0.7, state.mods.hazardMul * (state.stats.hazardMul || 1));
  }
}

export function inCover(state) {
  return state.cover.some((c) => dist2(c, state.spider) < c.r * c.r * 0.72);
}

