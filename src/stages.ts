import type { SpecialFishKind } from './config';

/** 多关卡 & 5 大生态海域配置：每张地图拥有独立视觉主题 + 常驻地图 Buff + 互动地貌 + 生态特殊鱼权重。 */

export type BiomeId = 'coral' | 'thermal' | 'kelp' | 'glacial' | 'abyss';

export const BIOME_ORDER: readonly BiomeId[] = ['coral', 'thermal', 'kelp', 'glacial', 'abyss'] as const;

export type PortalBonusId = 'double_pearls' | 'bonus_draft' | 'rich_chests' | 'special_surge';

export interface PortalBonusDef {
  id: PortalBonusId;
  name: string;
  desc: string;
  accent: string;
  icon: string;
}

export const PORTAL_BONUSES: Record<PortalBonusId, PortalBonusDef> = {
  double_pearls: {
    id: 'double_pearls',
    name: '珍珠丰潮',
    desc: '本关掉落与宝箱珍珠收益 +65%',
    accent: '#ffe066',
    icon: '◉',
  },
  bonus_draft: {
    id: 'bonus_draft',
    name: '基因泉涌',
    desc: '进入本关立刻赠送 1 次免费进化三选一',
    accent: '#7ef2ff',
    icon: '✦',
  },
  rich_chests: {
    id: 'rich_chests',
    name: '秘宝群落',
    desc: '海域额外刷新 2 个珍珠宝箱（共 6 个）',
    accent: '#ffbe4d',
    icon: '◈',
  },
  special_surge: {
    id: 'special_surge',
    name: '生态狂潮',
    desc: '特殊生态鱼刷新翻倍 · 正面 Buff 时长 +25%',
    accent: '#9dffb0',
    icon: '★',
  },
};

export interface RouteOption {
  stageCfg: StageConfig;
  bonus: PortalBonusDef;
}

export interface StageTheme {
  waterTopLeft: number;
  waterTopRight: number;
  waterBotLeft: number;
  waterBotRight: number;
  floorBase: number;
  floorMain: number;
  floorShade: number;
  sandDot: number;
  rayTint: number;
  rayAlphaMul: number;
  glowTint: number;
  driftTex: 'bubble' | 'ember';
  driftTint: number;
  decoTint: number;
  edgeTint: number;
  thermalVents?: boolean;
  /** P1 视差远景大气透视着色：最远山脉 / 近山脊 / 中景遗迹 */
  farTint: number;
  ridgeTint: number;
  ruinTint: number;
  /** 焦散光纹强度与着色 */
  causticAlpha: number;
  causticTint: number;
}

export interface MapBuffDef {
  biomeId: BiomeId;
  shortName: string;
  buffName: string;
  accent: string;
  tint: number;
  positiveDesc: string;
  hazardDesc: string;
  /** 全场玩家/敌鱼基础移速倍率 */
  globalMoveMul: number;
  /** 全场敌鱼攻击冷却倍率（越小越快） */
  globalCdMul: number;
  /** 玩家基础吞噬成长倍率 */
  growthMul: number;
  /** 洋流加速带推力倍率 */
  currentForceMul: number;
  /** 冲刺速度倍率 */
  dashSpeedMul: number;
  /** 冲刺冷却倍率 */
  dashCdMul: number;
  /** 减速持续时间倍率（极寒冰渊延长 +30%） */
  slowDurMul: number;
  /** 连击得分与成长附加倍率 */
  comboBonusMul: number;
  /** 吃特殊鱼正面 Buff 时长倍率 */
  specialBuffDurMul: number;
  /** 吃特殊鱼额外回血比例 */
  specialBonusHeal: number;
  /** 玩家水泡天然酸蚀速率（幽毒海藻林） */
  innateAcidRate: number;
  /** 克制水泡附带减速敌鱼时长（极寒冰渊） */
  counterSlowSec: number;
  /** 磁暴海沟吃雷鳗增益强化 */
  eelDoubleBonus: boolean;
  /** 超过该秒数未吞噬任何鱼触发高压掉体重（0=关闭） */
  pressureStarveSec: number;
  /** 本地图盛产的特殊生态鱼 */
  featuredSpecials: readonly SpecialFishKind[];
}

export type BossMoveId =
  | 'charge'
  | 'nova'
  | 'doubleLunge'
  | 'spiral'
  | 'beam'
  | 'cross_beam'
  | 'homing_mines'
  | 'vortex'
  | 'barrage'
  | 'quake';

/** 霸主 13 项进阶机制 ID（逐关累积叠加，越往后越强；同时按起始海域注入特色招牌） */
export type BossMechanicId =
  | 'feast_evo'
  | 'twin_split'
  | 'pack_empower'
  | 'abyssal_blink'
  | 'thorn_reflect'
  | 'tide_corrupt'
  | 'element_barrier'
  | 'sacrifice_drain'
  | 'status_purge'
  | 'abyssal_cage'
  | 'triple_blink'
  | 'mirage_decoy'
  | 'element_scramble'
  | 'overload_invuln';

export const BOSS_MECHANIC_LABELS: Record<BossMechanicId, string> = {
  feast_evo: '吞鱼进化(Lv.1–5)',
  twin_split: '50%双生分裂',
  pack_empower: '海皇号令(强化鱼群)',
  abyssal_blink: '暗流瞬移截击',
  thorn_reflect: '荆棘反伤壳',
  tide_corrupt: '炽焰封路尾迹',
  element_barrier: '逆属性免疫壁垒',
  sacrifice_drain: '活体献祭回血盾',
  status_purge: '周期异常净化',
  abyssal_cage: '深渊浮雷牢笼',
  triple_blink: '三连幽影瞬斩',
  mirage_decoy: '幽影幻象突袭',
  element_scramble: '强制属性反转脉冲',
  overload_invuln: '周期无敌强袭',
};

export interface StageConfig {
  stageNum: number;
  biomeId: BiomeId;
  name: string;
  subtitle: string;
  bossName: string;
  bossTex: string;
  /** 关底霸主可用招式 */
  bossMoves: BossMoveId[];
  /** 关底霸主已解锁的累积机制列表 */
  bossMechanics: BossMechanicId[];
  /** 跨关休整面板展示的霸主机制升级摘要 */
  bossMechanicDesc: string;
  /** 霸主削弱抗性微调（随关卡递减，防止后期词条秒融） */
  bossShrinkScale: number;
  /** 跨关递进难度倍率（每关非线性增长，对抗玩家跨关累积的肉鸽构筑） */
  enemyShrinkScale: number;
  enemyDmgScale: number;
  enemySpeedScale: number;
  enemyCdScale: number;
  enemyProjScale: number;
  eliteChanceBonus: number;
  extraAttackTokens: number;
  unlockShift: number;
  pressureLabel: string;
  /** R2 跨关深渊压制法则（高关减疗、冲刺压制、双词缀精英） */
  abyssalHealMul: number;
  abyssalDashCdMul: number;
  doubleAffixChance: number;
  abyssalLawDesc: string;
  /** 本关解锁的特殊鱼种 */
  hasArmored: boolean;
  hasBrood: boolean;
  /** 刷怪间隔缩放 */
  spawnSpeedMul: number;
  /** 本关预览介绍（显示在跨关休整界面） */
  previewHighlights: string[];
  mapBuff: MapBuffDef;
  theme: StageTheme;
}

export const STAGE_THEMES: Record<BiomeId, StageTheme> = {
  coral: {
    waterTopLeft: 0x14739a,
    waterTopRight: 0x0f5c7d,
    waterBotLeft: 0x061f2c,
    waterBotRight: 0x04141d,
    floorBase: 0x0b2f3d,
    floorMain: 0xd9b471,
    floorShade: 0xb98f52,
    sandDot: 0xf0d59b,
    rayTint: 0xffffff,
    rayAlphaMul: 1.0,
    glowTint: 0xbdf6ff,
    driftTex: 'bubble',
    driftTint: 0xffffff,
    decoTint: 0xffffff,
    edgeTint: 0x9fe8ff,
    thermalVents: false,
    farTint: 0x125f80,
    ridgeTint: 0x0b4562,
    ruinTint: 0x083346,
    causticAlpha: 0.085,
    causticTint: 0xd8fbff,
  },
  thermal: {
    waterTopLeft: 0x262040,
    waterTopRight: 0x1c1836,
    waterBotLeft: 0x120a18,
    waterBotRight: 0x0a060f,
    floorBase: 0x1b1019,
    floorMain: 0x3b2833,
    floorShade: 0x241620,
    sandDot: 0xff8c42,
    rayTint: 0xff9f68,
    rayAlphaMul: 0.55,
    glowTint: 0xff7b42,
    driftTex: 'ember',
    driftTint: 0xff9848,
    decoTint: 0x735262,
    edgeTint: 0xff8b55,
    thermalVents: true,
    farTint: 0x2c1f3e,
    ridgeTint: 0x21152e,
    ruinTint: 0x170e20,
    causticAlpha: 0.04,
    causticTint: 0xffa66b,
  },
  kelp: {
    waterTopLeft: 0x115241,
    waterTopRight: 0x0d4236,
    waterBotLeft: 0x061d17,
    waterBotRight: 0x04120e,
    floorBase: 0x0b261c,
    floorMain: 0x294d38,
    floorShade: 0x1a3324,
    sandDot: 0x8eff7a,
    rayTint: 0xb6ff9e,
    rayAlphaMul: 0.72,
    glowTint: 0x7eff96,
    driftTex: 'bubble',
    driftTint: 0xb2ff9e,
    decoTint: 0x62a878,
    edgeTint: 0x7eff96,
    thermalVents: false,
    farTint: 0x104736,
    ridgeTint: 0x0b3326,
    ruinTint: 0x07241a,
    causticAlpha: 0.068,
    causticTint: 0xb8ffbe,
  },
  glacial: {
    waterTopLeft: 0x196594,
    waterTopRight: 0x124e78,
    waterBotLeft: 0x08223d,
    waterBotRight: 0x051629,
    floorBase: 0x123859,
    floorMain: 0x8bcbe6,
    floorShade: 0x5da4c7,
    sandDot: 0xe6fbff,
    rayTint: 0xdff8ff,
    rayAlphaMul: 0.85,
    glowTint: 0x9ef0ff,
    driftTex: 'bubble',
    driftTint: 0xe0fbff,
    decoTint: 0x8cc9e8,
    edgeTint: 0xbdf6ff,
    thermalVents: false,
    farTint: 0x1a5680,
    ridgeTint: 0x123e61,
    ruinTint: 0x0b2c47,
    causticAlpha: 0.095,
    causticTint: 0xdcfaff,
  },
  abyss: {
    waterTopLeft: 0x0e2246,
    waterTopRight: 0x0a1836,
    waterBotLeft: 0x040712,
    waterBotRight: 0x02040a,
    floorBase: 0x090f24,
    floorMain: 0x1d2d4e,
    floorShade: 0x111c36,
    sandDot: 0x62f0ff,
    rayTint: 0x7aa4ff,
    rayAlphaMul: 0.48,
    glowTint: 0x8d7bff,
    driftTex: 'ember',
    driftTint: 0x7beeff,
    decoTint: 0x4b6396,
    edgeTint: 0x8fa8ff,
    thermalVents: false,
    farTint: 0x132a55,
    ridgeTint: 0x0c1c3e,
    ruinTint: 0x08122a,
    causticAlpha: 0.045,
    causticTint: 0x8fb4ff,
  },
};

export const MAP_BUFFS: Record<BiomeId, MapBuffDef> = {
  coral: {
    biomeId: 'coral',
    shortName: '浅海珊瑚',
    buffName: '光合丰饶',
    accent: '#9dffb0',
    tint: 0x9dffb0,
    positiveDesc: '阳光区持续回血 +2.5/s · 成长 +12% · 洋流 +20%',
    hazardDesc: '幼鱼密集群啄 · 盛产河豚与黄金锦鲤',
    globalMoveMul: 1.0,
    globalCdMul: 1.0,
    growthMul: 1.12,
    currentForceMul: 1.2,
    dashSpeedMul: 1.0,
    dashCdMul: 1.0,
    slowDurMul: 1.0,
    comboBonusMul: 1.0,
    specialBuffDurMul: 1.0,
    specialBonusHeal: 0,
    innateAcidRate: 0,
    counterSlowSec: 0,
    eelDoubleBonus: false,
    pressureStarveSec: 0,
    featuredSpecials: ['puffer', 'koi', 'squid'],
  },
  thermal: {
    biomeId: 'thermal',
    shortName: '深海热泉',
    buffName: '沸腾激荡',
    accent: '#ff9b55',
    tint: 0xff9b55,
    positiveDesc: '全场移速 +12% · 攻速 +15% · 踩热泉气柱获 3s 沸腾激流',
    hazardDesc: '间歇喷口灼毒喷发 · 甲壳鱼与育雏母鱼出没',
    globalMoveMul: 1.12,
    globalCdMul: 0.85,
    growthMul: 1.05,
    currentForceMul: 1.0,
    dashSpeedMul: 1.04,
    dashCdMul: 0.94,
    slowDurMul: 0.9,
    comboBonusMul: 1.08,
    specialBuffDurMul: 1.0,
    specialBonusHeal: 0,
    innateAcidRate: 0,
    counterSlowSec: 0,
    eelDoubleBonus: false,
    pressureStarveSec: 0,
    featuredSpecials: ['squid', 'puffer', 'leech'],
  },
  kelp: {
    biomeId: 'kelp',
    shortName: '幽毒藻林',
    buffName: '酸毒共生',
    accent: '#8eff7a',
    tint: 0x8eff7a,
    positiveDesc: '水泡自带微酸蚀 · 特殊鱼 Buff +25% 时长且额外回血 +18%',
    hazardDesc: '漂移孢子毒云叠毒缓速 · 盛产河豚与血蛭鱼',
    globalMoveMul: 0.98,
    globalCdMul: 0.96,
    growthMul: 1.08,
    currentForceMul: 0.95,
    dashSpeedMul: 1.0,
    dashCdMul: 1.0,
    slowDurMul: 1.1,
    comboBonusMul: 1.05,
    specialBuffDurMul: 1.25,
    specialBonusHeal: 0.18,
    innateAcidRate: 0.025,
    counterSlowSec: 0,
    eelDoubleBonus: false,
    pressureStarveSec: 0,
    featuredSpecials: ['puffer', 'leech', 'squid'],
  },
  glacial: {
    biomeId: 'glacial',
    shortName: '极寒冰渊',
    buffName: '晶霜滑流',
    accent: '#9ef2ff',
    tint: 0x9ef2ff,
    positiveDesc: '冲刺距离 +22% · 属性克制水泡减速敌鱼 · 冰流滑行加速',
    hazardDesc: '全局减速时长 +30% · 冰面惯性滑行 · 盛产冰水母',
    globalMoveMul: 1.0,
    globalCdMul: 1.04,
    growthMul: 1.08,
    currentForceMul: 1.15,
    dashSpeedMul: 1.22,
    dashCdMul: 0.96,
    slowDurMul: 1.3,
    comboBonusMul: 1.05,
    specialBuffDurMul: 1.05,
    specialBonusHeal: 0,
    innateAcidRate: 0,
    counterSlowSec: 1.8,
    eelDoubleBonus: false,
    pressureStarveSec: 0,
    featuredSpecials: ['jelly', 'koi', 'eel'],
  },
  abyss: {
    biomeId: 'abyss',
    shortName: '磁暴海沟',
    buffName: '磁暴过载',
    accent: '#7aa8ff',
    tint: 0x7aa8ff,
    positiveDesc: '冲刺 CD -20% · 连击收益 +25% · 晶柱瞬刷冲刺 · 雷鳗增幅',
    hazardDesc: '6s 未吞鱼触发深渊高压掉体重 · 周期落雷眩晕',
    globalMoveMul: 1.06,
    globalCdMul: 0.88,
    growthMul: 1.15,
    currentForceMul: 1.1,
    dashSpeedMul: 1.08,
    dashCdMul: 0.8,
    slowDurMul: 1.0,
    comboBonusMul: 1.25,
    specialBuffDurMul: 1.1,
    specialBonusHeal: 0.06,
    innateAcidRate: 0,
    counterSlowSec: 0,
    eelDoubleBonus: true,
    pressureStarveSec: 6.0,
    featuredSpecials: ['eel', 'leech', 'koi'],
  },
};

let startBiome: BiomeId = 'coral';

export function getStartBiome(): BiomeId {
  return startBiome;
}

export function setStartBiome(id: BiomeId) {
  startBiome = id;
}

const BIOME_META: Record<
  BiomeId,
  {
    name: string;
    bossName: string;
    bossTex: string;
    baseMoves: BossMoveId[];
    hasArmored: boolean;
    hasBrood: boolean;
  }
> = {
  coral: {
    name: '浅海珊瑚区',
    bossName: '深海霸主',
    bossTex: 'fish-boss',
    baseMoves: ['charge', 'nova', 'barrage', 'quake'],
    hasArmored: false,
    hasBrood: false,
  },
  thermal: {
    name: '深海热泉',
    bossName: '热泉利维坦',
    bossTex: 'fish-boss-thermal',
    baseMoves: ['charge', 'nova', 'spiral', 'quake', 'barrage', 'homing_mines'],
    hasArmored: true,
    hasBrood: true,
  },
  kelp: {
    name: '幽毒海藻林',
    bossName: '幽毒古蛟',
    bossTex: 'fish-boss-kelp',
    baseMoves: ['charge', 'spiral', 'doubleLunge', 'vortex', 'barrage', 'homing_mines'],
    hasArmored: true,
    hasBrood: true,
  },
  glacial: {
    name: '极寒冰渊',
    bossName: '极寒冰鲸',
    bossTex: 'fish-boss-glacial',
    baseMoves: ['charge', 'nova', 'beam', 'cross_beam', 'vortex', 'quake'],
    hasArmored: true,
    hasBrood: true,
  },
  abyss: {
    name: '磁暴海沟',
    bossName: '深渊古鲸',
    bossTex: 'fish-boss-abyss',
    baseMoves: ['charge', 'nova', 'doubleLunge', 'spiral', 'beam', 'cross_beam', 'homing_mines', 'vortex', 'barrage', 'quake'],
    hasArmored: true,
    hasBrood: true,
  },
};

const ALL_BOSS_MOVES: readonly BossMoveId[] = [
  'charge', 'nova', 'doubleLunge', 'spiral', 'beam', 'cross_beam', 'homing_mines', 'vortex', 'barrage', 'quake',
];

export function getStageConfig(
  stageNum: number,
  initialBiome: BiomeId = startBiome,
  explicitBiome?: BiomeId,
): StageConfig {
  const num = Math.max(1, stageNum);
  const startIdx = BIOME_ORDER.indexOf(initialBiome);
  const biomeId = explicitBiome ?? BIOME_ORDER[(startIdx + num - 1) % BIOME_ORDER.length];
  const loop = Math.floor((num - 1) / BIOME_ORDER.length);
  const meta = BIOME_META[biomeId];
  const mapBuff = MAP_BUFFS[biomeId];
  const theme = STAGE_THEMES[biomeId];

  const moves: BossMoveId[] =
    num >= 3 || loop > 0
      ? [...ALL_BOSS_MOVES]
      : [...meta.baseMoves];

  const name = loop > 0 ? `${meta.name} · 无尽深度 ${loop + 1}` : meta.name;

  const s = num - 1;
  const enemyShrinkScale = Number((1 / (1 + s * 0.34 + s * s * 0.06)).toFixed(3));
  const enemyDmgScale = Number((1 + s * 0.2 + s * s * 0.035).toFixed(2));
  const enemySpeedScale = Number(Math.min(1.48, 1 + s * 0.1).toFixed(2));
  const enemyCdScale = Number(Math.max(0.58, 1 / (1 + s * 0.12)).toFixed(2));
  const enemyProjScale = Number(Math.min(1.45, 1 + s * 0.09).toFixed(2));
  const eliteChanceBonus = Math.min(0.42, s * 0.09);
  const extraAttackTokens = Math.min(3, Math.floor((s + 1) / 2));
  const unlockShift = Math.min(72, s * 16);
  const bossShrinkScale = Number((1 / (1 + s * 0.22)).toFixed(3));
  const tankMul = Number((1 / enemyShrinkScale).toFixed(2));
  const pressureLabel = num >= 2 ? `深潜压力 ×${tankMul}` : '';
  const abyssalHealMul = num <= 1 ? 1.0 : num === 2 ? 0.9 : num === 3 ? 0.82 : num === 4 ? 0.74 : 0.66;
  const abyssalDashCdMul = num <= 2 ? 1.0 : num === 3 ? 1.06 : num === 4 ? 1.12 : 1.16;
  const doubleAffixChance = num <= 3 ? 0 : num === 4 ? 0.22 : 0.38;
  const abyssalLawDesc =
    num <= 1
      ? ''
      : num === 2
        ? '深渊法则：回复 -10% · 解锁瘴疫 / 破盾 / 炽焰精英'
        : num === 3
          ? '深渊法则：回复 -18% · 冲刺冷却 +6% · 全 9 种精英解锁 + 霸主双生分裂觉醒'
          : num === 4
            ? '深渊法则：回复 -26% · 冲刺冷却 +12% · 22% 双词缀精英觉醒'
            : '终焉深渊：回复 -34% · 冲刺冷却 +16% · 38% 双词缀精英与狂潮加速';

  const biomeSignature: Record<BiomeId, BossMechanicId> = {
    coral: 'pack_empower',
    thermal: 'thorn_reflect',
    kelp: 'element_barrier',
    glacial: 'abyssal_cage',
    abyss: 'element_scramble',
  };
  const mechSet = new Set<BossMechanicId>([
    'feast_evo',
    'pack_empower',
    'abyssal_blink',
    biomeSignature[biomeId],
  ]);
  if (num >= 2) {
    mechSet.add('thorn_reflect');
    mechSet.add('tide_corrupt');
  }
  if (num >= 3) {
    mechSet.add('twin_split');
    mechSet.add('element_barrier');
    mechSet.add('sacrifice_drain');
    mechSet.add('status_purge');
  }
  if (num >= 4) {
    mechSet.add('abyssal_cage');
    mechSet.add('triple_blink');
    mechSet.add('mirage_decoy');
  }
  if (num >= 5) {
    mechSet.add('element_scramble');
    mechSet.add('overload_invuln');
  }
  const bossMechanics = [...mechSet];
  const bossMechanicDesc =
    num <= 1
      ? '霸主机制：吞鱼进化(Lv.1–5) · 海皇号令 · 暗流瞬移（清爽 1v1 决战）'
      : num === 2
        ? '霸主新增：荆棘反伤壳 + 炽焰封路尾迹（完整继承前关机制）'
        : num === 3
          ? '霸主新增：50%双生分裂 + 逆属性壁垒 + 活体献祭（累积叠加）'
          : num === 4
            ? '霸主新增：深渊浮雷牢笼 + 三连幽影瞬斩 + 幽影幻象（累积叠加）'
            : '终焉满载霸主：全机制集大成 + 强制属性反转 + 无敌强袭（通关即可远征制霸！）';

  return {
    stageNum: num,
    biomeId,
    name,
    subtitle: `第 ${num} 关 · ${meta.name}`,
    bossName: meta.bossName,
    bossTex: meta.bossTex,
    bossMoves: moves,
    bossMechanics,
    bossMechanicDesc,
    bossShrinkScale,
    enemyShrinkScale,
    enemyDmgScale,
    enemySpeedScale,
    enemyCdScale,
    enemyProjScale,
    eliteChanceBonus,
    extraAttackTokens,
    unlockShift,
    pressureLabel,
    abyssalHealMul,
    abyssalDashCdMul,
    doubleAffixChance,
    abyssalLawDesc,
    hasArmored: meta.hasArmored || num >= 2,
    hasBrood: meta.hasBrood || num >= 2,
    spawnSpeedMul: Math.min(1.85, 1.0 + s * 0.14),
    previewHighlights: [
      `地图增益【${mapBuff.buffName}】：${mapBuff.positiveDesc}`,
      bossMechanicDesc,
      num >= 2
        ? `${abyssalLawDesc}（耐打 ×${tankMul} · 伤害 ×${enemyDmgScale}）`
        : `海域挑战：${mapBuff.hazardDesc}`,
    ],
    mapBuff,
    theme,
  };
}

/** 哈迪斯式「下一海域二选一」路线抽取：优先从未探访的生态海域中抽取 2 条带不同航线悬赏的入口 */
export function rollRouteOptions(
  nextStageNum: number,
  visitedBiomes: readonly BiomeId[],
  currentBiome: BiomeId,
): RouteOption[] {
  const unvisited = BIOME_ORDER.filter((b) => !visitedBiomes.includes(b));
  let pool: BiomeId[];
  if (unvisited.length >= 2) {
    pool = [...unvisited];
  } else if (unvisited.length === 1) {
    // 第 5 关：剩余最后 1 座未探访海域 + 1 座磁暴海沟/任意其他海域变体（保证总有 2 个选择或终局入口）
    const others = BIOME_ORDER.filter((b) => b !== unvisited[0] && b !== currentBiome);
    const alt = others[Math.floor(Math.random() * others.length)] ?? BIOME_ORDER[0];
    pool = [unvisited[0], alt];
  } else {
    pool = BIOME_ORDER.filter((b) => b !== currentBiome);
  }

  // 洗牌抽 2 个不同海域
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosenBiomes = pool.slice(0, 2);

  const bonusIds: PortalBonusId[] = ['double_pearls', 'bonus_draft', 'rich_chests', 'special_surge'];
  for (let i = bonusIds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bonusIds[i], bonusIds[j]] = [bonusIds[j], bonusIds[i]];
  }

  return chosenBiomes.map((bid, idx) => ({
    stageCfg: getStageConfig(nextStageNum, startBiome, bid),
    bonus: PORTAL_BONUSES[bonusIds[idx]],
  }));
}
