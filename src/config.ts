/** 全局可调参数 —— 所有手感数值、大地图尺寸、索敌与刷怪配置集中在这里。 */

/** 屏幕视口尺寸 */
export const W = 1280;
export const H = 720;

/** 扩大后的卷轴大海域（2800 × 1800 可游动水域，外加边缘视觉过渡） */
export const WORLD_W = 2960;
export const WORLD_H = 1960;
export const ARENA = { x0: 80, y0: 80, x1: 2880, y1: 1880 };
export const ARENA_W = ARENA.x1 - ARENA.x0;
export const ARENA_H = ARENA.y1 - ARENA.y0;
export const ARENA_CX = (ARENA.x0 + ARENA.x1) / 2;
export const ARENA_CY = (ARENA.y0 + ARENA.y1) / 2;

export type SpecialFishKind =
  | 'puffer'
  | 'eel'
  | 'leech'
  | 'koi'
  | 'jelly'
  | 'squid';

export const SPECIAL_FISH_KINDS: readonly SpecialFishKind[] = [
  'puffer', 'eel', 'leech', 'koi', 'jelly', 'squid',
] as const;

export type FishKind =
  | 'prey'
  | 'silver'
  | 'hunter'
  | 'giant'
  | 'armored'
  | 'brood'
  | 'boss'
  | SpecialFishKind;

export function isSpecialFish(kind: FishKind): kind is SpecialFishKind {
  return (
    kind === 'puffer' ||
    kind === 'eel' ||
    kind === 'leech' ||
    kind === 'koi' ||
    kind === 'jelly' ||
    kind === 'squid'
  );
}

export type FishState =
  | 'wander'
  | 'flee'
  | 'chase'
  | 'telegraph'
  | 'dart_telegraph'
  | 'tail_telegraph'
  | 'vortex_telegraph'
  | 'spore_telegraph'
  | 'nova_telegraph'
  | 'spiral_telegraph'
  | 'spiral_cast'
  | 'beam_telegraph'
  | 'beam_sweep'
  | 'cross_beam_telegraph'
  | 'cross_beam_sweep'
  | 'mines_telegraph'
  | 'barrage_telegraph'
  | 'barrage_cast'
  | 'quake_telegraph'
  | 'sniper_telegraph'
  | 'blink_telegraph'
  | 'boss_split_cast'
  | 'boss_blink_telegraph'
  | 'feast_telegraph'
  | 'feast_lunge'
  | 'pack_roar_telegraph'
  | 'thorn_telegraph'
  | 'sacrifice_cast'
  | 'cage_telegraph'
  | 'scramble_telegraph'
  | 'mirage_telegraph'
  | 'puff_telegraph'
  | 'puffed'
  | 'shock_telegraph'
  | 'frost_telegraph'
  | 'ink_telegraph'
  | 'lunge'
  | 'recover'
  | 'stagger'
  | 'weak';

export interface FishSpec {
  /** 体长（像素），也是所有体型比较的唯一依据 */
  lenMin: number;
  lenMax: number;
  speed: number;
  /** 每发水泡命中后剩余的体长比例 */
  shrink: number;
  contactDmg: number;
  biteDmg: number;
  tex: string;
  /** 攻击前摇（秒） */
  telegraph: number;
  /** 扑咬持续（秒） */
  lunge: number;
  /** 扑咬速度 */
  lungeSpeed: number;
  /** 攻击冷却（秒） */
  attackCd: number;
  /** 攻击后摇恢复时长（秒，甲壳鱼兼作绕后破绽期） */
  recover: number;
  /** 索敌视野半径（0 表示非主动进攻） */
  aggroRange: number;
  /** 可持续更新索敌记忆的半径，超过后按记忆追到最后一次发现的位置 */
  leashRange: number;
  /** 最大转向角速度（弧度/秒；越大越灵活，甲壳/巨兽更沉重便于绕后） */
  turnRate: number;
}

export const SPECS: Record<FishKind, FishSpec> = {
  prey: {
    lenMin: 34, lenMax: 48, speed: 196, shrink: 0.962,
    contactDmg: 0, biteDmg: 9, tex: 'fish-prey',
    telegraph: 0.32, lunge: 0.2, lungeSpeed: 520, attackCd: 1.25, recover: 0.28,
    aggroRange: 380, leashRange: 620, turnRate: 8.2,
  },
  silver: {
    lenMin: 112, lenMax: 132, speed: 268, shrink: 0.974,
    contactDmg: 10, biteDmg: 18, tex: 'fish-silver',
    telegraph: 0.36, lunge: 0.21, lungeSpeed: 610, attackCd: 1.55, recover: 0.36,
    aggroRange: 640, leashRange: 980, turnRate: 7.2,
  },
  hunter: {
    lenMin: 156, lenMax: 188, speed: 298, shrink: 0.98,
    contactDmg: 15, biteDmg: 30, tex: 'fish-hunter',
    telegraph: 0.39, lunge: 0.25, lungeSpeed: 760, attackCd: 1.18, recover: 0.4,
    aggroRange: 665, leashRange: 1080, turnRate: 5.8,
  },
  giant: {
    lenMin: 260, lenMax: 304, speed: 198, shrink: 0.987,
    contactDmg: 22, biteDmg: 42, tex: 'fish-giant',
    telegraph: 0.72, lunge: 0.38, lungeSpeed: 610, attackCd: 1.95, recover: 0.78,
    aggroRange: 590, leashRange: 1030, turnRate: 2.45,
  },
  /** 正面重甲减伤 70%、转身沉重，冲锋正面反弹水泡、结束后露出 1.20s 僵直破绽 */
  armored: {
    lenMin: 188, lenMax: 224, speed: 212, shrink: 0.982,
    contactDmg: 18, biteDmg: 36, tex: 'fish-armored',
    telegraph: 0.6, lunge: 0.42, lungeSpeed: 720, attackCd: 1.8, recover: 1.2,
    aggroRange: 580, leashRange: 1010, turnRate: 1.65,
  },
  /** 中距离游弋，吐狂暴寄生幼鱼护卫 + 发射强缓速黏液泡 */
  brood: {
    lenMin: 212, lenMax: 248, speed: 200, shrink: 0.983,
    contactDmg: 15, biteDmg: 28, tex: 'fish-brood',
    telegraph: 0.52, lunge: 0.24, lungeSpeed: 550, attackCd: 1.75, recover: 0.64,
    aggroRange: 625, leashRange: 1070, turnRate: 3.5,
  },
  boss: {
    lenMin: 440, lenMax: 495, speed: 375, shrink: 0.9945,
    contactDmg: 34, biteDmg: 64, tex: 'fish-boss',
    telegraph: 0.56, lunge: 0.36, lungeSpeed: 1140, attackCd: 0.92, recover: 0.46,
    aggroRange: 9999, leashRange: 9999, turnRate: 4.6,
  },

  // ---------- S3 特殊生态鱼（吃下触发短暂 Buff + 短暂 Debuff） ----------
  puffer: {
    lenMin: 96, lenMax: 118, speed: 178, shrink: 0.968,
    contactDmg: 14, biteDmg: 26, tex: 'fish-puffer',
    telegraph: 0.44, lunge: 0.2, lungeSpeed: 300, attackCd: 2.25, recover: 0.58,
    aggroRange: 250, leashRange: 400, turnRate: 5.8,
  },
  eel: {
    lenMin: 118, lenMax: 142, speed: 288, shrink: 0.972,
    contactDmg: 13, biteDmg: 24, tex: 'fish-eel',
    telegraph: 0.56, lunge: 0.22, lungeSpeed: 590, attackCd: 2.1, recover: 0.48,
    aggroRange: 520, leashRange: 860, turnRate: 6.8,
  },
  leech: {
    lenMin: 110, lenMax: 134, speed: 274, shrink: 0.972,
    contactDmg: 12, biteDmg: 22, tex: 'fish-leech',
    telegraph: 0.38, lunge: 0.24, lungeSpeed: 660, attackCd: 1.65, recover: 0.42,
    aggroRange: 560, leashRange: 920, turnRate: 6.2,
  },
  koi: {
    lenMin: 74, lenMax: 88, speed: 302, shrink: 0.955,
    contactDmg: 0, biteDmg: 0, tex: 'fish-koi',
    telegraph: 0.5, lunge: 0.2, lungeSpeed: 340, attackCd: 9, recover: 0.3,
    aggroRange: 0, leashRange: 0, turnRate: 7.8,
  },
  jelly: {
    lenMin: 124, lenMax: 150, speed: 148, shrink: 0.976,
    contactDmg: 13, biteDmg: 22, tex: 'fish-jelly',
    telegraph: 0.66, lunge: 0.2, lungeSpeed: 210, attackCd: 2.3, recover: 0.62,
    aggroRange: 400, leashRange: 660, turnRate: 4.4,
  },
  squid: {
    lenMin: 128, lenMax: 154, speed: 256, shrink: 0.974,
    contactDmg: 12, biteDmg: 20, tex: 'fish-squid',
    telegraph: 0.48, lunge: 0.22, lungeSpeed: 480, attackCd: 1.95, recover: 0.48,
    aggroRange: 540, leashRange: 900, turnRate: 6.4,
  },
};

export const PLAYER = {
  startLen: 96,
  maxLen: 380,
  /** 达到该体长时关底霸主入场 */
  apexLen: 300,
  baseSpeed: 355,
  /** 体型越大，速度最多损失的比例 */
  speedLoss: 0.14,
  hpBase: 120,
  hpPerLen: 0.6,
  dashSpeed: 1480,
  dashTime: 0.16,
  dashCd: 0.62,
  radiusFactor: 0.4,
  invuln: 0.62,
  /** 可被冲刺吞噬的基础体型阈值（相对玩家体长） */
  devourRatio: 0.9,
  /** 碰触即可吞掉的小鱼阈值（相对玩家体长） */
  autoEat: 0.62,
  /** 每关触发肉鸽三选一的体长里程碑 */
  draftMilestones: [120, 165, 215, 265] as readonly number[],
};

export const BUBBLE = {
  cd: 0.17,
  speed: 820,
  radius: 11,
  life: 1.3,
  shrink: 0.975,
};

/** 吞噬成长：线性 + 平方，吃大鱼收益明显更高 */
export const GROWTH = { lin: 0.062, quad: 0.00038 };

/** 各鱼种解锁所需的玩家体长 */
export const UNLOCK = { silver: 96, hunter: 124, armored: 150, brood: 172, giant: 205 };

/** 大地图鱼群上限（2800×1800 海域可容纳更丰满的生态群落） */
export const CAPS: Record<FishKind, number> = {
  prey: 22, silver: 9, hunter: 6, armored: 4, brood: 3, giant: 4, boss: 2,
  puffer: 1, eel: 1, leech: 1, koi: 1, jelly: 1, squid: 1,
};

/** 场上同时存活的特殊生态鱼上限，防止视觉过载 */
export const MAX_ACTIVE_SPECIAL_FISH = 3;

/** 同一时刻普通大鱼最大并发红前摇令牌数，防止大地图被齐射合围 */
export const MAX_CONCURRENT_ATTACKS = 2;

export const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
