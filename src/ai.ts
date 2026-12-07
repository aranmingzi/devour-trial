import Phaser from 'phaser';
import { ARENA, SPECS, isSpecialFish } from './config';
import type { DifficultyConfig, EliteAffix, ThreatTierInfo } from './difficulty';
import { ELEMENT_META, ELEMENTS, ElementId, counterOf, doesCounter } from './elements';
import { Fish, faceAngle } from './fish';
import { blockingReef, canSwim, steerAroundReefs, steerToward } from './fishMotion';
import { Fx } from './fx';
import { sfx } from './sfx';
import type { HitEffects } from './status';
import type { BossMechanicId, StageConfig } from './stages';
import type { SeaWorld } from './world';

export type HazardKind =
  | 'magma'
  | 'spore'
  | 'dart'
  | 'venom_dart'
  | 'reflect'
  | 'leech_orb'
  | 'ink'
  | 'homing_mine'
  | 'sniper_dart'
  | 'blazing_trail'
  | 'thorn_needle'
  | 'scramble_orb'
  | 'cage_mine';

export interface AiHost {
  p: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    len: number;
    hp: number;
    maxHp: number;
    element: ElementId;
    invuln: number;
    dashT: number;
  };
  readonly isPlayerDashInvuln: boolean;
  fish: Fish[];
  bosses: Fish[];
  world: SeaWorld;
  fx: Fx;
  stageNum: number;
  stageCfg: StageConfig;
  difficulty: DifficultyConfig;
  threat: ThreatTierInfo;
  bloodScentT: number;
  tauntActive: boolean;
  maxAttackTokens: number;
  getDevourThreshold(f: Fish): number;
  getEffectiveDevourRatio(f: Fish): number;
  isDevourable(f: Fish): boolean;
  spawnAt(kind: Fish['kind'], at?: { x: number; y: number }, elem?: ElementId, allowElite?: boolean, forceAffix?: EliteAffix): Fish;
  spawnHazardOrb(x: number, y: number, angle: number, speed: number, dmg: number, kind: HazardKind, fxExtra?: HitEffects): void;
  spawnBossStrike(x: number, y: number, radius: number, fuseSec: number, dmg: number): void;
  shatterPlayerShield(ratio: number, antiHealSec: number): void;
  hurtPlayer(rawDmg: number, attacker: Fish | null, biting: boolean, srcX?: number, srcY?: number, fxOpts?: HitEffects): void;
  pullPlayer(vx: number, vy: number): void;
  alertPack(src: Fish, radius: number): void;
  removeFish(f: Fish): void;
  shakeCamera(ms: number, intensity: number): void;
  showBanner(text: string, color: string, ms: number, y?: number): void;
  /** Boss 全面升级宿主回调（双生分裂 / 捕食进化 / 号令鱼群 / 幻象 / 属性反转 / 回血） */
  splitBoss(parent: Fish): Fish | null;
  bossDevourFish(boss: Fish, prey: Fish): void;
  spawnBossMirage(boss: Fish, angleOffset: number): void;
  scramblePlayerElement(bossElem: ElementId): void;
  healBossHp(boss: Fish, amount: number): void;
  empowerNearbyFish(boss: Fish, radius: number, dur: number): number;
}

const TAIL_SLAM_RADIUS = 215;
const VORTEX_RADIUS = 385;
const VORTEX_HIT_RADIUS = 175;
export const BOSS_VORTEX_RADIUS = 780;
export const BOSS_VORTEX_HIT_RADIUS = 440;
export const BEAM_RANGE = 1680;
export const BEAM_HALF_W = 41;

export function isTelegraphState(state: Fish['state']): boolean {
  return (
    state === 'telegraph' ||
    state === 'dart_telegraph' ||
    state === 'tail_telegraph' ||
    state === 'vortex_telegraph' ||
    state === 'spore_telegraph' ||
    state === 'nova_telegraph' ||
    state === 'spiral_telegraph' ||
    state === 'beam_telegraph' ||
    state === 'cross_beam_telegraph' ||
    state === 'mines_telegraph' ||
    state === 'barrage_telegraph' ||
    state === 'quake_telegraph' ||
    state === 'sniper_telegraph' ||
    state === 'blink_telegraph' ||
    state === 'boss_split_cast' ||
    state === 'boss_blink_telegraph' ||
    state === 'feast_telegraph' ||
    state === 'pack_roar_telegraph' ||
    state === 'thorn_telegraph' ||
    state === 'cage_telegraph' ||
    state === 'scramble_telegraph' ||
    state === 'mirage_telegraph' ||
    state === 'puff_telegraph' ||
    state === 'shock_telegraph' ||
    state === 'frost_telegraph' ||
    state === 'ink_telegraph'
  );
}

export function hasBossMechanic(host: AiHost, m: BossMechanicId): boolean {
  return host.stageCfg.bossMechanics.includes(m);
}

/** 霸主短暂绝对无敌判定（登场威压 / 爆发熔断 / 裂变蜕变 / 帝王强袭） */
export function isBossInvulnerable(f: Fish): boolean {
  return f.kind === 'boss' && !f.devourable && !f.isMirage && (f.bossInvulnT > 0 || f.state === 'boss_split_cast');
}

/** 霸主吞鱼进化等级（Lv.0 → Lv.5）全属性增益曲线 */
export function getBossEvoMetrics(f: Fish): {
  lv: number;
  moveMul: number;
  cdMul: number;
  dmgMul: number;
  rangeMul: number;
} {
  const lv = Phaser.Math.Clamp(f.bossEvoLevel, 0, 5);
  return {
    lv,
    moveMul: 1 + lv * 0.08,
    cdMul: Math.max(0.68, 1 - lv * 0.06),
    dmgMul: 1 + lv * 0.08,
    rangeMul: lv >= 3 ? 1.15 : 1.0,
  };
}

/** 统计当前正在占用攻击令牌的普通大鱼数量（随威胁等级动态扩展，防盲目齐射） */
export function countNormalAttackTokens(fish: Fish[]): number {
  let n = 0;
  for (const f of fish) {
    if (
      !f.dead &&
      f.kind !== 'boss' &&
      f.kind !== 'prey' &&
      f.kind !== 'silver' &&
      !isSpecialFish(f.kind) &&
      isTelegraphState(f.state)
    ) {
      n++;
    }
  }
  return n;
}

function countSilverDartTelegraphs(fish: Fish[]): number {
  let n = 0;
  for (const f of fish) {
    if (!f.dead && f.kind === 'silver' && f.state === 'dart_telegraph') n++;
  }
  return n;
}

export function countActiveMajorBossMoves(bosses: Fish[], exclude: Fish): number {
  let n = 0;
  for (const b of bosses) {
    if (b === exclude || b.dead || b.isMirage) continue;
    if (
      b.state === 'cross_beam_telegraph' ||
      b.state === 'cross_beam_sweep' ||
      b.state === 'beam_telegraph' ||
      b.state === 'beam_sweep' ||
      b.state === 'vortex_telegraph' ||
      b.state === 'quake_telegraph' ||
      b.state === 'cage_telegraph'
    ) {
      n++;
    }
  }
  return n;
}

export function hasAffix(f: Fish, id: EliteAffix): boolean {
  return f.affix === id || f.secondAffix === id;
}

/** 霸主霸体判定：登场初始霸体、无敌/反伤/晶壁、全部大招与重冲期间、以及二阶段起全程常驻霸体 */
export function isBossSuperArmor(f: Fish): boolean {
  if (f.kind !== 'boss' || f.devourable || f.state === 'weak' || f.isMirage) return false;
  if (f.phase2Triggered || f.superArmorT > 0 || f.bossInvulnT > 0 || f.thornReflectT > 0 || f.elemBarrierT > 0) return true;
  if (f.state === 'lunge' || f.state === 'feast_lunge' || (f.state === 'telegraph' && f.charge)) return true;
  return (
    f.state === 'nova_telegraph' ||
    f.state === 'spiral_telegraph' ||
    f.state === 'spiral_cast' ||
    f.state === 'beam_telegraph' ||
    f.state === 'beam_sweep' ||
    f.state === 'cross_beam_telegraph' ||
    f.state === 'cross_beam_sweep' ||
    f.state === 'mines_telegraph' ||
    f.state === 'vortex_telegraph' ||
    f.state === 'barrage_telegraph' ||
    f.state === 'barrage_cast' ||
    f.state === 'quake_telegraph' ||
    f.state === 'boss_split_cast' ||
    f.state === 'boss_blink_telegraph' ||
    f.state === 'feast_telegraph' ||
    f.state === 'pack_roar_telegraph' ||
    f.state === 'thorn_telegraph' ||
    f.state === 'sacrifice_cast' ||
    f.state === 'cage_telegraph' ||
    f.state === 'scramble_telegraph' ||
    f.state === 'mirage_telegraph'
  );
}

/** 普通大鱼连吃 CC 后进入 4s「霸体反扑」；受海皇号令强化的大鱼亦附带短暂霸体 */
export function isEnemyCcUnstoppable(f: Fish): boolean {
  return isBossSuperArmor(f) || f.ccUnstoppableT > 0;
}

/** 霸主低血量狂暴曲线（叠加孤王狂暴与满级吞鱼激怒）：最高移速 +65%+、攻频冷却最低 0.38× */
export function getBossRageMetrics(f: Fish): {
  missingRatio: number;
  moveMul: number;
  cdMul: number;
  teleMul: number;
  lungeMul: number;
  ragePct: number;
} {
  if (f.kind !== 'boss' || f.bossMaxHp <= 0 || f.devourable) {
    return { missingRatio: 0, moveMul: 1, cdMul: 1, teleMul: 1, lungeMul: 1, ragePct: 0 };
  }
  const missingRatio = Phaser.Math.Clamp(1 - f.bossHp / f.bossMaxHp, 0, 1);
  const loneBonus = f.loneKingEnraged ? 0.25 : 0;
  const frenzyBonus = f.bossFrenzyT > 0 ? 0.28 : 0;
  const moveMul = 1 + missingRatio * 0.65 + loneBonus + frenzyBonus;
  const cdMul = Math.max(0.38, (1 - missingRatio * 0.58) * (f.loneKingEnraged ? 0.78 : 1) * (f.bossFrenzyT > 0 ? 0.8 : 1));
  const teleMul = Math.max(0.58, 1 - missingRatio * 0.38);
  const lungeMul = 1 + missingRatio * 0.34 + loneBonus * 0.6;
  const ragePct = Math.round(missingRatio * 65 + loneBonus * 100);
  return { missingRatio, moveMul, cdMul, teleMul, lungeMul, ragePct };
}

function attackCdFor(host: AiHost, f: Fish, baseCd: number): number {
  const affixMul = hasAffix(f, 'frenzied') ? 0.68 : 1.0;
  const empMul = f.empoweredT > 0 ? 0.74 : 1.0;
  return (
    baseCd *
    host.difficulty.attackCdMul *
    host.threat.cdMul *
    host.stageCfg.mapBuff.globalCdMul *
    host.stageCfg.enemyCdScale *
    affixMul *
    empMul
  );
}

function telegraphFor(host: AiHost, f: Fish, baseTele: number): number {
  const affixMul = hasAffix(f, 'swift') ? 0.78 : hasAffix(f, 'frenzied') ? 0.88 : 1.0;
  const empMul = f.empoweredT > 0 ? 0.84 : 1.0;
  const stageTeleMul = Math.max(0.76, 1 - (host.stageNum - 1) * 0.05);
  return Math.max(0.24, baseTele * host.difficulty.telegraphMul * stageTeleMul * affixMul * empMul);
}

function dmgFor(f: Fish, baseDmg: number): number {
  let m = hasAffix(f, 'frenzied') ? 1.35 : 1.0;
  if (f.empoweredT > 0) m *= 1.3;
  return Math.round(baseDmg * m);
}

export function speedMulFor(f: Fish): number {
  const affixMul = hasAffix(f, 'swift') ? 1.28 : hasAffix(f, 'frenzied') ? 1.1 : 1.0;
  const empMul = f.empoweredT > 0 ? 1.35 : 1.0;
  const unstoppableMul = f.ccUnstoppableT > 0 ? 1.14 : 1.0;
  const chillMul =
    f.slowT > 0 && !isBossSuperArmor(f)
      ? f.ccUnstoppableT > 0
        ? 1 - (1 - f.slowMul) * 0.45
        : f.slowMul
      : 1.0;
  return affixMul * empMul * unstoppableMul * chillMul;
}

/** R2 速度提前量预判瞄准（随关卡提升预判精度，打破纯绕圈无伤逃课） */
function leadAimAngle(host: AiHost, f: Fish, projSpd: number): number {
  const p = host.p;
  const d = Math.hypot(p.x - f.spr.x, p.y - f.spr.y);
  const leadFactor = host.stageNum <= 1 ? 0.35 : host.stageNum === 2 ? 0.62 : 0.85;
  const t = Phaser.Math.Clamp(d / Math.max(220, projSpd), 0.08, 0.58) * leadFactor;
  return Math.atan2(p.y + p.vy * t - f.spr.y, p.x + p.vx * t - f.spr.x);
}

/** R2 反制词缀附带命中载荷（瘴疫禁疗 / 过载破盾） */
export function buildAffixHitFx(f: Fish): HitEffects | undefined {
  const fx: HitEffects = {};
  let any = false;
  if (hasAffix(f, 'antiheal')) { fx.antiHealSec = 4.5; any = true; }
  if (hasAffix(f, 'breaker')) { fx.shieldBreakMul = 2.5; any = true; }
  return any ? fx : undefined;
}

const PURSUIT_MEMORY = 3.6;
const PACK_MEMORY = 4.2;
const LAST_SEEN_REACHED =60;

export function canPursuePlayer(f: Fish): boolean {
  switch (f.kind) {
    case 'silver':
    case 'hunter':
    case 'giant':
    case 'armored':
    case 'brood':
    case 'eel':
    case 'leech':
    case 'squid': return !f.devourable;
    default: return false;
  }
}

export function canCallPack(f: Fish): boolean {
  return f.kind === 'hunter' || f.kind === 'giant' || f.kind === 'armored' || f.kind === 'brood';
}

/** 目击、呼援或被打时只记录此刻的位置；鱼丢失视野后不会跟踪玩家实时坐标。 */
export function markPlayerTarget(host: AiHost, f: Fish, memory = PACK_MEMORY): boolean {
  const acquired = !f.aggro;
  f.aggro = true;
  f.aggroLostT = Math.max(f.aggroLostT, memory);
  f.lastSeenX = host.p.x;
  f.lastSeenY = host.p.y;
  f.preyTarget = null;
  if (acquired) f.alertT = 0.8;
  return acquired;
}

function clearPlayerTarget(f: Fish) {
  f.aggro = false;
  f.aggroLostT = 0;
  f.mobbing = false;
  f.alertT = 0;
}

export function seePlayer(host: AiHost, f: Fish): boolean {
  return !blockingReef(host.world, f.spr.x, f.spr.y, host.p.x, host.p.y);
}

function updatePursuit(host: AiHost, f: Fish, dt: number, dist: number, canAcquire: boolean, sight: boolean, memory = PURSUIT_MEMORY, leashScale = 1): boolean {
  const p = host.p;
  const spec = SPECS[f.kind];
  const blood = host.bloodScentT > 0 || p.hp < p.maxHp * 0.45 ? 1.35 : 1;
  const taunt = host.tauntActive ? 1.55 : 1;
  const notice = (f.isShrineGuard ? 980 : spec.aggroRange) * blood * taunt;
  const leash = Math.max(notice, (f.isShrineGuard ? 1540 : spec.leashRange) * leashScale);
  if (!f.aggro) {
    if (canAcquire && sight && dist <= notice) {
      markPlayerTarget(host, f, memory);
      if (canCallPack(f)) {
        sfx.alert();
        host.alertPack(f, 565);
      }
    }
  } else if (sight && dist <= leash) {
    f.aggroLostT = Math.max(memory, f.aggroLostT - dt);
    f.lastSeenX = p.x;
    f.lastSeenY = p.y;
  } else {
    f.aggroLostT -= dt;
    if (f.aggroLostT <= 0 || Math.hypot(f.lastSeenX - f.spr.x, f.lastSeenY - f.spr.y) < LAST_SEEN_REACHED) {
      clearPlayerTarget(f);
    }
  }
  return f.aggro && sight && dist <= leash;
}

/** 远距离抢直线；侧翼只在近距离出现，急转/冲刺时也不会瞄到屏幕外。 */
export function chasePlayer(host: AiHost, f: Fish, dt: number, live: boolean, speed: number, turn = 1.1, flank = 0) {
  const { p, world } = host;
  if (!live) {
    steerAroundReefs(world, f, f.lastSeenX, f.lastSeenY, speed, dt, turn);
    return;
  }
  const dx = p.x - f.spr.x, dy = p.y - f.spr.y;
  const dist = Math.hypot(dx, dy);
  const lead = Math.min(0.46, dist / 750);
  const side = flank * Phaser.Math.Clamp((420 - dist) / 220, 0, 1);
  const sx = Phaser.Math.Clamp(p.vx * lead, -165, 165) - dy / Math.max(1, dist) * side;
  const sy = Phaser.Math.Clamp(p.vy * lead, -165, 165) + dx / Math.max(1, dist) * side;
  steerAroundReefs(world, f, p.x + sx, p.y + sy, speed, dt, turn);
}

/** 防堆叠分离力 + 幼鱼群游（Boids）+ 礁石绕行 */
export function applySteeringForces(host: AiHost, f: Fish, dt: number) {
  if (!canSwim(f)) {
    return;
  }

  let sepX = 0;
  let sepY = 0;
  let cohX = 0;
  let cohY = 0;
  let aliX = 0;
  let aliY = 0;
  let flockN = 0;

  for (const other of host.fish) {
    if (other === f || other.dead) continue;
    const dx = f.spr.x - other.spr.x;
    const dy = f.spr.y - other.spr.y;
    const d2 = dx * dx + dy * dy;

    const minSep = f.radius + other.radius + (f.kind === 'prey' ? 14 : 34);
    if (d2 > 0.01 && d2 < minSep * minSep) {
      const d = Math.sqrt(d2);
      const push = (minSep - d) / minSep;
      sepX += (dx / d) * push;
      sepY += (dy / d) * push;
    }

    if (f.kind === 'prey' && other.kind === 'prey' && !f.broodParent && !f.mobbing && f.wallEscapeT <= 0 && d2 < 170 * 170 && d2 > 400) {
      cohX += other.spr.x;
      cohY += other.spr.y;
      aliX += other.vx;
      aliY += other.vy;
      flockN++;
    }
  }

  // 脱困时仍保留分离力，但别让大鱼把幼鱼持续推回同一堵墙。
  const sepStrength = (f.kind === 'prey' ? 120 : 210) * (f.wallEscapeT > 0 ? 0.25 : 1);
  f.vx += sepX * sepStrength * dt;
  f.vy += sepY * sepStrength * dt;

  if (flockN > 0) {
    const cx = cohX / flockN - f.spr.x;
    const cy = cohY / flockN - f.spr.y;
    const cd = Math.hypot(cx, cy) || 1;
    f.vx += (cx / cd) * 44 * dt + (aliX / flockN - f.vx) * 0.9 * dt;
    f.vy += (cy / cd) * 44 * dt + (aliY / flockN - f.vy) * 0.9 * dt;
  }

  const avoid = host.world.getObstacleAvoidance(f.spr.x, f.spr.y, f.radius, f.vx, f.vy);
  if (avoid.ax !== 0 || avoid.ay !== 0) {
    f.vx += avoid.ax * 380 * dt;
    f.vy += avoid.ay * 380 * dt;
  }

  const cur = host.world.getCurrentForceAt(f.spr.x, f.spr.y);
  if (cur.inCurrent) {
    f.vx += cur.fx * 0.45 * dt;
    f.vy += cur.fy * 0.45 * dt;
  }
}

function fleeFrom(f: Fish, dt: number, dx: number, dy: number, mul: number) {
  const d = Math.hypot(dx, dy) || 1;
  let ax = -dx / d;
  let ay = -dy / d;

  if (f.kind === 'silver') {
    f.zigzagT -= dt;
    if (f.zigzagT <= 0) {
      f.zigzagT = Phaser.Math.FloatBetween(0.6, 1.0);
      f.flankSign = -f.flankSign;
    }
    const tx = -ay * f.flankSign * 0.62;
    const ty = ax * f.flankSign * 0.62;
    ax += tx;
    ay += ty;
  }

  f.state = 'flee';
  steerToward(f, f.spr.x + ax * 180, f.spr.y + ay * 180, f.speed * speedMulFor(f) * mul, dt, 1.2);
}

function wanderTerritory(f: Fish, dt: number) {
  f.wanderAngle += Phaser.Math.FloatBetween(-1.5, 1.5) * dt;
  let tx = Math.cos(f.wanderAngle) * 160;
  let ty = Math.sin(f.wanderAngle) * 160;

  const hdx = f.homeX - f.spr.x;
  const hdy = f.homeY - f.spr.y;
  const hd = Math.hypot(hdx, hdy);
  if (hd > 420) {
    tx += (hdx / hd) * 140;
    ty += (hdy / hd) * 140;
  }

  f.state = 'wander';
  steerToward(f, f.spr.x + tx, f.spr.y + ty, f.speed * speedMulFor(f) * 0.62, dt, 0.9);
}

/** 生态链互食：未锁定玩家的大鱼会顺路追吃视野内小鱼并成长 */
function tryEcosystemHunt(host: AiHost, f: Fish, dt: number): boolean {
  if (f.kind !== 'hunter' && f.kind !== 'giant' && f.kind !== 'armored') return false;

  if (f.preyTarget && (f.preyTarget.dead || f.preyTarget.len >= f.len * 0.65)) {
    f.preyTarget = null;
  }
  if (!f.preyTarget) {
    let best: Fish | null = null;
    let bestD2 = 300 * 300;
    for (const c of host.fish) {
      if (c === f || c.dead || c.broodParent) continue;
      const edibleKind = c.kind === 'prey' || (f.kind === 'giant' && c.kind === 'silver');
      if (!edibleKind || c.len >= f.len * 0.62) continue;
      const d2 = (c.spr.x - f.spr.x) ** 2 + (c.spr.y - f.spr.y) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = c;
      }
    }
    f.preyTarget = best;
  }

  const tgt = f.preyTarget;
  if (!tgt) return false;

  const dx = tgt.spr.x - f.spr.x;
  const dy = tgt.spr.y - f.spr.y;
  const d = Math.hypot(dx, dy);
  if (d > 380) {
    f.preyTarget = null;
    return false;
  }

  f.state = 'chase';
  steerAroundReefs(host.world, f, tgt.spr.x, tgt.spr.y, f.speed * 1.05, dt);
  if (d < f.radius + tgt.radius * 0.85 && !blockingReef(host.world, f.spr.x, f.spr.y, tgt.spr.x, tgt.spr.y)) {
    f.len = Math.min(f.spawnLen * 1.12, f.len + 7);
    host.fx.burst(tgt.spr.x, tgt.spr.y, 6, 0xffbe6b, { speed: 150, life: 0.35, size: 0.22 });
    host.fx.pop(f.spr.x, f.spr.y - f.radius - 16, '捕食!', '#ffd080', 14);
    host.removeFish(tgt);
    f.preyTarget = null;
  }
  return true;
}

/** 幼鱼（Prey）食人鱼式集群啄咬判定：附近同伴 >=3 / 玩家残血 / 母鱼护卫幼鱼 */
function countPreyPackNearPlayer(host: AiHost, px: number, py: number): number {
  let n = 0;
  for (const o of host.fish) {
    if (o.dead || o.kind !== 'prey') continue;
    if (Math.hypot(o.spr.x - px, o.spr.y - py) < SPECS.prey.aggroRange) n++;
  }
  return n;
}

/** 普通敌鱼 AI：全员反击（幼鱼群啄/银鳍水针）+ 视野索敌/呼救/血腥味 + 差异化新招 */
export function updateNormalFishAI(host: AiHost, f: Fish, dt: number, dist: number, dx: number, dy: number) {
  const p = host.p;
  const spec = SPECS[f.kind];
  const spdMul = speedMulFor(f) * host.stageCfg.mapBuff.globalMoveMul * host.stageCfg.enemySpeedScale;

  // 育雏母鱼定期产狂暴护卫小鱼
  if (f.kind === 'brood' && !f.devourable && f.state !== 'stagger') {
    f.broodCd -= dt;
    if (f.broodCd <= 0 && host.fish.length < 42) {
      f.broodCd = Phaser.Math.FloatBetween(4.5, 6.1) * host.threat.cdMul;
      const count = f.len < f.spawnLen - 6 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const bx = Phaser.Math.Clamp(f.spr.x + Math.cos(ang) * (f.radius + 26), ARENA.x0 + 60, ARENA.x1 - 60);
        const by = Phaser.Math.Clamp(f.spr.y + Math.sin(ang) * (f.radius + 26), ARENA.y0 + 60, ARENA.y1 - 60);
        const fry = host.spawnAt('prey', { x: bx, y: by }, i === 0 ? counterOf(f.element) : f.element);
        fry.broodParent = f;
        fry.broodAge = 0;
        fry.mobbing = true;
      }
      host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 1.8, 0xff9ed2, 340);
      host.fx.pop(f.spr.x, f.spr.y - f.radius - 18, '放出狂暴幼鱼!', '#ffc2e5', 15);
    }
  }

  if (f.affixCd > 0) f.affixCd = Math.max(0, f.affixCd - dt);
  if (f.trailCd > 0) f.trailCd = Math.max(0, f.trailCd - dt);

  // R2 炽焰 / 瘴疫精英在追击或扑咬时沿途留下封路灼烧/毒孢尾迹
  if (!f.devourable && f.aggro && f.trailCd <= 0 && (f.state === 'chase' || f.state === 'lunge')) {
    if (hasAffix(f, 'blazing')) {
      f.trailCd = f.state === 'lunge' ? 0.22 : 0.62;
      host.spawnHazardOrb(f.spr.x, f.spr.y, f.facing + Math.PI, 28, dmgFor(f, 18), 'blazing_trail', buildAffixHitFx(f));
    } else if (hasAffix(f, 'antiheal')) {
      f.trailCd = 1.05;
      host.spawnHazardOrb(f.spr.x, f.spr.y, f.facing + Math.PI, 42, dmgFor(f, 14), 'spore', buildAffixHitFx(f));
    }
  }

  if (f.state === 'stagger') {
    f.timer -= dt;
    f.mobbing = false;
    f.beamSpr?.setVisible(false);
    f.vx *= Math.max(0, 1 - 5 * dt);
    f.vy *= Math.max(0, 1 - 5 * dt);
    if (f.timer <= 0) f.state = f.devourable ? 'flee' : 'wander';
    return;
  }

  // ---------- 攻击前摇与执行状态 ----------
  switch (f.state) {
    case 'telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);

      const lead = f.kind === 'hunter' ? 0.28 : 0;
      const aimX = p.x + p.vx * lead - f.spr.x;
      const aimY = p.y + p.vy * lead - f.spr.y;
      const want = Math.atan2(aimY, aimX);
      const turnRate = f.kind === 'prey' ? 4.5 : 2.5;
      const diff = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - f.lockAngle), -turnRate * dt, turnRate * dt);
      f.lockAngle += diff;
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.lockAngle);

      if (f.timer <= 0) {
        f.state = 'lunge';
        f.timer = spec.lunge;
        const lSpd = spec.lungeSpeed * (f.lungeCombo > 0 ? 1.0 : 1.05) * (f.affix === 'swift' ? 1.15 : 1) * host.stageCfg.enemySpeedScale;
        f.vx = Math.cos(f.lockAngle) * lSpd;
        f.vy = Math.sin(f.lockAngle) * lSpd;
      }
      return;
    }

    case 'dart_telegraph': {
      // 银鳍远程游击水针弹前摇（R2 速度提前量预判 + 高关多发封位扇射）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 4.5 * dt);
      f.vy *= Math.max(0, 1 - 4.5 * dt);
      const projSpd = 540 * host.difficulty.projSpeedMul * host.threat.projMul * host.stageCfg.enemyProjScale;
      const want = leadAimAngle(host, f, projSpd);
      f.lockAngle = want;
      f.facing = want;
      faceAngle(f.spr, want);
      if (f.timer <= 0) {
        const isVenomDart = f.element === 'venom' || host.stageNum >= 2;
        const dartDmg = dmgFor(f, isVenomDart ? 14 : 13);
        const dartKind: HazardKind = isVenomDart ? 'venom_dart' : 'dart';
        const offsets =
          host.stageNum >= 3 || hasAffix(f, 'frenzied')
            ? [-0.15, 0, 0.15]
            : host.stageNum >= 2
              ? [-0.1, 0.1]
              : [0];
        const afx = buildAffixHitFx(f);
        for (const off of offsets) {
          host.spawnHazardOrb(f.spr.x, f.spr.y, f.lockAngle + off, projSpd, dartDmg, dartKind, afx);
        }
        sfx.dart();
        host.fx.cone(f.spr.x, f.spr.y, f.lockAngle, 4, isVenomDart ? 0x7eff7a : 0x99e8ff, { speed: 140, life: 0.22, size: 0.16 });
        f.state = 'flee';
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'sniper_telegraph': {
      // R2 狙击精英：远距拉出细红激光瞄准线，锁定后射出 1080 px/s 高速穿透水枪
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 7 * dt);
      f.vy *= Math.max(0, 1 - 7 * dt);
      const sniperSpd = 1080 * host.difficulty.projSpeedMul * host.stageCfg.enemyProjScale;
      const want = leadAimAngle(host, f, sniperSpd);
      const diff = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - f.lockAngle), -2.4 * dt, 2.4 * dt);
      f.lockAngle += diff;
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.lockAngle);
      if (f.beamSpr) {
        const len = host.world.raycastRockDistance(f.spr.x, f.spr.y, f.lockAngle, 980);
        if (f.beamSpr.texture.key !== 'beam-warn') f.beamSpr.setTexture('beam-warn');
        f.beamSpr
          .setVisible(true)
          .setPosition(f.spr.x, f.spr.y)
          .setRotation(f.lockAngle)
          .setDisplaySize(len, 18)
          .setAlpha(0.76 + 0.24 * Math.sin(f.timer * 32));
      }
      if (f.timer <= 0) {
        f.beamSpr?.setVisible(false);
        const afx = buildAffixHitFx(f) ?? {};
        host.spawnHazardOrb(f.spr.x, f.spr.y, f.lockAngle, sniperSpd, dmgFor(f, 26), 'sniper_dart', {
          ...afx,
          knockback: 380,
          shieldBreakMul: Math.max(1.5, afx.shieldBreakMul ?? 1.5),
        });
        sfx.beamFire();
        host.fx.cone(f.spr.x, f.spr.y, f.lockAngle, 7, 0xff5775, { speed: 240, life: 0.28, size: 0.24, spread: 0.45 });
        f.state = 'recover';
        f.timer = 0.45;
        f.affixCd = 4.6 * host.stageCfg.enemyCdScale;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'blink_telegraph': {
      // R2 闪现精英：紫光预警后瞬移至玩家移动方向前方截击，专治高速放风筝
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 7 * dt);
      f.vy *= Math.max(0, 1 - 7 * dt);
      if (f.timer <= 0) {
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 2.2, 0xd975ff, 300);
        f.spr.x = f.blinkX;
        f.spr.y = f.blinkY;
        const ang = Math.atan2(p.y - f.spr.y, p.x - f.spr.x);
        f.facing = ang;
        f.lockAngle = ang;
        faceAngle(f.spr, ang);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 2.2, f.radius * 0.5, 0xd975ff, 320);
        host.fx.burst(f.spr.x, f.spr.y, 12, 0xf3c4ff, { speed: 220, life: 0.36, size: 0.24, blend: true });
        sfx.elemShift();
        f.affixCd = 5.4 * host.stageCfg.enemyCdScale;
        f.state = 'telegraph';
        f.timer = 0.34;
        f.telegraphTotal = 0.34;
        sfx.warn();
      }
      return;
    }

    case 'tail_telegraph': {
      // 巨兽尾拍震荡环（超强击退 760，撞礁石触发撞石震荡眩晕）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 7 * dt);
      f.vy *= Math.max(0, 1 - 7 * dt);
      if (f.timer <= 0) {
        sfx.tailSlam();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.7, TAIL_SLAM_RADIUS, 0xff5d73, 420);
        host.fx.burst(f.spr.x, f.spr.y, 18, 0xff8fa3, { speed: 300, life: 0.48, size: 0.3 });
        host.shakeCamera(190, 0.009);
        if (dist <= TAIL_SLAM_RADIUS + p.len * 0.32 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(dmgFor(f, spec.biteDmg), f, true, f.spr.x, f.spr.y, {
            ...(buildAffixHitFx(f) ?? {}),
            knockback: 760,
            label: '尾拍重击退！',
          });
        }
        f.state = 'recover';
        f.timer = spec.recover;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'vortex_telegraph': {
      // 巨兽深海漩涡吸力（持续拉扯，终爆内圈附带 0.65s 麻痹眩晕）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 7 * dt);
      f.vy *= Math.max(0, 1 - 7 * dt);
      if (dist <= VORTEX_RADIUS && dist > 32) {
        const pull = (1 - dist / VORTEX_RADIUS) * 175 + 165;
        const dirToGiant = Math.atan2(f.spr.y - p.y, f.spr.x - p.x);
        const factor = p.dashT > 0 ? 0.25 : 1.0;
        host.pullPlayer(Math.cos(dirToGiant) * pull * factor * dt, Math.sin(dirToGiant) * pull * factor * dt);
      }
      f.spiralTickT -= dt;
      if (f.spiralTickT <= 0) {
        f.spiralTickT = 0.28;
        host.fx.ring(f.spr.x, f.spr.y, VORTEX_RADIUS * 0.85, f.radius * 0.8, 0x57c7ff, 300);
        host.fx.burst(f.spr.x, f.spr.y, 5, 0x7ef2ff, { speed: 90, life: 0.3, size: 0.18 });
      }
      if (f.timer <= 0) {
        sfx.tailSlam();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, VORTEX_HIT_RADIUS, 0xff5d73, 380);
        host.shakeCamera(160, 0.008);
        if (dist <= VORTEX_HIT_RADIUS + p.len * 0.32 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(dmgFor(f, spec.biteDmg), f, true, f.spr.x, f.spr.y, {
            ...(buildAffixHitFx(f) ?? {}),
            knockback: 460,
            stunSec: 0.65,
          });
        }
        f.state = 'recover';
        f.timer = spec.recover;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'spore_telegraph': {
      // 育雏母鱼缓速黏液泡
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.facing = Math.atan2(dy, dx);
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        const baseA = Math.atan2(dy, dx);
        const sp = 340 * host.difficulty.projSpeedMul * host.threat.projMul * host.stageCfg.enemyProjScale;
        const dmg = dmgFor(f, 15);
        for (const off of [-0.28, 0, 0.28]) {
          host.spawnHazardOrb(f.spr.x, f.spr.y, baseA + off, sp, dmg, 'spore');
        }
        sfx.shoot();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 1.6, 0xe8489c, 320);
        f.state = 'recover';
        f.timer = 0.78;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'puff_telegraph': {
      // 毒刺河豚鼓胀前摇
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        f.state = 'puffed';
        f.puffed = true;
        f.everPuffed = true;
        f.puffHits = 0;
        f.timer = 3.4;
        f.spr.setTexture('fish-puffer-inflated');
        sfx.pufferInflate();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.1, 0xc8ff57, 360);
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 22, '毒刺鼓胀! 水泡打泄气', '#d8ff7a', 15);
      }
      return;
    }

    case 'puffed': {
      // 河豚鼓胀态：慢漂，触碰反弹+毒，时间到自动泄气
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 3.5 * dt);
      f.vy *= Math.max(0, 1 - 3.5 * dt);
      if (f.timer <= 0) {
        f.puffed = false;
        f.spr.setTexture('fish-puffer');
        f.state = 'recover';
        f.timer = spec.recover;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'shock_telegraph': {
      // 疾电雷鳗放电环前摇
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        const shockR = 195;
        sfx.stun();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, shockR, 0x5cf0ff, 380);
        host.fx.burst(f.spr.x, f.spr.y, 16, 0x7ef2ff, { speed: 260, life: 0.4, size: 0.26, blend: true });
        if (dist <= shockR + p.len * 0.3 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(24, f, true, f.spr.x, f.spr.y, {
            knockback: 390,
            stunSec: 0.6,
          });
        }
        f.state = 'recover';
        f.timer = spec.recover;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'frost_telegraph': {
      // 幽渊冰水母寒霜脉冲环前摇
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        const frostR = 215;
        sfx.nova();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, frostR, 0x99f2ff, 420);
        host.fx.burst(f.spr.x, f.spr.y, 14, 0xc8fcff, { speed: 220, life: 0.45, size: 0.25, blend: true });
        if (dist <= frostR + p.len * 0.3 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(20, f, false, f.spr.x, f.spr.y, {
            knockback: 280,
            slowSec: 2.8,
            slowStrength: 0.46,
          });
        }
        f.state = 'recover';
        f.timer = spec.recover;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'ink_telegraph': {
      // 幽墨乌贼三连墨汁喷射 + 反向喷射撤退
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.facing = Math.atan2(dy, dx);
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        const baseA = Math.atan2(dy, dx);
        const sp = 390 * host.difficulty.projSpeedMul * host.threat.projMul * host.stageCfg.enemyProjScale;
        for (const off of [-0.26, 0, 0.26]) {
          host.spawnHazardOrb(f.spr.x, f.spr.y, baseA + off, sp, 16, 'ink');
        }
        // 反冲喷墨后撤
        f.vx = -Math.cos(baseA) * 340;
        f.vy = -Math.sin(baseA) * 340;
        sfx.shoot();
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.4, f.radius * 1.8, 0xb97aff, 340);
        f.state = 'recover';
        f.timer = spec.recover;
        f.attackCd = attackCdFor(host, f, spec.attackCd);
      }
      return;
    }

    case 'lunge': {
      f.timer -= dt;
      if (f.timer <= 0) {
        // 猎手二连折返突袭！
        if (f.kind === 'hunter' && f.lungeCombo > 0 && !f.devourable && dist < 430 && seePlayer(host, f) &&
          countNormalAttackTokens(host.fish) < host.maxAttackTokens) {
          f.lungeCombo--;
          f.state = 'telegraph';
          const tele = telegraphFor(host, f, 0.34);
          f.timer = tele;
          f.telegraphTotal = tele;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
          return;
        }
        f.state = 'recover';
        f.timer = spec.recover;
        if (f.kind === 'armored') {
          f.exposedT = spec.recover;
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 20, '破绽! 绕后打', '#7ef2ff', 16);
        }
      }
      return;
    }

    case 'recover': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 4.2 * dt);
      f.vy *= Math.max(0, 1 - 4.2 * dt);
      if (f.timer <= 0) {
        f.state = 'wander';
        // 修复：严格遵循各鱼种 spec.attackCd，不再统一覆写为 1.1~1.9
        f.attackCd = attackCdFor(host, f, spec.attackCd * Phaser.Math.FloatBetween(0.9, 1.1));
      }
      return;
    }
  }

  // 幼鱼只有抱团、护卫或遇到残血小鱼时主动攻击；短暂散开不立刻散伙。
  if (f.kind === 'prey') {
    const escort = (!!f.broodParent && f.broodAge < 3.2) || f.empoweredT > 0;
    const canMob = escort || (p.len < 168 && (f.aggro || p.hp < p.maxHp * 0.45 ||
      (dist < spec.aggroRange && countPreyPackNearPlayer(host, p.x, p.y) >= 3)));
    if (!canMob) clearPlayerTarget(f);
    const sight = canMob && (f.aggro || dist < (escort ? 560 : spec.aggroRange) * 1.35) && seePlayer(host, f);
    if (escort && !f.aggro && dist < 560 && sight) markPlayerTarget(host, f, 2.4);
    const live = canMob && updatePursuit(host, f, dt, dist, true, sight, 2.4, escort ? 1.2 : 1);
    f.mobbing = f.aggro;
    if (f.mobbing) {
      if (live && dist < 140 && f.attackCd <= 0) {
        f.state = 'telegraph';
        const tele = telegraphFor(host, f, spec.telegraph);
        f.timer = tele;
        f.telegraphTotal = tele;
        f.lockAngle = Math.atan2(dy, dx);
        return;
      }
      f.state = 'chase';
      chasePlayer(host, f, dt, live, f.speed * 1.53 * spdMul, 1.25);
    } else if (dist < 250) fleeFrom(f, dt, dx, dy, 1.28);
    else wanderTerritory(f, dt);
    return;
  }

  // 可吞噬的大鱼和游击鱼不再接收目标；始终保留反击与吞噬窗口。
  if (f.devourable && canCallPack(f)) {
    clearPlayerTarget(f);
    fleeFrom(f, dt, dx, dy, 0.92);
    return;
  }
  const tracks = canPursuePlayer(f);
  if (!tracks) clearPlayerTarget(f);
  const sight = tracks && (f.aggro || dist <= (f.isShrineGuard ? 980 : spec.aggroRange) * 2.1) && seePlayer(host, f);
  const live = tracks && updatePursuit(host, f, dt, dist, true, sight);

  // 银鳍先主动靠近水针射程，开火后仍会拉开距离，保留游击定位。
  if (f.kind === 'silver') {
    if (live && dist < 540 && dist > 155 && f.attackCd <= 0 && countSilverDartTelegraphs(host.fish) < 2) {
      f.state = 'dart_telegraph';
      const tele = telegraphFor(host, f, spec.telegraph);
      f.timer = tele;
      f.telegraphTotal = tele;
      f.lockAngle = Math.atan2(dy, dx);
      return;
    }
    if (dist < 245 || (f.devourable && dist < 350)) fleeFrom(f, dt, dx, dy, 1.14);
    else if (f.aggro) {
      f.state = 'chase';
      if (live && dist < 455) {
        const a = Math.atan2(dy, dx) + 1.28 * f.flankSign;
        steerAroundReefs(host.world, f, f.spr.x + Math.cos(a) * 180, f.spr.y + Math.sin(a) * 180, f.speed * 1.14 * spdMul, dt, 1.15);
      } else chasePlayer(host, f, dt, live, f.speed * 1.32 * spdMul, 1.2);
    } else wanderTerritory(f, dt);
    return;
  }

  // ---------- S3 6 种特殊生态鱼专属行为 ----------
  if (isSpecialFish(f.kind)) {
    if (f.kind === 'koi') {
      // 黄金锦鲤：高速沿洋流逃逸，限时遁走
      if (dist < 380) fleeFrom(f, dt, dx, dy, 1.24);
      else wanderTerritory(f, dt);
      return;
    }

    if (f.kind === 'puffer') {
      if (dist < 185 && !f.puffed && f.attackCd <= 0 && !f.devourable) {
        f.state = 'puff_telegraph';
        const tele = telegraphFor(host, f, spec.telegraph);
        f.timer = tele;
        f.telegraphTotal = tele;
        sfx.warn();
        return;
      }
      if (f.devourable && dist < 260) fleeFrom(f, dt, dx, dy, 1.05);
      else wanderTerritory(f, dt);
      return;
    }

    if (f.kind === 'eel') {
      if (live && dist < 210 && f.attackCd <= 0) {
        f.state = 'shock_telegraph';
        const tele = telegraphFor(host, f, spec.telegraph);
        f.timer = tele;
        f.telegraphTotal = tele;
        sfx.warn();
        return;
      }
      if (f.devourable) fleeFrom(f, dt, dx, dy, 1.12);
      else if (f.aggro) {
        f.state = 'chase';
        f.zigzagT += dt;
        chasePlayer(host, f, dt, live, f.speed * 1.24 * spdMul, 1.2, 88 * Math.sin(f.phase + f.zigzagT * 4));
      } else wanderTerritory(f, dt);
      return;
    }

    if (f.kind === 'leech') {
      if (f.devourable) {
        fleeFrom(f, dt, dx, dy, 1.08);
        return;
      }
      if (live && dist < 195 && f.attackCd <= 0) {
        f.state = 'telegraph';
        const tele = telegraphFor(host, f, spec.telegraph);
        f.timer = tele;
        f.telegraphTotal = tele;
        f.lockAngle = Math.atan2(dy, dx);
        sfx.warn();
        return;
      }
      if (f.aggro) {
        f.state = 'chase';
        chasePlayer(host, f, dt, live, f.speed * 1.25 * spdMul, 1.15);
      } else wanderTerritory(f, dt);
      return;
    }

    if (f.kind === 'jelly') {
      if (!f.devourable && dist < 225 && f.attackCd <= 0) {
        f.state = 'frost_telegraph';
        const tele = telegraphFor(host, f, spec.telegraph);
        f.timer = tele;
        f.telegraphTotal = tele;
        sfx.warn();
        return;
      }
      if (f.devourable && dist < 260) fleeFrom(f, dt, dx, dy, 0.92);
      else wanderTerritory(f, dt);
      return;
    }

    if (f.kind === 'squid') {
      if (live && dist < 440 && dist > 110 && f.attackCd <= 0) {
        f.state = 'ink_telegraph';
        const tele = telegraphFor(host, f, spec.telegraph);
        f.timer = tele;
        f.telegraphTotal = tele;
        f.lockAngle = Math.atan2(dy, dx);
        sfx.warn();
        return;
      }
      if (dist < 220 || f.devourable) fleeFrom(f, dt, dx, dy, 1.12);
      else if (f.aggro) {
        f.state = 'chase';
        chasePlayer(host, f, dt, live, f.speed * 1.22 * spdMul, 1.1, f.flankSign * 85);
      } else wanderTerritory(f, dt);
      return;
    }
  }

  if (!f.aggro) {
    if (!tryEcosystemHunt(host, f, dt)) wanderTerritory(f, dt);
    return;
  }
  f.state = 'chase';
  const closingMul = f.kind === 'hunter' ? 1.29 : f.kind === 'armored' ? 1.30 : 1.26;

  // ---------- R2 反制精英主动招式（闪现截击 / 远距狙击激光） ----------
  if (!f.devourable && f.affixCd <= 0 && live) {
    if (hasAffix(f, 'sniper') && dist > 320 && dist < 960) {
      f.state = 'sniper_telegraph';
      f.timer = 0.78;
      f.telegraphTotal = 0.78;
      f.lockAngle = leadAimAngle(host, f, 1080);
      sfx.warn();
      host.fx.pop(f.spr.x, f.spr.y - f.radius - 24, '狙击锁定!', '#ff5775', 16);
      return;
    }
    if (hasAffix(f, 'blinker') && dist > 300 && dist < 680) {
      const pSpd = Math.hypot(p.vx, p.vy);
      const fwd = pSpd > 40 ? Math.atan2(p.vy, p.vx) : Math.atan2(p.y - f.spr.y, p.x - f.spr.x);
      const bx = Phaser.Math.Clamp(p.x + Math.cos(fwd) * 240, ARENA.x0 + 100, ARENA.x1 - 100);
      const by = Phaser.Math.Clamp(p.y + Math.sin(fwd) * 240, ARENA.y0 + 100, ARENA.y1 - 100);
      if (host.world.isPositionClearOfRocks(bx, by, f.radius + 14)) {
        f.blinkX = bx;
        f.blinkY = by;
        f.state = 'blink_telegraph';
        f.timer = 0.48;
        f.telegraphTotal = 0.48;
        host.fx.ring(bx, by, 18, 66, 0xd975ff, 460);
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 24, '闪现截击!', '#e2a3ff', 16);
        sfx.warn();
        return;
      }
    }
  }

  // ---------- 攻击决策（动态攻击令牌上限约束） ----------
  const canTakeToken = live && f.attackCd <= 0 && countNormalAttackTokens(host.fish) < host.maxAttackTokens;
  if (canTakeToken) {
    if (f.kind === 'giant') {
      if (dist < f.radius + 170) {
        f.state = 'tail_telegraph';
        const tele = telegraphFor(host, f, 0.88);
        f.timer = tele;
        f.telegraphTotal = tele;
        sfx.warn();
        return;
      }
      if (dist >= 175 && dist <= 375 && Math.random() < 0.65) {
        f.state = 'vortex_telegraph';
        const tele = telegraphFor(host, f, 1.05);
        f.timer = tele;
        f.telegraphTotal = tele;
        f.spiralTickT = 0;
        sfx.vortex();
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 22, '深海漩涡!', '#7ef2ff', 16);
        return;
      }
    }

    if (f.kind === 'brood' && dist < 440 && dist > 135) {
      f.state = 'spore_telegraph';
      const tele = telegraphFor(host, f, 0.62);
      f.timer = tele;
      f.telegraphTotal = tele;
      f.lockAngle = Math.atan2(dy, dx);
      sfx.warn();
      return;
    }

    const engage = f.kind === 'giant' ? f.len * 0.95 + 80 : f.kind === 'armored' ? 290 : f.len * 0.9 + 75;
    if (dist < engage) {
      f.state = 'telegraph';
      const tele = telegraphFor(host, f, spec.telegraph);
      f.timer = tele;
      f.telegraphTotal = tele;
      f.lockAngle = Math.atan2(dy, dx);
      if (f.kind === 'hunter') {
        const dblChance = f.affix === 'frenzied' ? 1.0 : host.stageNum >= 2 ? 0.72 : 0.55;
        f.lungeCombo = Math.random() < dblChance ? 1 : 0;
      } else {
        f.lungeCombo = 0;
      }
      sfx.warn();
      return;
    }
  }

  // ---------- M2-2 属性趋避 + M3-3 差异化追击走位 ----------
  const playerCountersMe = doesCounter(p.element, f.element);
  const nearCrossEat = playerCountersMe && f.len <= p.len * (host.getEffectiveDevourRatio(f) + 0.14);

  if (live && nearCrossEat && dist < 245) {
    const a = Math.atan2(-dy, -dx) + 0.85 * f.flankSign;
    steerToward(f, f.spr.x + Math.cos(a) * 180, f.spr.y + Math.sin(a) * 180, f.speed * spdMul * 0.98, dt, 1.0);
  } else if (live && f.kind === 'brood' && dist < 275) {
    const a = Math.atan2(-dy, -dx) + 0.95 * f.flankSign;
    steerToward(f, f.spr.x + Math.cos(a) * 180, f.spr.y + Math.sin(a) * 180, f.speed * 1.15 * spdMul, dt);
  } else {
    const flank = f.kind === 'hunter' ? 95 * f.flankSign : 0;
    chasePlayer(host, f, dt, live, f.speed * closingMul * spdMul, f.kind === 'hunter' ? 1.2 : 1.05, flank);
  }
}

export { updateBossAI } from './bossAi';
