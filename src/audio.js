// 极简 WebAudio 音效：不用任何音频文件，全部现场合成
let ctx = null;
let master = null;
let started = false;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);
  return ctx;
}

export function unlock() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  if (!started) {
    started = true;
    startAmbient();
  }
}

function blip(freq, dur, type = 'sine', gain = 0.5, slideTo = null) {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, gain = 0.25, filterFreq = 1200) {
  const c = ensure();
  if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = filterFreq;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start();
}

function startAmbient() {
  const c = ensure();
  if (!c) return;
  // 低频风声：噪声循环 + 低通
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.35;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 420;
  const g = c.createGain();
  g.gain.value = 0.05;
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  lfo.frequency.value = 0.08;
  lfoGain.gain.value = 0.03;
  lfo.connect(lfoGain).connect(g.gain);
  src.connect(f).connect(g).connect(master);
  src.start();
  lfo.start();
}

export const sfx = {
  eat() {
    blip(320, 0.09, 'square', 0.28, 180);
    noise(0.06, 0.12, 2400);
  },
  bite() {
    blip(180, 0.07, 'sawtooth', 0.2, 120);
  },
  hurt() {
    blip(140, 0.22, 'sawtooth', 0.3, 70);
    noise(0.12, 0.16, 800);
  },
  // 威胁预警：一声下滑的啼叫。2.2 秒的预警期里玩家可能正低头追虫子，
  // 声音是唯一能把他从「专注猎杀」拽回「现在得跑」的通道。
  alert() {
    blip(1500, 0.30, 'sawtooth', 0.09, 560);
    noise(0.20, 0.07, 4200);
  },
  // 落地：低频冲击。这一下必须比挨咬的「痛」更重，否则事件读作「掉了个血」
  boom() {
    blip(92, 0.36, 'sine', 0.40, 40);
    noise(0.28, 0.28, 480);
  },
  // 挥空：只有空气声、音量很低。不抢戏，但能确认「这一下确实按出去了」——
  // 冷却中的按键是完全静音的，两者必须能被耳朵分开。
  whiff() {
    noise(0.07, 0.06, 2800);
  },
  // 命中：短促的实心一击
  hit() {
    blip(240, 0.06, 'square', 0.16, 150);
    noise(0.04, 0.09, 1900);
  },
  web() {
    noise(0.10, 0.08, 900);
    blip(300, 0.05, 'triangle', 0.07, 200);
  },
  // 低饱食心跳：两下闷响，间隔 130ms。只在快饿死时出现，不能做成循环 BGM
  heartbeat() {
    blip(58, 0.10, 'sine', 0.28, 38);
    setTimeout(() => blip(50, 0.12, 'sine', 0.20, 34), 130);
  },
  evolve() {
    [0, 0.12, 0.24].forEach((d, i) => setTimeout(() => blip(330 * (1 + i * 0.5), 0.22, 'triangle', 0.25, 520 * (1 + i * 0.5)), d * 1000));
  },
  egg() {
    [0, 0.15, 0.3, 0.45].forEach((d, i) => setTimeout(() => blip(220 * (1 + i * 0.33), 0.3, 'sine', 0.22, 440 * (1 + i * 0.33)), d * 1000));
  },
  death() {
    blip(220, 0.5, 'sawtooth', 0.3, 50);
  },
  click() {
    blip(520, 0.05, 'sine', 0.18);
  }
};
