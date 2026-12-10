// 《蛛噬》渲染：全部程序化绘制，零图片资源。
import { W, H, inCover } from './world.js';
import { FORMS } from './data.js';

function rnd(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRenderer(state) {
  const rand = rnd(state.seed ^ 0x9e3779b9);
  const bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const b = bg.getContext('2d');
  const t = state.terrain;

  const g = b.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.75);
  g.addColorStop(0, t.bg2);
  g.addColorStop(1, t.bg);
  b.fillStyle = g;
  b.fillRect(0, 0, W, H);

  // 地表斑块
  for (let i = 0; i < 220; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 8 + rand() * 46;
    b.fillStyle = t.ground[Math.floor(rand() * t.ground.length)];
    b.globalAlpha = 0.25 + rand() * 0.35;
    b.beginPath();
    b.ellipse(x, y, r, r * (0.4 + rand() * 0.5), rand() * 6.28, 0, 6.28);
    b.fill();
  }
  b.globalAlpha = 1;

  // 细节纹理
  for (let i = 0; i < 420; i++) {
    const x = rand() * W;
    const y = rand() * H;
    b.strokeStyle = t.haze;
    b.globalAlpha = 0.05 + rand() * 0.1;
    b.lineWidth = 1;
    b.beginPath();
    if (t.id === 'garden') {
      b.moveTo(x, y);
      b.quadraticCurveTo(x + 6, y - 10, x + 2, y - 18 - rand() * 10);
    } else {
      b.moveTo(x, y);
      b.lineTo(x + (rand() - 0.5) * 22, y + (rand() - 0.5) * 22);
    }
    b.stroke();
  }
  b.globalAlpha = 1;

  return { bg, rand };
}

function drawCover(ctx, state, t) {
  for (const c of state.cover) {
    ctx.save();
    if (state.terrain.cover === 'grass') {
      const seedN = Math.floor(c.seed * 7) % 10;
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = 'rgba(6,14,9,0.55)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + c.r * 0.4, c.r * 0.85, c.r * 0.3, 0, 0, 6.28);
      ctx.fill();
      ctx.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        const t = i / 13 - 0.5;
        const lean = t * 1.45 + Math.sin(c.seed + i * 1.7) * 0.14;
        const len = c.r * (0.7 + ((i * 37 + seedN) % 10) / 20);
        const bx = c.x + t * c.r * 1.15;
        const by = c.y + c.r * 0.4;
        ctx.strokeStyle = i % 3 === 0 ? '#548f60' : '#2f6b41';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + lean * len * 0.35, by - len * 0.62, bx + lean * len * 0.8, by - len);
        ctx.stroke();
      }
    } else {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = '#1b1f2c';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.r, c.r * 0.62, c.seed, 0, 6.28);
      ctx.fill();
      ctx.strokeStyle = '#2c3346';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawWebs(ctx, state, t) {
  for (const w of state.webs) {
    const str = Math.max(0.1, w.strength);
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.strokeStyle = 'rgba(200,247,232,' + (0.16 + str * 0.5).toFixed(2) + ')';
    ctx.lineWidth = 0.9;
    const spokes = 10;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * 6.28 + w.rot;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * w.r, Math.sin(a) * w.r);
      ctx.stroke();
    }
    for (let ring = 1; ring <= 4; ring++) {
      const rr = (w.r * ring) / 4.4;
      ctx.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * 6.28 + w.rot;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPrey(ctx, state, t) {
  for (const p of state.prey) {
    const d = p.def;
    ctx.save();
    ctx.translate(p.x, p.y);
    const ang = Math.atan2(p.vy, p.vx) || 0;
    ctx.rotate(ang);
    ctx.fillStyle = d.color;
    ctx.globalAlpha = 0.95;
    if (d.id === 'moth') {
      const flap = 0.6 + Math.sin(p.wob * 2) * 0.35;
      ctx.beginPath();
      ctx.ellipse(-1, 0, d.r, d.r * flap, 0, 0, 6.28);
      ctx.fill();
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.ellipse(4, 0, d.r * 0.5, d.r * 0.4, 0, 0, 6.28);
      ctx.fill();
    } else if (d.id === 'fly') {
      ctx.beginPath();
      ctx.ellipse(0, 0, d.r, d.r * 0.75, 0, 0, 6.28);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(-2, -d.r * 0.6, d.r * 0.8, d.r * 0.4, -0.4, 0, 6.28);
      ctx.fill();
    } else if (d.id === 'beetle') {
      ctx.beginPath();
      ctx.ellipse(0, 0, d.r * 1.15, d.r * 0.95, 0, 0, 6.28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,16,30,0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-d.r * 1.1, 0);
      ctx.lineTo(d.r * 0.9, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(20,16,30,0.8)';
      ctx.beginPath();
      ctx.ellipse(d.r * 1.0, 0, d.r * 0.35, d.r * 0.4, 0, 0, 6.28);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, d.r * 1.25, d.r * 0.8, 0, 0, 6.28);
      ctx.fill();
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(d.r * 1.1, 0, d.r * 0.4, 0, 6.28);
      ctx.fill();
    }
    ctx.restore();

    // 体型门槛：能吃 = 绿色细圈，不能吃 = 红色虚线圈（硬壳加刺）
    const edible = p.edible !== false && d.size <= state.stats.size;
    ctx.save();
    if (!edible) {
      ctx.strokeStyle = 'rgba(255,110,110,0.55)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1.1;
    } else {
      ctx.strokeStyle = 'rgba(157,247,192,0.22)';
      ctx.lineWidth = 1;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 4, 0, 6.28);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!edible && d.armor) {
      ctx.strokeStyle = 'rgba(255,140,110,0.75)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28 + p.wob * 0.5;
        const r0 = p.r + 4;
        const r1 = p.r + 9;
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0);
        ctx.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
        ctx.stroke();
      }
    }
    ctx.restore();

    if (p.stuck) {
      ctx.strokeStyle = 'rgba(200,247,232,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 3, 0, 6.28);
      ctx.stroke();
    }
  }
}

function drawPredators(ctx, state, t) {
  for (const d of state.predators) {
    const def = d.def;
    ctx.save();
    ctx.translate(d.x, d.y);
    const ang = Math.atan2(d.vy, d.vx) || 0;
    ctx.rotate(ang);
    if (d.hurtT > 0) ctx.globalAlpha = 0.55;
    if (d.type === 'mantis') {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 6.5, 0, 0, 6.28);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(15, 0, 5.5, 0, 6.28);
      ctx.fill();
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 2;
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(12, sy * 4);
        ctx.lineTo(24, sy * 10);
        ctx.lineTo(30, sy * 4);
        ctx.stroke();
      }
      ctx.strokeStyle = '#2b3d2b';
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 7, -5);
        ctx.lineTo(i * 7 - 6, -13);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i * 7, 5);
        ctx.lineTo(i * 7 - 6, 13);
        ctx.stroke();
      }
    } else {
      const flap = 0.4 + Math.abs(Math.sin(t * 9 + d.wanderT)) * 0.9;
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 5, 0, 0, 6.28);
      ctx.fill();
      ctx.globalAlpha *= 0.8;
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.quadraticCurveTo(-10, sy * 16 * flap, -18, sy * 6 * flap);
        ctx.quadraticCurveTo(-10, sy * 4, -2, 0);
        ctx.fill();
      }
    }
    ctx.restore();

    // 血条
    if (d.hp < d.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(d.x - 16, d.y - d.r - 12, 32, 3);
      ctx.fillStyle = '#ff8d6b';
      ctx.fillRect(d.x - 16, d.y - d.r - 12, 32 * Math.max(0, d.hp / d.maxHp), 3);
    }
    if (d.state === 'chase') {
      ctx.strokeStyle = 'rgba(255,110,110,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r + 6 + Math.sin(t * 8) * 2, 0, 6.28);
      ctx.stroke();
    }
  }
}

function drawSpider(ctx, state, t) {
  const s = state.spider;
  const f = FORMS[state.formId];
  const look = f.look;
  const hurt = s.hurtT > 0.2;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 9, look.legLen * 0.8, look.legLen * 0.62, 0, 0, 6.28);
  ctx.fill();
  const ang = typeof s.angle === 'number' ? s.angle : Math.atan2(s.fy, s.fx);
  ctx.rotate(ang);
  const alpha = s.stealth ? 0.42 : 1;
  ctx.globalAlpha = alpha;

  // 八条腿：从身体两侧呈扇形张开，两段折线 + 行走摆动
  const moving = Math.hypot(s.vx, s.vy) > 24;
  ctx.strokeStyle = hurt ? '#ff9a9a' : look.color;
  ctx.lineWidth = look.legW;
  ctx.lineCap = 'round';
  const L = look.legLen;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const base = 0.62 + i * 0.5;
      const swing = Math.sin(s.walkPhase + i * 1.4 + (side > 0 ? 0 : Math.PI)) * (moving ? 0.17 : 0.035);
      const a = base + swing;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const hx = 1;
      const hy = side * 4;
      const kx = ca * L * 0.62;
      const ky = side * (sa * L * 0.62 + 6);
      const fx = ca * L;
      const fy = side * (sa * L + 2);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(kx, ky);
      ctx.lineTo(fx, fy);
      ctx.stroke();
    }
  }

  // 腹部
  ctx.fillStyle = hurt ? '#ffd0d0' : look.color;
  ctx.beginPath();
  ctx.ellipse(-look.abdomen * 0.75, 0, look.abdomen, look.body * 1.15, 0, 0, 6.28);
  ctx.fill();
  // 腹部花纹
  ctx.fillStyle = look.accent;
  ctx.globalAlpha = alpha * 0.75;
  if (f.id === 'widow') {
    ctx.beginPath();
    ctx.ellipse(-look.abdomen * 0.75, 0, 3.5, 4.5, 0, 0, 6.28);
    ctx.fill();
  } else {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(-look.abdomen * (0.4 + i * 0.32), 0, 2.2, look.body * 0.5, 0, 0, 6.28);
      ctx.fill();
    }
  }
  ctx.globalAlpha = alpha;

  // 头胸部
  ctx.fillStyle = look.color;
  ctx.beginPath();
  ctx.ellipse(2, 0, look.body * 0.95, look.body * 0.85, 0, 0, 6.28);
  ctx.fill();

  // 眼
  const eyeR = f.id === 'jumper' ? 3.1 : 1.9;
  ctx.fillStyle = f.id === 'jumper' ? '#e8fbff' : look.accent;
  for (const sy of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(look.body * 0.55, sy * look.body * 0.34, eyeR, 0, 6.28);
    ctx.fill();
  }
  if (f.id === 'jumper') {
    ctx.fillStyle = '#1a2026';
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(look.body * 0.62, sy * look.body * 0.34, 1.3, 0, 6.28);
      ctx.fill();
    }
  }
  ctx.restore();

  if (s.stealth) {
    ctx.strokeStyle = 'rgba(160,220,255,0.35)';
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(s.x, s.y, look.legLen + 12, 0, 6.28);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawHazard(ctx, state, t) {
  const hz = state.hazard;
  if (!hz) return;
  const p = 1 - hz.t / hz.warn;
  ctx.save();
  ctx.strokeStyle = hz.type === 'bird' ? `rgba(255,150,90,${0.35 + p * 0.5})` : `rgba(200,180,150,${0.3 + p * 0.5})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(hz.x, hz.y, hz.r, 0, 6.28);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = hz.type === 'bird' ? `rgba(255,150,90,${0.06 + p * 0.1})` : `rgba(200,180,150,${0.05 + p * 0.1})`;
  ctx.beginPath();
  ctx.arc(hz.x, hz.y, hz.r * p, 0, 6.28);
  ctx.fill();
  ctx.restore();
}

export function drawFrame(ctx, state, renderer, t) {
  ctx.save();
  const shakeX = (Math.random() - 0.5) * state.shake;
  const shakeY = (Math.random() - 0.5) * state.shake;
  ctx.translate(shakeX, shakeY);

  ctx.drawImage(renderer.bg, 0, 0);

  // 掩体（在网之下）
  drawCover(ctx, state, t);
  drawWebs(ctx, state, t);
  drawPrey(ctx, state, t);
  drawPredators(ctx, state, t);
  drawHazard(ctx, state, t);
  drawSpider(ctx, state, t);

  // 粒子
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.t / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, 6.28);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 斩击
  for (const sl of state.slashes) {
    const k = sl.t / sl.max;
    ctx.strokeStyle = `rgba(235,255,245,${k * 0.75})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sl.x, sl.y, sl.r * (1.25 - k * 0.25), 0, 6.28);
    ctx.stroke();
  }

  // 飘字
  ctx.font = '600 13px "Noto Sans SC", system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const tx of state.texts) {
    ctx.globalAlpha = Math.min(1, tx.t * 2);
    ctx.fillStyle = tx.color;
    ctx.fillText(tx.str, tx.x, tx.y);
  }
  ctx.globalAlpha = 1;

  // 洞穴黑暗
  if (state.terrain.dark) {
    const s = state.spider;
    const vr = state.stats.vision * state.mods.visionMul * 0.95;
    const g = ctx.createRadialGradient(s.x, s.y, vr * 0.25, s.x, s.y, vr);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.65, 'rgba(2,3,6,0.55)');
    g.addColorStop(1, 'rgba(2,3,6,0.93)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // 掩体内高亮
  if (inCover(state)) {
    ctx.strokeStyle = 'rgba(140,240,190,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(state.spider.x, state.spider.y, 26, 0, 6.28);
    ctx.stroke();
  }

  // 暗角
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.92);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();
}
