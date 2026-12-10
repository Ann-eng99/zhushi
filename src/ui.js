// 界面层：菜单 / 进化 / 结算 / 图鉴 / HUD
import { FORMS, TERRAINS, MUTATIONS, RARITY, FORM_BUFFS } from './data.js';

const KEY = 'zhushi-meta-v1';
const $ = (sel) => document.querySelector(sel);
const overlay = $('#overlay');
const toastEl = $('#toast');

export function isOverlayOpen() {
  return !overlay.classList.contains('hidden');
}

export function hideOverlay() {
  overlay.classList.add('hidden');
  overlay.innerHTML = '';
  document.body.classList.remove('overlay-open');
}

function show(html) {
  overlay.innerHTML = html;
  overlay.classList.remove('hidden');
  document.body.classList.add('overlay-open');
  return overlay;
}

/* ---------------- 存档 ---------------- */

function blankMeta() {
  return {
    gene: 0,
    runs: 0,
    wins: 0,
    generation: 1,
    best: 0,
    eaten: {},
    codex: { forms: ['hatchling'], terrains: ['garden'], mutations: [] },
    lastSeen: Date.now()
  };
}

export function loadMeta() {
  let meta = blankMeta();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      meta = {
        ...meta,
        ...p,
        codex: { forms: [], terrains: [], mutations: [], ...(p.codex || {}) }
      };
      if (!meta.codex.forms.includes('hatchling')) meta.codex.forms.push('hatchling');
      if (!meta.codex.terrains.includes('garden')) meta.codex.terrains.push('garden');
    }
  } catch (e) {
    meta = blankMeta();
  }
  return meta;
}

export function saveMeta(meta) {
  meta.lastSeen = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(meta));
  } catch (e) {
    /* 隐私模式忽略 */
  }
}

export function unlock(meta, kind, id) {
  const arr = meta.codex[kind];
  if (arr && !arr.includes(id)) {
    arr.push(id);
    return true;
  }
  return false;
}

export function offlineGain(meta) {
  if (!meta.runs) return 0;
  const hours = Math.min(8, (Date.now() - (meta.lastSeen || Date.now())) / 3600000);
  return Math.floor(hours * (1 + Math.min(6, meta.runs * 0.15)) * 0.8);
}

/* ---------------- 提示 ---------------- */

let toastTimer = 0;
export function toast(str, ms = 2400) {
  toastEl.textContent = str;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

/* ---------------- HUD ---------------- */

export function updateHUD(state) {
  const f = FORMS[state.formId];
  const s = state.spider;
  $('#hud-form').textContent = f.name;
  $('#hud-tier').textContent = 'T' + f.tier;
  const passive = state.stats.passiveText ? '◆' + state.stats.passiveText.split('：')[0] : '';
  const buff = FORM_BUFFS[state.formId];
  $('#hud-muts').textContent = [passive, buff ? '＋' + buff.name : ''].filter(Boolean).join(' · ');
  const hpP = Math.max(0, s.hp / s.maxHp);
  $('#hud-hp').style.width = (hpP * 100).toFixed(1) + '%';
  $('#hud-hp-t').textContent = Math.max(0, Math.round(s.hp)) + ' / ' + Math.round(s.maxHp);
  const mature = (state.stage || 0) >= 3;
  const need = mature ? f.matureAt || 140 : f.bioNeeded || 1;
  const bioP = Math.min(1, state.biomass / need);
  $('#hud-bio').style.width = (bioP * 100).toFixed(1) + '%';
  // 每一阶段是一条独立成长条：进化后条子清零、上限换成新值，这里闪一下提示「换条了」
  const bioBar = document.querySelector('.bar.bio');
  if (bioBar) {
    const st = String(state.stage || 0);
    if (bioBar.dataset.stage !== st) {
      bioBar.dataset.stage = st;
      bioBar.classList.remove('stageup');
      void bioBar.offsetWidth;
      bioBar.classList.add('stageup');
    }
  }
  $('#hud-bio-t').textContent = mature
    ? '卵囊成熟 ' + Math.floor(state.biomass) + ' / ' + need
    : '生物质 ' + Math.floor(state.biomass) + ' / ' + need;
  // 连吃状态显示在形态行后面
  const comboEl = document.getElementById('hud-combo');
  if (comboEl) {
    if ((state.combo || 0) > 1 && (state.comboT || 0) > 0) {
      comboEl.textContent = '连吃 x' + state.combo;
      comboEl.classList.remove('hidden');
    } else {
      comboEl.classList.add('hidden');
    }
  }
  const hun = Math.max(0, Math.min(100, state.hunger ?? 72));
  const $hun = $('#hud-hunger');
  if ($hun) {
    $hun.style.width = hun.toFixed(0) + '%';
    $('#hud-hunger-t').textContent = hun <= 0 ? '饥饿' : '饱食 ' + Math.round(hun);
    // 只显示数字不够：饱食是个缓慢变化的量，眼睛盯不出来「已经快到底了」。
    // 低于 18 交给 CSS 做脉冲，玩家在余光里就能感觉到不对。
    const barEl = $hun.parentElement;
    if (barEl) barEl.classList.toggle('low', hun < 18);
  }
  // 地形行同时兼作威胁读数：天敌数量是新增的主要压力来源，
  // 玩家需要能一眼看出「现在场上有几个猎手」，否则死亡会变得没法复盘。
  const hunters = state.predators ? state.predators.length : 0;
  // 危险要带秒数：只有「危险」两个字，玩家没法判断该不该现在就跑
  const danger = state.event ? ' · 危险 ' + Math.max(0, state.event.t).toFixed(1) + 's' : '';
  // ?debug=1 时在地形行显示坐标：卡住时可以直接报坐标定位
  const dbgPos = location.search.includes('debug')
    ? ` · ${Math.round(state.spider.x)},${Math.round(state.spider.z)}`
    : '';
  $('#hud-terrain').textContent =
    state.terrain.name +
    (hunters ? ' · 天敌 ' + hunters : '') +
    (state.resting ? (state.inCave ? ' · 洞穴' : ' · 回巢') : '') +
    danger +
    dbgPos;
  $('#hud-terrain').classList.toggle('danger', !!state.event);
  $('#hud-envs').innerHTML = state.envs.map((e) => `<b title="${e.desc}">${e.name}</b>`).join('');
}

/* ---------------- 装饰 ---------------- */

// 一张程序化的蛛网：面板右上角的暗纹，别抢标题
function webSvg() {
  const spokes = 11;
  const rings = 5;
  const cx = 100;
  const cy = 100;
  const lines = [];
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2 - Math.PI / 2;
    lines.push(`<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * 96).toFixed(1)}" y2="${(cy + Math.sin(a) * 96).toFixed(1)}"/>`);
  }
  for (let r = 1; r <= rings; r++) {
    const rr = (r / rings) * 92;
    const pts = [];
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 - Math.PI / 2;
      const sag = 0.9 + 0.1 * Math.sin(i * 2.1 + r);
      pts.push(`${(cx + Math.cos(a) * rr * sag).toFixed(1)},${(cy + Math.sin(a) * rr * sag).toFixed(1)}`);
    }
    lines.push(`<polygon points="${pts.join(' ')}"/>`);
  }
  return `<svg viewBox="0 0 200 200" aria-hidden="true">${lines.join('')}</svg>`;
}
const WEB = webSvg();

// 数值格
const statTile = (label, value) => `<div class="stat"><span>${label}</span><b>${value}</b></div>`;

/* ---------------- 菜单 ---------------- */

export function showMenu(meta, onStart, onCodex, terrains = TERRAINS) {
  const terrainCards = Object.values(terrains)
    .map((t) => {
      const prey = t.preyCount ?? '—';
      const hunter = t.predator === 'mantis' ? '螳螂' : t.predator === 'bat' ? '蝙蝠' : '青蛙';
      const vision = t.vision ? `<span>视野 <em>${t.vision}</em></span>` : '';
      return `
      <button class="card terrain-card" data-terrain="${t.id}" ${t.locked ? 'disabled' : ''}>
        <div class="tc-top">
          <span class="cname">${t.name}</span>
          <span class="tagline">${t.locked ? '未开放' : t.tag || '可进入'}</span>
          <span class="go">${t.locked ? '——' : '开始 →'}</span>
        </div>
        <div class="cdesc">${t.desc}</div>
        <div class="cstat">
          <span>猎物 <em>${t.locked ? '—' : prey}</em></span>
          ${vision}
          <span>天敌 <em>${t.locked ? '—' : hunter}</em></span>
        </div>
      </button>`;
    })
    .join('');

  show(`
    <div class="panel menu-panel">
      <div class="menu-web">${WEB}</div>
      <div class="menu-head">
        <div class="kicker">GARDEN WEB · 摸鱼局</div>
        <h1>蛛噬</h1>
        <p class="sub">吞 食 · 蜕 变 · 产 卵</p>
      </div>
      <p class="lead">幼蛛只啃得动瓢虫。吃饱了蜕变，长成园蛛、狼蛛或跳蛛——三种活法。长成了就产卵，下一代接着来。</p>

      <div class="section-label">选择地形</div>
      <div class="cards">${terrainCards}</div>

      <div class="statgrid">
        ${statTile('第几代', meta.generation || 1)}
        ${statTile('基因点', meta.gene)}
        ${statTile('最好一局', Math.floor(meta.best))}
        ${statTile('图鉴', `${meta.codex.forms.length}/${Object.keys(FORMS).length}`)}
      </div>

      <div class="btnrow">
        <button class="btn ghost" id="btn-codex">图鉴</button>
        <span class="start-hint">点击地形卡开始这一代</span>
      </div>

      <div class="keys">
        <span><kbd>WASD</kbd> 移动</span>
        <span><kbd>空格</kbd> 突袭</span>
        <span><kbd>E</kbd> 拟态（按住静止）</span>
        <span><kbd>F</kbd> 布网</span>
        <span><kbd>Q</kbd> 提前结卵囊</span>
        <span><kbd>P</kbd> 暂停</span>
      </div>
      <p class="keys-note">身上有绿圈的是能吃的；红圈带刺的是太大，硬壳的还会硌伤你。</p>
    </div>
  `);

  overlay.querySelectorAll('[data-terrain]').forEach((el) => {
    el.addEventListener('click', () => onStart(el.dataset.terrain));
  });
  overlay.querySelector('#btn-codex').addEventListener('click', onCodex);
}

/* ---------------- 图鉴 ---------------- */

export function showCodex(meta, onBack, terrains = TERRAINS) {
  const formCards = Object.values(FORMS)
    .map((f) => {
      const on = meta.codex.forms.includes(f.id);
      const fam = f.family === 'web' ? '结网系' : f.family === 'hunt' ? '游猎系' : '通用';
      return `<div class="cx ${on ? 'on' : ''}">
        <b>${on ? f.name : '？？？'}</b>
        <span class="fam">${fam} · T${f.tier}</span>
        ${on ? `<div>${f.desc}</div>${f.passiveText ? `<div class="passive">${f.passiveText}</div>` : ''}` : ''}
      </div>`;
    })
    .join('');

  const mutCards = MUTATIONS.map((m) => {
    const on = meta.codex.mutations.includes(m.id);
    return `<div class="cx ${on ? 'on' : ''}">
      <b style="color:${on ? RARITY[m.rarity].color : 'inherit'}">${on ? m.name : '？？？'}</b>
      <span class="fam">${RARITY[m.rarity].name}</span>
      ${on ? `<div>${m.desc}</div>` : ''}
    </div>`;
  }).join('');

  const terrainCards = Object.values(terrains)
    .map((t) => {
      const on = meta.codex.terrains.includes(t.id);
      return `<div class="cx ${on ? 'on' : ''}"><b>${on ? t.name : '？？？'}</b><span class="fam">地形</span>${on ? `<div>${t.desc}</div>` : ''}</div>`;
    })
    .join('');

  show(`
    <div class="panel codex-panel">
      <div class="panel-head">
        <div>
          <div class="kicker">CODEX</div>
          <h2>图鉴</h2>
        </div>
        <div class="head-stat">形态 <b>${meta.codex.forms.length}</b>/${Object.keys(FORMS).length}　突变 <b>${meta.codex.mutations.length}</b>/${MUTATIONS.length}　地形 <b>${meta.codex.terrains.length}</b>/${Object.keys(terrains).length}</div>
      </div>
      <div class="section-label">形态</div>
      <div class="codex">${formCards}</div>
      <div class="section-label">地形</div>
      <div class="codex">${terrainCards}</div>
      <div class="section-label">突变</div>
      <div class="codex">${mutCards}</div>
      <div class="btnrow"><button class="btn ghost" id="back">返回</button></div>
    </div>
  `);
  overlay.querySelector('#back').addEventListener('click', onBack);
}

/* ---------------- 进化 ---------------- */

const statLine = (f) =>
  `<div class="cstat">
    <span>速度 <em>${Math.round(f.stats.speed)}</em></span>
    <span>生命 <em>${Math.round(f.stats.hp)}</em></span>
    <span>攻击 <em>${Math.round(f.stats.attack)}</em></span>
    <span>突袭 <em>${Math.round(f.stats.dash)}</em></span>
    ${f.stats.webMax ? `<span>网 <em>${f.stats.webMax}</em></span>` : ''}
  </div>`;

export function showFormPick(forms, onPick, kind = 'form') {
  const variant = kind === 'variant';
  const cards = forms
    .map(
      (f) => `<button class="card form-card" data-form="${f.id}">
        <div class="tc-top">
          <span class="cname">${f.name}</span>
          <span class="cen">${f.en}</span>
        </div>
        <div class="cdesc">${f.desc}</div>
        ${f.passiveText ? `<div class="cdesc passive">${f.passiveText}</div>` : ''}
        ${statLine(f)}
      </button>`
    )
    .join('');
  show(`
    <div class="panel pick-panel">
      <div class="kicker">${variant ? 'SAME FAMILY · NEW RISK' : 'METAMORPHOSIS'}</div>
      <h2>${variant ? '同 族 变 体' : '蜕 变'}</h2>
      <p class="lead">${variant ? '同一个打法，换一种风险。' : '这一步决定接下来怎么打，后面还有两次修正。'}</p>
      <div class="cards">${cards}</div>
    </div>
  `);
  overlay.querySelectorAll('[data-form]').forEach((el) =>
    el.addEventListener('click', () => onPick(el.dataset.form))
  );
}

export function showMutationPick(muts, onPick) {
  const cards = muts
    .map(
      (m) => `<button class="card mut-card" data-mut="${m.id}" style="--rarity:${RARITY[m.rarity].color}">
        <div class="tc-top">
          <span class="cname" style="color:${RARITY[m.rarity].color}">${m.name}</span>
          <span class="tagline" style="color:${RARITY[m.rarity].color}">${RARITY[m.rarity].name}</span>
        </div>
        <div class="cdesc">${m.desc}</div>
      </button>`
    )
    .join('');
  show(`
    <div class="panel pick-panel">
      <div class="kicker">MUTATION · 三选一</div>
      <h2>突 变</h2>
      <p class="lead">带代价。选了就跟着这一局，直到卵囊。</p>
      <div class="cards">${cards}</div>
    </div>
  `);
  overlay.querySelectorAll('[data-mut]').forEach((el) =>
    el.addEventListener('click', () => onPick(el.dataset.mut))
  );
}

/* ---------------- 结算 ---------------- */

export function showRunEnd(state, info, onRestart) {
  const titles = {
    egg: { h: '产 卵', en: 'EGG SAC', r: '卵囊成熟，本代结束', icon: '◉' },
    extract: { h: '卵 囊', en: 'SPUN OFF', r: '提前结卵囊离场', icon: '✦' },
    dead: { h: '终 局', en: 'GAME OVER', r: '被天敌吃掉', icon: '✕' }
  };
  const t = titles[info.kind] || titles.dead;
  // 死因由模拟层给（饿死 / 被螳螂杀死 / 伤重不治）。
  // 旧版本三种死法都写「被天敌吃掉」——测试时问「他怎么死的」永远只有一个答案。
  const reason = info.kind === 'dead' && state.deathCause ? state.deathCause : t.r;
  const rows = [
    ['结局', reason],
    ['形态', FORMS[state.formId].name],
    ['吞噬总量', Math.floor(state.totalBiomass)],
    ['突变', state.mutations.length ? state.mutations.map((m) => m.name).join('、') : '无'],
    ['存活', Math.floor(state.time) + ' 秒'],
    ['下一局', '第 ' + info.generation + ' 代']
  ]
    .map(([k, v]) => `<div class="rrow"><span>${k}</span><b>${v}</b></div>`)
    .join('');
  const newly = info.unlocked.length
    ? `<p class="lead unlock">图鉴新增：${info.unlocked.join('、')}</p>`
    : '';
  show(`
    <div class="panel end-panel">
      <div class="end-head">
        <div class="end-icon">${t.icon}</div>
        <div>
          <div class="kicker">${t.en}</div>
          <h2>${t.h}</h2>
        </div>
        <div class="gene-badge"><span>基因点</span><b>+${info.gene}</b></div>
      </div>
      <div class="result">${rows}</div>
      ${newly}
      <div class="btnrow"><button class="btn" id="again">下一代 →</button></div>
    </div>
  `);
  overlay.querySelector('#again').addEventListener('click', onRestart);
}

export function showPause(onResume, onQuit) {
  show(`
    <div class="panel pause-panel">
      <div class="kicker">PAUSED</div>
      <h2>已暂停</h2>
      <p class="lead">切出去也不会被吃。</p>
      <div class="btnrow">
        <button class="btn" id="resume">继续</button>
        <button class="btn ghost" id="quit">结卵囊收工</button>
      </div>
    </div>
  `);
  overlay.querySelector('#resume').addEventListener('click', onResume);
  overlay.querySelector('#quit').addEventListener('click', onQuit);
}
