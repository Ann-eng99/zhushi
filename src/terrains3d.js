// 《蛛噬 3D》场景：一张大地图，糅合草地 / 雪地 / 土丘 / 水潭 / 洞穴岩区
export const SCENE = {
  id: 'yard',
  name: '荒野',
  desc: '草地、雪原、沙丘、沼泽、岩洞挤在一张图上。坡能爬，水不能进。',
  width: 6400,
  height: 4400,
  prey: ['aphid', 'fly', 'moth', 'beetle', 'ant'],
  preyCount: 84,
  plantCount: 110,
  rockCount: 56,
  wallPad: 160,
  wallHeight: 420,
  predator: 'mantis',

  // 地形特征
  hill: { x: 0.5, z: 0.36, h: 420, r: 1400 },
  // 额外起伏：让地形不是只有一个大山包
  hills: [
    { x: 0.2, z: 0.68, h: 260, r: 860 },
    { x: 0.62, z: 0.14, h: 300, r: 960 },
    { x: 0.86, z: 0.34, h: 200, r: 660 },
    { x: 0.3, z: 0.9, h: 180, r: 600 }
  ],
  // 水潭：不规则形状（wave 是边缘起伏幅度）
  pond: { x: 0.78, z: 0.72, r: 760, depth: 170, wave: 0.3 },
  // 分区用椭圆 + 角向噪声做边界，不再是矩形
  snow: { x: 0.13, z: 0.22, rx: 0.24, rz: 0.26, lift: 86, wave: 0.26, x0: 0.0, z0: 0.0, x1: 0.26, z1: 0.44 },
  cave: { x: 0.49, z: 0.8, rx: 0.21, rz: 0.24, wave: 0.24, x0: 0.34, z0: 0.6, x1: 0.64, z1: 1.0 },
  sand: { x: 0.85, z: 0.18, rx: 0.17, rz: 0.21, wave: 0.22, x0: 0.66, z0: 0.0, x1: 1.0, z1: 0.38 },
  dirt: { x: 0.82, z: 0.72, rx: 0.26, rz: 0.3, wave: 0.28 },

  // 分区配色
  zones: {
    grass: { ground: 0x557d45, grass: 0x6f9a52 },
    snow: { ground: 0xb2bebe, grass: 0xd2dcdc },
    dirt: { ground: 0x9d7f52, grass: 0xb18d58 },
    rock: { ground: 0x565560, grass: 0x615f6a },
    marsh: { ground: 0x4a6640, grass: 0x5f7d4e },
    sand: { ground: 0xd6c094, grass: 0xe6d4a8 }
  },

  sky: 0xf0c896,
  fog: 0xe2c6a4,
  fogDensity: 0.0046,
  ambient: 1.05,
  sun: 0xffe6bd
};
