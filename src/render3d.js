// 《蛛噬 3D》渲染：自然形态（圆柱茎、球体石块、曲面地形、关节腿蜘蛛）
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { FBXLoader } from '../vendor/addons/FBXLoader.js';
import { clone as skClone } from '../vendor/utils/SkeletonUtils.js';
import { FORMS } from './data.js';
import { W, H, groundH, zoneAt, groundNormal } from './world3d.js';

const S = 40;
const toX = (x) => (x - W / 2) / S;
const toZ = (z) => (z - H / 2) / S;
const toY = (h) => h / S;

// 三阶色阶：卡通渲染用。第一阶别压太黑，否则画面整体发闷
const gradientMap = (() => {
  const c = document.createElement('canvas');
  c.width = 3;
  c.height = 1;
  const g = c.getContext('2d');
  ['#6d6a5f', '#b6b0a0', '#ffffff'].forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(i, 0, 1, 1);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

// 地表噪声贴图：大块斑驳压暗 + 细颗粒，别用纯白噪点，会像一层灰
const noiseTex = (() => {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 18 + Math.random() * 52;
    const dark = Math.random() < 0.62;
    const v = dark ? 0 : 255;
    const a = 0.05 + Math.random() * 0.07;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${v},${v},${v},${a})`);
    grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2600; i++) {
    const v = 205 + Math.random() * 50;
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 11);
  return tex;
})();

// 软边圆盘：地面斑块用它，边缘化开，不会像贴上去的硬色块
// 鸟影：一只俯冲的猛禽剪影，贴地当阴影用。事件预警时从 1.7 倍收到 1 倍
const hawkTex = (() => {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.translate(s / 2, s / 2);
  g.fillStyle = 'rgba(0,0,0,1)';
  // 身体
  g.beginPath();
  g.ellipse(0, 6, 18, 46, 0, 0, 6.28);
  g.fill();
  // 尾
  g.beginPath();
  g.moveTo(-14, 44);
  g.lineTo(14, 44);
  g.lineTo(0, 84);
  g.closePath();
  g.fill();
  // 两翼：后掠的弯翼
  for (const sgn of [-1, 1]) {
    g.beginPath();
    g.moveTo(sgn * 14, -16);
    g.bezierCurveTo(sgn * 58, -34, sgn * 96, 6, sgn * 108, 54);
    g.bezierCurveTo(sgn * 78, 30, sgn * 44, 24, sgn * 12, 20);
    g.closePath();
    g.fill();
  }
  // 头
  g.beginPath();
  g.ellipse(0, -42, 13, 16, 0, 0, 6.28);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
})();

const orbTmpColor = new THREE.Color();

const softDiscTex = (() => {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.82)');
  grd.addColorStop(0.78, 'rgba(255,255,255,0.26)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
})();

// 巢穴的丝垫：放射状丝线 + 几圈同心环，边缘用径向 alpha 化开
const nestSilkTex = (() => {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  const R = s / 2 - 6;
  g.strokeStyle = 'rgba(228,255,243,0.85)';
  g.lineCap = 'round';
  const spokes = 14;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const rr = R * (0.62 + (i % 3) * 0.1);
    g.lineWidth = i % 2 ? 1.3 : 2.2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.quadraticCurveTo(cx + Math.cos(a) * rr * 0.6, cy + Math.sin(a) * rr * 0.6 + 8, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    g.stroke();
  }
  g.lineWidth = 1.4;
  for (let k = 1; k <= 4; k++) {
    const rr = (R * k) / 5;
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const sag = 1 - 0.06 * Math.abs(Math.sin(a * 3 + k));
      const x = cx + Math.cos(a) * rr * sag;
      const y = cy + Math.sin(a) * rr * sag;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.72, 'rgba(255,255,255,0.55)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
})();

const MAT_KEYS = ['map', 'transparent', 'opacity', 'side', 'depthWrite', 'vertexColors', 'alphaTest'];const mat = (color, opts = {}) => {
  const o = {};
  for (const k of MAT_KEYS) if (opts[k] !== undefined) o[k] = opts[k];
  return new THREE.MeshToonMaterial({ color, gradientMap, ...o });
};

// 描边：背面壳
function addOutline(mesh, scale = 1.06, color = 0x101a14) {
  const geo = mesh.geometry.clone();
  const outline = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }));
  outline.scale.setScalar(scale);
  outline.userData.outline = true;
  mesh.add(outline);
  return mesh;
}

function limb(a, b, r0, r1, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 6), material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.userData.baseLen = len;
  return mesh;
}

// 把已有圆柱摆到 a→b
function placeLimb(mesh, a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-5) return;
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.scale.y = len / (mesh.userData.baseLen || len);
}

// 两段腿解算：膝盖朝上弯
function solveKnee(hip, foot, l1, l2, up) {
  const d = new THREE.Vector3().subVectors(foot, hip);
  let dist = d.length();
  const maxD = (l1 + l2) * 0.995;
  if (dist > maxD) {
    d.multiplyScalar(maxD / dist);
    dist = maxD;
  }
  const dir = d.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = up.clone().addScaledVector(dir, -up.dot(dir)).normalize();
  return hip.clone().addScaledVector(dir, a).addScaledVector(perp, h);
}

// 水面边缘：中间不透明、最外圈 alpha 淡出，水边不再是硬线
const waterEdgeTex = (() => {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.86, 'rgba(255,255,255,1)');
  grd.addColorStop(0.96, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
})();

// 湿泥岸：中心的透明圈 → 边缘一圈深色湿土
const shoreBandTex = (() => {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0)');
  grd.addColorStop(0.72, 'rgba(0,0,0,0.3)');
  grd.addColorStop(0.86, 'rgba(0,0,0,0.62)');
  grd.addColorStop(0.96, 'rgba(0,0,0,0.28)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
})();

// 水面高光：一条软边的横向亮带，加色混合，慢慢漂
const glintTex = (() => {
  const w = 256;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, w, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.32, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.68, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const gv = g.createLinearGradient(0, 0, 0, h);
  gv.addColorStop(0, 'rgba(0,0,0,0)');
  gv.addColorStop(0.5, 'rgba(0,0,0,1)');
  gv.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gv;
  g.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(c);
})();

// 叶片/花瓣共用的形状：底在原点、尖朝 +Y 的扁叶子
const LEAF_GEO = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.52, 0.14, 0.44, 0.72, 0, 1);
  s.bezierCurveTo(-0.44, 0.72, -0.52, 0.14, 0, 0);
  return new THREE.ShapeGeometry(s, 6);
})();

export function createRenderer3D(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 胶片式的高光收束：亮部不会直接切成一片死白，黄昏的暖光才留得住
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;

  const scene = new THREE.Scene();
  const barRight = new THREE.Vector3();
  const barPos = new THREE.Vector3();
  const barScl = new THREE.Vector3();
  const barMtx = new THREE.Matrix4();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 560);

  /* ---------- 植物摇摆：整株绕根部轻微晃，别让花像插在棍子上 ---------- */
  let swayers = [];
  const SWAY_Q = new THREE.Quaternion();
  const SWAY_E = new THREE.Euler();
  function addSway(obj, amp = 0.03) {
    swayers.push({ obj, base: obj.quaternion.clone(), phase: Math.random() * 6.28, amp });
  }

  const hemi = new THREE.HemisphereLight(0xffdcb8, 0x4a5040, 0.9);
  const sun = new THREE.DirectionalLight(0xffdfae, 2.5);
  sun.position.set(13, 7.5, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3.5;
  sun.shadow.bias = -0.0007;
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 90 });
  // 光的目标点跟着蜘蛛走：这样光的方向恒定，只平移光的覆盖范围
  const sunTarget = new THREE.Object3D();
  sun.target = sunTarget;
  scene.add(hemi, sun, sunTarget);

  // 背光：从相机反向打冷色，给蜘蛛和草叶勾一条轮廓边
  const back = new THREE.DirectionalLight(0x9dc0ff, 0.85);
  back.position.set(-8, 5, -11);
  scene.add(back);

  // 天光反弹：地面向上反射的暖绿补光，压掉阴影里的死黑
  const bounce = new THREE.DirectionalLight(0x9fbf76, 0.42);
  bounce.position.set(0, -6, 3);
  scene.add(bounce);

  // 镜头补光：从观众这一侧打一盏冷色弱光，暗部才不会糊成一块黑
  const fill = new THREE.DirectionalLight(0xb7d2ee, 0.55);
  const fillTarget = new THREE.Object3D();
  fill.target = fillTarget;
  scene.add(fill, fillTarget);

  /* ---------- 天空穹顶 ---------- */
  const SKY_R = 220;
  const sky = (() => {
    const geo = new THREE.SphereGeometry(SKY_R, 40, 26);
    const pos = geo.attributes.position;
    const top = new THREE.Color(0x22405c);
    const mid = new THREE.Color(0x8ea7b8);
    const hor = new THREE.Color(0xf7cb95);
    const low = new THREE.Color(0x3a4a2c);
    const c = new THREE.Color();
    const col = [];
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / SKY_R;
      if (y >= 0) {
        const t = Math.min(1, y / 0.62);
        c.copy(hor).lerp(mid, Math.min(1, t * 1.75));
        if (t > 0.52) c.lerp(top, (t - 0.52) / 0.48);
      } else {
        c.copy(hor).lerp(low, Math.min(1, -y / 0.2));
      }
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    m.renderOrder = -1000;
    return m;
  })();
  scene.add(sky);

  // 远景山脊：两圈低多边形的锥形山，靠雾做空气透视，给地平线分层
  {
    const far = new THREE.Group();
    const RINGS = [
      { r: 118, n: 26, hMin: 7, hMax: 15, col: 0x7f8f6e, spread: 0.3 },
      { r: 172, n: 22, hMin: 11, hMax: 24, col: 0x9aa08a, spread: 0.42 }
    ];
    for (const ring of RINGS) {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + Math.random() * 0.12;
        const rr = ring.r * (1 + (Math.random() - 0.5) * ring.spread);
        const h = ring.hMin + Math.random() * (ring.hMax - ring.hMin);
        const rad = h * (1.5 + Math.random() * 1.3);
        const geo = new THREE.ConeGeometry(rad, h, 6, 1);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ring.col, fog: false }));
        m.position.set(Math.cos(a) * rr, h / 2 - 9, Math.sin(a) * rr);
        m.rotation.y = Math.random() * 6.28;
        far.add(m);
      }
    }
    far.renderOrder = -900;
    scene.add(far);
  }

  // 太阳：低角度暖光斑，给画面一个"光从哪来"的锚
  const sunGlow = (() => {
    const size = 256;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(255,247,225,1)');
    grd.addColorStop(0.16, 'rgba(255,229,178,0.8)');
    grd.addColorStop(0.44, 'rgba(255,203,140,0.26)');
    grd.addColorStop(1, 'rgba(255,186,120,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(cv),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false
      })
    );
    sp.scale.setScalar(120);
    sp.renderOrder = -999;
    return sp;
  })();
  scene.add(sunGlow);
  const sunDir = sun.position.clone().normalize();

  const world = new THREE.Group();
  scene.add(world);
  let current = null;

  /* ---------- 地形 ---------- */
  function buildGround(state) {
    const wU = W / S;
    const hU = H / S;
    const geo = new THREE.PlaneGeometry(wU * 3.4, hU * 3.4, 400, 280);
    const pos = geo.attributes.position;
    const colors = [];
    const zoneCols = {};
    for (const [k, v] of Object.entries(state.scene.zones || {})) {
      zoneCols[k] = { ground: new THREE.Color(v.ground), grass: new THREE.Color(v.grass) };
    }
    const cRock = new THREE.Color(0x6d675d);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const wx = px * S + W / 2;
      // 平面绕 X 轴 -90° 后，平面的 +y 对应世界 -z，采样时要取反
      const wz = -py * S + H / 2;
      let h = groundH(state, wx, wz);
      // 地图外缘往下弯，形成弧形地平线，不出现直边
      const ex = Math.max(0, (Math.abs(wx - W / 2) - W * 0.5) / (W * 0.55));
      const ez = Math.max(0, (Math.abs(wz - H / 2) - H * 0.5) / (H * 0.55));
      const edge = Math.max(ex, ez);
      if (edge > 0) h -= 340 * edge * edge;
      pos.setZ(i, h / S);
      const warpX = Math.sin(wz * 0.009) * 90 + Math.sin(wz * 0.027 + wx * 0.006) * 40;
      const warpZ = Math.cos(wx * 0.010) * 90 + Math.cos(wx * 0.024 + wz * 0.005) * 40;
      // 分区色做多点混合，边界不再是硬切换
      const cBase = new THREE.Color(0, 0, 0);
      const samples = [0, 0];
      const wallColor = new THREE.Color(0x2c3a28);
      for (const [ox, oz] of [[0, 0], [130, 0], [-130, 0], [0, 130], [0, -130]]) {
        const pz = zoneCols[zoneAt(state, wx + warpX + ox, wz + warpZ + oz)] || zoneCols.grass;
        if (!pz) continue;
        const tt = 0.5 + 0.5 * Math.sin((wx + ox) * 0.008) * Math.cos((wz + oz) * 0.009);
        cBase.r += pz.ground.r * (1 - tt * 0.5) + pz.grass.r * tt * 0.5;
        cBase.g += pz.ground.g * (1 - tt * 0.5) + pz.grass.g * tt * 0.5;
        cBase.b += pz.ground.b * (1 - tt * 0.5) + pz.grass.b * tt * 0.5;
        samples[0]++;
      }
      const c = cBase.multiplyScalar(1 / Math.max(1, samples[0]));
      // 雪原：按到雪区边界的距离平滑过渡，不留直边
      const sn = state.scene.snow;
      if (sn) {
        const sdx = (wx - sn.x * W) / (sn.rx * W);
        const sdz = (wz - sn.z * H) / (sn.rz * H);
        const sd = Math.hypot(sdx, sdz);
        const sth = Math.atan2(sdz, sdx);
        const sw = 1 + (sn.wave || 0) * (Math.sin(sth * 3 + 1.7) * 0.6 + Math.sin(sth * 5 - 0.9) * 0.4);
        const snd = sd / Math.max(0.35, sw);
        const w = Math.max(0, Math.min(1, (1.25 - snd) / 0.55));
        if (w > 0) {
          const sm = w * w * (3 - 2 * w);
          c.lerp(new THREE.Color(0xdde6e6), 0.82 * sm);
        }
      }
      if (h > 160) c.lerp(cRock, Math.min(0.45, (h - 160) / 260));
      if (h < -20) c.lerp(new THREE.Color(0x25402f), 0.5);
      // 大块明暗：让平地不平，像阳光穿过叶隙
      const litA = 0.5 + 0.5 * Math.sin(wx * 0.0041 + 1.3) * Math.cos(wz * 0.0036 - 0.7);
      const litB = 0.5 + 0.5 * Math.sin(wx * 0.0151 - wz * 0.0118 + 2.1);
      const shade = 0.74 + 0.34 * litA + 0.09 * litB;
      // 远处压暗，配合雾把视线收进画面中心
      const dEdge = Math.max(Math.abs(px) / (wU * 1.05), Math.abs(py) / (hU * 1.05));
      const vig = 1 - 0.34 * dEdge * dEdge;
      c.multiplyScalar(Math.max(0.5, shade * vig));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, map: noiseTex, gradientMap }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  }

  const ROCK_COLS = [0x6b675e, 0x5f5c52, 0x77705f, 0x565752, 0x6e6250, 0x7d7463];
  function buildRock(r, state) {
    const grp = new THREE.Group();
    // 山上的石头小、平地的石头大
    const hgt = groundH(state, r.x, r.z);
    const sizeK = hgt > 110 ? 0.45 : hgt > 55 ? 0.68 : hgt > 20 ? 0.95 : 1.3;
    const baseR = (r.r * 0.36 * sizeK) / S;
    const seedA = r.seed || 1;
    const colIdx = Math.floor(Math.abs(Math.sin(seedA * 11.3)) * 100) % ROCK_COLS.length;
    const baseCol = new THREE.Color(ROCK_COLS[colIdx]);
    // 一坨石头由 3–5 块互相压着的石块组成，底部都埋进地里
    const lumpCount = 3 + (Math.floor(Math.abs(Math.sin(seedA * 4.7)) * 100) % 3);
    for (let i = 0; i < lumpCount; i++) {
      const sr = Math.abs(Math.sin(seedA * (i + 1.7) * 3.1));
      const lumpR = baseR * (i === 0 ? 1 : 0.5 + sr * 0.5);
      const geo = new THREE.IcosahedronGeometry(lumpR, i === 0 ? 2 : 1);
      const pos = geo.attributes.position;
      const ph1 = seedA * (2.3 + i);
      const ph2 = seedA * (5.1 - i * 0.7);
      const sq = 0.55 + sr * 0.3;
      for (let v = 0; v < pos.count; v++) {
        const x0 = pos.getX(v);
        const y0 = pos.getY(v);
        const z0 = pos.getZ(v);
        const k = 0.86 + 0.24 * Math.sin(x0 * 7 + z0 * 5 + ph1) * Math.sin(y0 * 6 + ph2);
        const ny = y0 / Math.max(0.001, lumpR);
        const flare = ny < 0 ? 1 + 1.05 * -ny : 1;
        pos.setXYZ(v, x0 * k * flare, y0 * k * sq, z0 * k * flare);
      }
      geo.computeVertexNormals();
      const shade = 0.88 + sr * 0.24;
      const c = baseCol.clone().multiplyScalar(shade);
      const mesh = new THREE.Mesh(geo, mat(c.getHex(), { roughness: 0.98, flatShading: true }));
      // 非首块往四周错开，互相重叠压住
      const ang = seedA * (i + 1) * 2.4;
      const off = i === 0 ? 0 : baseR * (0.42 + sr * 0.45);
      const gy = groundH(state, r.x + Math.cos(ang) * off * S, r.z + Math.sin(ang) * off * S) / S;
      // 埋得深一点，只露出上半部分，不会像摆在草上的石头道具
      mesh.position.set(Math.cos(ang) * off, gy + lumpR * (i === 0 ? 0.1 : 0.16), Math.sin(ang) * off);
      mesh.rotation.set((sr - 0.5) * 0.5, seedA * (i + 2) * 1.3, (sr - 0.5) * 0.4);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);
    }
    grp.position.set(toX(r.x), 0, toZ(r.z));
    grp.userData.isRock = true;
    // 记录石顶高度（px）和实际占地半径：碰撞要按视觉大小来，不能按生成半径，
    // 山上的石头 sizeK 只有 0.45，按生成半径挡路就会变成一圈空气墙。
    const bb = new THREE.Box3().setFromObject(grp);
    r.topPx = Math.max(12, bb.max.y * S);
    r.visR = Math.max(16, Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.5 * S);
    return grp;
  }

  /* 程序化树：直筒树干 + 2–3 团不规则叶冠，叶团错开压着，不做方块树 */
  function buildTree(height, seed) {
    const grp = new THREE.Group();
    const trunkH = height * (0.5 + (seed % 0.12));
    const trunkR = Math.max(0.035, height * 0.026);
    const barkMat = mat(0x6b5036, { roughness: 0.95 });
    const trunkGeo = new THREE.CylinderGeometry(trunkR * 0.7, trunkR * 1.25, trunkH, 6, 4);
    {
      const pp = trunkGeo.attributes.position;
      const bx = (seed - 0.5) * 0.12;
      for (let v = 0; v < pp.count; v++) {
        const yn = (pp.getY(v) + trunkH / 2) / Math.max(0.001, trunkH);
        pp.setX(v, pp.getX(v) + bx * yn * yn * trunkH);
      }
      trunkGeo.computeVertexNormals();
    }
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    grp.add(trunk);

    const GREENS = [0x4e7a3a, 0x5f8c45, 0x3f6a34, 0x577f3f];
    const clumps = 2 + Math.floor((seed * 7.3) % 2);
    for (let i = 0; i < clumps; i++) {
      const t = clumps === 1 ? 0 : i / (clumps - 1);
      const rr = height * (0.3 - t * 0.075) * (0.85 + ((seed * (i + 2)) % 0.3));
      const geo = new THREE.IcosahedronGeometry(rr, 1);
      const pp = geo.attributes.position;
      const ph = seed * 9.1 + i * 3.7;
      for (let v = 0; v < pp.count; v++) {
        const x0 = pp.getX(v);
        const y0 = pp.getY(v);
        const z0 = pp.getZ(v);
        const k = 0.86 + 0.2 * Math.sin(x0 * 5 + z0 * 4 + ph) * Math.sin(y0 * 4 + ph * 1.3);
        pp.setXYZ(v, x0 * k, y0 * k, z0 * k);
      }
      geo.computeVertexNormals();
      const col = GREENS[(i + Math.floor(seed * 10)) % GREENS.length];
      const canopy = new THREE.Mesh(geo, mat(col, { roughness: 0.9, flatShading: true }));
      canopy.scale.set(1.15, 0.82, 1.15);
      const a = i * 2.4 + seed * 6.28;
      const off = i === 0 ? 0 : height * 0.18;
      canopy.position.set(
        Math.cos(a) * off,
        trunkH * 0.86 + t * height * 0.34 + rr * 0.3,
        Math.sin(a) * off
      );
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      grp.add(canopy);
    }
    return grp;
  }

  /* 树桩：矮圆柱 + 年轮顶面 + 三根露出的根，给地面加点「大件」 */
  function buildStump(height, radius) {
    const grp = new THREE.Group();
    const bark = mat(0x6b5238, { roughness: 1 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 1.12, height, 9), bark);
    body.position.y = height / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);
    const top = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.9, 14), mat(0x8f754e, { roughness: 1 }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = height + 0.002;
    top.receiveShadow = true;
    grp.add(top);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * (0.34 + i * 0.2), radius * 0.028, 4, 18), mat(0x6e5636, { roughness: 1 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = height + 0.004 + i * 0.001;
      grp.add(ring);
    }
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.4;
      const root = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.2, radius * 0.65, 5), bark);
      root.rotation.z = Math.PI / 2;
      root.rotation.y = -a;
      root.position.set(Math.cos(a) * radius * 0.82, radius * 0.1, Math.sin(a) * radius * 0.82);
      root.castShadow = true;
      grp.add(root);
    }
    return grp;
  }

  /* 石堆：3–4 块越往上越小的石头叠起来，当路标 */
  /* 蘑菇：弯柄 + 扁圆帽 + 帽下菌褶 + 帽面白点，替掉平贴的六边形红帽 */
  function buildMushroom(size, seed) {
    const grp = new THREE.Group();
    const stemH = size * 0.9;
    const stemR = size * 0.17;
    const stemGeo = new THREE.CylinderGeometry(stemR * 0.8, stemR * 1.25, stemH, 7, 3);
    {
      const pp = stemGeo.attributes.position;
      const bx = (seed - 0.5) * size * 0.3;
      for (let v = 0; v < pp.count; v++) {
        const yn = (pp.getY(v) + stemH / 2) / Math.max(0.001, stemH);
        pp.setX(v, pp.getX(v) + bx * yn * yn);
      }
      stemGeo.computeVertexNormals();
    }
    const stem = new THREE.Mesh(stemGeo, mat(0xf0e6d0, { roughness: 0.9 }));
    stem.position.y = stemH / 2;
    stem.castShadow = true;
    stem.receiveShadow = true;
    grp.add(stem);
    const capR = size * 0.62;
    const capY = stemH + capR * 0.14;
    const capGeo = new THREE.SphereGeometry(capR, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    capGeo.scale(1, 0.62, 1);
    const capCol = seed > 0.7 ? 0x9a6a3e : 0xc4534a;
    const cap = new THREE.Mesh(capGeo, mat(capCol, { roughness: 0.8 }));
    cap.position.y = capY;
    cap.castShadow = true;
    cap.receiveShadow = true;
    grp.add(cap);
    const gill = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.9, capR * 0.5, capR * 0.14, 12), mat(0xe6d3b4, { roughness: 1 }));
    gill.position.y = stemH + capR * 0.04;
    grp.add(gill);
    for (let i = 0; i < 5; i++) {
      const th = 0.25 + (i % 3) * 0.22;
      const ph = seed * 6 + i * 1.7;
      const spot = new THREE.Mesh(new THREE.SphereGeometry(capR * 0.11, 6, 4), mat(0xf4efe2, { roughness: 0.8 }));
      spot.scale.set(1, 0.35, 1);
      spot.position.set(
        Math.cos(ph) * Math.sin(th) * capR * 0.95,
        capY + Math.cos(th) * capR * 0.62,
        Math.sin(ph) * Math.sin(th) * capR * 0.95
      );
      grp.add(spot);
    }
    return grp;
  }

  /* 灌木：3–5 团矮叶团叠在一起 */
  function buildBush(size, seed) {
    const grp = new THREE.Group();
    const GREENS = [0x4c7a3a, 0x5d8c45, 0x3f6a34, 0x547f3f];
    const n = 3 + Math.floor((seed * 5.1) % 3);
    for (let i = 0; i < n; i++) {
      const r = size * (0.42 - i * 0.045) * (0.9 + ((seed * (i + 3)) % 0.25));
      const geo = new THREE.IcosahedronGeometry(r, 1);
      const pp = geo.attributes.position;
      const ph = seed * 7 + i * 2.9;
      for (let v = 0; v < pp.count; v++) {
        const k = 0.85 + 0.25 * Math.sin(pp.getX(v) * 6 + pp.getZ(v) * 5 + ph);
        pp.setXYZ(v, pp.getX(v) * k, pp.getY(v) * k, pp.getZ(v) * k);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat(GREENS[(i + Math.floor(seed * 10)) % GREENS.length], { roughness: 0.9, flatShading: true }));
      m.scale.set(1.25, 0.85, 1.25);
      const a = i * 2.3 + seed * 6.28;
      const off = i === 0 ? 0 : size * 0.22;
      m.position.set(Math.cos(a) * off, size * 0.2 + i * size * 0.1, Math.sin(a) * off);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
    }
    return grp;
  }

  function buildCairn(seed) {
    const grp = new THREE.Group();
    const n = 3 + Math.floor((seed * 5.3) % 2);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const rad = 0.28 * (1 - i * 0.18);
      const geo = new THREE.IcosahedronGeometry(rad, 0);
      const pp = geo.attributes.position;
      for (let v = 0; v < pp.count; v++) {
        const k = 0.85 + 0.3 * Math.sin(pp.getX(v) * 9 + i);
        pp.setXYZ(v, pp.getX(v) * k, pp.getY(v) * 0.62, pp.getZ(v) * k);
      }
      geo.computeVertexNormals();
      const c = 0x6f6a5e + (i % 2) * 0x0a0a08;
      const m = new THREE.Mesh(geo, mat(c, { roughness: 1, flatShading: true }));
      m.position.set((i % 2 ? 0.03 : -0.02), y + rad * 0.5, (i % 3 ? -0.02 : 0.02));
      m.rotation.y = seed * 3 + i;
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
      y += rad * 0.95;
    }
    return grp;
  }

  function buildWall(w) {
    const grp = new THREE.Group();
    const depth = (w.zMax - w.zMin) / S;
    const hgt = w.h / S;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.8, hgt + 4, depth), mat(0x8d8474, { roughness: 0.95 }));
    wall.position.set(toX(w.x) + 0.4, hgt / 2 - 2, toZ((w.zMin + w.zMax) / 2));
    wall.castShadow = true;
    wall.receiveShadow = true;
    grp.add(wall);
    // 墙面竖向纹理
    for (let i = 0; i < 24; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, hgt * 0.92, 0.05), mat(0x756d5e));
      line.position.set(toX(w.x) - 0.02, hgt * 0.5, toZ(w.zMin) + 0.5 + i * 1.4);
      grp.add(line);
    }
    return grp;
  }

  /* 叶片朝某方向长：把叶子 +Y 对到 dir，叶面法线尽量朝上 */
  const _LF = new THREE.Vector3();
  const _LR = new THREE.Vector3();
  const _LN = new THREE.Vector3();
  const _LM = new THREE.Matrix4();
  const _LUP = new THREE.Vector3(0, 1, 0);
  function orientLeaf(mesh, dir) {
    _LF.copy(dir).normalize();
    _LR.crossVectors(_LUP, _LF);
    if (_LR.lengthSq() < 1e-6) _LR.set(1, 0, 0);
    _LR.normalize();
    _LN.crossVectors(_LF, _LR).normalize();
    _LM.makeBasis(_LR, _LF, _LN);
    mesh.quaternion.setFromRotationMatrix(_LM);
  }
  function leafMesh(width, length, material) {
    const m = new THREE.Mesh(LEAF_GEO, material);
    m.scale.set(width, length, 1);
    m.castShadow = true;
    return m;
  }

  function buildPlant(p, opts = {}) {
    const grp = new THREE.Group();
    // 每株植物大小随机浮动，避免整齐划一
    const hv = Math.abs(Math.sin(p.x * 0.37 + p.z * 0.11)) * 0.9 + 0.55;
    const isTwig = opts.variant === 'twig' || p.type === 'twig';
    const h = Math.min(p.h / S, isTwig ? 1.3 : 1.7) * hv;
    const r = p.r / S * 0.55 * (0.8 + hv * 0.4);
    const base = groundH(current, p.x, p.z) / S;
    grp.position.set(toX(p.x), base - 0.12, toZ(p.z));

    // 形态：嫩芽 / 花苞 / 雏菊 / 铃兰 / 绒球 / 枯枝
    const vr = Math.abs(Math.sin((p.seed || 1) * 12.9898 + (p.x || 0) * 0.011 + (p.z || 0) * 0.017)) * 1000;
    const variant = opts.variant || (p.type === 'twig' ? 'twig' : ['sprout', 'bud', 'daisy', 'bell', 'pompom'][Math.floor(vr) % 5]);
    const stemH = variant === 'sprout' ? h * 0.18 : variant === 'bud' ? h * 0.62 : h;
    // 每株一个确定性随机数发生器：粗细、叶片数、叶片大小、分枝都各不相同
    let rs = Math.abs(Math.sin((p.seed || 1) * 91.7 + (p.x || 0) * 0.013 + (p.z || 0) * 0.021)) * 233280;
    const rnd = () => {
      rs = (rs * 9301 + 49297) % 233280;
      return rs / 233280;
    };
    const stemR = variant === 'sprout' ? 0.018 + rnd() * 0.02 : 0.028 + rnd() * 0.042;

    const stemGeo = new THREE.CylinderGeometry(stemR * 0.8, stemR * 1.35, stemH, 7, 6);
    // 茎中部微微鼓出去、两头回正：像被风吹弯的茎，不是一根直棍
    {
      const sp = stemGeo.attributes.position;
      const bx = (rnd() - 0.5) * stemH * 0.2;
      const bz = (rnd() - 0.5) * stemH * 0.12;
      for (let i = 0; i < sp.count; i++) {
        const yn = (sp.getY(i) + stemH / 2) / Math.max(0.001, stemH);
        const s = Math.sin(Math.PI * yn);
        sp.setX(i, sp.getX(i) + bx * s);
        sp.setZ(i, sp.getZ(i) + bz * s);
      }
      stemGeo.computeVertexNormals();
    }
    const stem = new THREE.Mesh(stemGeo, mat(0x4f7c48, { roughness: 0.9 }));
    stem.position.y = stemH / 2;
    stem.castShadow = true;
    stem.receiveShadow = true;
    grp.add(stem);

    // 叶片：数量 2–5 随机，叶形扁片，朝外斜下伸
    const leafCount = variant === 'twig' ? 0 : 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < leafCount; i++) {
      const ly = variant === 'sprout' ? 0.05 + i * 0.035 : stemH * (0.16 + rnd() * 0.65);
      const lw = (0.14 + rnd() * 0.1) * (variant === 'sprout' ? 0.7 : 1);
      const ll = lw * (1.6 + rnd() * 0.7);
      const ang = i * 1.9 + rnd() * 1.4;
      const leaf = leafMesh(lw, ll, mat(0x3f6b3f, { side: THREE.DoubleSide }));
      const outR = stemR * 1.2 + 0.02;
      leaf.position.set(Math.cos(ang) * outR, ly, Math.sin(ang) * outR);
      orientLeaf(leaf, new THREE.Vector3(Math.cos(ang), -0.15 - rnd() * 0.35, Math.sin(ang)));
      leaf.rotation.z += (rnd() - 0.5) * 0.2;
      grp.add(leaf);
    }

    const FLOWER_SETS = opts.palette || [
      [0xefa8c4, 0xdc86ac],
      [0xf4f1e4, 0xd9d2bc],
      [0xf0d264, 0xd6ae42],
      [0xc09ade, 0x9a72bc],
      [0xf2a45c, 0xd97f38]
    ];
    const ci = Math.floor(vr) % FLOWER_SETS.length;

    if (variant === 'twig') {
      const barkMat = mat(0x7a6446, { roughness: 0.95 });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.058, h * 0.92, 6), barkMat);
      trunk.position.y = h * 0.46;
      trunk.rotation.z = 0.05;
      trunk.castShadow = true;
      grp.add(trunk);
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < 5; i++) {
        const y = h * (0.36 + i * 0.12);
        const len = h * (0.42 - i * 0.055);
        const a = i * 2.4 + p.x;
        const dir = new THREE.Vector3(Math.cos(a) * 0.85, 1.15, Math.sin(a) * 0.85).normalize();
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.024, len, 5), barkMat);
        br.quaternion.setFromUnitVectors(up, dir);
        br.position.set(0, y, 0).addScaledVector(dir, len * 0.5);
        br.castShadow = true;
        grp.add(br);
      }
    } else if (variant === 'bud') {
      // 花苞：绿色萼片包着没开的花，顶上露一点颜色
      const budMat = mat(0x5f8a52, { roughness: 0.7 });
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), budMat);
      bud.position.y = stemH + 0.09;
      bud.scale.set(1, 1.35, 1);
      bud.castShadow = true;
      grp.add(bud);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), mat(FLOWER_SETS[ci][0], { roughness: 0.6 }));
      tip.position.y = stemH + 0.22;
      grp.add(tip);
      const sep = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.12, 6), mat(0x4b7342));
      sep.position.y = stemH + 0.02;
      grp.add(sep);
    } else if (variant === 'daisy') {
      const petalMat = mat(FLOWER_SETS[ci][0], { roughness: 0.55, side: THREE.DoubleSide });
      const petalInner = mat(FLOWER_SETS[ci][1], { roughness: 0.55, side: THREE.DoubleSide });
      // 两圈花瓣：外层平摊、内层略上翘；每片单独朝向圆心外侧
      const layer = (count, radius, tilt, width, length, material, yOff, spin) => {
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + spin;
          const petal = leafMesh(width, length, material);
          petal.position.set(Math.cos(a) * radius, stemH + yOff, Math.sin(a) * radius);
          orientLeaf(petal, new THREE.Vector3(Math.cos(a), tilt, Math.sin(a)));
          grp.add(petal);
        }
      };
      layer(9, 0.05, 0.22, 0.1, 0.24, petalMat, 0.02, 0);
      layer(7, 0.03, 0.55, 0.08, 0.18, petalInner, 0.06, 0.3);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 9), mat(0xf3d469, { roughness: 0.5 }));
      core.position.y = stemH + 0.07;
      core.scale.y = 0.62;
      grp.add(core);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.018, 6, 16), mat(0xd9a63c, { roughness: 0.6 }));
      ring.position.y = stemH + 0.062;
      ring.rotation.x = Math.PI / 2;
      grp.add(ring);
    } else if (variant === 'bell') {
      // 铃兰：小钟形花，几朵挂在花茎上
      const bellMat = mat(FLOWER_SETS[ci][0], { roughness: 0.55, side: THREE.DoubleSide });
      const pedMat = mat(0x4f7c48, { roughness: 0.9 });
      // 每朵小花用一根细柄从茎上垂下，钟口朝下
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        const y0 = stemH * (0.62 + i * 0.11);
        const pedL = 0.16 + rnd() * 0.1;
        const dir = new THREE.Vector3(Math.cos(a) * 0.75, -0.45, Math.sin(a) * 0.75).normalize();
        const up = new THREE.Vector3(0, 1, 0);
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, pedL, 5), pedMat);
        ped.quaternion.setFromUnitVectors(up, dir);
        ped.position.set(0, y0, 0).addScaledVector(dir, pedL * 0.5);
        grp.add(ped);
        const tipPos = new THREE.Vector3(0, y0, 0).addScaledVector(dir, pedL);
        // 用椭球做花，避免开口锥体从侧面看是一块三角形
        const bell = new THREE.Mesh(new THREE.SphereGeometry(0.062 + rnd() * 0.016, 10, 8), bellMat);
        bell.position.copy(tipPos);
        bell.scale.set(1, 1.35, 1);
        bell.castShadow = true;
        grp.add(bell);
      }
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x5f8a52));
      tip.position.y = stemH + 0.01;
      grp.add(tip);
    } else if (variant === 'pompom') {
      // 绒球花：一圈短花瓣蓬起来，中间留小球芯，不再是「一堆球」
      const matP = mat(FLOWER_SETS[ci][1], { roughness: 0.7 });
      const matP2 = mat(FLOWER_SETS[ci][0], { roughness: 0.6 });
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + rnd() * 0.2;
        const tilt = 0.15 + (i % 3) * 0.18;
        const petal = leafMesh(0.055, 0.13 + (i % 2) * 0.03, i % 2 ? matP : matP2);
        petal.position.set(Math.cos(a) * 0.03, stemH + 0.06, Math.sin(a) * 0.03);
        orientLeaf(petal, new THREE.Vector3(Math.cos(a) * 0.9, tilt, Math.sin(a) * 0.9));
        grp.add(petal);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat(0xf3d469, { roughness: 0.6 }));
      core.position.y = stemH + 0.07;
      core.scale.y = 0.8;
      grp.add(core);
    }
    // 分枝：约四成植株会长 1–2 根侧枝，枝头带小花或叶子
    if (variant !== 'sprout' && variant !== 'twig' && rnd() < 0.45) {
      const branchN = 1 + Math.floor(rnd() * 2);
      for (let b = 0; b < branchN; b++) {
        const by = stemH * (0.35 + rnd() * 0.4);
        const bl = stemH * (0.16 + rnd() * 0.22);
        const ang = rnd() * 6.28;
        const tilt = 0.55 + rnd() * 0.45;
        const br = new THREE.Mesh(new THREE.CylinderGeometry(stemR * 0.35, stemR * 0.6, bl, 5), mat(0x4f7c48, { roughness: 0.9 }));
        br.position.set(Math.cos(ang) * bl * 0.35, by + bl * 0.38, Math.sin(ang) * bl * 0.35);
        br.rotation.z = Math.cos(ang) * tilt;
        br.rotation.x = -Math.sin(ang) * tilt;
        br.castShadow = true;
        grp.add(br);
        const tipR = 0.06 + rnd() * 0.05;
        const tip = new THREE.Mesh(new THREE.SphereGeometry(tipR, 8, 6), mat(FLOWER_SETS[ci][0], { roughness: 0.6 }));
        tip.position.set(Math.cos(ang) * bl * 0.62, by + bl * 0.78, Math.sin(ang) * bl * 0.62);
        grp.add(tip);
        const bleaf = new THREE.Mesh(new THREE.SphereGeometry(0.1 + rnd() * 0.08, 7, 5), mat(0x3f6b3f, { side: THREE.DoubleSide }));
        bleaf.position.set(Math.cos(ang + 1.6) * 0.16, by + bl * 0.42, Math.sin(ang + 1.6) * 0.16);
        bleaf.scale.set(1.5, 0.09, 0.6);
        bleaf.rotation.y = ang + 1.6;
        grp.add(bleaf);
      }
    }
    // 底部叶鞘：遮住茎根，避免像插在地上的柱子
    for (let i = 0; i < 2; i++) {
      const a = i * 2.4 + p.x * 0.1;
      const she = new THREE.Mesh(new THREE.ConeGeometry(0.1 + rnd() * 0.06, 0.16 + rnd() * 0.1, 6, 1, true), mat(0x3f6b3f, { side: THREE.DoubleSide }));
      she.position.set(Math.cos(a) * 0.05, 0.05, Math.sin(a) * 0.05);
      she.rotation.z = Math.cos(a) * 0.5;
      she.rotation.x = -Math.sin(a) * 0.5;
      grp.add(she);
    }
    // 整株轻微歪斜，不做笔直的柱子
    grp.rotation.z = Math.sin(p.x * 0.07 + p.z * 0.13) * 0.07;
    grp.rotation.x = Math.cos(p.x * 0.05 - p.z * 0.09) * 0.05;
    // 茎节
    if (variant !== 'sprout') {
      const node = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 7), mat(0x457043));
      node.position.y = stemH * 0.55;
      grp.add(node);
    }
    return grp;
  }

  /* ---------- 蜘蛛 ---------- */
  function buildSpider() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    root.userData.body = body;

    const mAbd = mat(0x4a4239, { roughness: 0.92 });
    const abd = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 16), mAbd);
    abd.scale.set(1.0, 0.86, 1.25);
    abd.position.set(0, 0.02, -0.4);
    abd.castShadow = true;
    addOutline(abd, 1.04);
    body.add(abd);
    root.userData.abdomen = abd;

    // 腰部
    const waist = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mat(0x3d362f));
    waist.position.set(0, 0, -0.05);
    body.add(waist);
    // 纺器
    const spinneret = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 8), mat(0x3d362f));
    spinneret.position.set(0, -0.02, -0.78);
    spinneret.rotation.x = Math.PI * 0.55;
    body.add(spinneret);

    const ceph = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 12), mat(0x5b5148, { roughness: 0.85 }));
    ceph.position.set(0, 0, 0.16);
    ceph.scale.set(1, 0.82, 1.15);
    ceph.castShadow = true;
    addOutline(ceph, 1.05);
    body.add(ceph);
    root.userData.ceph = ceph;

    const markMat = mat(0xc9a94b, { roughness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const mark = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), markMat);
      mark.position.set(0, 0.24, -0.22 - i * 0.14);
      mark.scale.set(0.7, 0.25, 1.4);
      body.add(mark);
    }

    const eyes = new THREE.Group();
    eyes.position.set(0, 0.02, 0.16);
    body.add(eyes);
    root.userData.eyes = eyes;
    for (const s of [-1, 1]) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.13, 6), mat(0x1b1917));
      fang.position.set(s * 0.055, -0.08, 0.34);
      fang.rotation.x = Math.PI;
      body.add(fang);
    }

    const legMat = mat(0x4f463d, { roughness: 0.9 });
    root.userData.legs = [];
    // 四对腿：角度从前方往后排，左右镜像；两段腿，每帧做 IK 解算
    const legAngles = [0.55, 0.95, 1.35, 1.75];
    const L1 = 0.42;
    const L2 = 0.54;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const a = side * legAngles[i];
        const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        const hip = new THREE.Vector3(dir.x * 0.12, 0.02, dir.z * 0.12 + 0.06);
        const reach = 0.62 + i * 0.045;
        const upper = limb(hip, hip.clone().addScaledVector(dir, L1), 0.05, 0.033, legMat);
        const lower = limb(hip, hip.clone().addScaledVector(dir, L2), 0.033, 0.015, legMat);
        const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.038, 7, 6), legMat);
        const footBall = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), legMat);
        root.add(upper, lower, kneeBall, footBall);
        root.userData.legs.push({ upper, lower, kneeBall, footBall, hip, dir, reach, L1, L2, i, side });
      }
    }
    return root;
  }

  // 腹部花纹：每个形态一张程序化贴图
  const abdomenCache = new Map();
  function abdomenTexture(form) {
    if (abdomenCache.has(form.id)) return abdomenCache.get(form.id);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    const texDebug = typeof location !== 'undefined' && location.search.includes('texdebug');
    const base = texDebug ? '#ffffff' : form.look.color;
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 128);

    const dark = (alpha = 0.55) => {
      if (texDebug) { g.fillStyle = '#000000'; return; }
      g.fillStyle = `rgba(20,16,12,${alpha})`;
    };

    const blob = (x, y, r, alpha) => {
      dark(alpha);
      g.beginPath();
      g.ellipse(x, y, r, r * 0.7, 0, 0, 6.28);
      g.fill();
    };

    switch (form.id) {
      case 'wolf':
      case 'pisaurid':
        // 狼蛛两条纵纹
        dark(0.8);
        g.fillRect(56, 0, 22, 128);
        g.fillRect(178, 0, 22, 128);
        dark(0.55);
        g.fillRect(120, 0, 14, 128);
        if (form.id === 'pisaurid') {
          g.fillStyle = 'rgba(240,225,200,0.45)';
          g.fillRect(124, 0, 10, 128);
        }
        break;
      case 'orbweaver':
      case 'funnel':
        // 圆网蛛：横向斑带
        for (let i = 0; i < 5; i++) {
          dark(0.6);
          g.fillRect(0, 12 + i * 24, 256, 9);
        }
        if (form.id === 'funnel') {
          g.strokeStyle = 'rgba(30,24,18,0.35)';
          g.lineWidth = 3;
          for (let r = 20; r < 80; r += 16) {
            g.beginPath();
            g.arc(128, 64, r, 0, 6.28);
            g.stroke();
          }
        }
        break;
      case 'jumper':
      case 'antmimic':
        // 跳蛛：白斑 + 黑带
        g.fillStyle = 'rgba(240,248,255,0.75)';
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.ellipse(96 + i * 30, 40, 9, 7, 0, 0, 6.28);
          g.fill();
        }
        dark(0.72);
        g.fillRect(0, 84, 256, 14);
        break;
      case 'nephila':
        // 络新妇：金底黑锯齿
        g.strokeStyle = 'rgba(40,28,10,0.85)';
        g.lineWidth = 5;
        g.beginPath();
        for (let x = 0; x <= 256; x += 16) {
          g.lineTo(x, 64 + Math.sin(x / 20) * 22);
        }
        g.stroke();
        g.fillStyle = 'rgba(255,240,170,0.95)';
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.arc(40 + i * 36, 40 + (i % 2) * 46, 4, 0, 6.28);
          g.fill();
        }
        break;
      case 'tarantula':
        // 捕鸟蛛：毛点
        for (let i = 0; i < 900; i++) {
          const v = Math.random();
          g.fillStyle = v > 0.5 ? 'rgba(225,196,155,0.5)' : 'rgba(16,10,6,0.7)';
          g.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
        }
        break;
      case 'crab':
        for (let i = 0; i < 26; i++) {
          blob(20 + Math.random() * 216, 10 + Math.random() * 108, 8 + Math.random() * 14, 0.34);
        }
        break;
      default:
        // 幼蛛：中线浅带 + 两侧淡斑
        g.fillStyle = 'rgba(255,255,255,0.3)';
        g.beginPath();
        g.ellipse(128, 64, 92, 38, 0, 0, 6.28);
        g.fill();
        dark(0.2);
        g.fillRect(0, 58, 256, 12);
        for (let i = 0; i < 20; i++) {
          blob(24 + Math.random() * 208, 16 + Math.random() * 96, 7 + Math.random() * 9, 0.32);
        }
    }

    // 腹部暗角：没有这层，球体看起来是片纸
    if (!texDebug) {
      const vg = g.createRadialGradient(128, 64, 16, 128, 64, 150);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(0.7, 'rgba(0,0,0,0.12)');
      vg.addColorStop(1, 'rgba(0,0,0,0.34)');
      g.fillStyle = vg;
      g.fillRect(0, 0, 256, 128);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    abdomenCache.set(form.id, tex);
    return tex;
  }

  // 眼睛布局：按形态区分（相对头胸部中心）
  const eyeMatG = new THREE.MeshStandardMaterial({ color: 0x090909, roughness: 0.12, metalness: 0.4 });
  function eyesFor(id) {
    const sym = (x, y, z, r) => [
      { x: -x, y, z, r },
      { x, y, z, r }
    ];
    switch (id) {
      case 'jumper':
      case 'antmimic':
        // 跳蛛：两颗大主眼 + 四颗小眼
        return [
          ...sym(0.085, 0.075, 0.215, 0.062),
          ...sym(0.175, 0.045, 0.16, 0.033),
          ...sym(0.225, 0.015, 0.085, 0.018)
        ];
      case 'wolf':
      case 'pisaurid':
        // 狼蛛：后中眼大，前面一排小眼
        return [
          ...sym(0.07, 0.105, 0.165, 0.048),
          ...sym(0.045, 0.025, 0.205, 0.02),
          ...sym(0.135, 0.03, 0.185, 0.022)
        ];
      case 'orbweaver':
      case 'funnel':
      case 'nephila':
        // 圆网蛛：两排小眼
        return [
          ...sym(0.045, 0.085, 0.195, 0.023),
          ...sym(0.115, 0.08, 0.18, 0.021),
          ...sym(0.06, 0.03, 0.205, 0.019),
          ...sym(0.13, 0.025, 0.185, 0.018)
        ];
      case 'tarantula':
        // 捕鸟蛛：眼丘上一丛小眼
        return [
          ...sym(0.035, 0.1, 0.19, 0.022),
          ...sym(0.09, 0.09, 0.18, 0.02),
          ...sym(0.05, 0.05, 0.2, 0.018),
          ...sym(0.115, 0.045, 0.17, 0.017)
        ];
      case 'crab':
        return [...sym(0.09, 0.07, 0.19, 0.036), ...sym(0.16, 0.04, 0.15, 0.02)];
      default:
        return [
          { x: -0.07, y: 0.08, z: 0.185, r: 0.03 },
          { x: 0.07, y: 0.08, z: 0.185, r: 0.03 },
          { x: -0.13, y: 0.04, z: 0.14, r: 0.02 },
          { x: 0.13, y: 0.04, z: 0.14, r: 0.02 }
        ];
    }
  }

  function applyEyes(root, form) {
    const eyes = root.userData.eyes;
    if (!eyes) return;
    eyes.clear();
    for (const e of eyesFor(form.id)) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(e.r, 10, 8), eyeMatG);
      mesh.position.set(e.x, e.y, e.z);
      eyes.add(mesh);
    }
  }

  function paintSpider(root, form) {
    const c = new THREE.Color(form.look.color);
    if (root.userData.abdomen) {
      const mat0 = root.userData.abdomen.material;
      mat0.map = abdomenTexture(form);
      mat0.color.set(0xffffff);
      mat0.needsUpdate = true;
    }
    if (root.userData.ceph) {
      root.userData.ceph.material.color.copy(c).multiplyScalar(0.82);
    }
  }

  /* ---------- 猎物 / 天敌 ---------- */
  function shapePrey(g, p) {
    if (g.userData.type === p.type) return;
    g.userData.type = p.type;
    g.clear();
    const gl = insectGltf[INSECT_MODEL[p.type]];
    if (gl) {
      const size = (p.def.r * 2.35) / S;
      const root = skClone(gl.scene);
      root.updateMatrixWorld(true);
      // 归一化：按高度缩放到目标尺寸，底面贴地
      const b0 = new THREE.Box3().setFromObject(root);
      const sz0 = new THREE.Vector3();
      b0.getSize(sz0);
      const k = size / Math.max(0.0001, Math.max(sz0.x, sz0.y, sz0.z));
      root.scale.setScalar(k);
      const b1 = new THREE.Box3().setFromObject(root);
      const c1 = new THREE.Vector3();
      b1.getCenter(c1);
      root.position.x -= c1.x;
      root.position.z -= c1.z;
      root.position.y -= b1.min.y;
      // 保留模型自带的贴图和配色，只补投影；换成纯色卡通材质会把花纹和质感洗掉
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material) {
          o.material.needsUpdate = true;
          if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
        }
      });
      g.add(root);
      const mixer = new THREE.AnimationMixer(root);
      const clips = gl.animations || [];
      const wantFly = p.type === 'fly' || p.type === 'moth';
      const clip =
        clips.find((c) => (wantFly ? /fly/i.test(c.name) : /walk/i.test(c.name))) ||
        clips.find((c) => /idle/i.test(c.name)) ||
        clips[0];
      if (clip) mixer.clipAction(clip).play();
      g.userData.mixer = mixer;
      g.userData.spin = p.type === 'fly' || p.type === 'moth' ? 0 : 0;
      // 猎物脚下不再画可食光圈：只保留血条
      return;
    }
    const m = mat(parseInt(p.def.color.slice(1), 16), { roughness: 0.7 });
    if (p.type === 'moth') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), m);
      b.scale.set(1, 0.7, 1.4);
      g.add(b);
      g.userData.wings = [];
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10), mat(0xe6dcc0, { side: THREE.DoubleSide, roughness: 0.85 }));
        w.position.set(s * 0.17, 0.02, 0);
        w.rotation.y = s * 0.5;
        g.add(w);
        g.userData.wings.push({ mesh: w, side: s });
      }
    } else if (p.type === 'beetle') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 9), m);
      b.scale.set(1, 0.75, 1.3);
      g.add(b);
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.42), mat(0x1c1226));
      line.position.y = 0.1;
      g.add(line);
    } else if (p.type === 'ant') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), m);
      b.scale.set(1, 0.8, 1.7);
      g.add(b);
    } else {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), m);
      b.scale.set(1.15, 0.8, 1);
      g.add(b);
    }
  }

  /* 螳螂：细长身体 + 三角头 + 两把镰刀前肢，比青蛙更贴「天敌」 */
  function buildMantis() {
    const g = new THREE.Group();
    const bodyMat = mat(0x86c162, { roughness: 0.75 });
    const darkMat = mat(0x43703a, { roughness: 0.8 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111710, roughness: 0.12, metalness: 0.35 });
    // 腹部：后翘的长椭球
    const abd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 9), bodyMat);
    abd.scale.set(0.85, 0.8, 2.1);
    abd.position.set(0, 0.23, -0.42);
    abd.rotation.x = 0.32;
    abd.castShadow = true;
    g.add(abd);
    // 胸节
    const thorax = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 4, 8), darkMat);
    thorax.rotation.x = Math.PI / 2;
    thorax.position.set(0, 0.26, 0.06);
    thorax.castShadow = true;
    g.add(thorax);
    // 头
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), bodyMat);
    head.scale.set(1.15, 0.95, 0.95);
    head.position.set(0, 0.33, 0.42);
    head.castShadow = true;
    g.add(head);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), eyeMat);
      eye.position.set(s * 0.1, 0.38, 0.5);
      g.add(eye);
      // 触角
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.3, 4), darkMat);
      ant.position.set(s * 0.08, 0.5, 0.5);
      ant.rotation.set(0.6, 0, s * 0.35);
      g.add(ant);
      // 镰刀前肢：上臂 + 前臂 + 两枚小刺
      const shoulder = new THREE.Vector3(s * 0.1, 0.3, 0.38);
      const elbow = new THREE.Vector3(s * 0.18, 0.44, 0.52);
      const tip = new THREE.Vector3(s * 0.16, 0.3, 0.72);
      const upper = limb(shoulder, elbow, 0.035, 0.026, darkMat);
      const lower = limb(elbow, tip, 0.026, 0.012, darkMat);
      g.add(upper, lower);
      for (let k = 0; k < 2; k++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.07, 4), darkMat);
        spike.position.copy(elbow).lerp(tip, 0.35 + k * 0.25);
        spike.position.y += 0.03;
        spike.rotation.x = -0.6;
        g.add(spike);
      }
      // 四条步足
      for (let k = 0; k < 2; k++) {
        const hip = new THREE.Vector3(s * 0.08, 0.24, 0.12 - k * 0.18);
        const foot = new THREE.Vector3(s * (0.32 + k * 0.05), 0.04, 0.18 - k * 0.3);
        const leg = limb(hip, foot, 0.018, 0.008, darkMat);
        g.add(leg);
      }
      // 折叠的翅
      const wing = new THREE.Mesh(new THREE.CircleGeometry(0.2, 10), mat(0x9ccf78, { roughness: 0.7, side: THREE.DoubleSide }));
      wing.scale.set(0.55, 1.5, 1);
      wing.rotation.set(-Math.PI / 2 + 0.15, s * 0.25, 0);
      wing.position.set(s * 0.1, 0.3, -0.28);
      g.add(wing);
    }
    g.scale.setScalar(1.25);
    return g;
  }

  function shapePredator(g, type) {
    if (g.userData.type === type) return;
    g.userData.type = type;
    g.clear();
    if (type === 'mantis') {
      if (mantisProto) {
        const root = skClone(mantisProto.scene);
        const mixer = new THREE.AnimationMixer(root);
        const clips = mantisProto.animations;
        const clip = clips.find((c) => /walk/i.test(c.name)) || clips.find((c) => /idle/i.test(c.name)) || clips[0];
        if (clip) mixer.clipAction(clip).play();
        g.userData.mixer = mixer;
        g.add(root);
        return;
      }
      g.add(buildMantis());
    } else {
      const m = mat(0x8f8fb0, { roughness: 0.85 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), m);
      body.scale.set(1, 0.9, 1.5);
      g.add(body);
      g.userData.wings = [];
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.44, 9), mat(0x6b6b8a, { side: THREE.DoubleSide }));
        w.position.set(s * 0.3, 0.03, 0);
        w.rotation.y = s * 1.1;
        g.add(w);
        g.userData.wings.push({ mesh: w, side: s });
      }
    }
  }

  function fillWeb(g, w) {
    if (g.userData.r === w.r) return;
    g.userData.r = w.r;
    g.clear();
    const r = w.r / S;
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xbdf7e0, transparent: true, opacity: 0.42 })));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const p2 = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)];
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(p2), new THREE.LineBasicMaterial({ color: 0xbdf7e0, transparent: true, opacity: 0.28 })));
    }
  }

  /* ---------- 风：给所有草叶/芦苇的材质注入顶点摆动 ---------- */
  const wind = { value: 0 };
  function applyWind(m, amp = 1) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = wind;
      shader.uniforms.uWindAmp = { value: amp };
      shader.vertexShader = 'uniform float uTime;\nuniform float uWindAmp;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float wph = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.23;
          float wbend = sin(uTime * 1.25 + wph) * 0.6 + sin(uTime * 2.15 + wph * 1.7) * 0.25;
          float wh = position.y * position.y;
          transformed.x += wbend * uWindAmp * wh * 0.1;
          transformed.z += wbend * uWindAmp * wh * 0.06;
        #endif`
      );
    };
    m.customProgramCacheKey = () => 'wind' + amp;
  }

  /* ---------- 地表细节：草簇 / 落叶 / 碎石 / 尘埃 ---------- */
  function buildFlora(state) {
    const grp = new THREE.Group();
    let seed = (state.seed || 1) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const col = new THREE.Color();

    // 草：细长叶片成簇生长，倾斜角度大，远看成片、近看有层次
    const N = 26000;
    // 片状叶片：根部宽、尖端收细，带一点侧弯；中脉压暗，叶缘压暗，根深尖亮
    const bladeGeo = (() => {
      const g = new THREE.PlaneGeometry(0.085, 1, 2, 4);
      g.translate(0, 0.5, 0);
      const p = g.attributes.position;
      const cols = [];
      const halfW = 0.0425;
      for (let i = 0; i < p.count; i++) {
        const x0 = p.getX(i);
        const y = p.getY(i);
        const k = 1 - Math.pow(Math.min(1, y), 1.35) * 0.94;
        const edge = 1 - Math.min(1, Math.abs(x0) / halfW) * 0.3;
        p.setX(i, x0 * k + Math.sin(y * 2.4) * 0.012);
        p.setZ(i, y * y * 0.72 - 0.05 * (1 - y));
        const v = (0.48 + 0.52 * Math.min(1, y * 1.1)) * edge;
        cols.push(v, v, v);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.computeVertexNormals();
      return g;
    })();
    // 高草：宽叶形的草叶，中段最宽、尖端收针，不再是直棍
    const tallBladeGeo = (() => {
      const g = new THREE.PlaneGeometry(0.22, 1, 3, 6);
      g.translate(0, 0.5, 0);
      const p = g.attributes.position;
      const cols = [];
      const halfW = 0.11;
      for (let i = 0; i < p.count; i++) {
        const x0 = p.getX(i);
        const y = p.getY(i);
        const shape = 0.34 + 0.92 * Math.sin(Math.PI * Math.min(1, y * 0.85 + 0.06));
        const taper = 1 - Math.pow(y, 2.2) * 0.55;
        p.setX(i, x0 * shape * taper * 1.25 + Math.sin(y * 2.0) * 0.02);
        p.setZ(i, y * y * 0.5 - 0.03 * (1 - y));
        const mid = 1 - Math.min(1, Math.abs(x0) / halfW) * 0.35;
        const v = (0.5 + 0.5 * y) * mid;
        cols.push(v, v, v);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.computeVertexNormals();
      return g;
    })();
    const TALL_CAP = 5200;
    const tallGrass = new THREE.InstancedMesh(
      tallBladeGeo,
      mat(0xffffff, { roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }),
      TALL_CAP
    );
    tallGrass.receiveShadow = true;
    applyWind(tallGrass.material, 0.9);
    let tallN = 0;
    const grass = new THREE.InstancedMesh(
      bladeGeo,
      mat(0xffffff, { roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }),
      N
    );
    grass.receiveShadow = true;
    applyWind(grass.material, 1);
    // 洞里不长草：洞穴半径内一律排除，免得草叶从石板缝里穿出来
    const caveClear = (wx, wz) => {
      const cv = state.scene.cave;
      if (!cv) return false;
      const dx = (wx - cv.x * W) / 400;
      const dz = (wz - cv.z * H) / 325;
      return dx * dx + dz * dz < 1;
    };
    const clusters = [];
    for (let i = 0; i < 3000; i++) {
      clusters.push({
        x: 70 + rand() * (W - 180),
        z: 70 + rand() * (H - 140),
        spread: 42 + rand() * 96,
        tall: rand() < 0.1 ? 1.1 + rand() * 0.45 : 0,
        hue: 0.238 + rand() * 0.062,
        sat: 0.52 + rand() * 0.26,
        lit: 0.145 + rand() * 0.1
      });
    }
    const blades = [];
    for (let i = 0; i < N; i++) {
      let wx;
      let wz;
      let tall = 0;
      let cl = null;
      if (i % 10 === 9) {
        wx = 60 + rand() * (W - 160);
        wz = 60 + rand() * (H - 120);
      } else {
        cl = clusters[i % clusters.length];
        const a = rand() * 6.28;
        const rr = Math.sqrt(rand()) * cl.spread;
        wx = cl.x + Math.cos(a) * rr;
        wz = cl.z + Math.sin(a) * rr;
        tall = cl.tall;
      }
      wx = Math.max(50, Math.min(W - 70, wx));
      wz = Math.max(50, Math.min(H - 70, wz));
      const zone = zoneAt(state, wx, wz);
      if (zone === 'snow' || zone === 'sand' || zone === 'rock' || caveClear(wx, wz)) {
        scl.set(0, 0, 0);
        mtx.compose(pos.set(0, 0, 0), q.identity(), scl);
        grass.setMatrixAt(i, mtx);
        continue;
      }
      // 水面里不长草，否则会像一排插在水里的针
      if (state.scene.pond) {
        const p = state.scene.pond;
        if (Math.hypot(wx - p.x * W, wz - p.z * H) < p.r * 0.94) {
          scl.set(0, 0, 0);
          mtx.compose(pos.set(0, 0, 0), q.identity(), scl);
          grass.setMatrixAt(i, mtx);
          continue;
        }
      }
      const h = groundH(state, wx, wz) / S;
      const rotY = rand() * 6.28;
      const tx = (rand() - 0.5) * 0.8;
      const tz = (rand() - 0.5) * 0.8;
      const s = 0.42 + rand() * 0.55;
      const sy = tall ? Math.min(2.6, tall * (0.9 + rand() * 0.6)) : 0.4 + rand() * 0.85;
      if (tall > 0 && tallN < TALL_CAP) {
        // 高草走单独的宽叶几何：叶形 + 更浓的绿，不再是白色直针
        const s2 = 0.8 + rand() * 0.5;
        const sy2 = Math.min(3.2, tall * (1.15 + rand() * 0.7));
        pos.set(toX(wx), h - 0.03, toZ(wz));
        q.setFromEuler(new THREE.Euler(tx * 0.5, rotY, tz * 0.5, 'YXZ'));
        scl.set(s2, sy2, s2);
        mtx.compose(pos, q, scl);
        tallGrass.setMatrixAt(tallN, mtx);
        col.setHSL(0.225 + rand() * 0.04, 0.55 + rand() * 0.2, 0.2 + rand() * 0.08);
        tallGrass.setColorAt(tallN, col);
        tallN++;
        scl.set(0, 0, 0);
        mtx.compose(pos.set(0, 0, 0), q.identity(), scl);
        grass.setMatrixAt(i, mtx);
        continue;
      }
      blades.push({ i, x: toX(wx), z: toZ(wz), y: h, rotY, tx, tz, s, sy });
      pos.set(toX(wx), h - 0.03, toZ(wz));
      q.setFromEuler(new THREE.Euler(tx, rotY, tz, 'YXZ'));
      scl.set(s, sy, s);
      mtx.compose(pos, q, scl);
      grass.setMatrixAt(i, mtx);
      // 冷暖混一点：大部分是嫩绿，少数偏黄/偏深，远看才不是一块平色
      const baseHue = cl ? cl.hue : 0.25 + rand() * 0.05;
      const baseSat = cl ? cl.sat : 0.55 + rand() * 0.22;
      const baseLit = cl ? cl.lit : 0.15 + rand() * 0.08;
      col.setHSL(baseHue + (rand() - 0.5) * 0.012, baseSat, baseLit + rand() * 0.05);
      grass.setColorAt(i, col);
    }
    grass.instanceMatrix.needsUpdate = true;
    grass.userData.blades = blades;
    grass.userData.bent = new Set();
    grp.add(grass);
    tallGrass.count = tallN;
    tallGrass.instanceMatrix.needsUpdate = true;
    grp.add(tallGrass);

    // 草丛：成簇的程序化草，替掉 Kenney 的扁片草丛（一个 InstancedMesh，单次绘制）
    {
      const TUFT = 700;
      const PER = 6;
      const tuft = new THREE.InstancedMesh(
        bladeGeo,
        mat(0xffffff, { roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }),
        TUFT * PER
      );
      applyWind(tuft.material, 0.85);
      tuft.receiveShadow = true;
      let n = 0;
      for (let i = 0; i < TUFT; i++) {
        const wx = 60 + rand() * (W - 120);
        const wz = 60 + rand() * (H - 120);
        const zone = zoneAt(state, wx, wz);
        if (zone === 'snow' || zone === 'sand' || zone === 'rock' || caveClear(wx, wz)) continue;
        if (state.scene.pond) {
          const p = state.scene.pond;
          if (Math.hypot(wx - p.x * W, wz - p.z * H) < p.r * 0.94) continue;
        }
        const h = groundH(state, wx, wz) / S;
        const count = 5 + Math.floor(rand() * 4);
        for (let k = 0; k < count && n < TUFT * PER; k++) {
          const a = rand() * 6.28;
          const rr = rand() * 0.22;
          q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.6, rand() * 6.28, (rand() - 0.5) * 0.6, 'YXZ'));
          scl.set(1.1 + rand() * 1.2, 0.35 + rand() * 0.55, 1.1 + rand() * 1.2);
          mtx.compose(pos.set(toX(wx) + Math.cos(a) * rr, h - 0.03, toZ(wz) + Math.sin(a) * rr), q, scl);
          tuft.setMatrixAt(n, mtx);
          col.setHSL(0.235 + rand() * 0.05, 0.5 + rand() * 0.2, 0.15 + rand() * 0.1);
          tuft.setColorAt(n, col);
          n++;
        }
      }
      tuft.count = n;
      tuft.instanceMatrix.needsUpdate = true;
      grp.add(tuft);
    }

    // 地被：三叶草/小圆叶，铺在草根之间，补掉「一排绿针」的空隙
    {
      const s = 64;
      const cv = document.createElement('canvas');
      cv.width = cv.height = s;
      const g2 = cv.getContext('2d');
      g2.fillStyle = '#ffffff';
      const leaf = (x, y, r, rot) => {
        g2.save();
        g2.translate(x, y);
        g2.rotate(rot);
        g2.beginPath();
        g2.ellipse(0, 0, r, r * 0.8, 0, 0, 6.28);
        g2.fill();
        g2.restore();
      };
      leaf(32, 19, 11, 0);
      leaf(19, 39, 10, 0.55);
      leaf(45, 39, 10, -0.55);
      g2.fillRect(30.5, 34, 3, 16);
      g2.globalCompositeOperation = 'destination-out';
      g2.beginPath();
      g2.arc(32, 33, 2.4, 0, 6.28);
      g2.fill();
      const cloverTex = new THREE.CanvasTexture(cv);
      cloverTex.colorSpace = THREE.SRGBColorSpace;
      const CN = 6000;
      const cloverGeo = new THREE.PlaneGeometry(1, 1);
      const clover = new THREE.InstancedMesh(
        cloverGeo,
        new THREE.MeshToonMaterial({ map: cloverTex, transparent: true, alphaTest: 0.45, side: THREE.DoubleSide }),
        CN
      );
      clover.receiveShadow = true;
      let put = 0;
      for (let tries = 0; put < CN && tries < CN * 3; tries++) {
        const wx = 60 + rand() * (W - 160);
        const wz = 60 + rand() * (H - 120);
        const zone = zoneAt(state, wx, wz);
        if (zone === 'snow' || zone === 'sand' || zone === 'rock' || caveClear(wx, wz)) continue;
        if (state.scene.pond) {
          const p = state.scene.pond;
          if (Math.hypot(wx - p.x * W, wz - p.z * H) < p.r * 0.94) continue;
        }
        const h = groundH(state, wx, wz) / S;
        q.copy(lieFlat(state, wx, wz, rand()));
        const sc = 0.14 + rand() * 0.16;
        mtx.compose(pos.set(toX(wx), h + 0.006, toZ(wz)), q, scl.set(sc, sc, sc));
        clover.setMatrixAt(put, mtx);
        col.setHSL(0.245 + rand() * 0.055, 0.55 + rand() * 0.16, 0.1 + rand() * 0.06);
        clover.setColorAt(put, col);
        put++;
      }
      clover.count = put;
      clover.instanceMatrix.needsUpdate = true;
      grp.add(clover);
    }
    // 雪地：整株覆雪的矮松（白锥体叠层 + 露一点树干），不再是绿树顶白片
    const snow = state.scene.snow;
    if (snow) {
      const SN = 46;
      const trunkGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.5, 5);
      const c1 = new THREE.SphereGeometry(0.46, 8, 6);
      const c2 = new THREE.SphereGeometry(0.34, 8, 6);
      const c3 = new THREE.SphereGeometry(0.22, 7, 5);
      c1.scale(1, 0.8, 1);
      c2.scale(1, 0.8, 1);
      c3.scale(1, 0.8, 1);
      const trunks = new THREE.InstancedMesh(trunkGeo, mat(0x6b5a45, { roughness: 0.95 }), SN);
      const layer1 = new THREE.InstancedMesh(c1, mat(0x6f8f78, { roughness: 0.9 }), SN);
      const layer2 = new THREE.InstancedMesh(c2, mat(0xc4d6cc, { roughness: 0.9 }), SN);
      const layer3 = new THREE.InstancedMesh(c3, mat(0xe4eded, { roughness: 0.9 }), SN);
      layer1.castShadow = true;
      layer2.castShadow = true;
      layer3.castShadow = true;
      for (let i = 0; i < SN; i++) {
        const sx = (snow.x0 + rand() * (snow.x1 - snow.x0)) * W;
        const sz = (snow.z0 + rand() * (snow.z1 - snow.z0)) * H;
        const gy = groundH(state, sx, sz) / S;
        const s = 0.5 + rand() * 1.15;
        const ry = rand() * 6.28;
        q.setFromEuler(new THREE.Euler(0, ry, 0));
        mtx.compose(pos.set(toX(sx), gy + 0.2 * s, toZ(sz)), q, scl.set(s, s, s));
        trunks.setMatrixAt(i, mtx);
        mtx.compose(pos.set(toX(sx), gy + 0.55 * s, toZ(sz)), q, scl.set(s, s, s));
        layer1.setMatrixAt(i, mtx);
        mtx.compose(pos.set(toX(sx), gy + 0.95 * s, toZ(sz)), q, scl.set(s, s, s));
        layer2.setMatrixAt(i, mtx);
        mtx.compose(pos.set(toX(sx), gy + 1.3 * s, toZ(sz)), q, scl.set(s, s, s));
        layer3.setMatrixAt(i, mtx);
      }
      for (const m of [trunks, layer1, layer2, layer3]) { m.instanceMatrix.needsUpdate = true; grp.add(m); }
    }
    // 分区植物：沙地枯枝嫩芽、沼泽铃兰绒球、雪地白芽，全部复用同一套植物形态
    const plantPalette = {
      sand: [[0xa88a5c, 0x8e7048], [0xb59a6a, 0x96794e], [0x9c7f52, 0x7d6238]],
      marsh: [[0x8ec4a0, 0x6fa885], [0xa8d4b4, 0x86b798], [0x74b490, 0x5a9878]],
      snow: [[0xe8eef0, 0xd6e0e2], [0xf2f6f7, 0xe0e8ea], [0xdfe8ea, 0xccd8da]]
    };
    const scatterPlants = (zoneName, count, variants, hMin, hMax) => {
      const zone = state.scene[zoneName];
      if (!zone) return;
      const pal = plantPalette[zoneName] || [[0xefa8c4, 0xdc86ac]];
      for (let i = 0; i < count; i++) {
        const sx = (zone.x0 !== undefined ? zone.x0 + rand() * (zone.x1 - zone.x0) : zone.x + (rand() - 0.5) * 2 * zone.r / W) * W;
        const sz = (zone.z0 !== undefined ? zone.z0 + rand() * (zone.z1 - zone.z0) : zone.z + (rand() - 0.5) * 2 * zone.r / H) * H;
        if (caveClear(sx, sz)) continue;
        const gy = groundH(state, sx, sz) / S;
        const fake = { x: sx, z: sz, h: (hMin + rand() * (hMax - hMin)) * S, seed: rand() * 100, r: 8 };
        const g2 = buildPlant(fake, { variant: variants[Math.floor(rand() * variants.length)], palette: pal[Math.floor(rand() * pal.length)] });
        g2.position.set(toX(sx), gy - 0.1, toZ(sz));
        g2.quaternion.premultiply(slopeQuat(state, sx, sz, 0.32)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rand() * 6.28));
        grp.add(g2);
      }
    };
    scatterPlants('sand', 42, ['twig', 'sprout'], 0.25, 0.7);
    scatterPlants('snow', 26, ['sprout'], 0.2, 0.5);
    if (state.scene.pond) {
      // 沼泽圈：沿水边撒
      const pd = state.scene.pond;
      for (let i = 0; i < 40; i++) {
        const a = rand() * 6.28;
        const rr = pd.r * (1.02 + rand() * 0.8);
        const sx = pd.x * W + Math.cos(a) * rr;
        const sz = pd.z * H + Math.sin(a) * rr;
        if (sx < 60 || sx > W - 60 || sz < 60 || sz > H - 60) continue;
        if (caveClear(sx, sz)) continue;
        const gy = groundH(state, sx, sz) / S;
        const fake = { x: sx, z: sz, h: (0.3 + rand() * 0.6) * S, seed: rand() * 100, r: 8 };
        const pal = plantPalette.marsh;
        const g2 = buildPlant(fake, { variant: ['bell', 'pompom', 'sprout'][Math.floor(rand() * 3)], palette: pal[Math.floor(rand() * pal.length)] });
        g2.position.set(toX(sx), gy - 0.1, toZ(sz));
        g2.quaternion.premultiply(slopeQuat(state, sx, sz, 0.32)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rand() * 6.28));
        grp.add(g2);
      }
    }
    // 沙地：沙丘 + 干枯草丛
    const sandZone = state.scene.sand;
    if (sandZone) {
      // 沙丘改由地形起伏表现，不再放一块块石头
      const SN2 = 600;
      const dryGrass = new THREE.InstancedMesh(
        bladeGeo,
        mat(0xffffff, { roughness: 0.95, side: THREE.DoubleSide, vertexColors: true }),
        SN2
      );
      applyWind(dryGrass.material, 0.8);
      for (let i = 0; i < SN2; i++) {
        const sx = (sandZone.x0 + rand() * (sandZone.x1 - sandZone.x0)) * W;
        const sz = (sandZone.z0 + rand() * (sandZone.z1 - sandZone.z0)) * H;
        const gy = groundH(state, sx, sz) / S;
        q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.5, rand() * 6.28, (rand() - 0.5) * 0.5, 'YXZ'));
        const s = 0.5 + rand() * 0.5;
        mtx.compose(pos.set(toX(sx), gy, toZ(sz)), q, scl.set(s, 0.35 + rand() * 0.45, s));
        dryGrass.setMatrixAt(i, mtx);
        col.setHSL(0.115 + rand() * 0.03, 0.45, 0.46 + rand() * 0.14);
        dryGrass.setColorAt(i, col);
      }
      dryGrass.instanceMatrix.needsUpdate = true;
      grp.add(dryGrass);
    }

    // 沼泽：水边芦苇丛（用弯曲的草叶，不是尖刺）
    const pond = state.scene.pond;
    if (pond) {
      const RN = 1200;
      const reeds = new THREE.InstancedMesh(bladeGeo, mat(0xffffff, { roughness: 0.9, side: THREE.DoubleSide, vertexColors: true }), RN);
      // 芦苇细长，低角度太阳会把影子拉成一根根黑线，干脆不投影
      reeds.castShadow = false;
      applyWind(reeds.material, 1.15);
      for (let i = 0; i < RN; i++) {
        const a = rand() * 6.28;
        const rr = (pond.r * 0.92) + rand() * (pond.r * 0.9);
        const sx = pond.x * W + Math.cos(a) * rr;
        const sz = pond.z * H + Math.sin(a) * rr;
        if (sx < 40 || sx > W - 40 || sz < 40 || sz > H - 40) continue;
        // 芦苇不会长进旁边的洞里
        if (caveClear(sx, sz)) {
          scl.set(0, 0, 0);
          mtx.compose(pos.set(0, 0, 0), q.identity(), scl);
          reeds.setMatrixAt(i, mtx);
          continue;
        }
        const gy = groundH(state, sx, sz) / S;
        const tall = 1.6 + rand() * 1.5;
        q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.45, rand() * 6.28, (rand() - 0.5) * 0.45, 'YXZ'));
        mtx.compose(pos.set(toX(sx), gy - 0.04, toZ(sz)), q, scl.set(0.55 + rand() * 0.3, tall, 0.55 + rand() * 0.3));
        reeds.setMatrixAt(i, mtx);
        col.setHSL(0.2 + rand() * 0.06, 0.35, 0.34 + rand() * 0.18);
        reeds.setColorAt(i, col);
      }
      reeds.instanceMatrix.needsUpdate = true;
      grp.add(reeds);
    }
    // 岩区：中心做一座小石窟——一圈高石壁 + 北侧石门洞，南面留口
    const caveZone = state.scene.cave;
    if (caveZone) {
      const cx = caveZone.x * W;
      const cz = caveZone.z * H;
      const ringX = 760;
      const ringZ = 600;
      // 洞内地面压暗
      const floorDark = new THREE.Mesh(
        new THREE.CircleGeometry(1, 40),
        new THREE.MeshBasicMaterial({ color: 0x141210, transparent: true, opacity: 0.16, depthWrite: false })
      );
      floorDark.rotation.x = -Math.PI / 2;
      floorDark.position.set(toX(cx), toY(groundH(state, cx, cz)) + 0.03, toZ(cz));
      floorDark.scale.set(ringX / S * 1.05, ringZ / S * 1.05, 1);
      floorDark.renderOrder = 0;
      grp.add(floorDark);

      const wallGeo = (radius, seed) => {
        const g = new THREE.IcosahedronGeometry(radius, 1);
        const pp = g.attributes.position;
        const ph1 = seed * 3.1;
        const ph2 = seed * 7.7;
        for (let v = 0; v < pp.count; v++) {
          const x0 = pp.getX(v);
          const y0 = pp.getY(v);
          const z0 = pp.getZ(v);
          const k = 0.84 + 0.26 * Math.sin(x0 * 5 + z0 * 4 + ph1) * Math.sin(y0 * 4 + ph2);
          pp.setXYZ(v, x0 * k, y0 * k, z0 * k);
        }
        g.computeVertexNormals();
        return g;
      };
      // 石壁：绕一圈，南侧（+z）留 0.6 rad 的豁口当入口
      const wallAngles = [];
      for (let a = 0; a < Math.PI * 2; a += 0.055 * Math.PI) {
        // 石门洞那一格不放石壁，否则门被自己的墙堵死
        if (Math.abs(a - 1.5 * Math.PI) < 0.05 * Math.PI) continue;
        wallAngles.push(a);
      }
      for (const a of wallAngles) {
        const w = 1 + 0.08 * Math.sin(a * 3 + 0.7);
        const px = cx + Math.cos(a) * ringX * w;
        const pz = cz + Math.sin(a) * ringZ * w;
        const gy = groundH(state, px, pz) / S;
        const rad = 1.25 + rand() * 0.5;
        const sy = 5.4 + rand() * 1.6;
        const rock = new THREE.Mesh(wallGeo(rad, rand() * 10), mat(0x4f4a42, { roughness: 0.98, flatShading: true }));
        rock.position.set(toX(px), gy + rad * 0.05, toZ(pz));
        rock.scale.set(1.35 + rand() * 0.4, sy, 1.2 + rand() * 0.35);
        rock.rotation.set((rand() - 0.5) * 0.1, rand() * 6.28, (rand() - 0.5) * 0.1);
        rock.castShadow = true;
        rock.receiveShadow = true;
        rock.userData.occlude = true;
        grp.add(rock);
        // 石壁顶上一小撮苔藓，压掉「大石块」的硬感
        if (rand() < 0.4) {
          const moss = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.46, 7, 4), mat(0x5b7a45, { roughness: 1 }));
          moss.scale.set(1.0, 0.22, 0.9);
          moss.position.set(
            toX(px) + (rand() - 0.5) * rad * 0.5,
            gy + rad * 0.05 + rad * sy * 0.94,
            toZ(pz) + (rand() - 0.5) * rad * 0.5
          );
          moss.rotation.y = rand() * 6.28;
          moss.receiveShadow = true;
          grp.add(moss);
        }
      }

      // 洞口：北壁正中两根石柱 + 石梁 + 黑洞
      {
        const doorX = cx;
        const doorZ = cz - ringZ * 1.0;
        const gy = groundH(state, doorX, doorZ) / S;
        const dark = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.2), new THREE.MeshBasicMaterial({ color: 0x060504 }));
        dark.position.set(toX(doorX), gy + 2.0, toZ(doorZ) + 0.02);
        dark.renderOrder = 1;
        grp.add(dark);
        for (const s of [-1, 1]) {
          const px = doorX + s * 2.6 * S;
          const pz = doorZ;
          const gpy = groundH(state, px, pz) / S;
          const pil = new THREE.Mesh(wallGeo(0.9, 3 + s), mat(0x4c463e, { roughness: 0.98, flatShading: true }));
          pil.scale.set(1.2, 8.0, 1.2);
          pil.position.set(toX(px), gpy + 0.15, toZ(pz));
          pil.rotation.y = s * 0.25;
          pil.castShadow = true;
          pil.receiveShadow = true;
          pil.userData.occlude = true;
          grp.add(pil);
        }
        const lintel = new THREE.Mesh(wallGeo(1, 9.1), mat(0x4c463e, { roughness: 0.98, flatShading: true }));
        lintel.position.set(toX(doorX), gy + 4.6, toZ(doorZ));
        lintel.scale.set(4.2, 0.7, 1.6);
        lintel.rotation.y = 0.06;
        lintel.castShadow = true;
        lintel.receiveShadow = true;
        lintel.userData.occlude = true;
        grp.add(lintel);
        // 门楣上的苔藓，压掉「一块方盒子」的感觉
        for (let i = 0; i < 4; i++) {
          const moss = new THREE.Mesh(new THREE.SphereGeometry(0.42 + rand() * 0.3, 6, 4), mat(i % 2 ? 0x5c7a45 : 0x4d6a3c, { roughness: 1 }));
          moss.scale.set(1, 0.3, 0.8);
          moss.position.set(toX(doorX) + (i - 1.5) * 0.9 * S, gy + 3.32 + rand() * 0.1, toZ(doorZ) + (rand() - 0.5) * 0.5);
          moss.rotation.y = rand() * 6.28;
          moss.receiveShadow = true;
          grp.add(moss);
        }
      }

      // 碎石点缀（数量减少，只作点缀）
      const RN2 = 34;
      const rubbleGeo = new THREE.IcosahedronGeometry(1, 0);
      const rubble = new THREE.InstancedMesh(rubbleGeo, mat(0x4a4644, { roughness: 0.98, flatShading: true }), RN2);
      rubble.castShadow = true;
      rubble.receiveShadow = true;
      let placed = 0;
      for (let tries = 0; placed < RN2 && tries < RN2 * 6; tries++) {
        const a = rand() * 6.283;
        const rr = Math.sqrt(rand()) * 0.82;
        const sx = cx + Math.cos(a) * ringX * rr;
        const sz = cz + Math.sin(a) * ringZ * rr;
        const gy = groundH(state, sx, sz) / S;
        const w = 0.12 + rand() * 0.3;
        q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 6.28, rand() * 3));
        mtx.compose(pos.set(toX(sx), gy + w * 0.35, toZ(sz)), q, scl.set(w, w * 0.7, w));
        rubble.setMatrixAt(placed++, mtx);
      }
      rubble.instanceMatrix.needsUpdate = true;
      grp.add(rubble);

      // 洞内暖光：让洞穴有纵深
      const caveLight = new THREE.PointLight(0xffb066, 0.9, 9, 2);
      caveLight.position.set(toX(cx), toY(groundH(state, cx, cz)) + 1.6, toZ(cz));
      grp.add(caveLight);

      // 洞底铺一层扁平石板：让洞里读作「石头地面」，不是一块黑斑
      {
        const SBN = 52;
        const slabGeo = new THREE.CircleGeometry(1, 7);
        const slabs = new THREE.InstancedMesh(slabGeo, mat(0x5a554c, { roughness: 1, flatShading: true, side: THREE.DoubleSide }), SBN);
        let sn = 0;
        for (let tries = 0; sn < SBN && tries < SBN * 8; tries++) {
          const a = rand() * 6.283;
          const rr = Math.sqrt(rand()) * 0.8;
          const wx = cx + Math.cos(a) * ringX * rr;
          const wz = cz + Math.sin(a) * ringZ * rr;
          const gy = groundH(state, wx, wz) / S;
          const s = 0.9 + rand() * 1.1;
          q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, rand() * 6.28, 'YXZ'));
          mtx.compose(pos.set(toX(wx), gy + 0.035 + rand() * 0.02, toZ(wz)), q, scl.set(s, s * (0.6 + rand() * 0.3), 1));
          slabs.setMatrixAt(sn++, mtx);
        }
        slabs.count = sn;
        slabs.instanceMatrix.needsUpdate = true;
        slabs.receiveShadow = true;
        slabs.renderOrder = 0;
        grp.add(slabs);
      }

      // 休息点：洞中央一块被踩亮的土，四周一圈小石子
      const restSpot = new THREE.Mesh(
        new THREE.CircleGeometry(1, 28),
        new THREE.MeshBasicMaterial({ map: softDiscTex, color: 0x9c8258, transparent: true, opacity: 0.42, depthWrite: false })
      );
      restSpot.rotation.x = -Math.PI / 2;
      restSpot.position.set(toX(cx), toY(groundH(state, cx, cz)) + 0.045, toZ(cz));
      restSpot.scale.set(1.7, 1.25, 1);
      restSpot.renderOrder = 1;
      grp.add(restSpot);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3;
        const peb = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.07 + (i % 3) * 0.02, 0),
          mat(0x6d675c, { roughness: 1, flatShading: true })
        );
        peb.position.set(toX(cx + Math.cos(a) * 1.9 * S), toY(groundH(state, cx + Math.cos(a) * 1.9 * S, cz + Math.sin(a) * 1.5 * S)) + 0.03, toZ(cz + Math.sin(a) * 1.5 * S));
        peb.rotation.set(i, i * 2, i * 3);
        peb.castShadow = true;
        grp.add(peb);
      }

      // 洞口的丝帘：半透明，进门时从身上拂过去
      {
        const doorZ = cz - ringZ * 1.02;
        const gy = groundH(state, cx, doorZ) / S;
        const curtain = new THREE.Mesh(
          new THREE.PlaneGeometry(2.5, 2.7),
          new THREE.MeshBasicMaterial({ map: nestSilkTex, color: 0xe8e2d2, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
        );
        curtain.position.set(toX(cx), gy + 1.35, toZ(doorZ) + 0.05);
        curtain.renderOrder = 3;
        grp.add(curtain);
        for (let i = 0; i < 7; i++) {
          const sx = cx + (i - 3) * 0.34 * S;
          const strand = new THREE.Mesh(
            new THREE.CylinderGeometry(0.008, 0.008, 1.0 + rand() * 0.6, 3),
            new THREE.MeshBasicMaterial({ color: 0xd8d2c2, transparent: true, opacity: 0.5 })
          );
          strand.position.set(toX(sx), gy + 2.2 - strand.geometry.parameters.height * 0.5, toZ(doorZ) + 0.06);
          grp.add(strand);
        }
      }

      // 洞内：发光蘑菇、猎物空壳、墙根苔藓
      for (let i = 0; i < 6; i++) {
        const a = rand() * 6.28;
        const rr = 0.55 + rand() * 0.3;
        const px = cx + Math.cos(a) * ringX * rr;
        const pz = cz + Math.sin(a) * ringZ * rr;
        const gy = groundH(state, px, pz) / S;
        const s = 0.09 + rand() * 0.08;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.22, s * 0.3, s * 1.6, 6), mat(0xd8cfb8, { roughness: 0.9 }));
        stem.position.set(toX(px), gy + s * 0.8, toZ(pz));
        grp.add(stem);
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(s, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xa8e8c8 })
        );
        cap.scale.set(1, 0.55, 1);
        cap.position.set(toX(px), gy + s * 1.5, toZ(pz));
        grp.add(cap);
      }
      for (let i = 0; i < 9; i++) {
        const a = 0.4 + rand() * 2.2;
        const rr = 0.45 + rand() * 0.3;
        const px = cx + Math.cos(a) * ringX * rr;
        const pz = cz + Math.sin(a) * ringZ * rr;
        const gy = groundH(state, px, pz) / S;
        const husk = new THREE.Mesh(
          new THREE.SphereGeometry(0.09 + rand() * 0.05, 7, 5),
          mat(0x6f5f48, { roughness: 1, flatShading: true })
        );
        husk.scale.set(1.3, 0.5, 1);
        husk.position.set(toX(px), gy + 0.04, toZ(pz));
        husk.rotation.set(rand(), rand() * 6.28, rand());
        husk.castShadow = true;
        grp.add(husk);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + rand() * 0.2;
        const px = cx + Math.cos(a) * ringX * 0.92;
        const pz = cz + Math.sin(a) * ringZ * 0.92;
        const gy = groundH(state, px, pz) / S;
        const moss = new THREE.Mesh(new THREE.SphereGeometry(0.35 + rand() * 0.25, 6, 4), mat(i % 3 === 0 ? 0x4d6a3c : 0x5c7a45, { roughness: 1 }));
        moss.scale.set(1, 0.25, 0.8);
        moss.position.set(toX(px), gy + 0.1, toZ(pz));
        moss.rotation.y = rand() * 6.28;
        moss.receiveShadow = true;
        grp.add(moss);
      }
    }

    // 兽径：巢穴 → 洞穴 / 水潭，一圈压暗的土色软片，当导航线索
    {
      const pts = [];
      const seg = (ax, az, bx, bz) => {
        const d = Math.hypot(bx - ax, bz - az);
        const n = Math.max(2, Math.round(d / 26));
        for (let i = 0; i <= n; i++) pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
      };
      if (state.nest) {
        if (state.scene.cave) {
          const cv = state.scene.cave;
          seg(state.nest.x, state.nest.z, cv.x * W, cv.z * H - (cv.rz || 0.2) * H * 0.9);
        }
        if (state.scene.pond) {
          const pd = state.scene.pond;
          seg(state.nest.x, state.nest.z, pd.x * W, pd.z * H);
        }
      }
      if (pts.length) {
        const trail = new THREE.InstancedMesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ map: softDiscTex, color: 0x745c3a, transparent: true, opacity: 0.28, depthWrite: false }),
          pts.length * 2
        );
        let n = 0;
        for (const [px, pz] of pts) {
          for (let k = 0; k < 2; k++) {
            const wx = px + (rand() - 0.5) * 34;
            const wz = pz + (rand() - 0.5) * 34;
            const zone = zoneAt(state, wx, wz);
            if (zone === 'snow' || zone === 'rock') continue;
            if (state.scene.pond && Math.hypot(wx - state.scene.pond.x * W, wz - state.scene.pond.z * H) < state.scene.pond.r * 0.98) continue;
            const h = groundH(state, wx, wz) / S;
            const s = 0.4 + rand() * 0.35;
            mtx.compose(pos.set(toX(wx), h + 0.006, toZ(wz)), lieFlat(state, wx, wz, rand()), scl.set(s * 2, s * 2, 1));
            trail.setMatrixAt(n++, mtx);
          }
        }
        trail.count = n;
        trail.instanceMatrix.needsUpdate = true;
        trail.renderOrder = 1;
        grp.add(trail);
      }
    }

    // 落叶：之前是一层平放的五边形片，远看像悬在地上的纸片，直接去掉，
    // 地面细节交给草丛和碎石。

    // 碎石
    const P = 160;
    const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 0), mat(0x6f6a60, { roughness: 1 }), P);
    for (let i = 0; i < P; i++) {
      const wx = 60 + rand() * (W - 160);
      const wz = 60 + rand() * (H - 120);
      const h = groundH(state, wx, wz) / S;
      pos.set(toX(wx), h - 0.035, toZ(wz));
      q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 3, rand() * 3));
      const s = 0.6 + rand() * 0.9;
      scl.set(s, s * 0.6, s);
      mtx.compose(pos, q, scl);
      pebbles.setMatrixAt(i, mtx);
    }
    grp.add(pebbles);

    // 空气里的尘埃
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      dustPos[i * 3] = (rand() - 0.5) * (W / S);
      dustPos[i * 3 + 1] = 0.5 + rand() * 3.5;
      dustPos[i * 3 + 2] = (rand() - 0.5) * (H / S);
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xd9ffe8, size: 0.035, transparent: true, opacity: 0.4, depthWrite: false }));
    dust.userData.dust = true;
    grp.add(dust);
    grp.userData.dust = dust;

    // 镜头附近的浮尘：跟着相机走的一小片花粉，让近景有空气感
    const MOTES = 90;
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    const moteTex = (() => {
      const s = 64;
      const cv = document.createElement('canvas');
      cv.width = cv.height = s;
      const g2 = cv.getContext('2d');
      const grd = g2.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grd.addColorStop(0, 'rgba(255,250,230,1)');
      grd.addColorStop(0.35, 'rgba(255,236,190,0.75)');
      grd.addColorStop(1, 'rgba(255,220,160,0)');
      g2.fillStyle = grd;
      g2.fillRect(0, 0, s, s);
      return new THREE.CanvasTexture(cv);
    })();
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: 0xfff0c6,
        size: 0.022,
        map: moteTex,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true
      })
    );
    motes.frustumCulled = false;
    const moteData = [];
    for (let i = 0; i < MOTES; i++) {
      // 只在离镜头 2.5–9 个单位的壳层里漂，避免糊在镜头上变成大光斑
      const a = rand() * 6.28;
      const r = 2.5 + rand() * 6.5;
      moteData.push({
        x: Math.cos(a) * r,
        y: -2.4 + rand() * 6.5,
        z: Math.sin(a) * r,
        ph: rand() * 6.28,
        sp: 0.5 + rand() * 0.9
      });
    }
    motes.userData.data = moteData;
    grp.add(motes);
    grp.userData.motes = motes;
    return grp;
  }

  /* ---------- 外部模型（Kenney Nature Kit, CC0） ---------- */
  const gltfLoader = new GLTFLoader();
  const modelCache = new Map();
  function getModel(name, dir = '') {
    const key = dir ? dir + '/' + name : name;
    if (!modelCache.has(key)) {
      modelCache.set(
        key,
        new Promise((resolve) => {
          gltfLoader.load(
            `./assets/models/${dir ? dir + '/' : ''}${name}.glb`,
            (g) => resolve(g.scene),
            undefined,
            () => resolve(null)
          );
        })
      );
    }
    return modelCache.get(key);
  }

  function getGltf(name, dir = '') {
    const key = 'gltf:' + (dir ? dir + '/' + name : name);
    if (!modelCache.has(key)) {
      modelCache.set(
        key,
        new Promise((resolve) => {
          gltfLoader.load(
            './assets/models/' + (dir ? dir + '/' : '') + name + '.glb',
            (g) => resolve(g),
            undefined,
            () => resolve(null)
          );
        })
      );
    }
    return modelCache.get(key);
  }

  /* 外部素材（Kenney Nature Kit）自带一套调色板：草是青绿 #2cd8b8、土是粉棕 #e18357，
     直接套进本作会冒出大片青色噪点。下面按「材质名 → 语义颜色」重新映射，
     把整张图收进暖黄昏的色板里。 */
  const BARK = 0x6b5036;
  const WOOD_INNER = 0xc9b190;
  const MUSHROOM_STEM = 0xf1e7d4;
  const PETAL = { colorRed: 0xd06a74, colorYellow: 0xe8bf62, colorPurple: 0xa98cd9 };

  function foliagePalette(zone) {
    switch (zone) {
      case 'snow': return [0x93a89a, 0xa9bdae, 0x7d9486];
      case 'sand': return [0x939a58, 0xa8a968, 0x7d8552];
      case 'marsh': return [0x4f7c52, 0x648f5f, 0x416c48];
      case 'rock': return [0x4a6444, 0x587253, 0x3d5739];
      case 'dirt': return [0x5f7a3c, 0x718a49, 0x4e6a34];
      default: return [0x4e7a3a, 0x5f8c45, 0x3f6a34];
    }
  }
  function stonePalette(zone) {
    switch (zone) {
      case 'snow': return [0x9aa5a3, 0x87908f];
      case 'sand': return [0x97815f, 0x857052];
      case 'rock': return [0x5d5954, 0x504d48];
      default: return [0x736b5c, 0x615b50];
    }
  }
  function pickPalette(zone, salt) {
    const pal = foliagePalette(zone);
    return pal[Math.floor(Math.abs(Math.sin(salt * 12.9898) * 43758.5453) * pal.length) % pal.length];
  }

  /* 放置辅助：贴着坡面 + 往土里埋一点，别让模型悬空或直挺挺插在地上 */
  const UP = new THREE.Vector3(0, 1, 0);
  const PLANE_N = new THREE.Vector3(0, 0, 1);

  function slopeQuat(state, wx, wz, maxTilt = 0.5) {
    const n = groundNormal(state, wx, wz);
    const nv = new THREE.Vector3(n.x, n.y, n.z).normalize();
    const ang = Math.acos(Math.max(-1, Math.min(1, nv.dot(UP))));
    if (ang > maxTilt) nv.lerpVectors(UP, nv, maxTilt / ang).normalize();
    return new THREE.Quaternion().setFromUnitVectors(UP, nv);
  }

  // 立着的物件：按坡面倾斜，yaw 随机；位置贴着地面
  function settle(holder, state, wx, wz, yaw = 0, maxTilt = 0.5) {
    const q = slopeQuat(state, wx, wz, maxTilt);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
    holder.quaternion.copy(q);
    holder.position.set(toX(wx), groundH(state, wx, wz) / S, toZ(wz));
  }

  // 贴地的薄片（三叶草/落叶/斑块）：法线对齐地面
  function lieFlat(state, wx, wz, rand, extraRoll = 0) {
    const n = groundNormal(state, wx, wz);
    const nv = new THREE.Vector3(n.x, n.y, n.z).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(PLANE_N, nv);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(nv, rand * 6.28 + extraRoll));
    return q;
  }

  function nearRock(state, wx, wz, pad = 1.15) {
    for (const r of state.rocks) {
      if (Math.hypot(wx - r.x, wz - r.z) < r.r * pad) return true;
    }
    return false;
  }

  // 几何描边：背面壳 + 一点点放大（按包围球中心缩放，避免模型偏轴时描边跑偏）
  function addGeoOutline(mesh, color = 0x1a1913, scale = 1.06) {
    const geo = mesh.geometry;
    if (!geo) return;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const bs = geo.boundingSphere;
    const outline = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }));
    outline.scale.setScalar(scale);
    if (bs) outline.position.copy(bs.center).multiplyScalar(1 - scale);
    outline.userData.outline = true;
    outline.castShadow = false;
    outline.receiveShadow = false;
    mesh.add(outline);
  }

  function prepModel(src, targetHeight, castShadow = false, kind = 'foliage', zone = 'grass', outline = false, sink = 0) {
    const obj = src.clone(true);
    const rockPal = stonePalette(zone);
    const seed = Math.random();
    const shade = 0.9 + seed * 0.22;
    const meshes = [];
    obj.traverse((o) => {
      if (!o.isMesh) return;
      meshes.push(o);
      o.castShadow = castShadow;
      o.receiveShadow = true;
      // 统一成本项目的卡通材质，避免外部模型和我们自己的一套光不搭
      const src0 = o.material;
      const nm = src0 && src0.name ? src0.name : '';
      const c = new THREE.Color(0xffffff);
      if (nm === 'woodBark') c.set(BARK);
      else if (nm === 'woodInner') c.set(WOOD_INNER);
      else if (nm === '_defaultMat') {
        if (kind === 'mushroom') c.set(MUSHROOM_STEM);
        else if (kind === 'rock') c.set(rockPal[1]).multiplyScalar(1.16);
        else c.set(0xd8d2c2);
      }
      else if (PETAL[nm] !== undefined) c.set(PETAL[nm]);
      else if (nm === 'dirt') c.set(kind === 'rock' ? rockPal[0] : 0x6d5a3e);
      else if (nm === 'grass' || nm === 'leafsGreen') {
        // 石头上的「grass」是苔藓，压暗一档；植物上的就是叶色
        c.set(pickPalette(zone, seed + o.id * 0.017));
        if (kind === 'rock') c.multiplyScalar(0.82);
      } else if (src0 && src0.color) {
        // 没命名的新素材：压回绿色系，别让青色跑出来
        const hsl = { h: 0, s: 0, l: 0 };
        src0.color.getHSL(hsl);
        if (hsl.s > 0.12 && hsl.l > 0.25) c.setHSL(0.24 + hsl.h * 0.05, Math.min(0.55, hsl.s * 0.75), Math.min(0.52, hsl.l * 0.78));
        else c.copy(src0.color);
      }
      c.multiplyScalar(shade);
      o.material = new THREE.MeshToonMaterial({
        color: c,
        map: src0 && src0.map ? src0.map : null,
        gradientMap,
        side: src0 ? src0.side : undefined
      });
      if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
    });
    // 描边必须等遍历结束再加：在 traverse 里 add 会让它递归进自己
    if (outline) for (const o of meshes) addGeoOutline(o, 0x24241b, 1.028);
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    box.getSize(size);
    const basis = Math.max(size.x, size.y, size.z);
    const s = targetHeight / Math.max(0.0001, basis);
    obj.scale.setScalar(s);
    const box2 = new THREE.Box3().setFromObject(obj);
    obj.position.y -= box2.min.y + sink;
    const holder = new THREE.Group();
    holder.add(obj);
    return holder;
  }

  async function decorate(state) {
    state.blockers = [];
    loadQuaterniusSpider(state);
    const names = ['log'];
    const loaded = await Promise.all(names.map((n) => getModel(n)));
    const plantAsset = await getGltf('plants', 'proc');
    const insectNames = Object.values(INSECT_MODEL);
    const insectLoaded = await Promise.all(insectNames.map((n) => getGltf(n, 'insects2/insects')));
    insectNames.forEach((n, i) => { if (insectLoaded[i]) { insectGltf[n] = insectLoaded[i]; insectModels[n] = insectLoaded[i].scene; } });
    for (const g of world.userData.prey || []) g.userData.type = null;
    if (current !== state) return;
    const M = {};
    names.forEach((n, i) => (M[n] = loaded[i]));

    // 石头保留程序化版本（buildRock），不再加载外部石头模型
    const decoOccluders = [];

    // 灌木 / 草丛 / 蘑菇 / 花：程序化撒点
    let seed = (state.seed || 7) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const inPond = (wx, wz) => {
      const p = state.scene.pond;
      if (!p) return false;
      return Math.hypot(wx - p.x * W, wz - p.z * H) < p.r * 0.92;
    };
    const place = (name, wx, wz, h, kind = 'foliage', outline = false, occlude = false) => {
      const src = M[name];
      if (!src) return null;
      const zone = zoneAt(state, wx, wz);
      const sink = kind === 'log' ? 0.09 : 0.02;
      const holder = prepModel(src, h, kind === 'rock' || outline, kind, zone, outline, sink);
      settle(holder, state, wx, wz, rand() * 6.28, kind === 'log' ? 0.42 : 0.5);
      if (kind !== 'log' && kind !== 'mushroom') addSway(holder, kind === 'tree' ? 0.012 : 0.035);
      world.add(holder);
      if (occlude) decoOccluders.push(holder);
      return holder;
    };
    const scatter = (name, count, hMin, hMax, kind, opts = {}) => {
      if (!M[name]) return;
      for (let i = 0; i < count; i++) {
        const wx = 80 + rand() * (W - 200);
        const wz = 80 + rand() * (H - 160);
        if (!opts.allowSnow && zoneAt(state, wx, wz) === 'snow') continue;
        if (!opts.allowPond && inPond(wx, wz)) continue;
        if (!opts.allowRock && nearRock(state, wx, wz)) continue;
        place(name, wx, wz, hMin + rand() * (hMax - hMin), kind || 'foliage', !!opts.outline, !!opts.occlude);
      }
    };
    // 植被：色板已经在 prepModel 里统一过，这里只控制密度和尺度
    // 蘑菇 / 灌木改程序化
    const placeMushroom = (wx, wz, size) => {
      const zone = zoneAt(state, wx, wz);
      if (zone === 'snow' || zone === 'rock' || inPond(wx, wz) || nearRock(state, wx, wz, 1.0)) return;
      const holder = buildMushroom(size, rand());
      settle(holder, state, wx, wz, rand() * 6.28, 0.3);
      world.add(holder);
    };
    const placeBush = (wx, wz, size) => {
      const zone = zoneAt(state, wx, wz);
      if (zone === 'snow' || zone === 'rock' || inPond(wx, wz) || nearRock(state, wx, wz, 1.0)) return;
      const holder = buildBush(size, rand());
      settle(holder, state, wx, wz, rand() * 6.28, 0.4);
      addSway(holder, 0.02);
      world.add(holder);
    };
    for (let i = 0; i < 80; i++) placeBush(80 + rand() * (W - 200), 80 + rand() * (H - 160), 0.45 + rand() * 0.5);
    // 花丛：用程序化花（雏菊 / 铃兰 / 绒球），不再用平贴的 Kenney 花头
    const flowerVariants = ['daisy', 'bell', 'pompom'];
    const placeFlower = (wx, wz) => {
      const zone = zoneAt(state, wx, wz);
      if (zone === 'snow' || zone === 'rock' || inPond(wx, wz)) return;
      if (nearRock(state, wx, wz, 1.0)) return;
      const fake = { x: wx, z: wz, h: (0.9 + rand() * 1.0) * S, seed: rand() * 100, r: 8 };
      const g = buildPlant(fake, { variant: flowerVariants[Math.floor(rand() * 3)] });
      g.quaternion.premultiply(slopeQuat(state, wx, wz, 0.3)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rand() * 6.28));
      addSway(g, 0.04);
      world.add(g);
    };
    for (let c = 0; c < 30; c++) {
      const cx = 220 + rand() * (W - 440);
      const cz = 220 + rand() * (H - 440);
      const zc = zoneAt(state, cx, cz);
      if (zc === 'snow' || zc === 'rock' || inPond(cx, cz)) continue;
      const n = 3 + Math.floor(rand() * 3);
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.28;
        const rr = rand() * 170;
        placeFlower(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr);
      }
    }
    for (let i = 0; i < 56; i++) placeMushroom(80 + rand() * (W - 200), 80 + rand() * (H - 160), 0.26 + rand() * 0.3);
    scatter('log', 9, 0.3, 0.52, 'log', { outline: true, occlude: true });

    // 地形大件：树桩 + 大蘑菇 + 大灌木 + 大倒木，让地面有疏密变化
    const nearPlant = (wx, wz, pad = 46) => state.plants.some((p) => Math.hypot(wx - p.x, wz - p.z) < p.r + pad);
    for (let i = 0; i < 16; i++) {
      const wx = 140 + rand() * (W - 280);
      const wz = 140 + rand() * (H - 280);
      const zone = zoneAt(state, wx, wz);
      if (zone === 'snow' || zone === 'rock' || inPond(wx, wz)) continue;
      if (nearRock(state, wx, wz, 1.1) || nearPlant(wx, wz)) continue;
      const holder = buildStump(0.8 + rand() * 0.8, 0.45 + rand() * 0.4);
      settle(holder, state, wx, wz, rand() * 6.28, 0.3);
      world.add(holder);
      // 树桩并入地形抬升：可以走上去，不再当实心障碍
      {
        const bb = new THREE.Box3().setFromObject(holder);
        (state.solids || (state.solids = [])).push({
          x: wx,
          z: wz,
          r: Math.max(12, Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.5 * S),
          topPx: bb.max.y * S
        });
      }
    }
    for (let i = 0; i < 16; i++) placeMushroom(140 + rand() * (W - 280), 140 + rand() * (H - 280), 0.68 + rand() * 0.32);
    for (let i = 0; i < 20; i++) placeBush(140 + rand() * (W - 280), 140 + rand() * (H - 280), 1.2 + rand() * 0.7);
    // 蘑菇圈 / 石堆：小地标，走路时有个参照
    for (let ring = 0; ring < 4; ring++) {
      const wx = 400 + rand() * (W - 800);
      const wz = 400 + rand() * (H - 800);
      if (zoneAt(state, wx, wz) === 'rock' || inPond(wx, wz) || nearRock(state, wx, wz, 1.2)) continue;
      const n = 6 + Math.floor(rand() * 3);
      const rad = 120 + rand() * 70;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand() * 0.2;
        placeMushroom(wx + Math.cos(a) * rad, wz + Math.sin(a) * rad, 0.55 + rand() * 0.3);
      }
    }
    for (let c = 0; c < 6; c++) {
      const wx = 300 + rand() * (W - 600);
      const wz = 300 + rand() * (H - 600);
      if (zoneAt(state, wx, wz) === 'rock' || inPond(wx, wz) || nearRock(state, wx, wz, 1.2)) continue;
      const holder = buildCairn(rand());
      settle(holder, state, wx, wz, rand() * 6.28, 0.25);
      world.add(holder);
    }
    for (let i = 0; i < 6; i++) {
      const wx = 160 + rand() * (W - 320);
      const wz = 160 + rand() * (H - 320);
      if (inPond(wx, wz) || zoneAt(state, wx, wz) === 'rock') continue;
      if (nearRock(state, wx, wz, 1.1) || nearPlant(wx, wz)) continue;
      place('log', wx, wz, 0.7 + rand() * 0.4, 'log', true, true);
    }
    // 岸边半沉的倒木
    if (state.scene.pond) {
      const p = state.scene.pond;
      for (let i = 0; i < 4; i++) {
        const a = rand() * 6.28;
        const rr = p.r * (0.98 + rand() * 0.14);
        const wx = p.x * W + Math.cos(a) * rr;
        const wz = p.z * H + Math.sin(a) * rr;
        if (wx < 100 || wx > W - 100 || wz < 100 || wz > H - 100) continue;
        place('log', wx, wz, 0.5 + rand() * 0.3, 'log', true, true);
      }
    }

    // 远景树线：只长在地图外缘的隆起带上，靠雾收边，不挡视线
    const treeBand = (count, hMin, hMax) => {
      for (let i = 0; i < count; i++) {
        const edge = Math.floor(rand() * 4);
        const m = 150 + rand() * 320;
        let wx;
        let wz;
        if (edge === 0) { wx = m; wz = 120 + rand() * (H - 240); }
        else if (edge === 1) { wx = W - m; wz = 120 + rand() * (H - 240); }
        else if (edge === 2) { wz = m; wx = 120 + rand() * (W - 240); }
        else { wz = H - m; wx = 120 + rand() * (W - 240); }
        if (inPond(wx, wz)) continue;
        const zone = zoneAt(state, wx, wz);
        if (zone === 'rock' || zone === 'marsh') continue;
        if (nearRock(state, wx, wz, 1.0)) continue;
        const holder = buildTree(hMin + rand() * (hMax - hMin), rand());
        settle(holder, state, wx, wz, rand() * 6.28, 0.32);
        addSway(holder, 0.012);
        world.add(holder);
      }
    };
    treeBand(30, 4.0, 7.0);
    treeBand(18, 5.0, 9.0);

    // Blender 生成的植物资产（草丛 / 蕨叶 / 小花，带顶点色）：撒在草地上做层次
    if (plantAsset) {
      const protos = [];
      plantAsset.scene.traverse((o) => {
        if (o.isMesh) protos.push(o);
      });
      if (protos.length) {
        for (let i = 0; i < 90; i++) {
          const wx = 120 + rand() * (W - 240);
          const wz = 120 + rand() * (H - 240);
          const zone = zoneAt(state, wx, wz);
          if (zone !== 'grass') continue;
          if (inPond(wx, wz) || nearRock(state, wx, wz, 1.05)) continue;
          const src = protos[Math.floor(rand() * protos.length)];
          const mesh = src.clone(true);
          mesh.traverse((o) => {
            if (!o.isMesh) return;
            o.material = mat(0xffffff, { vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
            o.castShadow = true;
            o.receiveShadow = true;
          });
          mesh.position.set(toX(wx), groundH(state, wx, wz) / S - 0.02, toZ(wz));
          mesh.rotation.y = rand() * 6.28;
          const sc = 1.3 + rand() * 1.1;
          mesh.scale.setScalar(sc);
          addSway(mesh, 0.03);
          world.add(mesh);
        }
      }
    }

    // 程序化石头的镜头遮挡职责由 build() 里的 occluders 保留，这里只补上装饰物
    world.userData.occluders = [...(world.userData.occluders || []), ...decoOccluders];

    // 可攀爬植物：程序化的藤蔓/花茎，尺寸受控，镜头内能看全
  }

  /* ---------- Quaternius 蜘蛛（CC0，带动画） ---------- */
  const FORCE_PROC = typeof location !== 'undefined' && location.search.includes('procedural');
  // 各形态的体型比例：在同一个模型上做非均匀缩放，让剪影有区别
  const FORM_SPREAD = {
    hatchling: [1, 1, 1],
    orbweaver: [1.1, 1, 1.1],
    wolf: [0.86, 1.06, 1.1],
    jumper: [0.92, 1, 0.94],
    nephila: [1.2, 1.0, 1.22],
    tarantula: [1.26, 0.96, 1.26],
    crab: [1.2, 0.92, 1.18],
    funnel: [1.06, 1, 1.1],
    pisaurid: [0.84, 1.06, 1.12],
    antmimic: [0.86, 1, 0.92]
  };
  let fbxSpider = null;
  let mantisProto = null;
  let mantisLoading = false;

  // 螳螂：vinish.dev 的 praying-mantis（CC BY 4.0，带 Idle/Walk/Fly）
  function loadMantis() {
    if (mantisProto || mantisLoading) return;
    mantisLoading = true;
    new GLTFLoader().load(
      './assets/models/insects2/insects/praying-mantis.glb',
      (gltf) => {
        try {
          const obj = gltf.scene;
          obj.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(obj);
          const size = new THREE.Vector3();
          box.getSize(size);
          const k = 1.3 / Math.max(0.001, Math.max(size.x, size.y, size.z));
          obj.scale.setScalar(k);
          obj.updateMatrixWorld(true);
          const b2 = new THREE.Box3().setFromObject(obj);
          const c = new THREE.Vector3();
          b2.getCenter(c);
          obj.position.x -= c.x;
          obj.position.z -= c.z;
          obj.position.y -= b2.min.y;
          obj.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            if (o.material && o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
          });
          mantisProto = { scene: obj, animations: gltf.animations || [] };
          // 模型晚于第一帧加载：清掉缓存，让天敌下一帧重建
          if (world.userData.pred) for (const g of world.userData.pred) g.userData.type = null;
        } catch (e) {
          window.__mantisErr = String(e && e.message);
        }
      },
      undefined,
      (e) => { window.__mantisErr = 'load:' + (e && e.message ? e.message : String(e)); }
    );
  }
  let baseSpiderScale = 1; 
  const insectModels = {};
  const insectGltf = {};
  // 昆虫模型：vinish.dev 的 12 只包（CC BY 4.0），自带贴图和 Idle/Walk/Fly 动画
  const INSECT_MODEL = { aphid: 'ladybug', fly: 'house-fly', moth: 'cicada', beetle: 'stag-beetle', ant: 'ant' };
  /* 蜘蛛模型没有 UV、没有贴图，是一整块灰模。按静止顶点位置刷顶点色：
     腹部压暗、背脊亮，再按形态叠花纹（狼蛛背中线、跳蛛两点、园蛛腹斑、捕鸟蛛噪点）。 */
  function paintSpiderMesh(mesh, formId) {
    const geo = mesh.geometry;
    if (!geo) return;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const id = formId || 'hatchling';
    const box = new THREE.Box3().setFromBufferAttribute(pos);
    const size = new THREE.Vector3();
    box.getSize(size);
    const alongZ = size.z >= size.x;
    const len = alongZ ? size.z : size.x;
    let attr = geo.getAttribute('color');
    if (!attr || attr.count !== pos.count) {
      attr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      geo.setAttribute('color', attr);
    }
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = alongZ ? (z - box.min.z) / Math.max(1e-5, len) : (x - box.min.x) / Math.max(1e-5, len);
      const cx = (alongZ ? x / Math.max(1e-5, size.x) : z / Math.max(1e-5, size.z)) - 0.5;
      const yn = (y - box.min.y) / Math.max(1e-5, size.y);
      // 后端（腹部）暗、前端亮；背亮腹暗
      let v = (0.5 + 0.5 * t) * (0.72 + 0.28 * yn);
      const top = yn > 0.5;
      if (id === 'wolf' || id === 'pisaurid') {
        // 背中线浅带
        if (top && Math.abs(cx) < 0.1) v *= 1.32;
        else if (!top) v *= 0.92;
      } else if (id === 'jumper' || id === 'antmimic') {
        // 腹部两点
        const spot = Math.exp(-Math.pow((t - 0.3) / 0.055, 2)) * Math.exp(-Math.pow((Math.abs(cx) - 0.18) / 0.09, 2));
        v *= 1 + 0.45 * spot;
      } else if (id === 'orbweaver' || id === 'nephila' || id === 'funnel') {
        // 腹部一大块浅斑
        if (top && t < 0.38) v *= 1.16;
      } else if (id === 'tarantula') {
        // 毛感噪点
        v *= 0.9 + 0.18 * Math.sin(x * 37 + z * 29) * Math.sin(z * 23 + y * 31);
      } else if (id === 'crab') {
        // 两侧压暗
        v *= 1 - 0.28 * Math.min(1, Math.abs(cx) * 2);
      } else {
        // 幼蛛：腹部一条暗带
        v *= 1 - 0.16 * Math.exp(-Math.pow((t - 0.28) / 0.08, 2));
      }
      v = Math.max(0.22, Math.min(1.25, v));
      attr.setXYZ(i, v, v, v);
    }
    attr.needsUpdate = true;
  }

  function loadQuaterniusSpider(state) {
    new FBXLoader().load(
      './assets/models/Spider.fbx',
      (obj) => {
        try {
          if (current !== state) return;
          obj.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(obj);
          const size = new THREE.Vector3();
          box.getSize(size);
          const tierSize = { 1: 1.05, 2: 1.4, 3: 1.85 }[FORMS[state.formId]?.size || 1] || 1.05;
          const s = Math.min(5, Math.max(0.0005, tierSize / Math.max(size.x, size.z, 0.001)));
          obj.scale.setScalar(s);
          baseSpiderScale = s;
          obj.updateMatrixWorld(true);
          const box2 = new THREE.Box3().setFromObject(obj);
          const c = new THREE.Vector3();
          box2.getCenter(c);
          obj.position.x -= c.x;
          obj.position.z -= c.z;
          obj.position.y -= box2.min.y;
          obj.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              o.frustumCulled = false;
              if (o.material && o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
              paintSpiderMesh(o, state.formId);
            }
          });
          const holder = new THREE.Group();
          holder.add(obj);
          // 接触阴影：让角色贴在地上，而不是浮着
          const contact = new THREE.Mesh(
            new THREE.PlaneGeometry(1.5, 1.5),
            new THREE.MeshBasicMaterial({ map: softDiscTex, color: 0x101a10, transparent: true, opacity: 0.4, depthWrite: false })
          );
          contact.rotation.x = -Math.PI / 2;
          contact.position.y = 0.03;
          contact.renderOrder = 2;
          holder.add(contact);
          world.add(holder);
          const mixer = new THREE.AnimationMixer(obj);
          const actions = {};
          for (const clip of obj.animations) actions[clip.name] = mixer.clipAction(clip);
          fbxSpider = { holder, mixer, actions, current: null, obj };
          window.__fbxRef = fbxSpider;
          if (world.userData.spider && !FORCE_PROC) world.userData.spider.visible = false;
          window.__fbxState = 'ok:' + obj.animations.map((a) => a.name).join(',');
        } catch (e) {
          window.__fbxState = 'throw:' + e.message;
        }
      },
      undefined,
      (e) => {
        window.__fbxState = 'err:' + (e && e.message ? e.message : String(e));
      }
    );
  }

  function driveSpider(state, dt) {
    if (!fbxSpider || FORCE_PROC) return;
    const sp = state.spider;
    const sx = toX(sp.x);
    const sz = toZ(sp.z);
    const sy = toY(sp.h);
    fbxSpider.holder.position.set(sx, sy + 0.02, sz);
    // 朝向单独维护一个 yaw（不从四元数反读，避免倾斜污染偏航）
    {
      const targetY = -sp.angle + Math.PI / 2;
      if (fbxSpider.yaw == null) fbxSpider.yaw = targetY;
      let dA = targetY - fbxSpider.yaw;
      dA = Math.atan2(Math.sin(dA), Math.cos(dA));
      fbxSpider.yaw += dA * Math.min(1, dt * 12);
    }
    // 贴地：按坡面法线轻倾（限 14°，且 yaw 独立所以不会歪成横着走）
    {
      const nrm = sp.surf ? { x: 0, y: 1, z: 0 } : groundNormal(state, sp.x, sp.z);
      const upV = new THREE.Vector3(0, 1, 0);
      const nv = new THREE.Vector3(nrm.x, nrm.y, nrm.z).normalize();
      const angN = Math.acos(Math.max(-1, Math.min(1, nv.dot(upV))));
      const maxAng = 0.24;
      const tgtN = angN > maxAng ? upV.clone().lerp(nv, maxAng / angN).normalize() : nv;
      const qTilt = new THREE.Quaternion().setFromUnitVectors(upV, tgtN);
      const qYaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, fbxSpider.yaw || 0, 0));
      fbxSpider.holder.quaternion.copy(qTilt).multiply(qYaw);
      // 坡上再压低一点，腿更贴近地面
      fbxSpider.holder.position.y = sy + 0.02 - Math.min(0.35, angN * 0.35);
    }
    fbxSpider.mixer.update(dt);
    // 蚁蛛：静止时缩成蚂蚁大小，装成一只蚁
    if (state.stats && state.stats.passive === 'mimic' && fbxSpider.obj && baseSpiderScale > 0) {
      const spd = Math.hypot(sp.vx || 0, sp.vz || 0);
      const want = spd < 24 ? 0.62 : 1;
      fbxSpider.mimicK = (fbxSpider.mimicK == null ? 1 : fbxSpider.mimicK) + (want - (fbxSpider.mimicK == null ? 1 : fbxSpider.mimicK)) * Math.min(1, dt * 6);
      fbxSpider.obj.scale.setScalar(baseSpiderScale * fbxSpider.mimicK);
    } else if (fbxSpider.obj && fbxSpider.mimicK != null && fbxSpider.mimicK < 0.999) {
      fbxSpider.mimicK += (1 - fbxSpider.mimicK) * Math.min(1, dt * 6);
      fbxSpider.obj.scale.setScalar(baseSpiderScale * fbxSpider.mimicK);
    }


    // 体色：把模型材质朝该形态的颜色偏一点，保留贴图；体型也按形态收放
    if (fbxSpider.formId !== state.formId) {
      fbxSpider.formId = state.formId;
      const spread = FORM_SPREAD[state.formId] || [1, 1, 1];
      fbxSpider.holder.scale.set(spread[0], spread[1], spread[2]);
      const formCol = new THREE.Color(FORMS[state.formId].look.color);
      fbxSpider.obj.traverse((o) => {
        if (!o.isMesh || !o.material || o.userData.isOutline) return;
        paintSpiderMesh(o, state.formId);
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        const next = arr.map((src) => {
          const col = formCol.clone();
          const hasVC = !!o.geometry.getAttribute('color');
          return new THREE.MeshToonMaterial({
            color: col,
            vertexColors: hasVC,
            gradientMap,
            side: src ? src.side : undefined
          });
        });
        o.material = next.length === 1 ? next[0] : next;
        o.material.needsUpdate = true;
      });
    }

    // 咬：state 里 attackT 从 0 变成 >0 的那一帧开播
    const at = sp.attackT || 0;
    if (at > 0 && !fbxSpider.wasAttacking) fbxSpider.attackUntil = performance.now() + 380;
    fbxSpider.wasAttacking = at > 0;

    const attacking = fbxSpider.attackUntil && performance.now() < fbxSpider.attackUntil;
    const moving = Math.hypot(sp.vx, sp.vz) > 30 || !!sp.surf;
    const want = attacking ? 'Spider_Attack' : moving ? 'Spider_Walk' : 'Spider_Idle';
    if (!fbxSpider.current || fbxSpider.current.name !== want) {
      const find = (key) => {
        const k = Object.keys(fbxSpider.actions).find((n) => n === key || n.endsWith('|' + key) || n.includes(key));
        return k ? fbxSpider.actions[k] : null;
      };
      const next = find(want) || find('Spider_Idle');
      if (next) {
        if (fbxSpider.current) fbxSpider.current.action.fadeOut(0.14);
        next.reset();
        next.setLoop(want === 'Spider_Attack' ? THREE.LoopOnce : THREE.LoopRepeat, want === 'Spider_Attack' ? 1 : Infinity);
        next.clampWhenFinished = want === 'Spider_Attack';
        next.fadeIn(0.14).play();
        fbxSpider.current = { name: want, action: next };
      }
    }
  }

  /* ---------- 联机：其他玩家的幽灵蜘蛛 ---------- */
  const ghosts = new Map();
  function ghostMesh(name) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshToonMaterial({ color: 0x8fd0ff, gradientMap }));
    body.position.z = -0.15;
    body.scale.set(1, 0.85, 1.2);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshToonMaterial({ color: 0xa8dcff, gradientMap }));
    head.position.z = 0.16;
    g.add(head);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 0.5, 4), new THREE.MeshBasicMaterial({ color: 0x6fa8c8 }));
        leg.rotation.z = side * 1.1;
        leg.rotation.y = side * (-0.5 + i * 0.35);
        leg.position.set(side * 0.12, -0.08, 0.06 - i * 0.08);
        g.add(leg);
      }
    }
    g.userData.name = name;
    g.userData.isGhost = true;
    return g;
  }

  function syncGhosts(list, myId) {
    const seen = new Set();
    for (const p of list) {
      if (!p || p.id === myId) continue;
      seen.add(p.id);
      let g = ghosts.get(p.id);
      if (!g) {
        g = ghostMesh(p.name);
        world.add(g);
        ghosts.set(p.id, g);
      }
      g.position.set(toX(p.x), toY(p.h) + 0.15, toZ(p.z));
    }
    for (const [id, g] of ghosts) {
      if (!seen.has(id)) {
        world.remove(g);
        ghosts.delete(id);
      }
    }
  }
  /* 地形细节：山头裸岩露头 + 坡脚碎石带 */
  function buildTerrainDetail(state) {
    const grp = new THREE.Group();
    state.solids = [];
    // 粗网格找山头
    const cols = 40;
    const rows = 26;
    const samples = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const wx = ((i + 0.5) / cols) * W;
        const wz = ((j + 0.5) / rows) * H;
        samples.push({ x: wx, z: wz, h: groundH(state, wx, wz) });
      }
    }
    samples.sort((a, b) => b.h - a.h);
    const peaks = [];
    for (const s of samples) {
      if (s.h < 100) break;
      if (peaks.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 420)) continue;
      peaks.push(s);
      if (peaks.length >= 7) break;
    }
    const TONES = [0x6b6559, 0x756e5f, 0x605a4f, 0x6f6656];
    for (const p of peaks) {
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28;
        const rr = Math.random() * 80;
        const wx = p.x + Math.cos(a) * rr;
        const wz = p.z + Math.sin(a) * rr;
        const gy = groundH(state, wx, wz) / S;
        const rad = 0.5 + Math.random() * 0.75;
        const geo = new THREE.IcosahedronGeometry(rad, 1);
        const pp = geo.attributes.position;
        const ph = Math.random() * 10;
        for (let v = 0; v < pp.count; v++) {
          const k = 0.82 + 0.3 * Math.sin(pp.getX(v) * 5 + pp.getZ(v) * 4 + ph);
          pp.setXYZ(v, pp.getX(v) * k * 1.35, pp.getY(v) * k * 0.45, pp.getZ(v) * k);
        }
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat(TONES[Math.floor(Math.random() * TONES.length)], { roughness: 0.98, flatShading: true }));
        m.position.set(toX(wx), gy + rad * 0.08, toZ(wz));
        m.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * 6.28, (Math.random() - 0.5) * 0.35);
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData.occlude = true;
        grp.add(m);
        // 山头裸岩：不挡路，登记为地形抬升（和石头同一套），半径和顶高都按包围盒量
        const ob = new THREE.Box3().setFromObject(m);
        state.solids.push({
          x: wx,
          z: wz,
          r: Math.max(18, Math.max(ob.max.x - ob.min.x, ob.max.z - ob.min.z) * 0.5 * S),
          topPx: ob.max.y * S
        });
      }
    }
    return grp;
  }

  function build(state) {
    current = state;
    world.clear();
    swayers = [];
    loadMantis();
    scene.fog = new THREE.FogExp2(state.scene.fog, state.scene.fogDensity);
    scene.background = new THREE.Color(state.scene.fog);
    hemi.intensity = state.scene.ambient;
    sun.color.set(state.scene.sun);

    world.add(buildGround(state));
    // 地面本身铺得比战斗区大一圈，边缘不再另接一块颜色不同的平面
    // （天空由场景级的 sky 穹顶负责，这里不再重复）
    // 水潭
    if (state.scene.pond) {
      const p = state.scene.pond;
      const waterGeo = new THREE.CircleGeometry(p.r / S, 48, 0, Math.PI * 2);
      // 水面跟随水潭的不规则边界，不再是正圆
      {
        const wp = waterGeo.attributes.position;
        for (let i = 0; i < wp.count; i++) {
          const x0 = wp.getX(i);
          const y0 = wp.getY(i);
          const th = Math.atan2(y0, x0);
          const w = 1 + (p.wave || 0) * (Math.sin(th * 3 + 0.6) * 0.6 + Math.sin(th * 5 + 2.1) * 0.4);
          wp.setX(i, x0 * w);
          wp.setY(i, y0 * w);
        }
        wp.needsUpdate = true;
      }
      const water = new THREE.Mesh(
        waterGeo,
        new THREE.MeshBasicMaterial({ map: waterEdgeTex, vertexColors: true, color: 0x3f8296, transparent: true, opacity: 0.72, depthWrite: false })
      );
      // 中间深、岸边浅，水面才不是一块平色
      {
        const wp = waterGeo.attributes.position;
        const cols = [];
        const rr0 = p.r / S;
        for (let i = 0; i < wp.count; i++) {
          const d = Math.min(1, Math.hypot(wp.getX(i), wp.getY(i)) / Math.max(0.001, rr0));
          const v = 0.72 + 0.28 * d;
          cols.push(v * 0.94, v, v);
        }
        waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      }
      water.rotation.x = -Math.PI / 2;
      water.position.set(toX(p.x * W), 0.03, toZ(p.z * H));
      water.renderOrder = 1;
      // 湿泥岸：水面和草地之间垫一圈带渐变的湿土，别让水边是一刀切的硬线
      const shore = new THREE.Mesh(
        waterGeo.clone(),
        new THREE.MeshBasicMaterial({ map: shoreBandTex, color: 0x5a4a33, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide })
      );
      shore.rotation.x = -Math.PI / 2;
      shore.scale.set(1.16, 1.16, 1);
      shore.position.set(toX(p.x * W), 0.008, toZ(p.z * H));
      shore.renderOrder = 0;
      world.add(shore);
      world.add(water);
      // 水面高光带：两条加色亮带，缓慢漂移、呼吸
      const glints = [];
      const rr = p.r / S;
      for (let i = 0; i < 2; i++) {
        const gm = new THREE.Mesh(
          new THREE.PlaneGeometry(rr * 1.3, 0.42 + i * 0.22),
          new THREE.MeshBasicMaterial({
            map: glintTex,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            color: 0xd7f6ff
          })
        );
        gm.rotation.x = -Math.PI / 2;
        gm.rotation.z = -0.35 + i * 0.16;
        gm.position.set(toX(p.x * W) + (i ? 0.8 : -0.9), 0.062, toZ(p.z * H) + (i ? 0.5 : -0.4));
        gm.renderOrder = 2;
        world.add(gm);
        glints.push({ mesh: gm, baseX: gm.position.x, baseZ: gm.position.z, phase: i * 2.1 });
      }
      world.userData.glints = glints;
      world.userData.ripples = { list: [], timer: 0.6, cx: toX(p.x * W), cz: toZ(p.z * H), r: rr };
      // 睡莲叶：贴水面的一圈圆叶，水面不再空
      {
        const padGeo = new THREE.CircleGeometry(1, 16, 0.35, Math.PI * 2 - 0.7);
        const padMat = mat(0x5f8f48, { roughness: 0.9, side: THREE.DoubleSide });
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * 6.28;
          const rr = p.r * (0.5 + Math.random() * 0.42);
          const px = p.x * W + Math.cos(a) * rr;
          const pz = p.z * H + Math.sin(a) * rr;
          const pad = new THREE.Mesh(padGeo, padMat);
          pad.rotation.x = -Math.PI / 2;
          pad.rotation.z = Math.random() * 6.28;
          pad.scale.setScalar(0.22 + Math.random() * 0.3);
          pad.position.set(toX(px), 0.045, toZ(pz));
          pad.receiveShadow = true;
          world.add(pad);
        }
      }
      world.userData.water = { mesh: water, base: waterGeo.attributes.position.array.slice(), r: p.r / S };
      // （岸边白色泡沫圈已去掉）
    }
    const flora = location.search.includes('noflora') ? new THREE.Group() : buildFlora(state);
    world.add(flora);
    // 地面光点：一个 Points 云，140 颗细颗粒；颜色/大小按层级走，单次绘制
    {
      const n = Math.max(1, (state.orbs || []).length);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: softDiscTex } },
        vertexShader:
          'attribute float aSize; attribute vec3 aColor; varying vec3 vColor;' +
          'void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);' +
          'gl_PointSize = aSize * (220.0 / max(1.0, -mv.z)); gl_Position = projectionMatrix * mv; }',
        fragmentShader:
          'uniform sampler2D uMap; varying vec3 vColor;' +
          'void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vColor, t.a * 0.95); }',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      world.add(points);
      world.userData.orbPoints = points;
    }
    // 地形细节：山头裸岩 + 坡脚碎石
    const detail = location.search.includes('noflora') ? null : buildTerrainDetail(state);
    if (detail) world.add(detail);
    // 巢穴：一个浅坑，坑底铺丝网，四周用土埂和小石子围一圈——读作「窝」，不是一坨土
    if (state.nest) {
      const nestGrp = new THREE.Group();
      // 坑底的阴影：让中间看起来是凹下去的
      const hollow = new THREE.Mesh(
        new THREE.CircleGeometry(1.28, 36),
        new THREE.MeshBasicMaterial({ map: softDiscTex, color: 0x1b140e, transparent: true, opacity: 0.62, depthWrite: false })
      );
      hollow.rotation.x = -Math.PI / 2;
      hollow.position.y = 0.006;
      hollow.renderOrder = 0;
      nestGrp.add(hollow);
      const silk = new THREE.Mesh(
        new THREE.PlaneGeometry(2.35, 2.35),
        new THREE.MeshBasicMaterial({ map: nestSilkTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })
      );
      silk.rotation.x = -Math.PI / 2;
      silk.position.y = 0.03;
      silk.renderOrder = 1;
      nestGrp.add(silk);
      // 土埂：一圈压扁的土块，大小/半径都错开，外高内低，围出坑口
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + 0.05 + (i % 2) * 0.04;
        const rr = 1.24 + Math.random() * 0.18;
        const rad = 0.12 + Math.random() * 0.12;
        const c = 0.55 + Math.random() * 0.18;
        const clod = new THREE.Mesh(new THREE.SphereGeometry(rad, 7, 5), mat(new THREE.Color(0x6b5540).multiplyScalar(c).getHex(), { roughness: 1 }));
        clod.scale.set(1.15 + Math.random() * 0.7, 0.45 + Math.random() * 0.3, 0.85 + Math.random() * 0.5);
        clod.position.set(Math.cos(a) * rr, 0.05 + Math.random() * 0.04, Math.sin(a) * rr);
        clod.rotation.set((Math.random() - 0.5) * 0.25, a, (Math.random() - 0.5) * 0.25);
        clod.castShadow = true;
        clod.receiveShadow = true;
        nestGrp.add(clod);
      }
      // 混几颗石子压边
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.7;
        const peb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + (i % 3) * 0.014, 0), mat(0x8a8272, { roughness: 1 }));
        peb.position.set(Math.cos(a) * 1.42, 0.05, Math.sin(a) * 1.42);
        peb.rotation.set(i, i * 2, i * 3);
        nestGrp.add(peb);
      }
      nestGrp.position.set(toX(state.nest.x), toY(groundH(state, state.nest.x, state.nest.z)) + 0.02, toZ(state.nest.z));
      nestGrp.quaternion.copy(slopeQuat(state, state.nest.x, state.nest.z, 0.3));
      world.add(nestGrp);
    }
    world.userData.grass = flora.userData.grass;
    world.userData.motes = flora.userData.motes;
    const occluders = [];
    if (detail) {
      detail.traverse((o) => {
        if (o.userData && o.userData.occlude) occluders.push(o);
      });
    }
    const procRocks = [];
    for (const r of state.rocks) {
      const m = buildRock(r, state);
      occluders.push(m);
      procRocks.push(m);
      world.add(m);
    }
    // 边界墙已移除：地图边缘用雾自然收边，不再立一堵墙
    // 岩区立石也参与镜头遮挡，避免相机穿进去
    flora.traverse((o) => {
      if (o.userData && o.userData.occlude) occluders.push(o);
    });
    world.userData.occluders = occluders;
    world.userData.procRocks = procRocks;
    const plantGroups = [];
    const caveDef = state.scene.cave;
    for (const p of state.plants) {
      // 洞穴范围内不长植物
      if (caveDef) {
        const cdx = (p.x - caveDef.x * W) / 400;
        const cdz = (p.z - caveDef.z * H) / 325;
        if (cdx * cdx + cdz * cdz < 1) continue;
      }
      const g = buildPlant(p);
      // 顺着坡面歪一点，别像插在蛋糕上的蜡烛
      const q = slopeQuat(state, p.x, p.z, 0.3).multiply(new THREE.Quaternion().setFromAxisAngle(UP, p.seed * 0.7));
      g.quaternion.premultiply(q);
      addSway(g, 0.045);
      plantGroups.push(g);
      world.add(g);
    }
    world.userData.plantGroups = plantGroups;
    decorate(state);

    const spider = buildSpider();
    // 接触阴影：没有这层，角色像贴纸浮在地面上
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.05),
      new THREE.MeshBasicMaterial({ map: softDiscTex, color: 0x0a1208, transparent: true, opacity: 0.2, depthWrite: false })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(0, -0.28, -0.1);
    contact.renderOrder = 2;
    spider.add(contact);
    paintSpider(spider, FORMS[state.formId]);
      applyEyes(spider, FORMS[state.formId]);
    world.add(spider);
    world.userData.spider = spider;
    if (fbxSpider) spider.visible = false;
    world.userData.prey = [];
    world.userData.pred = [];
    world.userData.webs = [];
    // 生物血条：两段式贴片，始终朝向相机；只有受伤才显示
    {
      const BAR_CAP = 160;
      const bgGeo = new THREE.PlaneGeometry(1, 0.12);
      const fillGeo = new THREE.PlaneGeometry(1, 0.07);
      fillGeo.translate(0.5, 0, 0);
      const bg = new THREE.InstancedMesh(
        bgGeo,
        new THREE.MeshBasicMaterial({ color: 0x0a0c0a, transparent: true, opacity: 0.5, depthWrite: false, depthTest: false, side: THREE.DoubleSide }),
        BAR_CAP
      );
      const fill = new THREE.InstancedMesh(
        fillGeo,
        new THREE.MeshBasicMaterial({ color: 0x8cf0a4, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, side: THREE.DoubleSide }),
        BAR_CAP
      );
      bg.frustumCulled = fill.frustumCulled = false;
      bg.renderOrder = 996;
      fill.renderOrder = 997;
      bg.count = 0;
      fill.count = 0;
      world.add(bg);
      world.add(fill);
      world.userData.hpBars = { bg, fill, cap: BAR_CAP };
    }
  }

  let camZoom = 1;
  // 视角：右键拖拽绕蜘蛛旋转
  let camYaw = 0;
  let camPitch = 0.65;
  let followForward = false;
  let dragging = false;
  let lastMX = 0;
  let lastMY = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 2) return;
    dragging = true;
    lastMX = e.clientX;
    lastMY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastMX;
    const dy = e.clientY - lastMY;
    lastMX = e.clientX;
    lastMY = e.clientY;
    camYaw -= dx * 0.006;
    camPitch = Math.min(1.15, Math.max(0.18, camPitch + dy * 0.004));
  });
  let recenter = false;
  const endDrag = () => {
    if (dragging) recenter = true;
    dragging = false;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camZoom = Math.min(2.2, Math.max(0.55, camZoom + Math.sign(e.deltaY) * 0.12));
    },
    { passive: false }
  );
  const camPos = new THREE.Vector3(0, 9, 14);
  const cameraRc = new THREE.Raycaster();
  const camLook = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const fwdV = new THREE.Vector3();

  function sync(state, dt, t) {
    const sp = state.spider;
    const spider = world.userData.spider;
    if (!spider) return;

    if (spider.userData.formId !== state.formId) {
      spider.userData.formId = state.formId;
      paintSpider(spider, FORMS[state.formId]);
      applyEyes(spider, FORMS[state.formId]);
    }

    const sx = toX(sp.x);
    const sz = toZ(sp.z);
    const sy = toY(sp.h);
    spider.position.set(sx, sy + 0.3, sz);

    const n = sp.normal || { x: 0, y: 1, z: 0 };
    const nv = new THREE.Vector3(n.x, n.y, n.z).normalize();
    fwdV.set(Math.cos(sp.angle), 0, Math.sin(sp.angle)).projectOnPlane(nv);
    if (fwdV.lengthSq() < 0.01) fwdV.set(0, 0, 1).projectOnPlane(nv);
    fwdV.normalize();
    const right = new THREE.Vector3().crossVectors(nv, fwdV).normalize();
    tmpQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, nv, fwdV));
    spider.quaternion.slerp(tmpQ, Math.min(1, dt * 14));

    // 咬一口的前冲动作
    const bt = spider.userData.biteT || 0;
    if (bt > 0) {
      spider.userData.biteT = Math.max(0, bt - dt);
      const k = 1 - spider.userData.biteT / 0.24;
      spider.userData.body.position.z = Math.sin(k * Math.PI) * 0.18;
    } else {
      spider.userData.body.position.z = 0;
    }

    const moving = Math.hypot(sp.vx, sp.vz) > 25 || !!sp.surf || sp.h > 20;

    // 草：蜘蛛压过去会被压弯
    const gm = world.userData.grass;
    if (gm) {
      const m4 = new THREE.Matrix4();
      const P = new THREE.Vector3();
      const Q = new THREE.Quaternion();
      const QT = new THREE.Quaternion();
      const SC = new THREE.Vector3();
      const axis = new THREE.Vector3();
      const eu = new THREE.Euler(0, 0, 0, 'YXZ');
      const RAD = 1.7;
      const spx = toX(sp.x);
      const spz = toZ(sp.z);
      const lastBent = gm.userData.lastBent || (gm.userData.lastBent = new Set());
      // 上一帧被压弯的草先复位，蜘蛛走开后草会自己立起来
      for (const b of lastBent) {
        eu.set(b.tx, b.rotY, b.tz);
        Q.setFromEuler(eu);
        P.set(b.x, b.y, b.z);
        SC.set(b.s, b.sy, b.s);
        m4.compose(P, Q, SC);
        gm.setMatrixAt(b.i, m4);
      }
      const nowBent = new Set();
      for (const b of gm.userData.blades) {
        const dx = b.x - spx;
        const dz = b.z - spz;
        if (Math.abs(dx) > RAD || Math.abs(dz) > RAD) continue;
        const d = Math.hypot(dx, dz);
        if (d < 0.02) continue;
        axis.set(-dz / d, 0, dx / d);
        eu.set(b.tx, b.rotY, b.tz);
        Q.setFromEuler(eu);
        QT.setFromAxisAngle(axis, (1 - d / RAD) * 1.15);
        Q.premultiply(QT); // 先按自身姿态摆好，再整体压弯
        P.set(b.x, b.y, b.z);
        SC.set(b.s, b.sy, b.s);
        m4.compose(P, Q, SC);
        gm.setMatrixAt(b.i, m4);
        nowBent.add(b);
      }
      gm.userData.lastBent = nowBent;
      gm.instanceMatrix.needsUpdate = true;
    }


    // 拟态：半透明 + 变暗
    const stealthOn = !!sp.stealth;
    if (spider.userData.stealth !== stealthOn) {
      spider.userData.stealth = stealthOn;
      spider.traverse((o) => {
        if (!o.isMesh) return;
        o.material.transparent = true;
        o.material.opacity = stealthOn ? 0.45 : 1;
        o.material.depthWrite = !stealthOn;
        o.material.needsUpdate = true;
      });
    }

    // 特效：吃掉/被咬/突袭的环
    if (!spider.userData.seenFx) spider.userData.seenFx = new WeakSet();
    const seen = spider.userData.seenFx;
    for (const f of state.fx) {
      if (seen.has(f)) continue;
      seen.add(f);
      // 吃掉 / 受击不再画地面光圈：只保留“咬合”的动作反馈
      if (f.type === 'burst') {
        spider.userData.biteT = 0.24;
        continue;
      }
      if (f.type !== 'slash') continue;
      const color = 0xdffff0;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.12, 0.2, 18),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(toX(f.x), toY(f.h || 0) + 0.1, toZ(f.z));
      ring.userData.life = 0;
      world.add(ring);
      (world.userData.fxRings || (world.userData.fxRings = [])).push(ring);
    }
    const rings = world.userData.fxRings || [];
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.userData.life += dt;
      const k = r.userData.life / 0.45;
      r.scale.setScalar(1 + k * 3.2);
      r.material.opacity = Math.max(0, 0.9 * (1 - k));
      if (k >= 1) {
        world.remove(r);
        r.geometry.dispose();
        r.material.dispose();
        rings.splice(i, 1);
      }
    }

    const UP_LOCAL = new THREE.Vector3(0, 1, 0);
    const gait = t * 9;
    for (const leg of spider.userData.legs) {
      const ph = gait + leg.i * 1.6 + (leg.side > 0 ? 0 : Math.PI);
      const lift = moving ? Math.max(0, Math.sin(ph)) * 0.1 : 0;
      const foot = leg.hip.clone().addScaledVector(leg.dir, leg.reach).add(new THREE.Vector3(0, -0.3 + lift, 0));
      const knee = solveKnee(leg.hip, foot, leg.L1, leg.L2, UP_LOCAL);
      placeLimb(leg.upper, leg.hip, knee);
      placeLimb(leg.lower, knee, foot);
      leg.kneeBall.position.copy(knee);
      leg.footBall.position.copy(foot);
    }

    // 光点：Points 云，逐颗更新位置/颜色/大小；被吸收的移到画面外
    {
      const pts = world.userData.orbPoints;
      if (pts && state.orbs) {
        const pos = pts.geometry.getAttribute('position');
        const col = pts.geometry.getAttribute('aColor');
        const sz = pts.geometry.getAttribute('aSize');
        for (let i = 0; i < state.orbs.length && i < pos.count; i++) {
          const o = state.orbs[i];
          if (o.dead) {
            pos.setXYZ(i, 0, -9999, 0);
            sz.setX(i, 0);
            continue;
          }
          pos.setXYZ(i, toX(o.x), toY(o.h) + 0.32 + Math.sin(t * 2.2 + o.bob) * 0.07, toZ(o.z));
          const c = orbTmpColor.setHex(o.color ?? 0xbfefff);
          col.setXYZ(i, c.r, c.g, c.b);
          sz.setX(i, 0.5 * (o.size ?? 0.7));
        }
        pos.needsUpdate = true;
        col.needsUpdate = true;
        sz.needsUpdate = true;
      }
    }

    const pm = world.userData.prey;
    while (pm.length < state.prey.length) {
      const g = new THREE.Group();
      world.add(g);
      pm.push(g);
    }
    while (pm.length > state.prey.length) world.remove(pm.pop());
    for (let i = 0; i < state.prey.length; i++) {
      const p = state.prey[i];
      const g = pm[i];
      // 模型晚于猎物到达时，重建一次，避免残留程序化形态
      if (!g.userData.mixer && insectGltf[INSECT_MODEL[p.type]]) g.userData.type = null;
      shapePrey(g, p);
      g.position.set(toX(p.x), toY(p.h) + 0.08, toZ(p.z));
      g.rotation.y = Math.atan2(p.vz || 0, p.vx || 0) + Math.PI / 2;
      // 只有镜头附近的猎物才更新骨骼动画，远处的看不到也不该吃 CPU
      const near = Math.hypot(p.x - state.spider.x, p.z - state.spider.z) < 900;
      if (g.userData.mixer && near) g.userData.mixer.update(dt);
      if (g.userData.wings) for (const w of g.userData.wings) w.mesh.rotation.z = Math.sin(t * 19 + w.side) * 0.6;
      if (g.userData.ring) g.userData.ring.material.color.set(p.edible ? 0x9df7c0 : 0xff6b6b);
    }

    // 血条：面向相机，受伤才显示，1200px 外不画
    {
      const hb = world.userData.hpBars;
      if (hb) {
        const q = camera.quaternion;
        const right = barRight.set(1, 0, 0).applyQuaternion(q);
        let n = 0;
        for (const p of state.prey) {
          if (p.dead || n >= hb.cap) continue;
          const max = p.def.hp || 1;
          const ratio = Math.max(0, Math.min(1, p.hp / max));
          if (ratio >= 0.999) continue;
          if (Math.hypot(p.x - state.spider.x, p.z - state.spider.z) > 1200) continue;
          const y = toY(p.h) + 0.62;
          barPos.set(toX(p.x), y, toZ(p.z));
          barScl.set(0.8, 0.8, 1);
          barMtx.compose(barPos, q, barScl);
          hb.bg.setMatrixAt(n, barMtx);
          const off = 0.37 * (1 - ratio);
          barPos.set(toX(p.x) - right.x * off, y - right.y * off, toZ(p.z) - right.z * off);
          barScl.set(0.74 * ratio, 0.8, 1);
          barMtx.compose(barPos, q, barScl);
          hb.fill.setMatrixAt(n, barMtx);
          n++;
        }
        hb.bg.count = n;
        hb.fill.count = n;
        hb.bg.instanceMatrix.needsUpdate = true;
        hb.fill.instanceMatrix.needsUpdate = true;
      }
    }

    const dm = world.userData.pred;
    while (dm.length < state.predators.length) {
      const g = new THREE.Group();
      world.add(g);
      dm.push(g);
    }
    while (dm.length > state.predators.length) world.remove(dm.pop());
    for (let i = 0; i < state.predators.length; i++) {
      const d = state.predators[i];
      const g = dm[i];
      shapePredator(g, d.type);
      g.position.set(toX(d.x), toY(d.h) + 0.14, toZ(d.z));
      g.rotation.y = -Math.atan2(d.vz || 0, d.vx || 0) + Math.PI / 2;
      if (g.userData.mixer) g.userData.mixer.update(dt);
      if (g.userData.wings) for (const w of g.userData.wings) w.mesh.rotation.z = Math.sin(t * 14 + w.side) * 0.7;
    }

    const wm = world.userData.webs;
    while (wm.length < state.webs.length) {
      const g = new THREE.Group();
      world.add(g);
      wm.push(g);
    }
    while (wm.length > state.webs.length) world.remove(wm.pop());
    for (let i = 0; i < state.webs.length; i++) {
      const w = state.webs[i];
      fillWeb(wm[i], w);
      wm[i].position.set(toX(w.x), toY(w.h) + 0.05, toZ(w.z));
      wm[i].rotation.y = w.rot;
      // 网越弱越淡、越紧
      const k = Math.max(0.08, Math.min(1, (w.strength || 0) / 1.2));
      wm[i].traverse((o) => {
        if (o.material && o.material.transparent) o.material.opacity = 0.15 + 0.5 * k;
      });
      wm[i].scale.setScalar(0.9 + 0.1 * k);
    }

    // 不拖右键、且在向前走时，镜头回正到蜘蛛头后方（W 即屏幕上方）
    if (!dragging && followForward) {
      const fa = sp.angle || 0;
      const targetYaw = Math.atan2(-Math.cos(fa), -Math.sin(fa));
      let dY = targetYaw - camYaw;
      dY = Math.atan2(Math.sin(dY), Math.cos(dY));
      camYaw += dY * Math.min(1, dt * 6);
      camPitch += (0.65 - camPitch) * Math.min(1, dt * 3);
    }

    const camDist = 8.0 * camZoom;
    const anchor = new THREE.Vector3(sx, sy + 0.6, sz);
    const wanted = new THREE.Vector3(
      sx + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
      sy + 0.6 + Math.sin(camPitch) * camDist,
      sz + Math.cos(camYaw) * Math.cos(camPitch) * camDist
    );

    // 镜头被石头/墙挡住时把目标点拉近（在期望位置上算，避免抖动）
    if (world.userData.occluders) {
      const dir = wanted.clone().sub(anchor);
      const dist = dir.length();
      dir.normalize();
      cameraRc.set(anchor, dir);
      cameraRc.far = dist;
      const hits = cameraRc.intersectObjects(world.userData.occluders, true);
      if (hits.length && hits[0].distance < dist - 0.3) {
        wanted.copy(hits[0].point).addScaledVector(dir, -0.4);
      }
    }

    // 兜底：再近也不要贴到蜘蛛脸上，否则模型细节撑不住特写
    const _off = wanted.clone().sub(anchor);
    const _len = _off.length();
    if (_len < 4.2) wanted.copy(anchor).addScaledVector(_off.normalize(), 4.2);
    camPos.lerp(wanted, Math.min(1, dt * 4));
    // 镜头别钻到地面以下：坡地/传送时背面地形更高，会把视角顶到土里翻出天空
    {
      const gh = groundH(state, camPos.x * S + W / 2, camPos.z * S + H / 2) / S;
      if (camPos.y < gh + 1.1) camPos.y = gh + 1.1;
    }
    camera.position.copy(camPos);
    if (state.shake > 0.1) {
      camera.position.x += (Math.random() - 0.5) * state.shake * 0.02;
      camera.position.y += (Math.random() - 0.5) * state.shake * 0.02;
    }
    camLook.lerp(new THREE.Vector3(sx, sy + 0.45, sz), Math.min(1, dt * 9));
    camera.lookAt(camLook);

    // 近处遮挡物淡出：石头/石板贴脸时变半透明，避免整屏被一块石头糊住
    if (world.userData.occluders) {
      for (const o of world.userData.occluders) {
        const wp = new THREE.Vector3();
        o.getWorldPosition(wp);
        const d = camera.position.distanceTo(wp);
        const target = d < 3.4 ? 0.18 + (d / 3.4) * 0.82 : 1;
        o.traverse((m) => {
          if (!m.isMesh || !m.material || Array.isArray(m.material)) return;
          m.material.transparent = target < 0.995;
          m.material.opacity = target;
          m.material.depthWrite = target > 0.995;
        });
      }
    }
    // 植物随风轻摆：整株绕根部晃，幅度很小，远看是「活的」而不是一排模型
    if (swayers.length) {
      for (const s of swayers) {
        SWAY_E.set(
          Math.sin(t * 0.8 + s.phase) * s.amp * 0.5,
          0,
          Math.sin(t * 1.05 + s.phase) * s.amp
        );
        SWAY_Q.setFromEuler(SWAY_E);
        s.obj.quaternion.copy(s.base).multiply(SWAY_Q);
      }
    }

    // 主光跟着蜘蛛平移，但角度固定；偏移量与天空里那颗太阳同方向
    sun.position.set(sx + 13, sy + 7.5, sz + 9);
    sunTarget.position.set(sx, sy, sz);
    sunTarget.updateMatrixWorld();
    // 补光从镜头方向来，跟着镜头走
    fill.position.copy(camera.position);
    fillTarget.position.set(sx, sy + 0.4, sz);
    fillTarget.updateMatrixWorld();

    // 浮尘：跟着相机在一个盒子里漂，永远不会离开视野
    const motes = world.userData.motes;
    if (motes) {
      const arr = motes.geometry.attributes.position.array;
      const data = motes.userData.data;
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        arr[i * 3] = camera.position.x + d.x + Math.sin(t * 0.26 + d.ph) * 1.1;
        arr[i * 3 + 1] = camera.position.y + d.y + Math.sin(t * 0.4 * d.sp + d.ph * 1.7) * 0.5;
        arr[i * 3 + 2] = camera.position.z + d.z + Math.cos(t * 0.22 + d.ph) * 1.1;
      }
      motes.geometry.attributes.position.needsUpdate = true;
    }

    // 水面波纹：顶点做缓慢起伏
    const wd = world.userData.water;
    if (wd) {
      const arr = wd.mesh.geometry.attributes.position.array;
      const base = wd.base;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const d = Math.hypot(bx, by) / wd.r;
        arr[i + 2] = Math.sin(d * 9 - t * 1.6) * 0.06 * (1 - d * 0.6);
      }
      wd.mesh.geometry.attributes.position.needsUpdate = true;
    }

    // 水面高光：两条亮带慢慢漂 + 呼吸
    const glints = world.userData.glints;
    if (glints) {
      for (const g of glints) {
        g.mesh.position.x = g.baseX + Math.sin(t * 0.24 + g.phase) * 0.55;
        g.mesh.position.z = g.baseZ + Math.cos(t * 0.19 + g.phase) * 0.35;
        g.mesh.material.opacity = 0.16 + Math.sin(t * 0.65 + g.phase) * 0.07;
      }
    }

    // 水面涟漪：不定时冒一圈扩散环
    const rip = world.userData.ripples;
    if (rip) {
      rip.timer -= dt;
      if (rip.timer <= 0 && rip.list.length < 6) {
        rip.timer = 0.9 + Math.random() * 1.3;
        const a = Math.random() * 6.28;
        const rr = Math.sqrt(Math.random()) * rip.r * 0.66;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.09, 0.12, 24),
          new THREE.MeshBasicMaterial({ color: 0xcdeff5, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(rip.cx + Math.cos(a) * rr, 0.058, rip.cz + Math.sin(a) * rr);
        ring.userData.life = 0;
        world.add(ring);
        rip.list.push(ring);
      }
      for (let i = rip.list.length - 1; i >= 0; i--) {
        const ring = rip.list[i];
        ring.userData.life += dt;
        const k = ring.userData.life / 1.7;
        ring.scale.setScalar(1 + k * 7);
        ring.material.opacity = Math.max(0, 0.42 * (1 - k));
        if (k >= 1) {
          world.remove(ring);
          ring.geometry.dispose();
          ring.material.dispose();
          rip.list.splice(i, 1);
        }
      }
    }
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // 威胁事件的落点警戒环：预警 2.2 秒内由大收到 r，收拢的那一刻落点。
  // 只靠飘字提示不够——3D 里玩家视线在画面中央，需要一个贴地的空间提示，
  // 否则「鸟影」是一个看不见来源的伤害。
  let hazardRing = null;
  let hazardBird = null;
  let hazardAge = 0;
  function syncHazard(state, dt) {
    const ev = state.event;
    if (!ev) {
      if (hazardRing) hazardRing.visible = false;
      if (hazardBird) hazardBird.visible = false;
      hazardAge = 0;
      return;
    }
    if (!hazardRing || !hazardRing.parent) {
      hazardRing = new THREE.Group();
      // depthTest:false + 抬高 —— 这张图铺了 24000 片草叶，
      // 贴地的圆环会被草挡掉大半，玩家看不到等于没有预警。
      // 警戒环是 UI 性质的东西，让它在最前面画，穿过草也看得清。
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1, 48),
        new THREE.MeshBasicMaterial({ color: 0xff8a4d, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      outer.rotation.x = -Math.PI / 2;
      outer.userData.isOuter = true;
      outer.frustumCulled = false;
      outer.renderOrder = 998;
      hazardRing.add(outer);
      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(1, 40),
        new THREE.MeshBasicMaterial({ color: 0xff6b3a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.userData.isFill = true;
      fill.frustumCulled = false;
      fill.renderOrder = 997;
      hazardRing.add(fill);
      world.add(hazardRing);
    }
    hazardRing.visible = true;
    hazardAge += dt;
    // 鸟影：从画面外俯冲下来的阴影，落在警戒环上
    if (!hazardBird || !hazardBird.parent) {
      hazardBird = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: hawkTex, color: 0x1a140c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
      );
      hazardBird.rotation.x = -Math.PI / 2;
      hazardBird.renderOrder = 996;
      world.add(hazardBird);
    }
    hazardBird.visible = true;
    const k0 = Math.max(0, Math.min(1, ev.t / Math.max(0.001, ev.warn)));
    const shrink = 1 + 0.75 * k0;
    const rr = ev.r / S;
    hazardBird.position.set(toX(ev.x), toY(ev.h) + 0.12, toZ(ev.z));
    hazardBird.scale.set(rr * 1.9 * shrink, rr * 2.15 * shrink, 1);
    hazardBird.rotation.z = hazardAge * 0.5;
    hazardBird.material.opacity = 0.2 + 0.26 * (1 - k0);
    const k = k0;
    // 外环从 1.6r 收到 r，读作「要砸下来了」
    const R = (ev.r / S) * (1 + 0.6 * k);
    const pulse = 0.55 + 0.45 * Math.sin(hazardAge * 18);
    hazardRing.position.set(toX(ev.x), toY(ev.h) + 0.9, toZ(ev.z));
    for (const c of hazardRing.children) {
      if (c.userData.isOuter) {
        c.scale.setScalar(R);
        c.material.opacity = (0.45 + 0.35 * pulse) * (1 - k * 0.35);
      } else if (c.userData.isFill) {
        c.scale.setScalar((ev.r / S) * 0.98);
        c.material.opacity = 0.05 + 0.09 * pulse;
      }
    }
  }

  function render(state, dt, t) {
    wind.value = t;
    sync(state, dt, t);
    syncHazard(state, dt);
    driveSpider(state, dt);
    // 视野（stats.vision）驱动雾的浓度：雾薄=看得更远。
    // 3D 里原本没有任何地方读 vision，「复眼增生 +25% 视野」是一条完全空转的词条。
    // 绑到雾上是因为这是玩家唯一能「看见」的视野——远方的草坡变清楚，就是视野变好。
    if (scene.fog && state.stats) {
      const vBase = 320;
      const v = Math.max(140, state.stats.vision || vBase);
      scene.fog.density = (state.scene.fogDensity || 0.0072) * (vBase / v);
    }
    // 天空与太阳跟着相机走，永远在无限远
    sky.position.copy(camera.position);
    sunGlow.position.copy(camera.position).addScaledVector(sunDir, SKY_R * 0.86);
    renderer.render(scene, camera);
  }

  resize();
  if (typeof location !== 'undefined' && location.search.includes('debug')) {
    window.__zhu3d = { scene, camera, renderer };
  }
  return { build, render, resize, syncGhosts, getCamYaw: () => camYaw, isCamDragging: () => dragging, setFollow: (v) => { followForward = v; }, dispose: () => renderer.dispose() };
}
