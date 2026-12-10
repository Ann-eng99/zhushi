// 《蛛噬 3D》模拟：地形高度场 + 可攀爬面（花茎 / 竖直墙面）
import { FORMS, PREY, PREDATORS, THREAT, MUTATIONS, ENV_MODS, RARITY_WEIGHT, FORM_BUFFS } from './data.js';
import { SCENE } from './terrains3d.js';

export const W = SCENE.width;
export const H = SCENE.height;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- 地形 ---------------- */

export function groundH(state, x, z) {
  let h = 0;
  const sc = state.scene;
  const hill = sc.hill;
  if (hill) {
    const r = Math.hypot(x - hill.x * W, z - hill.z * H);
    const k = Math.max(0, 1 - r / hill.r);
    // 平滑步进：山顶不再是尖锥，边缘也收得更自然
    h += hill.h * k * k * (3 - 2 * k);
  }
  // 额外小山包：让地面有起伏变化
  if (sc.hills) {
    for (const hl of sc.hills) {
      const r = Math.hypot(x - hl.x * W, z - hl.z * H);
      const k = Math.max(0, 1 - r / hl.r);
      h += hl.h * k * k * (3 - 2 * k);
    }
  }
  // 雪坡：抬起来一块
  if (sc.snow) {
    const nd = blobNorm(sc.snow, x, z);
    if (nd < 1.6) {
      const k = Math.max(0, 1 - nd / 1.6);
      h += sc.snow.lift * k * k * (3 - 2 * k);
    }
  }
  // 沙地：用地形起伏做沙丘，不用模型堆
  if (sc.sand) {
    const nd = blobNorm(sc.sand, x, z);
    if (nd < 1.5) {
      const k = Math.max(0, 1 - nd / 1.5);
      const ripple = 0.55 + 0.45 * Math.sin(x * 0.0042 + z * 0.0031);
      h += 26 * k * k * ripple;
    }
  }
  // 水潭：往下凹
  if (sc.pond) {
    const p = sc.pond;
    const nd = pondNorm(p, x, z);
    if (nd < 1) {
      const k = 1 - nd;
      h -= p.depth * k * k;
    }
  }
  // 全局低频起伏：整张地图都有缓慢的丘陵，不留大片平地
  h += 24 * Math.sin(x * 0.0031) * Math.cos(z * 0.0037)
    + 14 * Math.sin(x * 0.0083 + 1.7) * Math.cos(z * 0.0061 - 0.5)
    + 7 * Math.sin((x + z) * 0.0131 + 0.8)
    + 28 * Math.sin(x * 0.0017 + 0.6) * Math.cos(z * 0.0021 + 1.1);
  // 地图边缘隆起成丘陵，四角不再平
  {
    const exN = Math.abs(x - W / 2) / (W / 2);
    const ezN = Math.abs(z - H / 2) / (H / 2);
    const edgeK = Math.max(exN, ezN);
    const ek = Math.max(0, (edgeK - 0.42) / 0.58);
    // 边缘起伏带噪声：有的地方抬高、有的地方低下去，不再是围一圈墙
    const wob = 0.35 + 0.65 * Math.sin(x * 0.0037 + z * 0.0029) * Math.cos(z * 0.0021 - x * 0.0013);
    h += 44 * ek * ek * wob;
  }
  for (const b of state.rocks) {
    const r = Math.hypot(x - b.x, z - b.z);
    // 石头只做很缓的隆起，避免地面被顶成尖包
    if (r < b.r * 1.4) {
      const k = Math.max(0, 1 - r / (b.r * 1.4));
      h += b.h * 0.25 * k * k;
    }
  }
  return h;
}

// 区域判断：草地 / 雪地 / 土 / 岩
// 不规则区域的归一化距离：<1 在区域内，边界随角度起伏
function blobNorm(def, x, z, scale = 1) {
  const rx = (def.rx || 0.2) * W * scale;
  const rz = (def.rz || 0.2) * H * scale;
  const dx = (x - def.x * W) / rx;
  const dz = (z - def.z * H) / rz;
  const d = Math.hypot(dx, dz);
  const th = Math.atan2(dz, dx);
  const w = 1 + (def.wave || 0) * (Math.sin(th * 3 + 1.7) * 0.6 + Math.sin(th * 5 - 0.9) * 0.4);
  return d / Math.max(0.35, w);
}

function pondNorm(p, x, z) {
  const dx = (x - p.x * W) / p.r;
  const dz = (z - p.z * H) / p.r;
  const d = Math.hypot(dx, dz);
  const th = Math.atan2(dz, dx);
  const w = 1 + (p.wave || 0) * (Math.sin(th * 3 + 0.6) * 0.6 + Math.sin(th * 5 + 2.1) * 0.4);
  return d / Math.max(0.4, w);
}

export function zoneAt(state, x, z) {
  const sc = state.scene;
  if (sc.snow && blobNorm(sc.snow, x, z) < 1) return 'snow';
  if (sc.cave && blobNorm(sc.cave, x, z) < 1) return 'rock';
  if (sc.pond && pondNorm(sc.pond, x, z) < 1.75) return 'marsh';
  if (sc.sand && blobNorm(sc.sand, x, z) < 1) return 'sand';
  if (sc.dirt && blobNorm(sc.dirt, x, z) < 1) return 'dirt';
  return 'grass';
}

// s.h 是「世界绝对高度」：地形本身有起伏，山坡顶能到 280 以上。
// 所以「有没有爬高」必须减掉脚下地面。旧写法直接拿 s.h 比阈值，
// 等于站在山上就算爬上去了——地面天敌看不见你、鸟影也砸不到你，
// 整个威胁系统在山地直接失效，而山地占了大半张图。
export function climbH(state, s) {
  return Math.max(0, s.h - groundH(state, s.x, s.z));
}

export function groundNormal(state, x, z) {
  const e = 6;
  const hx = groundH(state, x + e, z) - groundH(state, x - e, z);
  const hz = groundH(state, x, z + e) - groundH(state, x, z - e);
  const nx = -hx / (2 * e);
  const nz = -hz / (2 * e);
  const l = Math.hypot(nx, nz, 1);
  return { x: nx / l, y: 1 / l, z: nz / l };
}

/* ---------------- 数值 ---------------- */

export function computeStats(formId, mutations) {
  const f = FORMS[formId];
  const s = { ...f.stats, passive: f.passive || null, passiveText: f.passiveText || '', extraLastStand: 0, biomassMul: 1, webRadius: 1, webCdMul: 1, preyMul: 1 };
  const buff = FORM_BUFFS[formId];
  const list = buff ? [buff, ...mutations] : mutations;
  for (const m of list) {
    for (const [k, v] of Object.entries(m.mods)) {
      if (k === 'webMax' || k === 'extraLastStand') s[k] = (s[k] || 0) + v;
      else if (k === 'biomass') s.biomassMul *= 1 + v;
      else if (k === 'webRadius') s.webRadius *= 1 + v;
      else if (k === 'webCdMul') s.webCdMul *= 1 + v;
      else if (k === 'preyMul') s.preyMul *= 1 + v;
      else if (k === 'hazardMul' || k === 'fragile') s[k] = v;
      else if (k === 'shield') s.shield = Math.min(0.8, (s.shield || 0) + v);
      else if (k === 'devour') s.devour = (s.devour || 0) + v;
      else s[k] = (s[k] || 0) * (1 + v);
    }
  }
  s.speed = Math.max(45, s.speed);
  s.hp = Math.max(24, s.hp);
  s.attack = Math.max(3, s.attack);
  s.range = Math.max(18, s.range);
  s.stealth = clamp(s.stealth, 0.05, 0.98);
  s.strikeCd = clamp(s.strikeCd, 0.16, 2);
  s.size = s.size || 1;
  return s;
}

/* ---------------- 光点 ---------------- */
// 白 / 蓝 / 黄 / 紫 / 橙：越往后越稀有、给得越多、颗粒略大，
// 但整体都保持细小颗粒的尺度（最大也只有基础颗粒的 1.15 倍）。
const ORB_TIERS = [
  { v: 1, color: 0xf4f8ff, w: 44, s: 0.55 },
  { v: 2, color: 0x54b4ff, w: 28, s: 0.7 },
  { v: 3, color: 0xffd24a, w: 16, s: 0.85 },
  { v: 5, color: 0xa86bff, w: 8, s: 1.0 },
  { v: 8, color: 0xff7a2a, w: 4, s: 1.15 }
];
function pickOrbTier(rand) {
  const total = ORB_TIERS.reduce((a, t) => a + t.w, 0);
  let r = rand() * total;
  for (const t of ORB_TIERS) {
    r -= t.w;
    if (r <= 0) return t;
  }
  return ORB_TIERS[0];
}
function makeOrb(rand, x, z, h) {
  const tier = pickOrbTier(rand);
  return { x, z, h, value: tier.v, color: tier.color, size: tier.s, tier: ORB_TIERS.indexOf(tier), dead: false, t: 0, bob: rand() * 6.28 };
}
/* ---------------- 开局 ---------------- */

export function createRun(seed = Date.now()) {
  const rand = mulberry32(seed);
  const scene = SCENE;
  const envs = [];
  const pool = [...ENV_MODS];
  for (let i = 0; i < 2 && pool.length; i++) envs.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  const mods = { speedMul: 1, webMul: 1, preyMul: 1, biomassMul: 1, cdMul: 1 };
  for (const e of envs) {
    if (e.preyMul) mods.preyMul *= e.preyMul;
    if (e.webMul) mods.webMul *= e.webMul;
    if (e.speedMul) mods.speedMul *= e.speedMul;
    if (e.biomassMul) mods.biomassMul *= e.biomassMul;
    if (e.cdMul) mods.cdMul *= e.cdMul;
  }

  const rocks = [];
  {
    const cv = scene.cave;
    const caveX = cv ? cv.x * W : -1e9;
    const caveZ = cv ? cv.z * H : -1e9;
    let placed = 0;
    for (let tries = 0; placed < scene.rockCount && tries < scene.rockCount * 12; tries++) {
      const a = rand() * Math.PI * 2;
      const rad = 220 + rand() * 700;
      const x = clamp(W / 2 + Math.cos(a) * rad * 1.15, 200, W - 320);
      const z = clamp(H / 2 + Math.sin(a) * rad, 200, H - 200);
      // 洞里和洞口前场不放散石，免得把石门洞堵住
      if (cv && Math.hypot(x - caveX, z - caveZ) < 560) continue;
      rocks.push({ x, z, r: 90 + rand() * 110, h: 70 + rand() * 90, seed: rand() * 100 });
      placed++;
    }
  }
  // 花茎先让开石头：从石缝里长出来的花茎会穿模
  const plants = [];
  for (let i = 0; i < scene.plantCount; i++) {
    let px = W / 2;
    let pz = H / 2;
    for (let k = 0; k < 16; k++) {
      const a = rand() * Math.PI * 2;
      const rad = 260 + rand() * 760;
      px = clamp(W / 2 + Math.cos(a) * rad, 140, W - 260);
      pz = clamp(H / 2 + Math.sin(a) * rad * 0.8, 140, H - 140);
      if (rocks.every((r) => Math.hypot(px - r.x, pz - r.z) > r.r * 1.25 + 30)) break;
    }
    plants.push({
      x: px,
      z: pz,
      r: 10 + rand() * 5,
      h: 150 + rand() * 120,
      type: rand() < 0.25 ? 'twig' : 'flower',
      seed: rand() * 100
    });
  }
  const wall = { x: W - scene.wallPad, zMin: 150, zMax: H - 150, h: scene.wallHeight };

  // 地面光点：靠近就吸收，是「长大的第二条路」（位置和高度在 state 建好后填）
  const orbs = [];

  const stats = computeStats('hatchling', []);
  const state = {
    seed,
    rand,
    scene,
    terrain: { name: scene.name, dark: false },
    envs,
    mods,
    plants,
    rocks,
    wall,
    time: 0,
    hunger: 72,
    mig: { a: 0.5, t: 14 },
    phase: 'playing',
    biomass: 0,
    totalBiomass: 0,
    mutations: [],
    formId: 'hatchling',
    stats,
    stage: 0,
    egg: false,
    extracted: false,
    lastSize: 1,
    pendingEvolve: null,
    evolved: 0,
    preyTimer: 0,
    // —— 压力系统 ——
    combo: 0,          // 连吃计数器（受伤清零）
    comboT: 0,
    event: null,       // 正在进行的威胁事件
    eventTimer: THREAT.firstDelay,
    predSpawnCd: 0,    // 天敌重生冷却
    spider: {
      // 出生点放在地图中部的草地，开局第一眼是暖色草坡，不是雪原/沙丘的边界
      x: W * 0.52,
      z: H * 0.46,
      h: 0,
      vx: 0,
      vz: 0,
      angle: 0,
      aimX: 1,
      aimZ: 0,
      hp: stats.hp,
      maxHp: stats.hp,
      stealth: false,
      stealthT: 0,
      strikeCd: 0,
      webCd: 0,
      dashT: 0,
      dashVX: 0,
      dashVZ: 0,
      surf: null,
      surfAng: 0,
      landLock: 0,
      biteCd: 0,
      charge: 0,
      legsLost: 0,
      lastStand: 0,
      hurtT: 0,
      sinceHurt: 0,
      normal: { x: 0, y: 1, z: 0 }
    },
    prey: [],
    predators: [],
    webs: [],
    fx: [],
    texts: [],
    shake: 0
  };
  // 出生点：在草地里的几个候选点里挑一个，避开石头、水潭和洞穴
  {
    const clear = (x, z) => state.rocks.every((r) => Math.hypot(x - r.x, z - r.z) > r.r * 1.7 + 120);
    const candidates = [
      [0.56, 0.46], [0.5, 0.44], [0.6, 0.5], [0.44, 0.4],
      [0.58, 0.38], [0.47, 0.52], [0.36, 0.44], [0.64, 0.44]
    ];
    let pick = { x: W * 0.52, z: H * 0.42 };
    for (const [nx, nz] of candidates) {
      const x = W * nx;
      const z = H * nz;
      if (zoneAt(state, x, z) !== 'grass') continue;
      if (state.scene.pond) {
        const p = state.scene.pond;
        if (Math.hypot(x - p.x * W, z - p.z * H) < p.r * 1.3) continue;
      }
      if (!clear(x, z)) continue;
      pick = { x, z };
      break;
    }
    state.spider.x = pick.x;
    state.spider.z = pick.z;
  }
  // 巢穴：出生点附近找一块空地，休息时回血回饱食；避开石头和洞穴
  {
    const cand = [[220, -180], [180, 200], [-220, 180], [250, 40], [-200, -200], [260, -60]];
    let nest = { x: clamp(state.spider.x + 220, 100, W - 100), z: clamp(state.spider.z - 180, 100, H - 100) };
    for (const [dx, dz] of cand) {
      const nx = clamp(state.spider.x + dx, 140, W - 140);
      const nz = clamp(state.spider.z + dz, 140, H - 140);
      if (zoneAt(state, nx, nz) === 'rock') continue;
      if (rocks.some((r) => Math.hypot(nx - r.x, nz - r.z) < r.r * 1.9 + 80)) continue;
      nest = { x: nx, z: nz };
      break;
    }
    state.nest = nest;
  }
  spawnPrey(state, 5, true, true);
  spawnPrey(state, 4, false, false);
  spawnPredator(state, scene.predator);
  // 光点：位置定好后再按地形算高度；颜色/大小/价值按稀有度分级
  for (let i = 0; i < 140; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 260 + rand() * 1000;
    const ox = clamp(W / 2 + Math.cos(a) * rad, 120, W - 120);
    const oz = clamp(H / 2 + Math.sin(a) * rad, 120, H - 120);
    orbs.push(makeOrb(rand, ox, oz, Math.max(0, groundH(state, ox, oz))));
  }
  state.orbs = orbs;
  return state;
}

function edgePos(rand) {
  const side = Math.floor(rand() * 4);
  const m = 80;
  if (side === 0) return { x: m + rand() * (W - m * 2), z: m };
  if (side === 1) return { x: W - m, z: m + rand() * (H - m * 2) };
  if (side === 2) return { x: m + rand() * (W - m * 2), z: H - m };
  return { x: m, z: m + rand() * (H - m * 2) };
}

export function spawnPrey(state, n = 1, onlyEdible = false, nearCenter = false) {
  const { rand, scene, stats } = state;
  const edibleList = scene.prey.filter((id) => PREY[id].size <= (stats?.size ?? 1));
  for (let i = 0; i < n; i++) {
    let id;
    if (onlyEdible && edibleList.length) id = edibleList[Math.floor(rand() * edibleList.length)];
    else id = scene.prey[Math.floor(rand() * scene.prey.length)];
    const def = PREY[id];
    let p;
    if (def.flock) {
      // 群居猎物：优先生成在同类附近，形成虫群
      const mates = state.prey.filter((q) => q.type === id && !q.dead);
      if (mates.length) {
        const m0 = mates[Math.floor(rand() * mates.length)];
        p = { x: m0.x + (rand() - 0.5) * 260, z: m0.z + (rand() - 0.5) * 260 };
      }
    }
    if (!p) p = nearCenter ? { x: W / 2 + (rand() - 0.5) * 1100, z: H / 2 + (rand() - 0.5) * 700 } : edgePos(rand);
    // 右侧那面墙 x = W - 160、高 420，只有 z 在 150..H-150 之外才能绕过去。
    // 猎物按 edgePos 会刷到 x 最多 3120，也就是墙背面——玩家看得见、直线走不过去，
    // 会一直追着一只看不见路的虫子撞墙。把猎物刷在墙内侧，别制造这种幽灵目标。
    const wallX = state.wall ? state.wall.x - 46 : W - 70;
    const x = clamp(p.x, 50, Math.min(W - 70, wallX));
    const z = clamp(p.z, 50, H - 50);
    const flying = id === 'fly' || id === 'moth';
    state.prey.push({
      type: id,
      def,
      x,
      z,
      h: flying ? (id === 'fly' ? 24 + rand() * 26 : 48 + rand() * 34) : groundH(state, x, z),
      vx: 0,
      vz: 0,
      vy: 0,
      hp: def.hp,
      stuck: false,
      web: null,
      edible: def.size <= (stats?.size ?? 1),
      wanderT: rand() * 2,
      wob: rand() * 6.28
    });
  }
}

export function spawnPredator(state, type) {
  const def = PREDATORS[type] || PREDATORS.mantis;
  const p = edgePos(state.rand);
  // 同 spawnPrey：别刷到墙背面去，否则天敌永远走不到你身边，威胁等于不存在
  if (state.wall) p.x = Math.min(p.x, state.wall.x - 46);
  state.predators.push({
    type,
    def,
    x: p.x,
    z: p.z,
    h: def.flying ? 130 : groundH(state, p.x, p.z),
    vx: 0,
    vz: 0,
    hp: def.hp,
    maxHp: def.hp,
    attackCd: 0,
    state: 'idle',
    wanderT: state.rand() * 2,
    wanderDir: state.rand() * 6.28,
    chaseT: 0,
    calm: 2.5, // 新刷出来的天敌先懵 2.5 秒，避免在玩家脸上凭空出现就咬
    hurtT: 0,
    pounceHit: 0
  });
}

function text(state, str, x, z, h, color = '#eaf6ee') {
  state.texts.push({ str, x, z, h, t: 1.1, color });
}

export function giveBio(state, amount, at) {
  // 连吃：短时间内连续进食有倍率加成
  state.combo = (state.combo || 0) + 1;
  // 窗口从 2.6 放到 3.2 秒：旧值在 42 只猎物散在 3200×2200 的图上根本连不起来，
  // 等于一个永远触发不了的倍率。3.2 秒约等于「吃到一只后立刻扑向最近的一只」。
  state.comboT = 3.2;
  const comboMul = Math.min(2, 1 + 0.2 * (state.combo - 1));
  const gain = amount * state.stats.biomassMul * state.mods.biomassMul * comboMul * (1 + (state.stats.devour || 0));
  state.biomass += gain;
  state.totalBiomass += gain;
  // 吃一口回饱食度：从「9 + 价值×0.9」降到「5 + 价值×0.7」。
  // 旧值一只瓢虫回 11.7，等于一次进食顶 26 秒饱食，而衰减只有 0.45/s——
  // 结果就是随缘吃一口就永远饿不死，饥饿这个 sink 形同不存在。
  // 新值按下表反推：瓢虫(3)5.6 / 蝇(4)7.8 / 蝉(6)9.2 / 甲虫(10)12，
  // 衰减 0.45/s 意味着「平均 12 秒吃一只」刚好打平——猎杀节奏慢下来就会开始掉。
  state.hunger = Math.min(100, (state.hunger ?? 72) + 5 + amount * 0.7);
  if (gain >= 1) {
    state.fx.push({ type: 'pop', x: at.x, z: at.z, h: at.h || 0, t: 0.5 });
    const label = state.combo > 1 ? `+${Math.round(gain)} x${state.combo}` : `+${Math.round(gain)}`;
    text(state, label, at.x, at.z, (at.h || 0) + 18, state.combo > 1 ? '#ffe08a' : '#9df7c0');
  }
}

/* ---------------- 攻击 / 布网 ---------------- */

export function tryStrike(state) {
  const s = state.spider;
  const st = state.stats;
  if (s.strikeCd > 0 || s.landLock > 0) return;
  s.strikeCd = st.strikeCd * state.mods.cdMul;
  s.attackT = 0.35;
  // 命中了没有，交给主循环放音效判断。挥空和命中必须是两种声音，
  // 否则玩家分不清「没打出去」和「打空了」。
  let hitCount = 0;

  let aimX = s.aimX;
  let aimZ = s.aimZ;
  let best = null;
  let bd = st.range * 2.2;
  for (const p of state.prey) {
    if (!p.edible || p.dead) continue;
    const dd = dist2(p, s);
    if (dd < bd && Math.abs(p.h - s.h) < 70) {
      bd = dd;
      best = p;
    }
  }
  if (best) {
    const dx = best.x - s.x;
    const dz = best.z - s.z;
    const l = Math.hypot(dx, dz) || 1;
    aimX = dx / l;
    aimZ = dz / l;
  }

  const cx = s.x + aimX * st.range * 0.6;
  const cz = s.z + aimZ * st.range * 0.6;
  const rr = st.range * 0.95 + 8;
  // 高处俯击：站在花茎 / 石头 / 墙的高处出手，对猎物 1.6 倍伤害。
  // 这是「爬高」唯一的正收益。旧版本爬上去只有罚——螳螂够不到你，但地面猎物也吃不到，
  // 玩家没有理由上去。现在上门槛变成「用一段没猎物的路，换一次更狠的扑杀」。
  // 离地 50 以上：站上石顶、爬到花茎一半都够得着。
  const high = climbH(state, s) > 50;
  const ambush = st.passive === 'ambush' && s.stealthT > 1.1;
  const dmg = (st.attack + (state.bonusAtk || 0)) * (ambush ? 3 : 1) * (high ? 1.3 : 1);
  const burstAtk = state.burstT > 0 ? 1.25 : 1;
  const preyDmg = (st.attack + (state.bonusAtk || 0)) * (ambush ? 3 : 1) * (high ? 1.6 : 1) * burstAtk;
  if (ambush) s.stealthT = 0;
  state.fx.push({ type: 'slash', x: cx, z: cz, h: s.h, r: rr, t: 0.2 });

  for (const p of state.prey) {
    if (p.dead) continue;
    if (Math.hypot(p.x - cx, p.z - cz, p.h - s.h) > rr + p.def.r) continue;
    if (!p.edible) {
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const l = Math.hypot(dx, dz) || 1;
      p.vx += (dx / l) * 200;
      p.vz += (dz / l) * 200;
      text(state, '咬不动', p.x, p.z, p.h + 14, '#ff9d6b');
      if (p.def.armor) damageSpider(state, 3, p);
      continue;
    }
    // 伤害按「体型差 × 猎物形态」结算：
    // 比猎物大一级 → 1.35 倍；同级 → 1 倍；硬壳（armor）再 ×0.8。
    // 这样「长大」和「挑软的吃」都变成有数字依据的决策，而不是只看能不能吃。
    const sizeGap = st.size - (p.def.size || 1);
    const sizeMul = sizeGap >= 1 ? 1.35 : sizeGap === 0 ? 1 : 0.7;
    const formMul = p.def.armor ? 0.8 : 1;
    const hitDmg = preyDmg * sizeMul * formMul;
    p.hp -= hitDmg;
    hitCount++;
    if (p.hp <= 0) {
      p.dead = true;
      giveBio(state, p.def.value, p);
      state.fx.push({ type: 'burst', x: p.x, z: p.z, h: p.h, t: 0.4 });
    } else {
      p.hurtT = 0.25;
      text(state, `-${Math.round(hitDmg)}`, p.x, p.z, p.h + 16, '#ffe08a');
    }
  }
  for (const d of state.predators) {
    if (d.dead) continue;
    if (Math.hypot(d.x - cx, d.z - cz, d.h - s.h) < rr + 22) {
      d.hp -= dmg;
      d.hurtT = 0.15;
      hitCount++;
      if (d.hp <= 0) {
        d.dead = true;
        giveBio(state, d.def.value, d);
        text(state, `击杀 ${d.def.name}`, d.x, d.z, d.h + 20, '#ffd27a');
      }
    }
  }
  if (st.dash > 26 && !s.surf) {
    s.dashT = 0.14;
    s.dashVX = aimX * st.dash / 0.14;
    s.dashVZ = aimZ * st.dash / 0.14;
    if (st.passive === 'hardLanding') s.landLock = 0.35;
  }
  state.strikeSeq = (state.strikeSeq || 0) + 1;
  state.strikeHit = hitCount > 0;
}

export function tryWeb(state) {
  const s = state.spider;
  const st = state.stats;
  if (st.webMax <= 0 || s.webCd > 0) return false;
  const wide = st.passive === 'webWide';
  s.webCd = (wide ? 0.34 : 0.45) * (st.webCdMul || 1);
  state.webs.push({
    x: clamp(s.x + s.aimX * 80, 30, W - 30),
    z: clamp(s.z + s.aimZ * 80, 30, H - 30),
    h: s.h,
    r: (58 + st.range * 0.45) * (st.webRadius || 1) * (wide ? 1.35 : 1),
    strength: (st.webStrength + (state.bonusWeb || 0)) * state.mods.webMul,
    rot: state.rand() * 3
  });
  while (state.webs.length > Math.round(st.webMax)) state.webs.shift();
  state.webSeq = (state.webSeq || 0) + 1;
  return true;
}

function damageSpider(state, dmg, from) {
  const s = state.spider;
  if (s.hurtT > 0.3) return;
  const taken = dmg * (1 - (state.stats.shield || 0)) * (state.stats.fragile ? 1.35 : 1);
  s.hp -= taken;
  s.hurtT = 0.5;
  s.sinceHurt = 0;
  // 记下「最近一次伤害来自谁」：结算页要靠它说清死因。
  // 旧版本所有死法都写「被天敌吃掉」，饿死也这么写——真人测试时根本没法复盘。
  state.lastHurtAt = state.time;
  state.lastHurtBy = from && from.def && from.def.name ? from.def.name : '鸟影';
  // 挨打就断连吃：连吃是高收益暴走，代价就是「一被咬就归零」。
  state.combo = 0;
  state.comboT = 0;
  state.shake = Math.max(state.shake, 7);
  text(state, `-${Math.round(taken)}`, s.x, s.z, s.h + 26, '#ff8b8b');
  if (from) {
    const dx = s.x - from.x;
    const dz = s.z - from.z;
    const l = Math.hypot(dx, dz) || 1;
    s.vx += (dx / l) * 240;
    s.vz += (dz / l) * 240;
  }
  if (state.stats.passive === 'shock') {
    for (const d of state.predators) {
      if (d.dead || dist2(d, s) > 170) continue;
      const dx = d.x - s.x;
      const dz = d.z - s.z;
      const l = Math.hypot(dx, dz) || 1;
      d.vx += (dx / l) * 420;
      d.vz += (dz / l) * 420;
      d.attackCd = 1.3;
      d.state = 'idle';
    }
  }
}

/* 石头 / 洞壁是实心的：把物体推出去，并抵消朝里的速度，避免穿模 */
function resolveSolid(state, o, pad = 12, climbRocks = false) {
  const push = (cx, cz, rr, soft = 1) => {
    const dx = o.x - cx;
    const dz = o.z - cz;
    const d = Math.hypot(dx, dz);
    if (d < rr && d > 0.001) {
      const k = (rr - d) / d;
      o.x += dx * k;
      o.z += dz * k;
      const vn = (o.vx * dx + o.vz * dz) / d;
      if (vn < 0) {
        o.vx -= (vn * dx * soft) / d;
        o.vz -= (vn * dz * soft) / d;
      }
    }
  };
  if (!climbRocks) for (const r of state.rocks) push(r.x, r.z, (r.visR || r.r * 0.55) * 0.95 + pad);
  // 山头的裸岩露头（渲染层登记进来的）
  for (const r of state.solids || []) push(r.x, r.z, r.r * 0.8 + pad);
  const cv = state.scene.cave;
  if (cv) {
    const cx = cv.x * W;
    const cz = cv.z * H;
    const dx = o.x - cx;
    const dz = o.z - cz;
    const d = Math.hypot(dx / 380, dz / 300);
    const ang = Math.atan2(dz, dx);
    // 北门那一小段角度留空，其余是石壁
    const doorGap = Math.abs(Math.atan2(Math.sin(ang + Math.PI / 2), Math.cos(ang + Math.PI / 2))) < 0.4;
    if (!doorGap && d > 0.9 && d < 1.08) {
      const target = d > 0.92 ? 1.09 : 0.88;
      const k = target / Math.max(0.001, d);
      o.x = cx + dx * k;
      o.z = cz + dz * k;
      o.vx *= 0.3;
      o.vz *= 0.3;
    }
  }
}

/* ---------------- 进化 ---------------- */

export function formOptions(state) {
  return FORMS[state.formId].next.map((id) => FORMS[id]);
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

export function mutationOptions(state, n = 3) {
  const picked = [];
  // 旧代码只抽 tag === 'any'，而 data.js 里 16 条突变有 8 条是 web / hunt，
  // 于是「丝腺肥大」「复眼增生」这些从来没进过任何一局——写在那，跑不到。
  // 改成按族系给池子：结网系抽 web + any，游猎系抽 hunt + any。
  // 这样三选一对玩家当前打法都有意义，而不是丢一张「你选了也用不上」的牌。
  const fam = FORMS[state.formId].family;
  const inPool = (m) => m.tag === 'any' || (fam !== 'any' && m.tag === fam);
  const weighted = MUTATIONS.filter((m) => inPool(m) && !state.mutations.find((x) => x.id === m.id));
  while (picked.length < n && weighted.length) {
    let total = 0;
    for (const m of weighted) total += RARITY_WEIGHT[m.rarity];
    let r = state.rand() * total;
    let idx = 0;
    for (; idx < weighted.length; idx++) {
      r -= RARITY_WEIGHT[weighted[idx].rarity];
      if (r <= 0) break;
    }
    picked.push(weighted.splice(Math.min(idx, weighted.length - 1), 1)[0]);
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

/* ---------------- 攀爬 ---------------- */

function attachPlant(state, plant) {
  const s = state.spider;
  s.surf = { kind: 'plant', plant, ang: Math.atan2(s.z - plant.z, s.x - plant.x) };
  // 花茎长在什么地方，就从那里的地面上开始爬——不能写死 10，
  // 山坡上的花地面本身就 200 多高，写死 10 等于把你塞进土里。
  const base = Math.max(0, groundH(state, plant.x, plant.z));
  s.h = Math.max(s.h, base + 10);
  s.vx = 0;
  s.vz = 0;
  text(state, '爬上花茎', s.x, s.z, s.h + 24, '#9df7c0');
}

function attachWall(state) {
  const s = state.spider;
  const wall = state.wall || { x: W + 600, zMin: 0, zMax: 0, h: 0 };
  s.surf = { kind: 'wall' };
  s.x = wall.x - 18;
  s.z = clamp(s.z, wall.zMin + 20, wall.zMax - 20);
  s.vx = 0;
  s.vz = 0;
  const base = Math.max(0, groundH(state, s.x, s.z));
  s.h = Math.max(s.h, base + 10);
  text(state, '爬上墙', s.x, s.z, s.h + 24, '#9df7c0');
}

function attachRock(state, rock) {
  const s = state.spider;
  s.surf = { kind: 'rock', rock, ang: Math.atan2(s.z - rock.z, s.x - rock.x) };
  s.vx = 0;
  s.vz = 0;
  const base = Math.max(0, groundH(state, s.x, s.z));
  s.h = Math.max(s.h, base + 8);
  text(state, '爬上石头', s.x, s.z, s.h + 24, '#9df7c0');
}

function detach(state) {
  const s = state.spider;
  s.surf = null;
  s.onRock = null;
  s.climbCd = 0.5;
  s.h = Math.max(0, groundH(state, s.x, s.z));
}

/* ---------------- 威胁事件 ---------------- */

// 鸟影俯冲：3D 版原本没有任何环境威胁，整局只有一只打不死你的螳螂。
// 这套事件解决「session loop 缺张力」——玩家必须在 2.2 秒内决定：跑出去、还是爬上高处/钻洞。
function startEvent(state) {
  const s = state.spider;
  // 落点取玩家当前位置 + 40 的随机偏移：不提前量，逼玩家「现在就走」而不是原地等
  const a = state.rand() * Math.PI * 2;
  const x = clamp(s.x + Math.cos(a) * 40, 60, W - 60);
  const z = clamp(s.z + Math.sin(a) * 40, 60, H - 60);
  state.event = {
    type: 'hawk',
    x,
    z,
    // 落点地高在这里算一次存下来，渲染层直接用来贴地放警戒环
    h: Math.max(0, groundH(state, x, z)),
    r: THREAT.radius,
    warn: THREAT.warn,
    t: THREAT.warn
  };
  text(state, '鸟影掠过——爬高或进洞！', s.x, s.z, s.h + 42, '#ffcf6b');
}

function updateEvent(state, dt) {
  const ev = state.event;
  ev.t -= dt;
  // 落点缓慢追着玩家走（55%/秒，和 2D 版鸟影同一口径）。
  // 不追的话，玩家一直在跑，2.2 秒能跑出 348 个单位 > 半径 175，
  // 事件就变成「只要你在走路就永远打不到你」——等于没有威胁。
  const s = state.spider;
  const k = Math.min(1, dt * 0.55);
  ev.x += (s.x - ev.x) * k;
  ev.z += (s.z - ev.z) * k;
  ev.h = Math.max(0, groundH(state, ev.x, ev.z));
  if (ev.t > 0) return;
  const inBlast = Math.hypot(s.x - ev.x, s.z - ev.z) < ev.r;
  // 三种躲法，都跟已有系统挂钩，不新增按键：
  // 跑出半径 / 离地 110 以上（跟「螳螂够不到」同一条阈值）/ 拟态 / 洞里
  const safe = state.inCave || climbH(state, s) > 100 || s.stealth;
  if (inBlast && !safe) {
    damageSpider(state, THREAT.damage, null);
    text(state, '被叼住！', s.x, s.z, s.h + 34, '#ff8b8b');
  } else if (inBlast) {
    text(state, '躲过', s.x, s.z, s.h + 34, '#9df7c0');
  }
  state.fx.push({ type: 'burst', x: ev.x, z: ev.z, h: ev.h, t: 0.5 });
  state.shake = Math.max(state.shake, 9);
  state.event = null;
  // hazardMul：诱饵（lure）词条的代价是「事件更快」。这个字段以前只写不读，
  // 等于诱饵是纯收益牌——+25% 猎物还没有任何代价。
  const hm = Math.max(0.5, state.stats.hazardMul || 1);
  state.eventTimer = Math.max(THREAT.minGap, THREAT.baseGap - state.time * THREAT.shrink) / hm;
}

/* ---------------- 主循环 ---------------- */

export function update(state, dt, input) {
  if (state.phase !== 'playing') return;
  dt = Math.min(dt, 0.05);
  state.time += dt;

  // 巢穴 / 洞穴：贴着不动就会回血回饱食；洞里恢复更快，但被堵在里面也更危险
  {
    const sp = state.spider;
    const still = Math.hypot(sp.vx || 0, sp.vz || 0) < 18;
    let atHome = false;
    if (state.nest) atHome = Math.hypot(sp.x - state.nest.x, sp.z - state.nest.z) < 80;
    let inCave = false;
    const cv = state.scene.cave;
    if (cv) {
      const dx = (sp.x - cv.x * W) / Math.max(1, cv.rx * W * 0.86);
      const dz = (sp.z - cv.z * H) / Math.max(1, cv.rz * H * 0.86);
      inCave = dx * dx + dz * dz < 1;
    }
    state.inCave = inCave;
    if ((atHome || inCave) && still) sp.restT = (sp.restT || 0) + dt;
    else sp.restT = 0;
    state.resting = sp.restT > 1.1;
    if (state.resting) {
      // 巢穴只回血，不回饱食；而且饿着的时候连血也回不了。
      // 旧版本这里额外 +2.2/s 回饱食（洞里 3.4/s），于是「回巢待着」同时解决
      // 饥饿和血量——饥饿这个 sink 变成白拿，整条「必须持续猎杀」的压力不存在。
      // 现在的规则：吃东西是唯一补饱食的途径，饱食为 0 时身体修不了，只能去吃。
      if (state.hunger > 0) sp.hp = Math.min(sp.maxHp, sp.hp + dt * (inCave ? 8.5 : 4.5));
    }
  }
  // 饥饿：随时间掉，掉到 0 会持续掉血；吃饱有轻微加速
  // 衰减 0.45/s（满 100 掉到 0 是 222 秒）。这个值不单独看，要和「吃一口回多少」一起算：
  // 一只虫回 5.6-12，所以「平均 12 秒吃一只」刚好打平。猎杀节奏一慢就会往下掉，
  // 但正常打不会永远贴在 0——贴在 0 意味着玩家一直在挨饿掉血，那不是压力，是惩罚。
  state.hunger = Math.max(0, (state.hunger ?? 72) - dt * 0.36);
  state.mig.t -= dt;
  if (state.mig.t <= 0) {
    state.mig.t = 14 + state.rand() * 12;
    state.mig.a += (state.rand() - 0.5) * 2.2;
  }
  state.comboT = Math.max(0, (state.comboT || 0) - dt);
  if (state.comboT <= 0) state.combo = 0;
  if (state.hunger <= 0) {
    // 1.4 → 2.2：饿死从 63 秒缩到 40 秒。旧值给了太多「放着不管也没事」的余量
    state.spider.hp = Math.max(0, state.spider.hp - dt * 2.2);
    if (!state.hungryWarn || state.time - state.hungryWarn > 6) {
      state.hungryWarn = state.time;
      text(state, '饿了', state.spider.x, state.spider.z, state.spider.h + 30, '#ffb27a');
    }
  }
  const s = state.spider;
  const st = state.stats;
  const wall = state.wall || { x: W + 600, zMin: 0, zMax: 0, h: 0 };

  s.strikeCd = Math.max(0, s.strikeCd - dt);
  s.webCd = Math.max(0, s.webCd - dt);
  s.hurtT = Math.max(0, s.hurtT - dt);
  s.landLock = Math.max(0, s.landLock - dt);
  s.biteCd = Math.max(0, (s.biteCd || 0) - dt);
  s.attackT = Math.max(0, (s.attackT || 0) - dt);
  s.sinceHurt += dt;
  if (s.sinceHurt > 4 && s.hp > 0) s.hp = Math.min(s.maxHp, s.hp + 2.2 * dt);

  s.stealth = input.stealth && Math.hypot(s.vx, s.vz) < 50;
  s.stealthT = s.stealth ? (s.stealthT || 0) + dt : 0;

  // 优先用镜头相对方向（mx/mz），没有就退回四方向键
  const ax = input.mx !== undefined ? input.mx : (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const az = input.mz !== undefined ? input.mz : (input.down ? 1 : 0) - (input.up ? 1 : 0);

  // 贴着石头、朝着它按 W 顶住 0.2 秒才吸附，路过不会误触发
  if (!s.surf && !s.onRock && input.up && (s.climbCd || 0) <= 0) {
    let target = null;
    for (const r of state.rocks) {
      const d = Math.hypot(s.x - r.x, s.z - r.z);
      if (d > (r.visR || r.r * 0.62) + 12) continue;
      const dot = (((r.x - s.x) * (s.aimX || 0) + (r.z - s.z) * (s.aimZ || 0)) / (d || 1));
      if (dot > 0.1 || d < (r.visR || r.r * 0.62) * 0.7) {
        target = r;
        break;
      }
    }
    // 花茎不再可爬：爬上去只能靠 S 慢慢下来，实际手感是「上得去、下不来」。
    // 现在只保留岩石可攀爬（岩石有明确的顶面，翻上去能走下来）。
    // 只有真的被挡住（这一帧几乎没位移）才累计吸附时间：
    // 从旁边跑过花茎/石头不会被粘住往上爬
    const moved = Math.hypot(s.x - (s.prevX ?? s.x), s.z - (s.prevZ ?? s.z));
    if (target && moved < 3) s.blockT = (s.blockT || 0) + dt;
    else s.blockT = 0;
    if (target && s.blockT > 0.22) {
      attachRock(state, target);
      s.blockT = 0;
    }
  } else {
    s.blockT = 0;
  }

  if (s.surf && s.surf.kind === 'plant') {
    const plant = s.surf.plant;
    const climbSpd = 130;
    // 攀爬高度一律「地面高度 + 茎长」：plant.h 是离地高度，不是世界高度
    const base = Math.max(0, groundH(state, plant.x, plant.z));
    const topH = base + plant.h;
    if (input.up) s.h = Math.min(topH, s.h + climbSpd * dt);
    if (input.down) s.h = Math.max(base, s.h - climbSpd * dt);
    if (input.left) s.surf.ang -= 1.6 * dt;
    if (input.right) s.surf.ang += 1.6 * dt;
    s.x = plant.x + Math.cos(s.surf.ang) * (plant.r + 12);
    s.z = plant.z + Math.sin(s.surf.ang) * (plant.r + 12);
    s.angle = s.surf.ang + Math.PI / 2;
    s.normal = { x: Math.cos(s.surf.ang), y: 0, z: Math.sin(s.surf.ang) };
    if (s.h <= base + 0.5 && (input.down || az > 0)) detach(state);
    // 爬到顶再按上：跳到顶上的花/枝上，然后能继续爬或者掉下来
    if (s.h >= topH - 2 && input.up) {
      detach(state);
      s.x += s.aimX * 46;
      s.z += s.aimZ * 46;
      text(state, '翻下花顶', s.x, s.z, s.h + 20, '#9df7c0');
    }
    if (input.jump) detach(state);
  } else if (s.surf && s.surf.kind === 'wall') {
    const climbSpd = 130;
    const base = Math.max(0, groundH(state, s.x, s.z));
    const topH = base + wall.h;
    if (input.up) s.h = Math.min(topH, s.h + climbSpd * dt);
    if (input.down) s.h = Math.max(base, s.h - climbSpd * dt);
    if (input.left) s.z -= 120 * dt;
    if (input.right) s.z += 120 * dt;
    s.z = clamp(s.z, wall.zMin + 20, wall.zMax - 20);
    s.x = wall.x - 18;
    s.angle = -Math.PI / 2;
    s.normal = { x: -1, y: 0, z: 0 };
    if ((s.h <= base + 0.5 && (input.down || az > 0)) || input.jump) detach(state);
    if (s.h < topH && s.h > base && (input.down || input.up)) {
      // 还在墙上，正常
    }
  } else if (s.surf && s.surf.kind === 'rock') {
    const rock = s.surf.rock;
    const climbSpd = 120;
    const baseH = Math.max(0, groundH(state, rock.x, rock.z));
    // topPx 是视觉高度（离地），石顶的世界高度 = 地面 + 高度
    const topPx = baseH + Math.max(50, (rock.h || 90) * 0.55);
    const wantR = (rock.visR || rock.r * 0.55) * 0.92;
    // 吸附时从当前距离平滑贴近石面，不要一帧跳到表面
    if (s.surf.r === undefined) s.surf.r = Math.hypot(s.x - rock.x, s.z - rock.z);
    s.surf.r += (wantR - s.surf.r) * Math.min(1, dt * 6);
    if (input.up) s.h = Math.min(topPx, s.h + climbSpd * dt);
    if (input.down) s.h = Math.max(baseH, s.h - climbSpd * dt);
    if (input.left) s.surf.ang -= 1.5 * dt;
    if (input.right) s.surf.ang += 1.5 * dt;
    s.x = rock.x + Math.cos(s.surf.ang) * s.surf.r;
    s.z = rock.z + Math.sin(s.surf.ang) * s.surf.r;
    s.angle = s.surf.ang + Math.PI / 2;
    s.normal = { x: Math.cos(s.surf.ang), y: 0, z: Math.sin(s.surf.ang) };
    // 爬到顶再往上：直接站上石顶，不再向内瞬移一段
    if (s.h >= topPx - 2 && input.up) {
      s.surf = null;
      s.onRock = rock;
      s.climbCd = 0.6;
      s.h = topPx;
      s.vx = 0;
      s.vz = 0;
      text(state, '站上石顶', s.x, s.z, s.h + 20, '#9df7c0');
    }
    if ((s.h <= baseH + 1 && (input.down || az > 0)) || input.jump) detach(state);
  } else {
    let len = Math.hypot(ax, az);
    let nx = ax;
    let nz = az;
    if (len > 0) {
      nx /= len;
      nz /= len;
      s.aimX = nx;
      s.aimZ = nz;
      const target = Math.atan2(nz, nx);
      let diff = target - s.angle;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      // 转向更柔和：限速降低，且用缓动逼近
      const maxTurn = 9.5 * dt;
      s.angle += Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, dt * 10)));
    }
    let spdMul = 1;
    if (st.passive === 'relentless') {
      const moving = Math.hypot(s.vx, s.vz) > 30;
      s.charge = clamp((s.charge || 0) + (moving ? dt / 2.2 : -dt / 1.1), 0, 1);
      spdMul *= 1 + 0.32 * s.charge;
    }
    // 狼蛛冲锋：高速时留下拖影
    if (st.passive === 'relentless' && s.charge > 0.55 && Math.hypot(s.vx, s.vz) > 120) {
      s.trailT = (s.trailT || 0) + dt;
      if (s.trailT > 0.09) {
        s.trailT = 0;
        state.fx.push({ type: 'trail', x: s.x, z: s.z, h: s.h, t: 0.4, color: 0xffcf7a });
      }
    }
    if (s.landLock > 0) spdMul *= 0.45;
    if (s.stealth) spdMul *= 0.32;
    const hungerMul = state.hunger < 22 ? 0.72 : state.hunger < 45 ? 0.88 : state.hunger > 82 ? 1.06 : 1;
  const burstMul = state.burstT > 0 ? 1.25 : 1;
  const base = st.speed * state.mods.speedMul * spdMul * (1 - 0.045 * s.legsLost) * hungerMul * burstMul;

    if (s.dashT > 0) {
      s.dashT -= dt;
      s.x += s.dashVX * dt;
      s.z += s.dashVZ * dt;
      s.vx = s.dashVX * 0.3;
      s.vz = s.dashVZ * 0.3;
    } else {
      // 加速响应调高：原来 dt*6 的时间常数约 0.17 秒，转弯时会带着旧方向的
      // 速度滑出去一段，手感上就是「朝左右滑」。现在 0.06 秒内基本咬住输入方向。
      s.vx += (nx * base - s.vx) * Math.min(1, dt * 16);
      s.vz += (nz * base - s.vz) * Math.min(1, dt * 16);
      s.x += s.vx * dt;
      s.z += s.vz * dt;
    }
    const ghNow = Math.max(0, groundH(state, s.x, s.z));
    // 从石头/高处下来时平滑落下，别一帧砸到地面
    s.h = ghNow >= s.h ? ghNow : Math.max(ghNow, s.h - 320 * dt);
    s.normal = groundNormal(state, s.x, s.z);

    // 体积碰撞：花茎是实心圆柱，撞上去会被挡住，推得够狠就爬上去
    const bodyR = 14 + (st.size - 1) * 4;
    for (const plant of state.plants) {
      if (s.h > Math.max(0, groundH(state, plant.x, plant.z)) + plant.h) continue;
      const dx = s.x - plant.x;
      const dz = s.z - plant.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const minD = plant.r + bodyR;
      if (d < minD) {
        s.x = plant.x + (dx / d) * minD;
        s.z = plant.z + (dz / d) * minD;
        // 沿切线滑走，而不是把速度乘 0.2 吃掉。
        // 旧写法撞上花茎会「粘住」：你顶着圆柱走，速度每帧被砍到 20%，
        // 手感上就是「按键失灵」。现在把速度投影到切向，贴着滑过去。
        const px = dx / d;
        const pz = dz / d;
        const vn = s.vx * px + s.vz * pz;
        if (vn < 0) {
          s.vx -= vn * px;
          s.vz -= vn * pz;
        }
        s.vx *= 0.94;
        s.vz *= 0.94;
      }
    }
    // 边界墙已经不渲染了（地图边缘靠雾收），这里不能继续挡：
    // 否则地图右侧会有一条看不见的墙，玩家走过去会被凭空拦住。
    // 上墙（attachWall）随之成为死代码，保留函数但不再触发。
  }

  s.x = clamp(s.x, 24, W - 24);
  s.z = clamp(s.z, 24, H - 24);

  // 水潭不能走进去：地形低于水面就慢慢推回岸边，不是瞬移
  if (!s.surf && state.scene.pond) {
    const gh = groundH(state, s.x, s.z);
    if (gh < -10) {
      const p = state.scene.pond;
      const dx = s.x - p.x * W;
      const dz = s.z - p.z * H;
      const l = Math.hypot(dx, dz) || 1;
      const limit = p.r * 1.05;
      const tx = p.x * W + (dx / l) * limit;
      const tz = p.z * H + (dz / l) * limit;
      const ddx = tx - s.x;
      const ddz = tz - s.z;
      const dl = Math.hypot(ddx, ddz) || 1;
      const step = Math.min(dl, 420 * dt);
      s.x += (ddx / dl) * step;
      s.z += (ddz / dl) * step;
      s.h = 0;
      s.vx *= 0.4;
      s.vz *= 0.4;
    }
  }
  // 站上石顶后保持在顶上，直到真的走出石头范围；不做「推出/抬上去」来回切换
  if (s.onRock) {
    const r = s.onRock;
    if (Math.hypot(s.x - r.x, s.z - r.z) > (r.visR || r.r * 0.62) + 12 || s.surf) s.onRock = null;
    else s.h = Math.max(s.h, r.topPx || 60);
  }
  if (s.climbCd > 0) s.climbCd -= dt;
  if (!s.surf && !s.onRock) resolveSolid(state, s, 10);

  // 地面光点：靠近 34 内直接吸收，9 秒后在别处重生
  for (const o of state.orbs || []) {
    if (o.dead) {
      o.t -= dt;
      if (o.t <= 0) {
        const a = state.rand() * Math.PI * 2;
        const rad = 260 + state.rand() * 1000;
        const nx = clamp(W / 2 + Math.cos(a) * rad, 120, W - 120);
        const nz = clamp(H / 2 + Math.sin(a) * rad, 120, H - 120);
        Object.assign(o, makeOrb(state.rand, nx, nz, Math.max(0, groundH(state, nx, nz))));
      }
      continue;
    }
    if (Math.hypot(o.x - s.x, o.z - s.z) < 34 && Math.abs(o.h - s.h) < 80) {
      o.dead = true;
      o.t = 9;
      giveBio(state, o.value, o);
      state.fx.push({ type: 'burst', x: o.x, z: o.z, h: o.h, t: 0.35, color: 0xa8f0ff });
    }
  }

  if (input.strike || input.devour) tryStrike(state);
  // R：形态技能，固定键——结网系布网，游猎系短时爆发
  s.skillCd = Math.max(0, (s.skillCd || 0) - dt);
  state.burstT = Math.max(0, (state.burstT || 0) - dt);
  state.burstCd = Math.max(0, (state.burstCd || 0) - dt);
  if (input.formSkill && s.skillCd <= 0) {
    s.skillCd = 0.8;
    if (FORMS[state.formId].family === 'web') {
      tryWeb(state);
    } else if ((state.burstCd || 0) <= 0) {
      state.burstT = 4;
      state.burstCd = 12;
      text(state, '爆发！', s.x, s.z, s.h + 30, '#ffd27a');
      state.fx.push({ type: 'burst', x: s.x, z: s.z, h: s.h, t: 0.4 });
    }
  }
  if (input.web) tryWeb(state);
  // 网
  for (const w of state.webs) {
    w.strength -= dt * 0.008;
    for (const p of state.prey) {
      if (p.dead || p.stuck) continue;
      if (Math.hypot(p.x - w.x, p.z - w.z) > w.r) continue;
      if (Math.abs(p.h - w.h) > 55) continue;
      if (!p.edible) {
        w.strength -= 0.5;
        continue;
      }
      p.stuck = true;
      p.web = w;
    }
  }
  state.webs = state.webs.filter((w) => w.strength > 0.12);

  if (state.lastSize !== st.size) {
    state.lastSize = st.size;
    for (const p of state.prey) p.edible = p.def.size <= st.size;
  }

  // 猎物
  for (const p of state.prey) {
    if (p.dead) continue;
    const def = p.def;
    const flying = p.type === 'fly' || p.type === 'moth';
    if (p.stuck) {
      const w = p.web;
      const strength = w && state.webs.includes(w) ? w.strength : 0.2;
      // 网不再自动产出生物质。
      // 旧实现是每帧 biomass += drain*dt*0.55，几只猎物同时被粘就叠乘——
      // 模拟里布网系 93 秒攒到 497 生物质，是主动猎杀的 20 倍，最优解退化成「撒网站着等」。
      // 现在网只负责「粘住 + 放血」，收益必须玩家亲自走过去收账——
      // 这也正是园蛛的形态描述里写的那句「把猎场交给网，自己负责收账」。
      p.hp -= strength * 4 * dt;
      // 挣扎：网越弱越容易挣脱，挣脱会再削一层网
      if (w) w.strength = Math.max(0, w.strength - dt * 0.12);
      p.struggle = (p.struggle || 0) + dt;
      if (p.struggle > 0.9) {
        p.struggle = 0;
        if (state.rand() < 0.5 / Math.max(0.4, strength)) {
          p.stuck = false;
          p.web = null;
          if (w) w.strength -= 0.8;
          state.fx.push({ type: 'pop', x: p.x, z: p.z, h: p.h, t: 0.3, color: 0xffd27a });
          continue;
        }
      }
      if (p.hp <= 0) {
        p.dead = true;
        // 烂在网里的猎物只回收 30%（络新妇的金网 +35%），远低于亲自过去咬死；
        // 但不至于白织一张网。
        const mult = st.passive === 'webBonus' ? 1.35 : 1;
        giveBio(state, p.def.value * 0.3 * mult, p);
        state.fx.push({ type: 'pop', x: p.x, z: p.z, h: p.h, t: 0.35, color: 0x9df7c0 });
      }
      continue;
    }
    const dd = Math.hypot(p.x - s.x, p.z - s.z);
    // 贴身啃咬：只在几乎重叠时触发，伤害只有突袭的 55%、节奏慢 1.6 倍。
    // 旧版本是「26 + 体型×4」内直接判定吞掉，不用按键、不看血量——
    // 结果整局只需要走路，空格形同虚设，猎杀这个动作根本不存在。
    // 保留这一口是为了防止「不知道该按空格」的新手卡死，但让它明显劣于突袭。

    // 蚁蛛拟态：在虫群里不被认出来，逃跑距离减半
    // 高处视野：从上面接近时虫子不防天上，警戒距离压到 60%
    const fleeRange = (st.passive === 'mimic' ? def.flee * 0.5 : def.flee) * (climbH(state, s) > 50 ? 0.6 : 1);
    const flee = !s.stealth && dd < fleeRange;
    // 群居猎物：向同类聚集，并顺着整个群体的迁徙方向缓慢移动
    let gx = 0;
    let gz = 0;
    let gn = 0;
    if (def.flock && !flee) {
      for (const q of state.prey) {
        if (q === p || q.dead || q.type !== p.type) continue;
        if (Math.hypot(q.x - p.x, q.z - p.z) < 620) {
          gx += q.x;
          gz += q.z;
          gn++;
        }
      }
    }
    p.wanderT -= dt;
    if (flee) {
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const l = Math.hypot(dx, dz) || 1;
      // 受伤减速：最多掉 40% 速度。咬一口没咬死不再是白打——它会变慢、更容易补第二口。
      // 逃命倍率 1.3 → 1.55：旧值下最快的蝇也只有 107，而幼蛛跑 158，
      // 等于所有猎物都比你慢，追猎这件事一点难度都没有。
      const wound = 1 - 0.4 * (1 - Math.max(0, p.hp) / def.hp);
      const fs = def.speed * 1.55 * wound;
      p.vx += ((dx / l) * fs - p.vx) * Math.min(1, dt * 6);
      p.vz += ((dz / l) * fs - p.vz) * Math.min(1, dt * 6);
    } else if (def.flock && gn > 0) {
      const ccx = gx / gn;
      const ccz = gz / gn;
      const cdx = ccx - p.x;
      const cdz = ccz - p.z;
      const cd = Math.hypot(cdx, cdz) || 1;
      const pull = cd > 110 ? 0.7 : cd < 46 ? -0.6 : 0.2;
      p.vx += ((cdx / cd) * def.speed * pull + Math.cos(state.mig.a) * def.speed * 0.45 - p.vx) * Math.min(1, dt * 2.2);
      p.vz += ((cdz / cd) * def.speed * pull + Math.sin(state.mig.a) * def.speed * 0.45 - p.vz) * Math.min(1, dt * 2.2);
    } else if (p.wanderT <= 0) {
      p.wanderT = 1 + state.rand() * 2.2;
      const a = state.rand() * 6.28;
      p.vx = Math.cos(a) * def.speed * 0.5;
      p.vz = Math.sin(a) * def.speed * 0.5;
      if (flying) p.vy = (state.rand() - 0.5) * 26;
    }
    // 猎物会绕开蛛网：靠近网边缘时被推开
    if (!p.stuck && state.webs.length) {
      for (const w of state.webs) {
        const wdx = p.x - w.x;
        const wdz = p.z - w.z;
        const wd = Math.hypot(wdx, wdz);
        const range = w.r + 70;
        if (wd < range && wd > 1) {
          const push = (1 - wd / range) * def.speed * 0.95;
          p.vx += (wdx / wd) * push * Math.min(1, dt * 5);
          p.vz += (wdz / wd) * push * Math.min(1, dt * 5);
        }
      }
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.vx *= 0.985;
    p.vz *= 0.985;
    if (p.x < 40 || p.x > W - 80) p.vx *= -1;
    if (p.z < 40 || p.z > H - 40) p.vz *= -1;
    p.x = clamp(p.x, 30, W - 74);
    p.z = clamp(p.z, 30, H - 30);
    // 墙是一道实心面，猎物也不能穿过去。旧代码只按地图边界挡，
    // 于是虫子会游走到墙背面（x 最多 3126），玩家看得见、直线追不到，
    // 会被一只根本够不着的甲虫钉在墙边耗掉半局——模拟里已经复现过。
    // 墙已经不渲染了，猎物也不再被挡在 wall.x 前面，改用地图边界
    if (flying) {
      // 飞行猎物周期性降低高度，给地面蜘蛛可乘之机
      p.dipT = (p.dipT || 0) + dt;
      const cycle = p.type === 'moth' ? 9 : 6;
      if (p.dipT > cycle) {
        p.dipT = 0;
        p.dip = 1.6;
      }
      p.dip = Math.max(0, (p.dip || 0) - dt);
      const lowH = p.type === 'fly' ? 14 : 20;
      const highH = p.type === 'fly' ? 46 : 70;
      const targetH = p.dip > 0 ? lowH : highH + Math.sin(state.time * 0.6 + p.x * 0.01) * 8;
      p.h += (targetH - p.h) * Math.min(1, dt * 1.2);
      p.h += (p.vy || 0) * dt * 0.3;
      p.h = clamp(p.h, 10, 110);
      p.vy *= 0.98;
    } else {
      p.h = groundH(state, p.x, p.z);
    }
    // 回血 0.6 → 0.15：旧值下一只蝉 11 血、每秒回 0.6，打伤后跑掉 10 秒就回满，
    // 「打伤」这个状态根本不存在。压到 0.15 让伤害能累积，追猎有终点。
    if (p.hp < def.hp) p.hp = Math.min(def.hp, p.hp + dt * 0.15);
    // 比蜘蛛大的生物都会造成伤害，进化后才能反过来吃它
    if (!p.edible && !s.stealth && Math.hypot(p.x - s.x, p.z - s.z) < 26 && Math.abs(p.h - s.h) < 30) {
      p.touchCd = (p.touchCd || 0) - dt;
      if (p.touchCd <= 0) {
        p.touchCd = 1.4;
        const diff = Math.max(0, p.def.size - st.size);
        damageSpider(state, 3 + diff * 2, p);
      }
    }
  }
  state.prey = state.prey.filter((p) => !p.dead);

  // 天敌
  for (const d of state.predators) {
    if (d.dead) continue;
    d.hurtT = Math.max(0, d.hurtT - dt);
    d.attackCd = Math.max(0, d.attackCd - dt);
    d.calm = Math.max(0, d.calm - dt);
    d.pounceHit = Math.max(0, (d.pounceHit || 0) - dt);
    const dd = Math.hypot(d.x - s.x, d.z - s.z, (d.h - s.h) * 0.8);
    // 爬高了螳螂够不到，也就看不见。
    // 阈值 60 → 110：统一成一条玩家能记住的规则——「离地 110 以上，地面天敌和鸟影都够不到」。
    const outOfReach = !d.def.flying && climbH(state, s) > 60;
    // 蚁蛛拟态：天敌视野减半
    // 隐藏：stats.stealth 只在「几乎不动」时生效。
    // 旧版本这个字段在 3D 里没有任何读取点——「拟死」「拟态」「黏丝症」三条 stealth 词条全是废牌，
    // 玩家选了一张写着「静止几乎不被发现」的卡，实际上什么都没发生。
    // 绑到「静止」而不是常驻，是因为它必须是一个有代价的选择：站着不动就不能吃。
    const standStill = Math.hypot(s.vx || 0, s.vz || 0) < 26;
    const hideMul = standStill ? 1 - 0.55 * (st.stealth || 0) : 1;
    const sightR = d.def.sight * (st.passive === 'mimic' ? 0.5 : 1) * hideMul * (state.resting ? 1.5 : 1) * (state.inCave ? 0.55 : 1);
    const canSee = !outOfReach && d.calm <= 0 && dd < sightR && !(s.stealth && dd > 80);
    if (canSee) d.state = 'chase';
    else if (dd > sightR * 1.3 || outOfReach) d.state = 'idle';

    // 青蛙：进到扑食距离会先蓄一下再猛扑
    if (!d.def.flying && dd < 130 && dd > 34 && d.attackCd <= 0 && d.state === 'chase') {
      d.pounceT = (d.pounceT || 0) + dt;
      d.vx *= 0.92;
      d.vz *= 0.92;
      if (d.pounceT > 0.45) {
        d.pounceT = 0;
        const px = (s.x - d.x) / (Math.hypot(s.x - d.x, s.z - d.z) || 1);
        const pz = (s.z - d.z) / (Math.hypot(s.x - d.x, s.z - d.z) || 1);
        d.vx = px * d.def.speed * 3.2;
        d.vz = pz * d.def.speed * 3.2;
        // 蓄力 0.45 秒 → 猛扑。这一下造成 pounce 伤害（16），是普通咬的两倍，
        // 因为它是「有前摇、看得见、躲得掉」的那一下——不疼就没有躲的意义。
        d.pounceHit = 0.7;
        state.fx.push({ type: 'pop', x: d.x, z: d.z, h: d.h, t: 0.3, color: 0xffb27a });
      }
    } else {
      d.pounceT = 0;
    }

    // 网能绊住天敌：弱网减速，强网直接粘住
    for (const w of state.webs) {
      const wd = Math.hypot(d.x - w.x, d.z - w.z);
      if (wd < w.r && !d.def.flying) {
        const slow = w.strength > 1.6 ? 0.18 : 0.55;
        d.vx *= slow;
        d.vz *= slow;
        w.strength = Math.max(0, w.strength - dt * 0.5);
      }
    }

    if (d.state === 'chase') {
      d.chaseT += dt;
      // 追击上限 7 秒保留：再长就是「被锁死」，玩家没有翻盘窗口。
      // 但冷却期 6 → 4 秒：旧节奏是「追 7 秒 + 发呆 6 秒」，两波威胁间隔 13 秒，
      // 而一次进食约 10 秒——等于玩家可以完全无视天敌。压到 4 秒后间隔 11 秒，
      // 刚好卡在「吃完一只就得留意四周」的位置。
      if (d.chaseT > 7) {
        d.chaseT = 0;
        d.calm = 4;
        d.state = 'idle';
      }
      const dx = s.x - d.x;
      const dz = s.z - d.z;
      const l = Math.hypot(dx, dz) || 1;
      d.vx += ((dx / l) * d.def.speed - d.vx) * Math.min(1, dt * 3);
      d.vz += ((dz / l) * d.def.speed - d.vz) * Math.min(1, dt * 3);
      if (d.def.flying) d.h += clamp(s.h - d.h, -70 * dt, 70 * dt);
    } else {
      d.chaseT = 0;
      d.wanderT -= dt;
      if (d.wanderT <= 0) {
        d.wanderT = 1.2 + state.rand() * 2;
        d.wanderDir = state.rand() * 6.28;
      }
      d.vx += (Math.cos(d.wanderDir) * d.def.speed * 0.3 - d.vx) * Math.min(1, dt * 2);
      d.vz += (Math.sin(d.wanderDir) * d.def.speed * 0.3 - d.vz) * Math.min(1, dt * 2);
      if (d.def.flying) d.h += (110 + Math.sin(state.time * 0.7 + d.wanderDir) * 26 - d.h) * dt * 0.4;
    }
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    if (d.x < 40 || d.x > W - 40) d.vx *= -1;
    if (d.z < 40 || d.z > H - 40) d.vz *= -1;
    d.x = clamp(d.x, 40, W - 40);
    d.z = clamp(d.z, 40, H - 40);
    if (!d.def.flying) {
      resolveSolid(state, d, 14);
      d.h = groundH(state, d.x, d.z);
    }
    if (dd < 34 && d.attackCd <= 0 && !outOfReach) {
      // 1.6 → 1.35 秒间隔：7 秒追击内从 4 下变 5 下。
      // 旧数值下「88 血 ÷ 6 伤 × 1.6 秒」= 需要贴身 24 秒，而单只螳螂最多追你 7 秒——
      // 数学上不可能死，所以整个游戏没有失败条件。
      d.attackCd = 1.35;
      d.chaseT = 0;
      damageSpider(state, d.pounceHit > 0 ? d.def.pounce : d.def.dmg, d);
      d.pounceHit = 0;
      d.state = 'idle';
      d.wanderT = 0.8;
    }
  }
  state.predators = state.predators.filter((d) => !d.dead);

  // 天敌重生：旧版本整局只在开局 spawn 一次，打死就没了，后半程地图完全安全。
  // 现在按形态层级给上限（按体型同步放开的对手），死一只补一只。
  state.predSpawnCd = Math.max(0, (state.predSpawnCd || 0) - dt);
  {
    const tier = FORMS[state.formId].tier;
    const wantPred = Math.min(3, 1 + (tier >= 2 ? 1 : 0) + (tier >= 3 ? 1 : 0));
    if (state.predators.length < wantPred && state.predSpawnCd <= 0) {
      spawnPredator(state, state.scene.predator);
      state.predSpawnCd = Math.max(12, 30 - state.time * 0.05);
    }
  }

  // ---- 威胁事件（鸟影俯冲）----
  // 3D 版原本没有任何「环境威胁」，2D 版有那套预警→命中→掩体的逻辑但 garden 的
  // hazards 是空数组，等于两版都没跑过。这里给 3D 补一套，规则跟 2D 对齐：
  // 预告 2.2 秒 → 落点判定 → 躲开免伤。
  state.eventTimer -= dt;
  if (!state.event && state.eventTimer <= 0) startEvent(state);
  if (state.event) updateEvent(state, dt);

  // 补充
  // 「可食用数量 < 8 就只补可食用的」这条规则抹平了体型升级的全部爽感：
  // 你刚进化到能啃甲虫，地图上却早就备好 8 只软虫等你，升级没有任何感知。
  // 改成只在「一只能吃的都没有」时才兜底，让猎场构成真的跟着体型变。
  state.preyTimer -= dt;
  const target = Math.round(state.scene.preyCount * state.mods.preyMul * (st.preyMul || 1));
  const edibleCount = state.prey.filter((p) => p.edible).length;
  if (state.preyTimer <= 0 && state.prey.length < target) {
    state.preyTimer = 1.0;
    spawnPrey(state, 1, edibleCount === 0);
  }

  for (const f of state.fx) f.t -= dt;
  state.fx = state.fx.filter((f) => f.t > 0);
  for (const t of state.texts) t.t -= dt;
  state.texts = state.texts.filter((t) => t.t > 0);
  state.shake = Math.max(0, state.shake - dt * 26);

  if (s.hp <= 0) {
    const allowed = 1 + Math.floor(st.extraLastStand);
    if (s.lastStand < allowed) {
      s.lastStand++;
      s.legsLost++;
      s.hp = s.maxHp * 0.45;
      s.surf = null;
      s.x = W / 2;
      s.z = H / 2;
      s.h = Math.max(0, groundH(state, s.x, s.z));
      state.biomass *= 0.5;
      text(state, '断腿逃生！', s.x, s.z, s.h + 30, '#ffb24d');
    } else {
      s.hp = 0;
      // 死因分三档，用来给真人测试提供可信的复盘数据
      const byHunger = (state.hunger ?? 100) <= 0;
      const recent = state.lastHurtAt !== undefined && state.time - state.lastHurtAt < 2.5;
      state.deathCause = byHunger
        ? '饿死'
        : recent && state.lastHurtBy
          ? '被' + state.lastHurtBy + '杀死'
          : '伤重不治';
      state.phase = 'dead';
    }
  }

  const f = FORMS[state.formId];
  // 两次进化就够：T1 → T2 → T3；到 T3 直接攒卵囊，不再抽突变
  if (state.stage < 2) {
    if (state.biomass >= f.bioNeeded) {
      state.biomass = f.bioNeeded;
      state.phase = 'evolve';
      state.pendingEvolve = state.stage === 0 ? 'form' : 'variant';
    }
  } else if (state.biomass >= (f.matureAt || 140)) {
    state.biomass = f.matureAt || 140;
    state.egg = true;
    state.extracted = true;
    state.phase = 'egg';
  }
  // 记录这一帧的位移，下一帧判断自己是不是「被挡住」了
  s.prevX = s.x;
  s.prevZ = s.z;
}
