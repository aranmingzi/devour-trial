import Phaser from 'phaser';
import { ARENA, SPECS } from './config';
import type { EliteAffix } from './difficulty';
import { ELEMENT_META, ELEMENTS, counterOf, doesCounter } from './elements';
import { Fish, faceAngle } from './fish';
import { steerToward } from './fishMotion';
import { sfx } from './sfx';
import {
  AiHost,
  BEAM_HALF_W,
  BEAM_RANGE,
  BOSS_VORTEX_HIT_RADIUS,
  BOSS_VORTEX_RADIUS,
  HazardKind,
  chasePlayer,
  countActiveMajorBossMoves,
  getBossEvoMetrics,
  getBossRageMetrics,
  hasBossMechanic,
  isBossSuperArmor,
  seePlayer,
  speedMulFor,
} from './ai';

function findFeastTarget(host: AiHost, f: Fish, maxRange = 780): Fish | null {
  let best: Fish | null = null;
  let bestScore = -Infinity;
  for (const o of host.fish) {
    if (o.dead || o.kind === 'boss' || o.isMirage || o.len >= f.len * 0.65) continue;
    const d = Math.hypot(o.spr.x - f.spr.x, o.spr.y - f.spr.y);
    if (d > maxRange) continue;
    // 优先捕食大鱼/特殊鱼与近距猎物
    const value = o.len * 1.8 - d * 0.45;
    if (value > bestScore) {
      bestScore = value;
      best = o;
    }
  }
  return best;
}

function positionTether(spr: Phaser.GameObjects.Image, x0: number, y0: number, x1: number, y1: number, width: number, tint: number, alpha: number) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(12, Math.hypot(dx, dy));
  spr
    .setVisible(true)
    .setPosition(x0, y0)
    .setRotation(Math.atan2(dy, dx))
    .setDisplaySize(len, width)
    .setTint(tint)
    .setAlpha(alpha);
}

/**
 * 关底霸主全面升级 AI（Phase B1–B4）：
 * - 全关通用：高血量/移速/射程 + 爆发熔断无敌 + 50% 双生分裂(双 Boss + 殉爆孤王) + 吞鱼进化(Lv.1–5)
 * - 逐关累积叠加：海皇号令 / 暗流瞬移 / 荆棘反伤壳 / 炽焰尾迹 / 逆属性免疫壁垒 / 活体献祭 / 周期净化 / 浮雷牢笼 / 三连瞬斩 / 幽影幻象 / 强制属性反转 / 周期无敌强袭
 */
export function updateBossAI(host: AiHost, f: Fish, dt: number, dist: number, dx: number, dy: number) {
  const p = host.p;

  // ---------- 幽影幻象极简快速路径（碰水泡即碎，仅冲锋咬人一次） ----------
  if (f.isMirage) {
    f.mirageLife -= dt;
    const want = Math.atan2(dy, dx);
    if (f.mirageLife > 1.7) {
      const diff = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - f.lockAngle), -2.2 * dt, 2.2 * dt);
      f.lockAngle += diff;
    }
    const sp = 940 * Math.min(1.25, host.stageCfg.enemySpeedScale);
    f.vx = Math.cos(f.lockAngle) * sp;
    f.vy = Math.sin(f.lockAngle) * sp;
    f.facing = f.lockAngle;
    faceAngle(f.spr, f.facing);
    f.state = 'lunge';
    if (f.mirageLife <= 0) {
      host.fx.burst(f.spr.x, f.spr.y, 12, 0x9ef0ff, { speed: 200, life: 0.35, size: 0.24 });
      host.removeFish(f);
    }
    return;
  }

  // ---------- 霸主全套计时器推进 ----------
  if (f.superArmorT > 0) f.superArmorT = Math.max(0, f.superArmorT - dt);
  if (f.superArmorPopCd > 0) f.superArmorPopCd = Math.max(0, f.superArmorPopCd - dt);
  if (f.bossInvulnT > 0) f.bossInvulnT = Math.max(0, f.bossInvulnT - dt);
  if (f.burstGateCd > 0) f.burstGateCd = Math.max(0, f.burstGateCd - dt);
  if (f.burstWinT > 0) {
    f.burstWinT = Math.max(0, f.burstWinT - dt);
    if (f.burstWinT <= 0) f.burstDmgAccum = 0;
  }
  if (f.thornReflectT > 0) f.thornReflectT = Math.max(0, f.thornReflectT - dt);
  if (f.thornCd > 0) f.thornCd = Math.max(0, f.thornCd - dt);
  if (f.thornRetaliateCd > 0) f.thornRetaliateCd = Math.max(0, f.thornRetaliateCd - dt);
  if (f.elemBarrierT > 0) f.elemBarrierT = Math.max(0, f.elemBarrierT - dt);
  if (f.elemBarrierCd > 0) f.elemBarrierCd = Math.max(0, f.elemBarrierCd - dt);
  if (f.statusPurgeCd > 0) f.statusPurgeCd = Math.max(0, f.statusPurgeCd - dt);
  if (f.overloadInvulnCd > 0) f.overloadInvulnCd = Math.max(0, f.overloadInvulnCd - dt);
  if (f.feastCd > 0) f.feastCd = Math.max(0, f.feastCd - dt);
  if (f.bossFrenzyT > 0) f.bossFrenzyT = Math.max(0, f.bossFrenzyT - dt);
  if (f.packRoarCd > 0) f.packRoarCd = Math.max(0, f.packRoarCd - dt);
  if (f.blinkCd > 0) f.blinkCd = Math.max(0, f.blinkCd - dt);
  if (f.sacrificeCd > 0) f.sacrificeCd = Math.max(0, f.sacrificeCd - dt);
  if (f.cageCd > 0) f.cageCd = Math.max(0, f.cageCd - dt);
  if (f.scrambleCd > 0) f.scrambleCd = Math.max(0, f.scrambleCd - dt);
  if (f.mirageCd > 0) f.mirageCd = Math.max(0, f.mirageCd - dt);

  if (isBossSuperArmor(f) && f.slowT > 0) {
    f.slowT = 0;
    f.slowMul = 1;
  }

  // 非猎食/献祭状态立刻收起辅助连接射线与锁定标记
  if (f.state !== 'feast_telegraph') f.bossFeastMarkSpr?.setVisible(false);
  if (f.state !== 'feast_telegraph' && f.state !== 'sacrifice_cast') {
    for (const s of f.bossSiphonSprs) s.setVisible(false);
  }

  const rage = getBossRageMetrics(f);
  const evo = getBossEvoMetrics(f);
  const cdMul =
    (f.phase2Triggered ? 0.76 : 1.0) *
    rage.cdMul *
    evo.cdMul *
    host.difficulty.attackCdMul *
    host.stageCfg.mapBuff.globalCdMul *
    host.stageCfg.enemyCdScale;
  const projMul =
    host.difficulty.projSpeedMul *
    host.threat.projMul *
    host.stageCfg.enemyProjScale *
    (1 + rage.missingRatio * 0.24 + evo.lv * 0.04);
  const dmgScale = evo.dmgMul;
  const beamRange = Math.round(BEAM_RANGE * evo.rangeMul);
  const beamW = Math.round(82 * (evo.lv >= 3 ? 1.12 : 1));

  // ---------- 霸主吞噬周围鱼群升级（登场无敌期与第1关不触发被动误吞，防开局瞬间血量膨胀） ----------
  if (
    !f.devourable &&
    f.bossInvulnT <= 0 &&
    host.stageNum >= 2 &&
    f.state !== 'weak' &&
    f.state !== 'boss_split_cast' &&
    f.state !== 'feast_telegraph' &&
    f.state !== 'sacrifice_cast' &&
    hasBossMechanic(host, 'feast_evo')
  ) {
    for (let i = 0; i < host.fish.length; i++) {
      const o = host.fish[i];
      if (
        o.dead ||
        o.kind === 'boss' ||
        o.isMirage ||
        o === f.feastTarget ||
        o.empoweredT > 0 ||
        f.sacrificeTargets.includes(o) ||
        o.len >= f.len * 0.65
      ) {
        continue;
      }
      const d = Math.hypot(o.spr.x - f.spr.x, o.spr.y - f.spr.y);
      if (d <= f.radius * 0.88 + o.radius * 0.72) {
        host.bossDevourFish(f, o);
        break;
      }
    }
  }

  // ---------- 二阶段蜕变 + 50% 血「双生分裂」触发 ----------
  if (!f.phase2Triggered && !f.devourable) {
    const hpProg = f.bossMaxHp > 0 ? (f.bossMaxHp - f.bossHp) / f.bossMaxHp : 0;
    const threshold = host.getDevourThreshold(f);
    const lenProg = (f.spawnLen - f.len) / Math.max(1, f.spawnLen - threshold);
    const prog = Math.max(hpProg, lenProg);
    if (prog >= 0.48) {
      f.phase2Triggered = true;
      f.superArmorT = Math.max(f.superArmorT, 8.0);
      const nextElems = ELEMENTS.filter((e) => e !== f.element && !doesCounter(p.element, e));
      const newElem = nextElems[0] ?? ELEMENTS[(ELEMENTS.indexOf(f.element) + 1) % 3];
      f.element = newElem;
      f.elemSpr.setTexture(ELEMENT_META[newElem].tex);
      const counterElem = counterOf(newElem);
      for (let i = 0; i < 2; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sx = Phaser.Math.Clamp(f.spr.x + Math.cos(ang) * 320, ARENA.x0 + 80, ARENA.x1 - 80);
        const sy = Phaser.Math.Clamp(f.spr.y + Math.sin(ang) * 280, ARENA.y0 + 80, ARENA.y1 - 80);
        host.spawnAt('prey', { x: sx, y: sy }, counterElem);
      }
      // 召唤高速精英护卫压场
      const escortCount = host.stageNum >= 3 ? 2 : 1;
      const escortAffixes: EliteAffix[] = host.stageNum >= 3 ? ['antiheal', 'breaker'] : ['antiheal'];
      for (let i = 0; i < escortCount; i++) {
        const escortAng = Math.atan2(dy, dx) + (i === 0 ? 1.1 : -1.1);
        const ex = Phaser.Math.Clamp(f.spr.x + Math.cos(escortAng) * 260, ARENA.x0 + 90, ARENA.x1 - 90);
        const ey = Phaser.Math.Clamp(f.spr.y + Math.sin(escortAng) * 240, ARENA.y0 + 90, ARENA.y1 - 90);
        host.spawnAt(
          host.stageNum >= 2 ? 'hunter' : 'silver',
          { x: ex, y: ey },
          newElem,
          host.stageNum >= 2,
          host.stageNum >= 2 ? escortAffixes[i % escortAffixes.length] : undefined,
        );
      }
      host.shatterPlayerShield(0.5, 3.5);
      sfx.boss();
      host.shakeCamera(480, 0.012);
      host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 4.0, 0xffc84d, 700);

      // 50% 血双生分裂（仅本体触发一次，裂影永不二次分裂）
      if (!f.isSplitClone && !f.hasSplit && hasBossMechanic(host, 'twin_split')) {
        f.hasSplit = true;
        f.state = 'boss_split_cast';
        f.timer = 1.8;
        f.telegraphTotal = 1.8;
        f.bossInvulnT = Math.max(f.bossInvulnT, 1.85);
        f.beamSpr?.setVisible(false);
        f.beamSpr2?.setVisible(false);
        host.showBanner(
          `${host.stageCfg.bossName} 50% 裂变无敌 · 即将双生分裂！`,
          '#ffe07a',
          2400,
          560,
        );
        return;
      } else {
        host.showBanner(
          `${host.stageCfg.bossName}二阶段常驻霸体 · 破盾咆哮！`,
          ELEMENT_META[newElem].color,
          2200,
          560,
        );
      }
    }
  }

  // ---------- 濒死狂暴（血量 ≤ 32%） ----------
  if (!f.lowHpEnrageTriggered && !f.devourable && f.bossMaxHp > 0 && f.bossHp / f.bossMaxHp <= 0.32) {
    f.lowHpEnrageTriggered = true;
    f.attackCd = Math.min(f.attackCd, 0.25);
    host.shatterPlayerShield(0.5, 3.5);
    sfx.boss();
    host.shakeCamera(420, 0.012);
    host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 4.2, 0xff4d42, 620);
    host.fx.burst(f.spr.x, f.spr.y, 26, 0xffc84d, { speed: 340, life: 0.65, size: 0.36, blend: true });
    host.showBanner(`${f.bossTag || host.stageCfg.bossName}濒死狂暴 · 攻速与移速飙升！`, '#ff9b52', 2000, 560);
  }

  // ---------- 周期被动机制：异常净化 / 逆属性免疫壁垒 / 第5关无敌强袭 ----------
  if (!f.devourable && f.state !== 'weak' && f.state !== 'boss_split_cast') {
    if ((hasBossMechanic(host, 'status_purge') || f.bossEvoLevel >= 2) && f.statusPurgeCd <= 0) {
      f.statusPurgeCd = 12.0;
      if (f.acidT > 0 || f.slowT > 0) {
        f.acidT = 0;
        f.slowT = 0;
        f.slowMul = 1;
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 2.5, 0xd8a4ff, 420);
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 30, '✦ 深渊异常净化！', '#e5c4ff', 17);
      }
    }
    if (hasBossMechanic(host, 'element_barrier') && f.elemBarrierCd <= 0 && f.thornReflectT <= 0 && f.bossInvulnT <= 0) {
      f.elemBarrierT = f.bossEvoLevel >= 4 ? 7.0 : 5.5;
      f.elemBarrierHits = 0;
      f.elemBarrierCd = 15.0;
      const em = ELEMENT_META[f.element];
      host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.8, em.tint, 480);
      host.fx.pop(f.spr.x, f.spr.y - f.radius - 34, `🛡 逆属性免疫！切${ELEMENT_META[counterOf(f.element)].name}破壁`, em.color, 18);
    }
    if (hasBossMechanic(host, 'overload_invuln') && f.phase2Triggered && f.overloadInvulnCd <= 0 && f.bossInvulnT <= 0) {
      f.overloadInvulnCd = 16.0;
      f.bossInvulnT = 2.2;
      host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 3.0, 0xffe888, 520);
      host.fx.pop(f.spr.x, f.spr.y - f.radius - 34, '⛨ 帝王无敌强袭 2.2s!', '#fff0a8', 19);
    }
  }

  // 二阶段岩浆爆发延迟二环毒针补射
  if (!f.devourable && f.novaEchoT > 0) {
    f.novaEchoT -= dt;
    if (f.novaEchoT <= 0) {
      const count = 14;
      const baseA = Math.atan2(dy, dx) + Math.PI / count;
      const step = (Math.PI * 2) / count;
      for (let i = 0; i < count; i++) {
        host.spawnHazardOrb(f.spr.x, f.spr.y, baseA + i * step, 540 * projMul, Math.round(24 * dmgScale), 'venom_dart');
      }
      host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.9, 0x76ff7a, 420);
      sfx.shoot();
    }
  }

  // 定期刷新克制小鱼与捕食生态鱼（带上限护栏，防止长霸主战鱼数失控拖慢帧率）
  if (!f.devourable && !f.isSplitClone) {
    f.summonCd -= dt;
    if (f.summonCd <= 0) {
      f.summonCd = 8.2;
      if (host.fish.length < 36) {
        const counterElem = counterOf(f.element);
        const offsets = [0, 2.1, 4.2];
        offsets.forEach((ang, idx) => {
          if (host.fish.length >= 38) return;
          const sx = Phaser.Math.Clamp(p.x + Math.cos(ang) * 420, ARENA.x0 + 80, ARENA.x1 - 80);
          const sy = Phaser.Math.Clamp(p.y + Math.sin(ang) * 320, ARENA.y0 + 80, ARENA.y1 - 80);
          const el = idx === 0 ? counterElem : ELEMENTS[(ELEMENTS.indexOf(counterElem) + idx) % 3];
          host.spawnAt(idx === 2 && host.fish.length < 28 ? 'silver' : 'prey', { x: sx, y: sy }, el, false);
        });
        host.fx.ring(f.spr.x, f.spr.y, 30, 320, 0xff4d6d, 520);
      }
    }
  }

  if (f.state === 'stagger') {
    f.timer -= dt;
    f.beamSpr?.setVisible(false);
    f.beamSpr2?.setVisible(false);
    f.vx *= Math.max(0, 1 - 5 * dt);
    f.vy *= Math.max(0, 1 - 5 * dt);
    if (f.timer <= 0) f.state = 'recover';
    return;
  }

  if (f.state === 'weak') {
    f.beamSpr?.setVisible(false);
    f.beamSpr2?.setVisible(false);
    f.bossInvulnT = 0;
    f.thornReflectT = 0;
    f.elemBarrierT = 0;
    f.vx *= Math.max(0, 1 - 2.2 * dt);
    f.vy *= Math.max(0, 1 - 2.2 * dt);
    f.facing = Math.atan2(p.y - f.spr.y, p.x - f.spr.x);
    faceAngle(f.spr, f.facing);
    return;
  }

  // ---------- 18 种霸主主动招式状态机 ----------
  switch (f.state) {
    case 'boss_split_cast': {
      // 1.8s 裂变无敌蓄力 → 推开近身玩家并分裂出互补属性裂影 Boss
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 8 * dt);
      f.vy *= Math.max(0, 1 - 8 * dt);
      if (Math.random() < 0.35) {
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.4, f.radius * 2.4, 0xffe07a, 340);
      }
      if (f.timer <= 0) {
        host.splitBoss(f);
        if (dist < 360) {
          const pushAng = Math.atan2(p.y - f.spr.y, p.x - f.spr.x);
          host.pullPlayer(Math.cos(pushAng) * 260, Math.sin(pushAng) * 260);
        }
        f.state = 'recover';
        f.timer = 0.55 * cdMul;
        f.attackCd = 0.9 * cdMul;
      }
      return;
    }

    case 'boss_blink_telegraph': {
      // 暗流折跃瞬间移动（截击/绕礁/三连幽影瞬斩）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 8 * dt);
      f.vy *= Math.max(0, 1 - 8 * dt);
      f.facing = Math.atan2(f.blinkY - f.spr.y, f.blinkX - f.spr.x);
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.4, f.radius * 2.6, 0xd975ff, 340);
        f.spr.x = f.blinkX;
        f.spr.y = f.blinkY;
        const nDx = p.x - f.spr.x;
        const nDy = p.y - f.spr.y;
        const nDist = Math.hypot(nDx, nDy) || 1;
        f.lockAngle = Math.atan2(nDy, nDx);
        f.facing = f.lockAngle;
        faceAngle(f.spr, f.facing);
        sfx.nova();
        host.shakeCamera(220, 0.008);
        host.fx.ring(f.spr.x, f.spr.y, 24, 240, 0xd975ff, 380);
        host.fx.burst(f.spr.x, f.spr.y, 18, 0xe2a8ff, { speed: 290, life: 0.42, size: 0.3, blend: true });
        if (nDist <= 220 + p.len * 0.3 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(Math.round(32 * dmgScale), f, true, f.spr.x, f.spr.y, {
            knockback: 540,
            slowSec: 1.8,
            slowStrength: 0.38,
            label: '暗流瞬袭！',
          });
        }

        if (f.blinkComboLeft > 0) {
          f.blinkComboLeft--;
          const pSpd = Math.hypot(p.vx, p.vy);
          const fwd = pSpd > 40 ? Math.atan2(p.vy, p.vx) : Math.atan2(nDy, nDx) + 0.9;
          f.blinkX = Phaser.Math.Clamp(p.x + Math.cos(fwd) * 250, ARENA.x0 + 130, ARENA.x1 - 130);
          f.blinkY = Phaser.Math.Clamp(p.y + Math.sin(fwd) * 250, ARENA.y0 + 130, ARENA.y1 - 130);
          f.timer = 0.42;
          f.telegraphTotal = 0.42;
          host.fx.ring(f.blinkX, f.blinkY, 22, 92, 0xd975ff, 420);
          sfx.warn();
          return;
        }
        // 三连瞬斩终段落地引爆 3 座涌泉红圈
        if (hasBossMechanic(host, 'triple_blink') && f.bossAction === 'blink') {
          for (let k = 0; k < 3; k++) {
            const a = f.lockAngle + (k - 1) * 1.1;
            const sx = Phaser.Math.Clamp(p.x + Math.cos(a) * 140, ARENA.x0 + 115, ARENA.x1 - 115);
            const sy = Phaser.Math.Clamp(p.y + Math.sin(a) * 140, ARENA.y0 + 115, ARENA.y1 - 115);
            host.spawnBossStrike(sx, sy, 112, 0.85, Math.round(34 * dmgScale));
          }
        }
        // 瞬移落地立刻衔接短前摇扑咬
        f.state = 'telegraph';
        f.charge = false;
        f.timer = Math.max(0.28, 0.38 * rage.teleMul);
        f.telegraphTotal = f.timer;
        f.blinkCd = 7.5 * cdMul;
        sfx.warn();
      }
      return;
    }

    case 'feast_telegraph': {
      // 深渊猎食预警（0.6s 抢食博弈窗口：玩家先吃掉目标鱼可打断进化并令 Boss 踉跄！）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      const tgt = f.feastTarget;
      if (!tgt || tgt.dead) {
        f.feastTarget = null;
        f.bossFeastMarkSpr?.setVisible(false);
        for (const s of f.bossSiphonSprs) s.setVisible(false);
        f.state = 'stagger';
        f.timer = 0.65;
        f.feastCd = 8.0;
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '⚡ 抢食打断进化！', '#9dffb0', 19);
        sfx.interrupt();
        return;
      }
      const fdx = tgt.spr.x - f.spr.x;
      const fdy = tgt.spr.y - f.spr.y;
      f.lockAngle = Math.atan2(fdy, fdx);
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.facing);
      if (f.bossSiphonSprs[0]) {
        positionTether(f.bossSiphonSprs[0], f.spr.x, f.spr.y, tgt.spr.x, tgt.spr.y, 18, 0xff9d42, 0.65 + 0.3 * Math.sin(f.timer * 24));
      }
      if (f.bossFeastMarkSpr) {
        f.bossFeastMarkSpr
          .setVisible(true)
          .setPosition(tgt.spr.x, tgt.spr.y)
          .setScale((tgt.radius * 1.9 + 18) / 96)
          .setRotation(f.timer * 5);
      }
      if (f.timer <= 0) {
        f.bossFeastMarkSpr?.setVisible(false);
        for (const s of f.bossSiphonSprs) s.setVisible(false);
        f.state = 'feast_lunge';
        f.timer = 0.52;
        const sp = 1180 * evo.moveMul * Math.min(1.25, host.stageCfg.enemySpeedScale);
        f.vx = Math.cos(f.lockAngle) * sp;
        f.vy = Math.sin(f.lockAngle) * sp;
        host.fx.cone(f.spr.x, f.spr.y, f.lockAngle, 10, 0xffbe4d, { speed: 240, life: 0.38, size: 0.3, spread: 0.6 });
        sfx.boss();
      }
      return;
    }

    case 'feast_lunge': {
      f.timer -= dt;
      // 猛扑路径顺带吸引 260px 内鱼群（Lv.3 暴食吸鱼）
      if (f.bossEvoLevel >= 3) {
        for (const o of host.fish) {
          if (o.dead || o.kind === 'boss' || o.isMirage || o.len >= f.len * 0.65) continue;
          const odx = f.spr.x - o.spr.x;
          const ody = f.spr.y - o.spr.y;
          const od = Math.hypot(odx, ody) || 1;
          if (od < 280) {
            o.vx += (odx / od) * 620 * dt;
            o.vy += (ody / od) * 620 * dt;
          }
        }
      }
      if (hasBossMechanic(host, 'tide_corrupt')) {
        f.chargeTrailT -= dt;
        if (f.chargeTrailT <= 0) {
          f.chargeTrailT = 0.16;
          host.spawnHazardOrb(f.spr.x, f.spr.y, f.lockAngle + Math.PI, 40, Math.round(20 * dmgScale), 'blazing_trail');
        }
      }
      if (f.timer <= 0) {
        f.feastTarget = null;
        f.feastCd = 9.5 * cdMul;
        f.state = 'recover';
        f.timer = 0.42 * cdMul;
        f.attackCd = 0.85 * cdMul;
      }
      return;
    }

    case 'pack_roar_telegraph': {
      // 海皇号令：780px 声浪强化周围鱼群 8s（移速+35% / 伤害+30% / 攻频+30% / 全员集火）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        const count = host.empowerNearbyFish(f, 780, 8.0);
        // 若周边鱼太少，立刻增援 2 条狂化猎手/银鳍保证号令必有压迫感
        if (count < 3) {
          for (let i = 0; i < 2; i++) {
            const ang = Math.atan2(dy, dx) + (i === 0 ? 1.25 : -1.25);
            const sx = Phaser.Math.Clamp(f.spr.x + Math.cos(ang) * 240, ARENA.x0 + 90, ARENA.x1 - 90);
            const sy = Phaser.Math.Clamp(f.spr.y + Math.sin(ang) * 240, ARENA.y0 + 90, ARENA.y1 - 90);
            const e = host.spawnAt(host.stageNum >= 2 ? 'hunter' : 'silver', { x: sx, y: sy }, f.element, host.stageNum >= 2);
            e.empoweredT = 8.0;
            e.aggro = true;
            e.aggroLostT = 8.0;
          }
        }
        sfx.boss();
        host.shakeCamera(300, 0.009);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, 780, 0xffbe3d, 640);
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 32, '👑 海皇号令 · 鱼群狂化围攻！', '#ffe07a', 20);
        f.packRoarCd = 12.5 * cdMul;
        f.state = 'recover';
        f.timer = 0.45 * cdMul;
        f.attackCd = 1.0 * cdMul;
      }
      return;
    }

    case 'thorn_telegraph': {
      // 荆棘反伤壳（4.0s 反弹尖刺针 + 少量反伤，可用冲撞破甲/蓄力巨泡震碎破防）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        f.thornReflectT = 4.0;
        f.thornCd = 14.5;
        const baseA = Math.atan2(dy, dx);
        for (let i = 0; i < 8; i++) {
          host.spawnHazardOrb(f.spr.x, f.spr.y, baseA + (i * Math.PI * 2) / 8, 560 * projMul, Math.round(20 * dmgScale), 'thorn_needle');
        }
        sfx.nova();
        host.shakeCamera(220, 0.008);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.8, 0xff4268, 460);
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 34, '⚠ 荆棘反伤壳 4s！停火或破甲震碎', '#ff7b9c', 19);
        f.state = 'recover';
        f.timer = 0.35 * cdMul;
        f.attackCd = 0.85 * cdMul;
      }
      return;
    }

    case 'sacrifice_cast': {
      // 活体献祭（2.6s 紫线链接周围最多 3 条鱼持续回血，全部被玩家吃掉则立刻打断！）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      const alive = f.sacrificeTargets.filter((t) => !t.dead);
      f.sacrificeTargets = alive;
      for (let k = 0; k < f.bossSiphonSprs.length; k++) {
        const tgt = alive[k];
        if (tgt) {
          positionTether(f.bossSiphonSprs[k], f.spr.x, f.spr.y, tgt.spr.x, tgt.spr.y, 20, 0xc864ff, 0.72 + 0.24 * Math.sin(f.timer * 18 + k));
        } else {
          f.bossSiphonSprs[k].setVisible(false);
        }
      }
      if (alive.length === 0) {
        f.sacrificeCd = 13.0;
        f.state = 'stagger';
        f.timer = 0.8;
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 30, '⚡ 活体献祭被打断！', '#9dffb0', 19);
        sfx.interrupt();
        return;
      }
      f.spiralTickT -= dt;
      if (f.spiralTickT <= 0) {
        f.spiralTickT = 0.5;
        const healAmt = f.bossMaxHp * 0.024 * alive.length;
        host.healBossHp(f, healAmt);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 2.0, 0xd88cff, 320);
      }
      if (f.timer <= 0) {
        for (const s of f.bossSiphonSprs) s.setVisible(false);
        for (const tgt of alive) {
          if (!tgt.dead) host.bossDevourFish(f, tgt);
        }
        f.sacrificeTargets = [];
        f.sacrificeCd = 14.5 * cdMul;
        f.state = 'recover';
        f.timer = 0.45 * cdMul;
        f.attackCd = 1.0 * cdMul;
      }
      return;
    }

    case 'cage_telegraph': {
      // 深渊浮雷牢笼：以玩家为中心半径 520px 布下 8 枚缓慢收缩的浮雷圆环
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        const count = 8;
        const cageR = 500;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2;
          const mx = Phaser.Math.Clamp(p.x + Math.cos(ang) * cageR, ARENA.x0 + 70, ARENA.x1 - 70);
          const my = Phaser.Math.Clamp(p.y + Math.sin(ang) * cageR, ARENA.y0 + 70, ARENA.y1 - 70);
          const inward = Math.atan2(p.y - my, p.x - mx);
          host.spawnHazardOrb(mx, my, inward, 34, Math.round(28 * dmgScale), 'cage_mine', {
            knockback: 460,
            slowSec: 2.0,
            slowStrength: 0.4,
          });
        }
        sfx.nova();
        host.shakeCamera(240, 0.008);
        host.fx.ring(p.x, p.y, 80, cageR, 0xd975ff, 520);
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 32, '⛓ 深渊浮雷牢笼！破缺口突围', '#e5a8ff', 19);
        f.cageCd = 15.0 * cdMul;
        f.state = 'recover';
        f.timer = 0.45 * cdMul;
        f.attackCd = 1.0 * cdMul;
      }
      return;
    }

    case 'scramble_telegraph': {
      // 强制属性反转脉冲：扇形 5 发棱镜干扰球，命中将玩家元素强切为被 Boss 克制的劣势属性
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.lockAngle = Math.atan2(dy, dx);
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        const count = 5;
        for (let i = 0; i < count; i++) {
          const frac = i / (count - 1) - 0.5;
          host.spawnHazardOrb(f.spr.x, f.spr.y, f.lockAngle + frac * 0.72, 540 * projMul, Math.round(22 * dmgScale), 'scramble_orb');
        }
        sfx.beamFire();
        host.fx.cone(f.spr.x, f.spr.y, f.lockAngle, 10, 0xffe47a, { speed: 260, life: 0.34, size: 0.28, spread: 0.7 });
        f.scrambleCd = 12.5 * cdMul;
        f.state = 'recover';
        f.timer = 0.42 * cdMul;
        f.attackCd = 0.95 * cdMul;
      }
      return;
    }

    case 'mirage_telegraph': {
      // 幽影幻象突袭：放出 2 具侧翼幻影同步三方向扑咬（幻影碰水泡即碎）
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.lockAngle = Math.atan2(dy, dx);
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        host.spawnBossMirage(f, 0.85);
        host.spawnBossMirage(f, -0.85);
        f.mirageCd = 13.5 * cdMul;
        f.state = 'lunge';
        f.charge = false;
        f.timer = SPECS.boss.lunge;
        const sp = SPECS.boss.lungeSpeed * rage.lungeMul * evo.moveMul;
        f.vx = Math.cos(f.lockAngle) * sp;
        f.vy = Math.sin(f.lockAngle) * sp;
        sfx.boss();
        host.fx.pop(f.spr.x, f.spr.y - f.radius - 30, '◈ 幽影三路突袭！', '#9ef0ff', 18);
      }
      return;
    }

    case 'nova_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        const orbCount = host.stageNum >= 3 || f.phase2Triggered ? 16 : 14;
        const baseA = Math.atan2(dy, dx);
        const step = (Math.PI * 2) / orbCount;
        for (let i = 0; i < orbCount; i++) {
          host.spawnHazardOrb(f.spr.x, f.spr.y, baseA + i * step, 470 * projMul, Math.round(30 * dmgScale), 'magma');
        }
        if (f.phase2Triggered) f.novaEchoT = 0.3;
        sfx.nova();
        host.shakeCamera(240, 0.0085);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 3.6, 0xff5242, 540);
        host.fx.burst(f.spr.x, f.spr.y, 24, 0xff8b42, { speed: 320, life: 0.58, size: 0.36, blend: true });
        f.state = 'recover';
        f.timer = 0.52 * cdMul;
        f.attackCd = 1.15 * cdMul;
      }
      return;
    }

    case 'spiral_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      if (f.timer <= 0) {
        f.state = 'spiral_cast';
        f.timer = f.phase2Triggered ? 1.65 : 1.45;
        f.spiralTickT = 0;
        f.spiralAngle = Math.atan2(dy, dx);
        sfx.nova();
      }
      return;
    }

    case 'spiral_cast': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.spiralTickT -= dt;
      if (f.spiralTickT <= 0) {
        f.spiralTickT = Math.max(0.085, 0.125 * rage.teleMul);
        f.spiralAngle += 0.36;
        const arms = f.phase2Triggered || host.stageNum >= 3 ? 4 : 3;
        for (let i = 0; i < arms; i++) {
          const ang = f.spiralAngle + (i * Math.PI * 2) / arms;
          const orbKind: HazardKind = i % 2 === 0 ? 'spore' : 'leech_orb';
          host.spawnHazardOrb(f.spr.x, f.spr.y, ang, 460 * projMul, Math.round(25 * dmgScale), orbKind);
        }
        sfx.shoot();
      }
      if (f.timer <= 0) {
        f.state = 'recover';
        f.timer = 0.52 * cdMul;
        f.attackCd = 1.2 * cdMul;
      }
      return;
    }

    case 'beam_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.facing = f.beamAngle;
      faceAngle(f.spr, f.facing);
      if (f.beamSpr) {
        const len = host.world.raycastRockDistance(f.spr.x, f.spr.y, f.beamAngle, beamRange);
        if (f.beamSpr.texture.key !== 'beam-warn') f.beamSpr.setTexture('beam-warn');
        f.beamSpr
          .setVisible(true)
          .setPosition(f.spr.x, f.spr.y)
          .setRotation(f.beamAngle)
          .setDisplaySize(len, 42)
          .setAlpha(0.55 + 0.4 * Math.sin(f.timer * 24));
      }
      if (f.timer <= 0) {
        f.state = 'beam_sweep';
        f.timer = 1.4;
        sfx.beamFire();
        host.shakeCamera(280, 0.009);
      }
      return;
    }

    case 'beam_sweep': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.beamAngle += f.beamSweepDir * (1.72 + rage.missingRatio * 0.32) * dt;
      f.facing = f.beamAngle;
      faceAngle(f.spr, f.facing);

      const beamLen = host.world.raycastRockDistance(f.spr.x, f.spr.y, f.beamAngle, beamRange);
      if (f.beamSpr) {
        if (f.beamSpr.texture.key !== 'beam-core') f.beamSpr.setTexture('beam-core');
        f.beamSpr
          .setVisible(true)
          .setPosition(f.spr.x, f.spr.y)
          .setRotation(f.beamAngle)
          .setDisplaySize(beamLen, beamW)
          .setAlpha(0.95);
      }

      const cos = Math.cos(f.beamAngle);
      const sin = Math.sin(f.beamAngle);
      const pdx = p.x - f.spr.x;
      const pdy = p.y - f.spr.y;
      const proj = pdx * cos + pdy * sin;
      if (proj >= 0 && proj <= beamLen) {
        const perp = Math.abs(-pdx * sin + pdy * cos);
        if (perp <= BEAM_HALF_W + p.len * 0.34 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(Math.round(42 * dmgScale), f, true, f.spr.x, f.spr.y, {
            knockback: 640,
            stunSec: 0.65,
            shieldBreakMul: 1.8,
          });
        }
      }

      if (f.timer <= 0) {
        f.beamSpr?.setVisible(false);
        if (f.comboFollowup === 'barrage') {
          f.comboFollowup = null;
          f.state = 'barrage_cast';
          f.barrageLeft = 2;
          f.barrageTickT = 0.08;
          f.timer = 0.65;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 24, '连携齐射!', '#ffbe6b', 17);
        } else {
          f.state = 'recover';
          f.timer = 0.56 * cdMul;
          f.attackCd = 1.25 * cdMul;
        }
      }
      return;
    }

    case 'cross_beam_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.facing = f.beamAngle;
      faceAngle(f.spr, f.facing);
      const a1 = f.beamAngle;
      const a2 = f.beamAngle + Math.PI * 0.5;
      const alpha = 0.55 + 0.4 * Math.sin(f.timer * 26);
      if (f.beamSpr) {
        const len1 = host.world.raycastRockDistance(f.spr.x, f.spr.y, a1, beamRange);
        if (f.beamSpr.texture.key !== 'beam-warn') f.beamSpr.setTexture('beam-warn');
        f.beamSpr.setVisible(true).setPosition(f.spr.x, f.spr.y).setRotation(a1).setDisplaySize(len1, 40).setAlpha(alpha);
      }
      if (f.beamSpr2) {
        const len2 = host.world.raycastRockDistance(f.spr.x, f.spr.y, a2, beamRange);
        if (f.beamSpr2.texture.key !== 'beam-warn') f.beamSpr2.setTexture('beam-warn');
        f.beamSpr2.setVisible(true).setPosition(f.spr.x, f.spr.y).setRotation(a2).setDisplaySize(len2, 40).setAlpha(alpha);
      }
      if (f.timer <= 0) {
        f.state = 'cross_beam_sweep';
        f.timer = 1.95;
        sfx.beamFire();
        host.shakeCamera(320, 0.01);
      }
      return;
    }

    case 'cross_beam_sweep': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.beamAngle += f.beamSweepDir * (1.32 + rage.missingRatio * 0.34) * dt;
      f.facing = f.beamAngle;
      faceAngle(f.spr, f.facing);

      const arms: Array<{ ang: number; spr: Phaser.GameObjects.Image | null }> = [
        { ang: f.beamAngle, spr: f.beamSpr },
        { ang: f.beamAngle + Math.PI * 0.5, spr: f.beamSpr2 },
      ];
      for (const arm of arms) {
        const beamLen = host.world.raycastRockDistance(f.spr.x, f.spr.y, arm.ang, beamRange);
        if (arm.spr) {
          if (arm.spr.texture.key !== 'beam-core') arm.spr.setTexture('beam-core');
          arm.spr
            .setVisible(true)
            .setPosition(f.spr.x, f.spr.y)
            .setRotation(arm.ang)
            .setDisplaySize(beamLen, beamW)
            .setAlpha(0.95);
        }
        const cos = Math.cos(arm.ang);
        const sin = Math.sin(arm.ang);
        const pdx = p.x - f.spr.x;
        const pdy = p.y - f.spr.y;
        const proj = pdx * cos + pdy * sin;
        if (proj >= 0 && proj <= beamLen) {
          const perp = Math.abs(-pdx * sin + pdy * cos);
          if (perp <= BEAM_HALF_W + p.len * 0.34 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
            host.hurtPlayer(Math.round(40 * dmgScale), f, true, f.spr.x, f.spr.y, {
              knockback: 600,
              stunSec: 0.6,
              shieldBreakMul: 1.9,
            });
          }
        }
      }

      if (f.timer <= 0) {
        f.beamSpr?.setVisible(false);
        f.beamSpr2?.setVisible(false);
        if (f.comboFollowup === 'barrage') {
          f.comboFollowup = null;
          f.state = 'barrage_cast';
          f.barrageLeft = 2;
          f.barrageTickT = 0.08;
          f.timer = 0.65;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 24, '双轨连携齐射!', '#ffbe6b', 17);
        } else {
          f.state = 'recover';
          f.timer = 0.54 * cdMul;
          f.attackCd = 1.25 * cdMul;
        }
      }
      return;
    }

    case 'mines_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.facing = Math.atan2(dy, dx);
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        const count = f.phase2Triggered || host.stageNum >= 3 ? 10 : 6;
        const baseA = Math.atan2(dy, dx);
        for (let i = 0; i < count; i++) {
          const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
          const ang = baseA + frac * Math.PI * 1.28;
          host.spawnHazardOrb(f.spr.x, f.spr.y, ang, 290 * projMul, Math.round(32 * dmgScale), 'homing_mine', {
            knockback: 480,
            shieldBreakMul: 1.9,
            antiHealSec: 3.2,
          });
        }
        sfx.nova();
        host.shakeCamera(220, 0.008);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 3.3, 0xd975ff, 480);
        f.state = 'recover';
        f.timer = 0.5 * cdMul;
        f.attackCd = 1.18 * cdMul;
      }
      return;
    }

    case 'vortex_telegraph': {
      const pullR = Math.round(BOSS_VORTEX_RADIUS * evo.rangeMul);
      const blastR = Math.round(BOSS_VORTEX_HIT_RADIUS * evo.rangeMul);
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 5.5 * dt);
      f.vy *= Math.max(0, 1 - 5.5 * dt);
      f.facing = Math.atan2(dy, dx);
      faceAngle(f.spr, f.facing);
      if (dist < pullR && dist > 36) {
        const dashScale = p.dashT > 0 ? 0.34 : 1.0;
        const pull = (320 + 260 * (1 - dist / pullR)) * dashScale;
        host.pullPlayer((-dx / dist) * pull * dt, (-dy / dist) * pull * dt);
      }
      // Lv.3+ 暴食光环：漩涡连带把周围 420px 普通鱼吸进霸主嘴里升级！
      if (f.bossEvoLevel >= 3) {
        for (const o of host.fish) {
          if (o.dead || o.kind === 'boss' || o.isMirage || o.len >= f.len * 0.65) continue;
          const odx = f.spr.x - o.spr.x;
          const ody = f.spr.y - o.spr.y;
          const od = Math.hypot(odx, ody) || 1;
          if (od < 420) {
            o.vx += (odx / od) * 520 * dt;
            o.vy += (ody / od) * 520 * dt;
          }
        }
      }
      if (Math.random() < 0.5) {
        const ang = Math.random() * Math.PI * 2;
        const rr = 140 + Math.random() * 440;
        host.fx.burst(f.spr.x + Math.cos(ang) * rr, f.spr.y + Math.sin(ang) * rr, 1, 0xb878ff, {
          speed: 170, life: 0.28, size: 0.24, angle: ang + Math.PI, spread: 0.3,
        });
      }
      if (f.timer <= 0) {
        sfx.tailSlam();
        host.shakeCamera(340, 0.011);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, blastR * 1.15, 0xc46cff, 520);
        host.fx.burst(f.spr.x, f.spr.y, 28, 0xff6b9d, { speed: 360, life: 0.62, size: 0.36, blend: true });
        if (dist <= blastR + p.len * 0.3 && p.invuln <= 0 && !host.isPlayerDashInvuln) {
          host.hurtPlayer(Math.round(46 * dmgScale), f, true, f.spr.x, f.spr.y, {
            knockback: 820,
            stunSec: 0.7,
            atrophySec: 4.0,
            atrophyRate: 3.6,
            shieldBreakMul: 1.9,
          });
        }
        const darts = f.phase2Triggered ? 14 : 10;
        const baseA = Math.atan2(dy, dx);
        for (let i = 0; i < darts; i++) {
          host.spawnHazardOrb(f.spr.x, f.spr.y, baseA + (i * Math.PI * 2) / darts, 520 * projMul, Math.round(22 * dmgScale), 'venom_dart');
        }
        f.state = 'recover';
        f.timer = 0.56 * cdMul;
        f.attackCd = 1.25 * cdMul;
      }
      return;
    }

    case 'barrage_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 5.5 * dt);
      f.vy *= Math.max(0, 1 - 5.5 * dt);
      const leadT = Phaser.Math.Clamp(dist / 720, 0.15, 0.65);
      f.lockAngle = Math.atan2(p.y + p.vy * leadT - f.spr.y, p.x + p.vx * leadT - f.spr.x);
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        f.state = 'barrage_cast';
        f.barrageLeft = f.phase2Triggered ? 4 : 3;
        f.barrageTickT = 0;
        f.timer = f.barrageLeft * 0.28 + 0.1;
        sfx.warn();
      }
      return;
    }

    case 'barrage_cast': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.barrageTickT -= dt;
      if (f.barrageLeft > 0 && f.barrageTickT <= 0) {
        f.barrageLeft--;
        f.barrageTickT = Math.max(0.16, 0.25 * rage.teleMul);
        const leadT = Phaser.Math.Clamp(dist / 720, 0.12, 0.55);
        const aim = Math.atan2(p.y + p.vy * leadT - f.spr.y, p.x + p.vx * leadT - f.spr.x);
        f.facing = aim;
        faceAngle(f.spr, aim);
        const count = f.phase2Triggered ? 7 : 5;
        const spread = f.phase2Triggered ? 1.24 : 1.02;
        const kindCycle: HazardKind[] = ['venom_dart', 'magma', 'ink'];
        const orbKind = kindCycle[f.barrageLeft % kindCycle.length];
        for (let i = 0; i < count; i++) {
          const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
          const spd = orbKind === 'venom_dart' ? 580 : orbKind === 'ink' ? 495 : 530;
          host.spawnHazardOrb(f.spr.x, f.spr.y, aim + frac * spread, spd * projMul, Math.round(25 * dmgScale), orbKind);
        }
        host.fx.cone(f.spr.x, f.spr.y, aim, 8, 0xff9f5a, { speed: 240, life: 0.32, size: 0.26, spread: 0.8 });
        sfx.shoot();
      }
      if (f.barrageLeft <= 0 && f.timer <= 0) {
        f.state = 'recover';
        f.timer = 0.52 * cdMul;
        f.attackCd = 1.18 * cdMul;
      }
      return;
    }

    case 'quake_telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 6 * dt);
      f.vy *= Math.max(0, 1 - 6 * dt);
      f.facing = Math.atan2(dy, dx);
      faceAngle(f.spr, f.facing);
      if (f.timer <= 0) {
        const count = f.phase2Triggered ? 7 : 5;
        const fuse = Math.max(0.72, (f.phase2Triggered ? 0.84 : 0.92) * rage.teleMul);
        const strikeR = Math.round(124 * evo.rangeMul);
        const baseTargets: Array<{ x: number; y: number }> = [
          { x: p.x, y: p.y },
          { x: p.x + p.vx * 0.55, y: p.y + p.vy * 0.55 },
        ];
        const baseAng = Math.atan2(p.vy, p.vx) || Math.atan2(dy, dx);
        for (let i = baseTargets.length; i < count; i++) {
          const ang = baseAng + ((i - 1) * Math.PI * 2) / (count - 1) + 0.45;
          const r = 185 + (i % 2) * 85;
          baseTargets.push({ x: p.x + Math.cos(ang) * r, y: p.y + Math.sin(ang) * r });
        }
        for (const pt of baseTargets) {
          const sx = Phaser.Math.Clamp(pt.x, ARENA.x0 + 120, ARENA.x1 - 120);
          const sy = Phaser.Math.Clamp(pt.y, ARENA.y0 + 120, ARENA.y1 - 120);
          host.spawnBossStrike(sx, sy, strikeR, fuse, Math.round(38 * dmgScale));
        }
        sfx.nova();
        host.shakeCamera(240, 0.008);
        host.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 3.0, 0xff7b42, 460);
        f.state = 'recover';
        f.timer = 0.5 * cdMul;
        f.attackCd = 1.18 * cdMul;
      }
      return;
    }

    case 'telegraph': {
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 5 * dt);
      f.vy *= Math.max(0, 1 - 5 * dt);
      const want = Math.atan2(dy, dx);
      const diff = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - f.lockAngle), -2.4 * dt, 2.4 * dt);
      f.lockAngle += diff;
      f.facing = f.lockAngle;
      faceAngle(f.spr, f.lockAngle);
      if (f.timer <= 0) {
        const spec = SPECS.boss;
        f.state = 'lunge';
        f.timer = f.charge ? 0.64 : spec.lunge;
        f.chargeTrailT = 0.12;
        const sp = (f.charge ? 1380 : spec.lungeSpeed) * rage.lungeMul * evo.moveMul * Math.min(1.25, host.stageCfg.enemySpeedScale);
        f.vx = Math.cos(f.lockAngle) * sp;
        f.vy = Math.sin(f.lockAngle) * sp;
        host.fx.cone(f.spr.x, f.spr.y, f.lockAngle, 10, 0xff4d6d, { speed: 240, life: 0.42, size: 0.34, spread: Math.PI * 0.44 });
      }
      return;
    }

    case 'lunge': {
      f.timer -= dt;
      if ((f.charge && f.phase2Triggered) || hasBossMechanic(host, 'tide_corrupt')) {
        f.chargeTrailT -= dt;
        if (f.chargeTrailT <= 0) {
          f.chargeTrailT = 0.14;
          const backAng = f.lockAngle + Math.PI + (Math.random() - 0.5) * 0.65;
          host.spawnHazardOrb(
            f.spr.x,
            f.spr.y,
            backAng,
            f.charge ? 175 * projMul : 38,
            Math.round(24 * dmgScale),
            f.charge ? 'magma' : 'blazing_trail',
          );
        }
      }
      if (f.timer <= 0) {
        if (f.lungeCombo > 0) {
          f.lungeCombo--;
          f.charge = false;
          f.state = 'telegraph';
          f.timer = Math.max(0.2, 0.28 * rage.teleMul);
          f.telegraphTotal = f.timer;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
        } else {
          f.state = 'recover';
          f.timer = (f.charge ? 0.52 : SPECS.boss.recover) * cdMul;
          f.attackCd = (f.charge ? 1.05 : SPECS.boss.attackCd) * cdMul;
        }
      }
      return;
    }

    case 'recover': {
      f.beamSpr?.setVisible(false);
      f.beamSpr2?.setVisible(false);
      f.timer -= dt;
      f.vx *= Math.max(0, 1 - 3.5 * dt);
      f.vy *= Math.max(0, 1 - 3.5 * dt);
      if (f.timer <= 0) {
        f.state = 'wander';
        f.timer = 0.28;
      }
      return;
    }

    default: {
      const bossSpd =
        f.speed *
        rage.moveMul *
        evo.moveMul *
        speedMulFor(f) *
        host.stageCfg.mapBuff.globalMoveMul *
        host.stageCfg.enemySpeedScale;
      const sight = seePlayer(host, f);
      if (dist > 310 || !sight) {
        chasePlayer(host, f, dt, true, bossSpd * 1.34, 1.35);
      } else {
        const a = Math.atan2(-dy, -dx) + 1.12;
        steerToward(f, f.spr.x + Math.cos(a) * 180, f.spr.y + Math.sin(a) * 180, bossSpd * 0.96, dt, 1.3);
      }
      f.timer -= dt;

      // 全域索敌施法半径扩展至 1750px，彻底消灭远距无伤拉扯空窗
      if (f.timer <= 0 && f.attackCd <= 0 && dist < 1750) {
        const majorBusy = countActiveMajorBossMoves(host.bosses, f) > 0;
        const moves = host.stageCfg.bossMoves;
        const canNova = (moves.includes('nova') || f.phase2Triggered) && dist < 1050;
        const canSpiral = (moves.includes('spiral') || f.phase2Triggered) && dist < 1160;
        const canBeam = !majorBusy && (moves.includes('beam') || f.phase2Triggered) && dist < 1580;
        const canCrossBeam = !majorBusy && (moves.includes('cross_beam') || f.phase2Triggered) && dist < 1580;
        const canMines = moves.includes('homing_mines') || f.phase2Triggered;
        const canVortex = !majorBusy && (moves.includes('vortex') || f.phase2Triggered) && dist < 820;
        const canBarrage = moves.includes('barrage') || f.phase2Triggered;
        const canQuake = !majorBusy && (moves.includes('quake') || f.phase2Triggered);
        const canDouble = moves.includes('doubleLunge') || f.phase2Triggered;
        const canCharge = (moves.includes('charge') || f.phase2Triggered) && sight && dist < 1250;

        const feastTgt = hasBossMechanic(host, 'feast_evo') && f.feastCd <= 0 && f.bossEvoLevel < 5
          ? findFeastTarget(host, f, 780)
          : null;
        const canPackRoar = hasBossMechanic(host, 'pack_empower') && f.packRoarCd <= 0;
        const canBlink = hasBossMechanic(host, 'abyssal_blink') && f.blinkCd <= 0 && (dist > 340 || !sight);
        const canThorn = hasBossMechanic(host, 'thorn_reflect') && f.thornCd <= 0 && f.thornReflectT <= 0 && f.elemBarrierT <= 0 && f.bossInvulnT <= 0;
        const sacrificePool = hasBossMechanic(host, 'sacrifice_drain') && f.sacrificeCd <= 0 && f.bossHp < f.bossMaxHp * 0.72
          ? host.fish.filter((o) => !o.dead && o.kind !== 'boss' && !o.isMirage && Math.hypot(o.spr.x - f.spr.x, o.spr.y - f.spr.y) < 620).slice(0, 3)
          : [];
        const canCage = !majorBusy && hasBossMechanic(host, 'abyssal_cage') && f.cageCd <= 0 && dist < 1100;
        const canScramble = hasBossMechanic(host, 'element_scramble') && f.scrambleCd <= 0 && dist < 1180;
        const canMirage = hasBossMechanic(host, 'mirage_decoy') && f.mirageCd <= 0 && dist < 1050;

        type PickId =
          | 'feast' | 'pack_roar' | 'blink' | 'thorn' | 'sacrifice' | 'cage' | 'scramble' | 'mirage'
          | 'beam' | 'cross_beam' | 'homing_mines' | 'vortex' | 'barrage' | 'quake' | 'spiral' | 'nova' | 'charge' | 'lunge';
        const pool: PickId[] = [];
        if (feastTgt) { pool.push('feast', 'feast'); }
        if (canPackRoar) { pool.push('pack_roar', 'pack_roar'); }
        if (canBlink) {
          pool.push('blink', 'blink');
          if (dist > 880 || !sight) pool.push('blink', 'blink');
        }
        if (canThorn) { pool.push('thorn', 'thorn'); }
        if (sacrificePool.length > 0) { pool.push('sacrifice', 'sacrifice'); }
        if (canCage) { pool.push('cage', 'cage'); }
        if (canScramble) { pool.push('scramble', 'scramble'); }
        if (canMirage) { pool.push('mirage', 'mirage'); }
        if (canQuake) { pool.push('quake'); if (dist > 780 || !sight) pool.push('quake'); }
        if (canBarrage) { pool.push('barrage'); if (dist > 620) pool.push('barrage'); }
        if (canMines) { pool.push('homing_mines'); if (dist > 560) pool.push('homing_mines'); }
        if (canCrossBeam) { pool.push('cross_beam'); if (f.phase2Triggered || host.stageNum >= 3) pool.push('cross_beam'); }
        if (canBeam) { pool.push('beam'); }
        if (canVortex) { pool.push('vortex'); if (dist < 560) pool.push('vortex'); }
        if (canSpiral) pool.push('spiral');
        if (canNova) pool.push('nova');
        if (canCharge) pool.push('charge');
        if (sight && dist < 880) pool.push('lunge');

        if (pool.length === 0) {
          f.timer = 0.2;
          return;
        }
        const pick = pool[Math.floor(Math.random() * pool.length)];
        f.charge = false;
        f.lungeCombo = 0;
        f.comboFollowup = null;

        if (pick === 'feast' && feastTgt) {
          f.bossAction = 'feast';
          f.feastTarget = feastTgt;
          f.state = 'feast_telegraph';
          f.timer = 0.6;
          f.telegraphTotal = 0.6;
          sfx.warn();
          host.fx.pop(feastTgt.spr.x, feastTgt.spr.y - feastTgt.radius - 26, '⚠ 霸主猎食！快抢吃', '#ffe07a', 17);
        } else if (pick === 'pack_roar') {
          f.bossAction = 'pack_roar';
          f.state = 'pack_roar_telegraph';
          f.timer = 0.62;
          f.telegraphTotal = 0.62;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '海皇蓄力号令...', '#ffcf66', 17);
        } else if (pick === 'blink') {
          f.bossAction = 'blink';
          const pSpd = Math.hypot(p.vx, p.vy);
          const fwd = pSpd > 40 ? Math.atan2(p.vy, p.vx) : Math.atan2(dy, dx);
          f.blinkX = Phaser.Math.Clamp(p.x + Math.cos(fwd) * 260, ARENA.x0 + 130, ARENA.x1 - 130);
          f.blinkY = Phaser.Math.Clamp(p.y + Math.sin(fwd) * 260, ARENA.y0 + 130, ARENA.y1 - 130);
          f.blinkComboLeft = hasBossMechanic(host, 'triple_blink') && (f.phase2Triggered || host.stageNum >= 4) ? 2 : 0;
          f.state = 'boss_blink_telegraph';
          f.timer = 0.55;
          f.telegraphTotal = 0.55;
          host.fx.ring(f.blinkX, f.blinkY, 20, 96, 0xd975ff, 540);
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, f.blinkComboLeft > 0 ? '三连幽影瞬斩!' : '暗流瞬移截击!', '#e2a3ff', 18);
          sfx.warn();
        } else if (pick === 'thorn') {
          f.bossAction = 'thorn';
          f.state = 'thorn_telegraph';
          f.timer = 0.68;
          f.telegraphTotal = 0.68;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '荆棘反伤壳蓄力!', '#ff7b9c', 18);
        } else if (pick === 'sacrifice' && sacrificePool.length > 0) {
          f.bossAction = 'sacrifice';
          f.sacrificeTargets = sacrificePool;
          f.state = 'sacrifice_cast';
          f.timer = 2.6;
          f.telegraphTotal = 2.6;
          f.spiralTickT = 0.35;
          sfx.vortex();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 30, '☠ 活体献祭回血！快杀紫线鱼', '#e29eff', 19);
        } else if (pick === 'cage') {
          f.bossAction = 'cage';
          f.state = 'cage_telegraph';
          f.timer = 0.62;
          f.telegraphTotal = 0.62;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '深渊浮雷牢笼展开!', '#e2a3ff', 18);
        } else if (pick === 'scramble') {
          f.bossAction = 'scramble';
          f.state = 'scramble_telegraph';
          f.timer = 0.6;
          f.telegraphTotal = 0.6;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '三元属性反转脉冲!', '#ffe47a', 18);
        } else if (pick === 'mirage') {
          f.bossAction = 'mirage';
          f.state = 'mirage_telegraph';
          f.timer = 0.52;
          f.telegraphTotal = 0.52;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
        } else if (pick === 'cross_beam') {
          f.bossAction = 'cross_beam';
          f.beamSweepDir = Math.random() < 0.5 ? 1 : -1;
          f.beamAngle = Math.atan2(dy, dx) - f.beamSweepDir * 0.52;
          f.comboFollowup = host.stageNum >= 3 || f.phase2Triggered ? 'barrage' : null;
          f.state = 'cross_beam_telegraph';
          f.timer = Math.max(0.62, 0.88 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '双交叉激光网! 走位绕缝', '#ff7ba3', 18);
        } else if (pick === 'homing_mines') {
          f.bossAction = 'homing_mines';
          f.state = 'mines_telegraph';
          f.timer = Math.max(0.48, 0.72 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '深渊追踪鱼雷群!', '#e29eff', 18);
        } else if (pick === 'beam') {
          f.bossAction = 'beam';
          f.beamSweepDir = Math.random() < 0.5 ? 1 : -1;
          f.beamAngle = Math.atan2(dy, dx) - f.beamSweepDir * 0.88;
          f.comboFollowup = host.stageNum >= 3 ? 'barrage' : null;
          f.state = 'beam_telegraph';
          f.timer = Math.max(0.56, 0.84 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '超远水压射线! 躲礁石后', '#ff9fb4', 18);
        } else if (pick === 'vortex') {
          f.bossAction = 'vortex';
          f.state = 'vortex_telegraph';
          f.timer = Math.max(0.82, 1.15 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.vortex();
          if (host.stageNum >= 3 || f.phase2Triggered) {
            const baseA = Math.atan2(dy, dx);
            for (let k = 0; k < 3; k++) {
              const a = baseA + (k - 1) * 0.95;
              const sx = Phaser.Math.Clamp(f.spr.x + Math.cos(a) * 340, ARENA.x0 + 115, ARENA.x1 - 115);
              const sy = Phaser.Math.Clamp(f.spr.y + Math.sin(a) * 340, ARENA.y0 + 115, ARENA.y1 - 115);
              host.spawnBossStrike(sx, sy, 114, 1.12, Math.round(36 * dmgScale));
            }
          }
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '深渊吸力漩涡! 冲刺挣脱', '#d8a4ff', 18);
        } else if (pick === 'barrage') {
          f.bossAction = 'barrage';
          f.state = 'barrage_telegraph';
          f.timer = Math.max(0.42, 0.62 * rage.teleMul);
          f.telegraphTotal = f.timer;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '锁定扇形齐射!', '#ffbe6b', 18);
        } else if (pick === 'quake') {
          f.bossAction = 'quake';
          f.state = 'quake_telegraph';
          f.timer = Math.max(0.52, 0.78 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.warn();
          host.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '裂地涌泉阵! 撤离红圈', '#ff8b52', 18);
        } else if (pick === 'spiral') {
          f.bossAction = 'spiral';
          f.state = 'spiral_telegraph';
          f.timer = Math.max(0.46, 0.66 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.warn();
        } else if (pick === 'nova') {
          f.bossAction = 'nova';
          f.state = 'nova_telegraph';
          f.timer = Math.max(0.58, 0.88 * rage.teleMul);
          f.telegraphTotal = f.timer;
          sfx.warn();
        } else if (pick === 'charge') {
          f.charge = true;
          f.bossAction = 'charge';
          f.state = 'telegraph';
          f.timer = Math.max(0.48, 0.78 * host.difficulty.telegraphMul * rage.teleMul);
          f.telegraphTotal = f.timer;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
        } else {
          f.bossAction = 'lunge';
          f.lungeCombo = f.phase2Triggered ? 2 : canDouble && Math.random() < 0.7 ? 1 : 0;
          f.state = 'telegraph';
          f.timer = Math.max(0.38, 0.58 * host.difficulty.telegraphMul * rage.teleMul);
          f.telegraphTotal = f.timer;
          f.lockAngle = Math.atan2(dy, dx);
          sfx.warn();
        }
      } else if (f.timer <= 0) {
        f.timer = Math.max(0.12, 0.22 * rage.cdMul);
      }
    }
  }
}
