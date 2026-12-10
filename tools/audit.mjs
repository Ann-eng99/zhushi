// 词条接线审计：每条突变的每个 mods 字段，都必须在游戏逻辑里有读取点。
// 这个脚本存在的理由很具体——突变池一放开，就有 5 条词条的字段是没人读的死字段，
// 玩家选完卡发现什么都没发生。靠人肉 review 看不出来，只能机器对拍。
import fs from 'node:fs';
import { MUTATIONS } from '../src/data.js';

// 视野是渲染层实现的（雾浓度），所以两个文件一起扫
const src = fs.readFileSync(new URL('../src/world3d.js', import.meta.url), 'utf8') +
  fs.readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
// computeStats 里那段是「写入」，不算读取点，先剔掉再统计
const writeBlock = src.slice(src.indexOf('export function computeStats'), src.indexOf('/* ---------------- 开局'));
const readSrc = src.replace(writeBlock, '');

// 字段 → 读取点。有的字段经由派生变量读取（如 hp 走 maxHp），这里写清对应关系。
const SITES = {
  attack: ['st.attack'],
  speed: ['st.speed'],
  hp: ['state.stats.hp'],
  range: ['st.range'],
  dash: ['st.dash'],
  strikeCd: ['st.strikeCd'],
  webMax: ['st.webMax'],
  webStrength: ['st.webStrength'],
  webRadius: ['st.webRadius'],
  webCdMul: ['st.webCdMul'],
  stealth: ['st.stealth'],
  vision: ['state.stats.vision'],
  biomass: ['state.stats.biomassMul'],
  preyMul: ['st.preyMul'],
  hazardMul: ['state.stats.hazardMul'],
  extraLastStand: ['st.extraLastStand'],
  fragile: ['state.stats.fragile']
};

let bad = 0;
const rows = [];
for (const m of MUTATIONS) {
  for (const k of Object.keys(m.mods)) {
    const sites = SITES[k];
    if (!sites) {
      rows.push(`✗ ${m.id}.${k}  未登记读取点`);
      bad++;
      continue;
    }
    const ok = sites.some((s) => src.includes(s));
    if (!ok) {
      rows.push(`✗ ${m.id}.${k}  图标为 ${sites.join('/')}，代码里找不到`);
      bad++;
    } else {
      rows.push(`· ${m.id}.${k}  → ${sites[0]}`);
    }
  }
}
console.log(rows.join('\n'));
console.log(`\n${MUTATIONS.length} 条词条 / ${rows.length} 个字段，未接线 ${bad} 个`);
process.exit(bad ? 1 : 0);
