// 无头数值模拟：用一个「一直在猎杀」的机器人把一局跑完，量节奏和死亡原因。
// 这不是 playtest 的替代品，是 playtest 的筛子——先确认数值层面存在失败路径、
// 单局时长落在设计区间，再去叫人真的玩。
//   node tools/sim.mjs            默认 6 局
//   node tools/sim.mjs 30         跑 30 局看分布
import { createRun, update, applyForm, applyMutation, formOptions, mutationOptions } from '../src/world3d.js';

const DT = 1 / 60;

// 一个「会打」的玩家：永远在追最近的能吃的猎物，射程内出手；
// 天敌贴到脸上就反打（反打才是这个游戏的核心动词），不逃。
// 只有血量掉到 18% 以下才回巢趴一会儿——这个阈值刻意压低，
// 因为现实里玩家不会一掉血就往家跑，模拟也不该假设他会。
//
// 另外必须有绕障：花茎 / 石头是实心圆柱，一直朝目标直推会被顶在原地。
// 人会自动侧身绕过去，机器人不会——不加这段，模拟会在一株花前面耗掉整局。
const bot = { lastX: 0, lastZ: 0, stuckT: 0, detourT: 0, sign: 1, cool: 0 };

function botInput(state, dt) {
  const s = state.spider;
  const st = state.stats;
  const inp = { up: false, down: false, left: false, right: false, stealth: false, strike: false, web: false, jump: false, mx: 0, mz: 0 };

  // 卡住判据用「绝对位移」而不是「相对速度」：
  // 相对判据会被速度本身干扰（速度大、位移小 → 误判 → 每 0.35 秒换一次方向 → 原地画圈），
  // 这个坑我自己踩过一次，模拟因此全程空转。
  const moved = Math.hypot(s.x - bot.lastX, s.z - bot.lastZ);
  bot.lastX = s.x;
  bot.lastZ = s.z;
  bot.cool = Math.max(0, bot.cool - dt);
  if (moved < 0.3) bot.stuckT += dt;
  else bot.stuckT = 0;
  if (bot.stuckT > 0.55) {
    bot.stuckT = 0;
    bot.detourT = 1.2;
    if (bot.cool > 0) bot.sign = -bot.sign; // 刚绕完又卡住 → 换个方向
    bot.cool = 2.4;
  }
  if (bot.detourT > 0) bot.detourT -= dt;

  if (s.hp / s.maxHp < 0.18 && state.nest) {
    const dx = state.nest.x - s.x;
    const dz = state.nest.z - s.z;
    const l = Math.hypot(dx, dz) || 1;
    if (l > 55) { inp.mx = dx / l; inp.mz = dz / l; }
    return inp;
  }

  let target = null;
  let bd = Infinity;
  for (const p of state.prey) {
    if (p.dead || !p.edible) continue;
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (d < bd) { bd = d; target = p; }
  }

  let threat = null;
  let td = Infinity;
  for (const d of state.predators) {
    if (d.dead) continue;
    const dd = Math.hypot(d.x - s.x, d.z - s.z);
    if (dd < 200 && dd < td) { td = dd; threat = d; }
  }

  const aim = threat && td < 110 ? threat : target;
  if (!aim) return inp;
  let dx = aim.x - s.x;
  let dz = aim.z - s.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  if (bot.detourT > 0) {
    // 沿切线绕开：只转 78°，不是掉头
    const a = bot.sign * 1.36;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const rx = dx * c - dz * sn;
    const rz = dx * sn + dz * c;
    dx = rx;
    dz = rz;
  }
  inp.mx = dx;
  inp.mz = dz;
  const reach = threat && td < 110 ? st.range * 0.95 + 24 : st.range * 0.9;
  if (l < reach) inp.strike = true;
  if (st.webMax > 0 && l < 120 && Math.random() < 0.02) inp.web = true;
  return inp;
}

function pickForm(state) {
  const opts = formOptions(state);
  const pref = ['jumper', 'tarantula', 'wolf', 'pisaurid', 'nephila'];
  for (const id of pref) if (opts.find((o) => o.id === id)) return id;
  return opts[0].id;
}

function runOnce(seed, maxSeconds = 900) {
  const state = createRun(seed);
  const log = {
    seed, evolveAt: [], eggAt: null, deadAt: null, cause: null,
    total: 0, hits: 0, events: 0, eventHits: 0, kills: 0,
    minHunger: 100, hpLow: 99, curve: []
  };
  let t = 0;
  let nextSample = 60;

  while (t < maxSeconds) {
    if (state.phase === 'evolve') {
      if (state.pendingEvolve === 'trait') {
        const opts = mutationOptions(state, 3);
        applyMutation(state, opts[0]);
      } else {
        applyForm(state, pickForm(state));
      }
      log.evolveAt.push(Math.round(t));
    }
    if (state.phase !== 'playing') break;

    const beforeHp = state.spider.hp;
    const hadEvent = !!state.event;
    update(state, DT, botInput(state, DT));
    t += DT;

    if (!hadEvent && state.event) log.events++;
    if (state.spider.hp < beforeHp - 0.5) {
      log.hits++;
      if (hadEvent) log.eventHits++;
    }
    if (state.hunger < log.minHunger) log.minHunger = state.hunger;
    log.hpLow = Math.min(log.hpLow, state.spider.hp / state.spider.maxHp);

    if (t > nextSample && state.phase === 'playing') {
      log.curve.push([Math.round(t), Math.round(state.totalBiomass)]);
      nextSample += 60;
    }

    if (state.phase === 'dead') {
      log.deadAt = Math.round(t);
      log.cause = state.hunger <= 0 ? '饿死' : '被咬死';
    }
    if (state.phase === 'egg') log.eggAt = Math.round(t);
  }
  log.total = Math.round(state.totalBiomass);
  log.stage = state.stage;
  log.form = state.formId;
  return log;
}

const N = Number(process.argv[2] || 6);
const rows = [];
for (let i = 0; i < N; i++) rows.push(runOnce(1000 + i * 7919));

for (const r of rows) {
  const end = r.eggAt ? '产卵@' + r.eggAt + 's' : r.deadAt ? '死亡@' + r.deadAt + 's(' + r.cause + ')' : '超时';
  console.log(
    `${r.seed} | ${end} | ${r.form} T${r.stage + 1} | 生物质 ${r.total} | 进化 ${r.evolveAt.join('/')} ` +
    `| 挨打 ${r.hits}(事件 ${r.eventHits}) | 威胁 ${r.events} | 最低血 ${(r.hpLow * 100).toFixed(0)}% | 最低饱食 ${r.minHunger.toFixed(0)}`
  );
}
const done = rows.filter((r) => r.eggAt);
const dead = rows.filter((r) => r.deadAt);
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
console.log('---');
console.log(`产卵 ${done.length}/${rows.length}（平均 ${avg(done.map((r) => r.eggAt))}s）｜死亡 ${dead.length}/${rows.length}（平均 ${avg(dead.map((r) => r.deadAt))}s）｜超时 ${rows.length - done.length - dead.length}`);
console.log(`平均生物质 ${avg(rows.map((r) => r.total))}｜挨打 ${avg(rows.map((r) => r.hits))} 次｜威胁事件 ${avg(rows.map((r) => r.events))} 次｜事件命中 ${avg(rows.map((r) => r.eventHits))} 次`);
const c = rows[0].curve;
if (c.length) console.log('第一局进度曲线（秒:累计生物质）:', c.map(([t, b]) => t + ':' + b).join('  '));
