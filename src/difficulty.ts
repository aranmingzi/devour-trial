export type DifficultyId = 'normal' | 'trial' | 'abyss';

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  tag: string;
  color: string;
  tint: number;
  summary: string;
  /** 敌人造成伤害倍率 */
  enemyDmgMul: number;
  /** 受击无敌时间（秒） */
  invulnSec: number;
  /** 敌人攻击冷却倍率（越小越快） */
  attackCdMul: number;
  /** 敌人前摇耗时倍率（越小越快） */
  telegraphMul: number;
  /** 敌方弹幕速度倍率 */
  projSpeedMul: number;
  /** 猎杀时钟每升 1 档所需秒数 */
  threatStepSec: number;
  /** 精英怪基础刷新概率 */
  eliteChance: number;
  /** 初始普通大鱼并发攻击令牌上限 */
  baseTokenCap: number;
  /** 吞噬回血倍率 */
  healMul: number;
  /** 得分倍率 */
  scoreMul: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  normal: {
    id: 'normal',
    name: '普通',
    tag: '探索节奏',
    color: '#9dffb0',
    tint: 0x9dffb0,
    summary: '伤害 0.85× · 较宽松无敌帧 · 适中精英率与威胁升温',
    enemyDmgMul: 0.85,
    invulnSec: 0.78,
    attackCdMul: 1.08,
    telegraphMul: 1.06,
    projSpeedMul: 0.94,
    threatStepSec: 48,
    eliteChance: 0.14,
    baseTokenCap: 2,
    healMul: 1.0,
    scoreMul: 1.0,
  },
  trial: {
    id: 'trial',
    name: '试炼',
    tag: '推荐标准',
    color: '#57c7ff',
    tint: 0x57c7ff,
    summary: '伤害 1.10× · 紧凑无敌帧 0.62s · 全鱼反击与精英高频围猎',
    enemyDmgMul: 1.1,
    invulnSec: 0.62,
    attackCdMul: 0.9,
    telegraphMul: 0.94,
    projSpeedMul: 1.08,
    threatStepSec: 36,
    eliteChance: 0.22,
    baseTokenCap: 2,
    healMul: 0.86,
    scoreMul: 1.15,
  },
  abyss: {
    id: 'abyss',
    name: '深渊噩梦',
    tag: '高难受苦',
    color: '#ff6b8a',
    tint: 0xff6b8a,
    summary: '伤害 1.38× · 无敌仅 0.50s · 35% 精英率 + 高压狂潮（得分 1.4×）',
    enemyDmgMul: 1.38,
    invulnSec: 0.5,
    attackCdMul: 0.76,
    telegraphMul: 0.86,
    projSpeedMul: 1.22,
    threatStepSec: 26,
    eliteChance: 0.35,
    baseTokenCap: 3,
    healMul: 0.72,
    scoreMul: 1.4,
  },
};

export const DIFFICULTY_ORDER: readonly DifficultyId[] = ['normal', 'trial', 'abyss'];

let activeDifficulty: DifficultyId = 'trial';

export function getDifficultyId(): DifficultyId {
  return activeDifficulty;
}

export function getDifficulty(): DifficultyConfig {
  return DIFFICULTIES[activeDifficulty];
}

export function setDifficulty(id: DifficultyId) {
  activeDifficulty = id;
}

export type EliteAffix =
  | 'swift'
  | 'frenzied'
  | 'splitter'
  | 'iron'
  | 'antiheal'
  | 'breaker'
  | 'blinker'
  | 'sniper'
  | 'blazing';

export interface EliteAffixMeta {
  id: EliteAffix;
  name: string;
  tex: string;
  color: string;
  tint: number;
}

export const ELITE_AFFIXES: Record<EliteAffix, EliteAffixMeta> = {
  swift: { id: 'swift', name: '迅捷', tex: 'affix-swift', color: '#5cf0ff', tint: 0x5cf0ff },
  frenzied: { id: 'frenzied', name: '狂怒', tex: 'affix-frenzied', color: '#ff5d73', tint: 0xff5d73 },
  splitter: { id: 'splitter', name: '分裂', tex: 'affix-splitter', color: '#df85ff', tint: 0xdf85ff },
  iron: { id: 'iron', name: '铁甲', tex: 'affix-iron', color: '#d8e6f5', tint: 0xd8e6f5 },
  antiheal: { id: 'antiheal', name: '瘴疫', tex: 'affix-antiheal', color: '#72ff6e', tint: 0x72ff6e },
  breaker: { id: 'breaker', name: '破盾', tex: 'affix-breaker', color: '#42f5ff', tint: 0x42f5ff },
  blinker: { id: 'blinker', name: '闪现', tex: 'affix-blinker', color: '#d975ff', tint: 0xd975ff },
  sniper: { id: 'sniper', name: '狙击', tex: 'affix-sniper', color: '#ff5775', tint: 0xff5775 },
  blazing: { id: 'blazing', name: '炽焰', tex: 'affix-blazing', color: '#ff8533', tint: 0xff8533 },
};

export const AFFIX_LIST: readonly EliteAffix[] = [
  'swift', 'frenzied', 'splitter', 'iron', 'antiheal', 'breaker', 'blinker', 'sniper', 'blazing',
];

/** 按关卡递进解锁反制型精英词缀（第 1 关经典 4 词缀，第 2 关起解锁瘴疫/破盾/炽焰，第 3 关起全 9 词缀） */
export function getStageAffixPool(stageNum: number): readonly EliteAffix[] {
  if (stageNum <= 1) return ['swift', 'frenzied', 'splitter', 'iron'];
  if (stageNum === 2) return ['swift', 'frenzied', 'splitter', 'iron', 'antiheal', 'breaker', 'blazing'];
  return AFFIX_LIST;
}

export interface ThreatTierInfo {
  tier: number;
  name: string;
  color: string;
  tint: number;
  cdMul: number;
  projMul: number;
  spawnMul: number;
  bonusTokens: number;
  bonusEliteChance: number;
}

export const THREAT_TIERS: readonly ThreatTierInfo[] = [
  { tier: 0, name: '平静', color: '#8fe4ff', tint: 0x8fe4ff, cdMul: 1.0, projMul: 1.0, spawnMul: 1.0, bonusTokens: 0, bonusEliteChance: 0 },
  { tier: 1, name: '躁动', color: '#ffe066', tint: 0xffe066, cdMul: 0.87, projMul: 1.1, spawnMul: 1.15, bonusTokens: 1, bonusEliteChance: 0.06 },
  { tier: 2, name: '猎杀', color: '#ff9b42', tint: 0xff9b42, cdMul: 0.76, projMul: 1.2, spawnMul: 1.3, bonusTokens: 1, bonusEliteChance: 0.12 },
  { tier: 3, name: '狂潮', color: '#ff4d6d', tint: 0xff4d6d, cdMul: 0.66, projMul: 1.32, spawnMul: 1.48, bonusTokens: 2, bonusEliteChance: 0.18 },
];
