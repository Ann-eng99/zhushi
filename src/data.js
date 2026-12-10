// 《蛛噬》v0.5 数据表：形态 / 猎物 / 天敌 / 威胁节奏 / 地形 / 突变 / 环境词条
// 两版共用：2D（world.js）与 3D（world3d.js）都从这里取数，改数值只改这一处。
// 形态分三层：新动词（布网 / 突袭 / 点跳）→ 同族变体（换风险）→ 通用词条。

export const FORMS = {
  hatchling: {
    id: 'hatchling',
    name: '幼蛛',
    en: 'Hatchling',
    family: 'any',
    tier: 1,
    size: 1,
    desc: '刚散窝的幼体。体型太小，只咬得动瓢虫这类软小的猎物。',
    bioNeeded: 48,
    next: ['orbweaver', 'wolf', 'jumper'],
    stats: { size: 1, speed: 158, hp: 88, attack: 8, range: 34, vision: 320, stealth: 0.55, webMax: 0, webStrength: 0, dash: 95, strikeCd: 0.45 },
    look: { body: 11, abdomen: 15, color: '#8c98a1', accent: '#eef5f8', legLen: 32, legW: 2.4 }
  },
  // ---- 分支一：新动词 = 布网 ----
  orbweaver: {
    id: 'orbweaver',
    name: '园蛛',
    en: 'Orb Weaver',
    family: 'web',
    tier: 2,
    size: 2,
    desc: '圆网蛛科。把猎场交给网，自己负责收账。突袭很弱，网很强。',
    bioNeeded: 120,
    next: ['nephila', 'funnel'],
    stats: { size: 2, speed: 122, hp: 118, attack: 7, range: 32, vision: 310, stealth: 0.62, webMax: 3, webStrength: 1.15, dash: 40, strikeCd: 0.7 },
    look: { body: 12, abdomen: 19, color: '#c2a05a', accent: '#f6e7bd', legLen: 38, legW: 2.5 }
  },
  // ---- 分支二：新动词 = 突袭 ----
  wolf: {
    id: 'wolf',
    name: '狼蛛',
    en: 'Wolf Spider',
    family: 'hunt',
    tier: 2,
    size: 2,
    desc: '狼蛛科。不结网，靠腿追猎，正面扑咬，用速度换命。',
    bioNeeded: 120,
    next: ['tarantula', 'pisaurid'],
    passive: 'relentless',
    passiveText: '追击：持续追猎会越跑越快',
    stats: { size: 2, speed: 198, hp: 110, attack: 15, range: 38, vision: 340, stealth: 0.42, webMax: 0, webStrength: 0, dash: 150, strikeCd: 0.34 },
    look: { body: 12, abdomen: 17, color: '#8f7050', accent: '#e6d3b3', legLen: 36, legW: 2.7 }
  },
  // ---- 分支三：新动词 = 定点跳杀 ----
  jumper: {
    id: 'jumper',
    name: '跳蛛',
    en: 'Jumping Spider',
    family: 'hunt',
    tier: 2,
    size: 3,
    desc: '跳蛛科。体型够大，能啃硬壳甲虫；一跃扑杀，但血薄。',
    bioNeeded: 120,
    next: ['crab', 'antmimic'],
    passive: 'hardLanding',
    passiveText: '爆发：跳杀后会短暂僵直',
    stats: { size: 3, speed: 206, hp: 96, attack: 20, range: 40, vision: 400, stealth: 0.42, webMax: 0, webStrength: 0, dash: 225, strikeCd: 0.62 },
    look: { body: 13, abdomen: 17, color: '#6d7a84', accent: '#cfe6f2', legLen: 26, legW: 2.6 }
  },
  // ---- T3：只改数值 + 一条被动，不写新动词 ----
  nephila: {
    id: 'nephila',
    name: '络新妇',
    en: 'Golden Orb Weaver',
    family: 'web',
    tier: 3,
    size: 3,
    passive: 'webBonus',
    passiveText: '金网：网中猎物产出 +35%',
    desc: '络新妇属。巨网如金，落网即被抽干。慢得像在发呆。',
    bioNeeded: 75,
    matureAt: 175,
    next: [],
    stats: { size: 3, speed: 112, hp: 150, attack: 8, range: 30, vision: 300, stealth: 0.5, webMax: 5, webStrength: 2.0, dash: 30, strikeCd: 0.8 },
    look: { body: 14, abdomen: 24, color: '#c9a13c', accent: '#ffe9a8', legLen: 44, legW: 2.8 }
  },
  tarantula: {
    id: 'tarantula',
    name: '捕鸟蛛',
    en: 'Tarantula',
    family: 'hunt',
    tier: 3,
    size: 3,
    passive: 'shock',
    passiveText: '跺脚：受击时震退周围天敌',
    desc: '捕鸟蛛科。厚重多毛，靠体型硬吃；被咬会跺脚把天敌震开。',
    bioNeeded: 75,
    matureAt: 185,
    next: [],
    stats: { size: 3, speed: 122, hp: 220, attack: 28, range: 44, vision: 320, stealth: 0.25, webMax: 0, webStrength: 0, dash: 90, strikeCd: 0.7 },
    look: { body: 16, abdomen: 24, color: '#7d6045', accent: '#e6cba8', legLen: 40, legW: 3.6 }
  },
  crab: {
    id: 'crab',
    name: '蟹蛛',
    en: 'Crab Spider',
    family: 'hunt',
    tier: 3,
    size: 3,
    passive: 'ambush',
    passiveText: '伏击：静止潜伏后第一击三倍伤害',
    desc: '蟹蛛科。花上横着走，不动就是最好的武器；潜伏后一击致命。',
    bioNeeded: 75,
    matureAt: 175,
    next: [],
    stats: { size: 3, speed: 152, hp: 120, attack: 16, range: 40, vision: 340, stealth: 0.75, webMax: 0, webStrength: 0, dash: 70, strikeCd: 0.6 },
    look: { body: 14, abdomen: 20, color: '#c4a878', accent: '#fff0d0', legLen: 34, legW: 3 }
  },
  // ---- 同族变体：同一套动词，换一套风险 ----
  funnel: {
    id: 'funnel',
    name: '漏斗网蛛',
    en: 'Funnel Weaver',
    family: 'web',
    tier: 3,
    size: 3,
    passive: 'webWide',
    passiveText: '广网：网半径 +35%，织得更快',
    desc: '园蛛的另一路。不追求金网产量，把网铺得更开，靠面积吃猎物。',
    bioNeeded: 75,
    matureAt: 175,
    next: [],
    stats: { size: 3, speed: 132, hp: 132, attack: 8, range: 30, vision: 315, stealth: 0.55, webMax: 4, webStrength: 1.5, dash: 40, strikeCd: 0.7 },
    look: { body: 13, abdomen: 21, color: '#b09a68', accent: '#f2e6c8', legLen: 42, legW: 2.6 }
  },
  pisaurid: {
    id: 'pisaurid',
    name: '盗蛛',
    en: 'Nursery Web Spider',
    family: 'hunt',
    tier: 3,
    size: 3,
    passive: 'swift',
    passiveText: '疾行：移速 +12%，突袭伤害 +30%',
    desc: '狼蛛的另一路。放弃厚甲，换成更快的腿和更狠的扑咬。',
    bioNeeded: 75,
    matureAt: 185,
    next: [],
    stats: { size: 3, speed: 214, hp: 150, attack: 19, range: 42, vision: 350, stealth: 0.38, webMax: 0, webStrength: 0, dash: 175, strikeCd: 0.34 },
    look: { body: 13, abdomen: 19, color: '#9a7c58', accent: '#e8d2ad', legLen: 40, legW: 2.8 }
  },
  antmimic: {
    id: 'antmimic',
    name: '蚁蛛',
    en: 'Ant Mimic',
    family: 'hunt',
    tier: 3,
    size: 3,
    passive: 'mimic',
    passiveText: '拟态：天敌视野 -50%，混在虫群里',
    desc: '跳蛛的另一路。装成蚂蚁，天敌看不见你，代价是扑杀没那么狠。',
    bioNeeded: 75,
    matureAt: 175,
    next: [],
    stats: { size: 3, speed: 186, hp: 112, attack: 15, range: 38, vision: 380, stealth: 0.72, webMax: 0, webStrength: 0, dash: 210, strikeCd: 0.5 },
    look: { body: 12, abdomen: 18, color: '#5f5a50', accent: '#d8cfc4', legLen: 30, legW: 2.4 }
  }
};

// 还没做的两个「新动词」形态。上面 FORMS 里的 T3 全部已实装，只是纯数据 + 一条被动。
export const FUTURE_FORMS = ['trapdoor', 'diving'];

// size: 1 软小 / 2 一般 / 3 硬壳。蜘蛛只能吃 size ≤ 自身 size 的猎物。
export const PREY = {
  aphid: { id: 'aphid', name: '瓢虫', r: 5.5, size: 1, speed: 14, value: 3, hp: 6, color: '#d8453c', flee: 90, flock: 1, weight: 3.2 },
  fly: { id: 'fly', name: '蝇', r: 6, size: 2, speed: 82, value: 4, hp: 8, color: '#9fc4e8', flee: 155, weight: 2.2 },
  moth: { id: 'moth', name: '蝉', r: 9, size: 2, speed: 50, value: 6, hp: 11, color: '#8f8a5a', flee: 125, flutter: 1, weight: 2 },
  beetle: { id: 'beetle', name: '甲虫', r: 8, size: 3, speed: 34, value: 10, hp: 18, color: '#8e7cc4', flee: 70, armor: 1, weight: 1.3 },
  ant: { id: 'ant', name: '蚁', r: 5, size: 1, speed: 62, value: 2, hp: 5, color: '#b9734f', flee: 70, weight: 1.6 }
};

// 天敌：两版共用一套，避免 2D / 3D 各写一份数值后漂移。
// dmg   = 贴脸咬一口的基础伤害
// pounce= 扑击命中伤害（螳螂蓄力 0.45s 后猛扑，蝙蝠俯冲）；远高于 dmg，
//         因为它是「有前摇、可躲」的那一下，必须够疼才有意义
// value = 反杀收益。刻意压到 12/14（约 3-4 只虫子）：
//         旧值 22 让「打天敌」比「吃虫子」更划算，最优解退化成了打架
// 可吃性只看体型半径：视觉上比蜘蛛小就能咬。
// 旧规则按 def.size（1/2/3 档）卡，导致「蝇」看着比蜘蛛小却吃不了——
// 现在用半径和蜘蛛体型算一个连续的「口器够不够得着」。
export function canEat(def, spiderSize) {
  return (def && def.r ? def.r : 6) <= 5 + (spiderSize || 1) * 2.6;
}
export const PREDATORS = {
  mantis: { id: 'mantis', name: '螳螂', hp: 52, dmg: 8, pounce: 16, sight: 240, speed: 100, value: 12, flying: false, r: 18, color: '#78c47a' },
  bat: { id: 'bat', name: '蝙蝠', hp: 34, dmg: 8, pounce: 14, sight: 320, speed: 126, value: 14, flying: true, r: 13, color: '#8f8fb0' }
};

// 威胁事件的公共参数：两个版本用同一套节奏，玩家换个版本不用重新学。
// 逻辑：先给一块「安全期」让玩家学会吃，之后事件间隔随时间缩短，但有下限。
export const THREAT = {
  firstDelay: 32,  // 开局 32 秒内不刷事件。够吃 6-8 只，也够看懂操作
  baseGap: 26,      // 基准间隔（秒）。约等于 3-5 只猎物的时间
  minGap: 15,       // 下限。再快就变成「一直在躲」，没有猎杀窗口
  shrink: 0.015,    // 每秒把间隔缩短这么多：10 分钟时刚好压到下限附近
  warn: 2.2,       // 预警时长。低于 1.5s 人来不及反应，高于 3s 就没有紧张感
  radius: 85,      // 圆形 AOE 半径。175 时直径铺满整个镜头，读不出「一个落点」；85 能整圈看见
  damage: 18        // 一次命中 18 点：幼蛛 88 血的 20%，三下致死，属于「必须躲」
};

export const TERRAINS = {
  garden: {
    id: 'garden',
    name: '花园',
    tag: '草叶藏身',
    desc: '花叶之间猎物多，青蛙在草丛里蹲。草叶下能藏身。',
    prey: ['aphid', 'fly', 'moth', 'beetle'],
    preyCount: 10,
    cover: 'grass',
    coverCount: 7,
    vision: 320,
    dark: false,
    // 2D 版原本 garden.hazards 是空数组，等于整张图没有威胁事件——
    // world.js 里那套「预警 2s → 命中判定 → 掩体免伤」的逻辑从来没被跑过。
    // 这里补上 bird，让已有的实现真正生效，而不是再写一套新的。
    hazards: ['bird'],
    bg: '#101a12',
    bg2: '#182a1a',
    haze: '#7fe0a0',
    ground: ['#16241a', '#1d3020', '#0d150f']
  },
  // v0.2 预留：洞穴
  cave: {
    id: 'cave',
    name: '洞穴',
    tag: '视野受限',
    desc: '视野受限，蝙蝠听声定位。（未开放）',
    locked: true,
    prey: ['aphid', 'beetle'],
    preyCount: 8,
    cover: 'rock',
    coverCount: 5,
    vision: 175,
    dark: true,
    hazards: ['bat'],
    bg: '#0a0b10',
    bg2: '#111320',
    haze: '#8fa3c8',
    ground: ['#0e1018', '#151827', '#08090f']
  }
};

export const RARITY = {
  normal: { name: '常见', color: '#8fa3b0' },
  rare: { name: '稀有', color: '#6fc3ff' },
  mutant: { name: '变异', color: '#c48bff' },
  atavism: { name: '返祖', color: '#ffb24d' }
};

export const MUTATIONS = [
  { id: 'shield', name: '甲壳硬化', tag: 'any', rarity: 'normal', desc: '受到伤害 -25%。', mods: { shield: 0.25 } },
  { id: 'swift', name: '疾行', tag: 'any', rarity: 'normal', desc: '移速 +15%。', mods: { speed: 0.15 } },
  { id: 'devour', name: '强化吞噬', tag: 'any', rarity: 'rare', desc: '吞噬获得的生物质 +30%。', mods: { devour: 0.3 } },
  { id: 'chelicera', name: '巨螯', tag: 'any', rarity: 'normal', desc: '咬合伤害 +25%，移速 -4%。', mods: { attack: 0.25, speed: -0.04 } },
  { id: 'plate', name: '厚甲', tag: 'any', rarity: 'normal', desc: '生命 +30%，移速 -8%。', mods: { hp: 0.3, speed: -0.08 } },
  { id: 'ocelli', name: '锐眼', tag: 'any', rarity: 'rare', desc: '视野 +25%。', mods: { vision: 0.25 } },
  { id: 'light', name: '轻身', tag: 'any', rarity: 'normal', desc: '移速 +10%，生命 -6%。', mods: { speed: 0.1, hp: -0.06 } },
  { id: 'glutton', name: '暴食', tag: 'any', rarity: 'rare', desc: '吞噬收益 +20%，生命 -10%。', mods: { devour: 0.2, hp: -0.1 } },
  { id: 'venom', name: '毒腺', tag: 'any', rarity: 'rare', desc: '攻击 +15%，移速 -3%。', mods: { attack: 0.15, speed: -0.03 } },
  { id: 'regrow', name: '再生', tag: 'any', rarity: 'atavism', desc: '断腿逃生可以再用一次。', mods: { extraLastStand: 1 } }
];

export const ENV_MODS = [
  { id: 'swarm', name: '虫潮', desc: '猎物数量 +50%', preyMul: 1.5 },
  { id: 'mold', name: '霉雨', desc: '网强度 -25%，移速 -8%', webMul: 0.75, speedMul: 0.92 },
  { id: 'pesticide', name: '农药残留', desc: '猎物 -30%，但生物质价值 +50%', preyMul: 0.7, biomassMul: 1.5 },
  { id: 'fog', name: '蛛网浓雾', desc: '视野 -20%', visionMul: 0.8 },
  { id: 'heat', name: '高温', desc: '突袭冷却 +20%', cdMul: 1.2 },
  { id: 'night', name: '长夜', desc: '猎物 +20%', hazardMul: 1.4, preyMul: 1.2 }
];

export const RARITY_WEIGHT = { normal: 60, rare: 28, mutant: 8, atavism: 4 };

// 每个形态一个固定加成：形态本身决定玩法，不再靠三选一抽突变
export const FORM_BUFFS = {
  hatchling: { name: '轻装', desc: '移速 +10%', mods: { speed: 0.1 } },
  orbweaver: { name: '网感', desc: '网强度 +20%', mods: { webStrength: 0.2 } },
  wolf: { name: '追猎', desc: '移速 +10%，攻击 +8%', mods: { speed: 0.1, attack: 0.08 } },
  jumper: { name: '弹跳', desc: '突袭距离 +20%', mods: { dash: 0.2 } },
  nephila: { name: '金网', desc: '吞噬收益 +18%', mods: { devour: 0.18 } },
  funnel: { name: '广网', desc: '网半径 +20%', mods: { webRadius: 0.2 } },
  tarantula: { name: '厚甲', desc: '生命 +18%', mods: { hp: 0.18 } },
  pisaurid: { name: '疾行', desc: '移速 +12%', mods: { speed: 0.12 } },
  crab: { name: '伏击', desc: '攻击 +16%', mods: { attack: 0.16 } },
  antmimic: { name: '拟态', desc: '潜行 +0.1，移速 +5%', mods: { stealth: 0.1, speed: 0.05 } }
};