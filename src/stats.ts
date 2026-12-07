import { PLAYER } from './config';
import type { ElementId } from './elements';
import type { Fish } from './fish';

export type BuffTag = 'bubble' | 'dash' | 'devour' | 'defense' | 'element' | 'ecology';
export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'cursed' | 'duo';

/**
 * 玩家可被肉鸽词条与流派羁绊乘算 / 加算的全部战斗属性表。
 * 主循环所有判定只读 PlayerStats，并受 R1 软上限体系约束，防后期永动无敌。
 */
export interface PlayerStats {
  devourRatio: number;
  autoEatRatio: number;
  counterDevourBonus: number;
  counterShrinkBonus: number;

  moveSpeedMul: number;
  maxHpFlat: number;
  maxHpMul: number;
  dmgTakenMul: number;
  scoreBonusMul: number;

  dashSpeedMul: number;
  dashTimeMul: number;
  dashCdMul: number;
  dashArmorBreak: number;

  bubbleCdMul: number;
  bubbleSpeedMul: number;
  bubbleSizeMul: number;
  bubbleCount: number;
  bubbleSpreadRad: number;
  bubbleShrinkMul: number;
  bubblePierce: number;
  bubbleKnockback: number;
  bubbleInterrupt: boolean;

  growthMul: number;
  healMul: number;

  // S4 状态与特殊鱼联动
  debuffDurMul: number;
  specialBuffDurMul: number;
  specialDebuffDurMul: number;
  knockbackResist: number;
  stunResist: number;
  venomPower: number;
  heavyScaleCounter: boolean;

  // 既有扩容词条属性
  bubbleSlowSec: number;
  bubbleSlowStrength: number;
  slowTargetBonus: number;
  bubbleHomingRate: number;
  bubbleLifeMul: number;
  bubbleCritChance: number;
  dashEndInvuln: number;
  dashVortexRadius: number;
  dashVortexLevel: number;
  thunderWakeCount: number;
  overhealShieldCap: number;
  comboWindowBonus: number;
  comboMovePerStack: number;
  comboFirePerStack: number;
  comboScoreBonus: number;
  predatorFrenzySec: number;
  predatorFrenzyBonus: number;
  invulnBonusSec: number;
  regenShieldPeriod: number;
  regenShieldAmt: number;
  regenHpPerSec: number;
  crisisThreshold: number;
  crisisLevel: number;

  // R4-R5 66卡池新增进阶流派属性（元素异变 / 生态猎杀 / 深度变体）
  elemSwitchNovaCount: number;
  omniCounterEvery: number;
  arcChainTargets: number;
  acidDeathCloud: boolean;
  solarBurnRate: number;
  counteredReflect: number;
  specialSpawnMul: number;
  specialCapBonus: number;
  dualSpecialBonus: number;
  eliteBountyActive: boolean;
  reefAmbushLevel: number;
  currentMastery: boolean;
  bubbleBoomerang: boolean;
  bubbleExplodeRadius: number;
  chargeShotSec: number;
  dashDecoySec: number;
  dashRamExtend: number;
  vengeanceHealMul: number;
  hitboxScale: number;
  shieldBreakBurst: boolean;

  // R4-R5 12 张禁忌诅咒卡属性（强收益 + 真实代价）
  bloodFuelCost: number;
  noShieldCurse: boolean;
  starveBleedSec: number;
  cursedEliteBonus: number;
  ccImmunePassive: boolean;
  telegraphHunterBonus: number;
  cursedEnemyBoost: number;
  cursedEnemyDmgMul: number;
  invulnPenaltySec: number;
  perpetualPoison: boolean;

  // R4-R5 8 张双卡超进化标志（Duo Evolutions）
  duoSwarmHoming: boolean;
  duoFrostAcidNova: boolean;
  duoElectroDash: boolean;
  duoGluttonPull: boolean;
  duoStormEye: boolean;
  duoPrismSmite: boolean;
  duoFortressBreak: boolean;
  duoDoomBeam: boolean;

  // R4 6 大流派羁绊等级（0=未激活, 1=2件套, 2=4件套, 3=6件套）
  synergyBubbleTier: number;
  synergyDashTier: number;
  synergyDevourTier: number;
  synergyDefenseTier: number;
  synergyElementTier: number;
  synergyEcologyTier: number;
}

export function createBaseStats(): PlayerStats {
  return {
    devourRatio: PLAYER.devourRatio,
    autoEatRatio: PLAYER.autoEat,
    counterDevourBonus: 0.2,
    counterShrinkBonus: 0.5,

    moveSpeedMul: 1,
    maxHpFlat: 0,
    maxHpMul: 1,
    dmgTakenMul: 1,
    scoreBonusMul: 1,

    dashSpeedMul: 1,
    dashTimeMul: 1,
    dashCdMul: 1,
    dashArmorBreak: 0,

    bubbleCdMul: 1,
    bubbleSpeedMul: 1,
    bubbleSizeMul: 1,
    bubbleCount: 1,
    bubbleSpreadRad: 0,
    bubbleShrinkMul: 1,
    bubblePierce: 0,
    bubbleKnockback: 0,
    bubbleInterrupt: false,

    growthMul: 1,
    healMul: 1,

    debuffDurMul: 1,
    specialBuffDurMul: 1,
    specialDebuffDurMul: 1,
    knockbackResist: 1,
    stunResist: 1,
    venomPower: 0,
    heavyScaleCounter: false,

    bubbleSlowSec: 0,
    bubbleSlowStrength: 0,
    slowTargetBonus: 0,
    bubbleHomingRate: 0,
    bubbleLifeMul: 1,
    bubbleCritChance: 0,
    dashEndInvuln: 0,
    dashVortexRadius: 0,
    dashVortexLevel: 0,
    thunderWakeCount: 0,
    overhealShieldCap: 0,
    comboWindowBonus: 0,
    comboMovePerStack: 0,
    comboFirePerStack: 0,
    comboScoreBonus: 0,
    predatorFrenzySec: 0,
    predatorFrenzyBonus: 0,
    invulnBonusSec: 0,
    regenShieldPeriod: 0,
    regenShieldAmt: 0,
    regenHpPerSec: 0,
    crisisThreshold: 0,
    crisisLevel: 0,

    elemSwitchNovaCount: 0,
    omniCounterEvery: 0,
    arcChainTargets: 0,
    acidDeathCloud: false,
    solarBurnRate: 0,
    counteredReflect: 0,
    specialSpawnMul: 1,
    specialCapBonus: 0,
    dualSpecialBonus: 0,
    eliteBountyActive: false,
    reefAmbushLevel: 0,
    currentMastery: false,
    bubbleBoomerang: false,
    bubbleExplodeRadius: 0,
    chargeShotSec: 0,
    dashDecoySec: 0,
    dashRamExtend: 0,
    vengeanceHealMul: 1,
    hitboxScale: 1,
    shieldBreakBurst: false,

    bloodFuelCost: 0,
    noShieldCurse: false,
    starveBleedSec: 0,
    cursedEliteBonus: 0,
    ccImmunePassive: false,
    telegraphHunterBonus: 0,
    cursedEnemyBoost: 1,
    cursedEnemyDmgMul: 1,
    invulnPenaltySec: 0,
    perpetualPoison: false,

    duoSwarmHoming: false,
    duoFrostAcidNova: false,
    duoElectroDash: false,
    duoGluttonPull: false,
    duoStormEye: false,
    duoPrismSmite: false,
    duoFortressBreak: false,
    duoDoomBeam: false,

    synergyBubbleTier: 0,
    synergyDashTier: 0,
    synergyDevourTier: 0,
    synergyDefenseTier: 0,
    synergyElementTier: 0,
    synergyEcologyTier: 0,
  };
}

/** 钩子回调函数可安全调用的战斗宿主接口 */
export interface CombatHost {
  readonly stats: PlayerStats;
  readonly playerX: number;
  readonly playerY: number;
  readonly playerFacing: number;
  readonly playerElement: ElementId;
  spawnExtraBubble(opts: {
    x: number;
    y: number;
    angle: number;
    speed?: number;
    life?: number;
    scale?: number;
    knockback?: number;
    shrinkMul?: number;
    tint?: number;
  }): void;
  spawnRadialBubbles(x: number, y: number, count: number, opts?: {
    speed?: number;
    life?: number;
    scale?: number;
    knockback?: number;
    shrinkMul?: number;
    tint?: number;
  }): void;
  refundDashCd(ratio: number): void;
  grantSpeedBoost(mul: number, duration: number): void;
  applyAcid(fish: Fish, duration: number, shrinkPerSec: number): void;
  applyFishSlow(fish: Fish, duration: number, slowMul: number): void;
  pullPreyToPlayer(radius: number, weakenBig: boolean): void;
  grantPredatorFrenzy(duration: number, shrinkBonus: number): void;
  interruptFish(fish: Fish, staggerSec: number, withHitstop?: boolean): boolean;
  knockbackFish(fish: Fish, angle: number, force: number): void;
  arcLightning(from: Fish, targets: number, dmgMul: number): void;
  clearNearbyHazards(x: number, y: number, radius: number): number;
  smiteNearestEnemies(count: number): void;
  triggerFrostAcidNova(fish: Fish): void;
  grantShield(amount: number, cap: number): void;
  popText(x: number, y: number, text: string, color?: string, size?: number): void;
  ringFx(x: number, y: number, fromR: number, toR: number, tint: number, dur?: number): void;
}

export interface BubbleHitCtx {
  host: CombatHost;
  fish: Fish;
  hitX: number;
  hitY: number;
  bulletAngle: number;
  countered: boolean;
  wasTelegraph: boolean;
  stacks: number;
}

export interface DashStartCtx {
  host: CombatHost;
  x: number;
  y: number;
  dir: number;
  stacks: number;
}

export interface DevourCtx {
  host: CombatHost;
  fish: Fish;
  wasBoss: boolean;
  growthGain: number;
  switchedElement: boolean;
  stacks: number;
}

export interface DamagedCtx {
  host: CombatHost;
  attacker: Fish | null;
  damage: number;
  biting: boolean;
  stacks: number;
}

export interface HookHandlers {
  onBubbleHit?: (ctx: BubbleHitCtx) => void;
  onDashStart?: (ctx: DashStartCtx) => void;
  onDevour?: (ctx: DevourCtx) => void;
  onDamaged?: (ctx: DamagedCtx) => void;
}
