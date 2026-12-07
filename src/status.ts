import Phaser from 'phaser';
import { PLAYER } from './config';

/** 单次命中可附带的异常状态载荷（全部可选，向下兼容旧调用） */
export interface HitEffects {
  /** 自定义击退强度（像素/秒；>=520 视为重击退，撞礁石触发撞石震荡眩晕） */
  knockback?: number;
  /** 麻痹眩晕时长（秒，自动受 6s DR 递减与寒霜护膜免控保护） */
  stunSec?: number;
  /** 减速时长（秒） */
  slowSec?: number;
  /** 减速幅度（0.35~0.48，>=0.40 时同步削减冲刺速度） */
  slowStrength?: number;
  /** 附加中毒层数（1~3，刷新 4s） */
  poisonStacks?: number;
  /** 持续掉体重时长（秒） */
  atrophySec?: number;
  /** 持续掉体重速率（体长/秒，默认 3.2） */
  atrophyRate?: number;
  /** 墨雾视野收缩时长（秒） */
  inkBlindSec?: number;
  /** R2 瘴疫禁疗时长（秒，期间回复效能 -75%） */
  antiHealSec?: number;
  /** R2 过载破盾倍率（>1 时对护盾造成额外破坏伤害） */
  shieldBreakMul?: number;
  /** 飘字覆盖文案 */
  label?: string;
}

export interface StunApplyResult {
  applied: boolean;
  duration: number;
  reason?: 'shield' | 'dr_immune';
}

export interface StatusTickResult {
  poisonDmg: number;
  atrophyLoss: number;
  siphonBackfired: boolean;
}

/**
 * 玩家统一状态管理器：
 * - 5 大负面异常：减速 / 眩晕(含 6s DR 递减) / 分级重击退(撞石震荡) / 中毒(叠层,留1HP) / 持续掉体重(底线96)
 * - 特殊生态鱼双向临时 Buff & Debuff + 地图临时 Buff
 * - 全状态与 HUD 胶囊数据输出，零运行时 Graphics.clear()
 */
export class PlayerStatusManager {
  // ---------- 5 大敌方负面异常 ----------
  slowT = 0;
  slowStrength = 0.38;

  stunT = 0;
  stunDrWindowT = 0;
  stunDrCount = 0;

  poisonT = 0;
  poisonStacks = 0;
  private poisonTickT = 0;

  atrophyT = 0;
  atrophyRate = 3.2;
  atrophyFxT = 0;

  /** 重击退状态窗口：窗口内撞击礁石触发「撞石震荡」 */
  heavyKnockbackT = 0;

  /** R2 禁疗/瘴疫状态：期间治疗效能 -75% */
  antiHealT = 0;

  // ---------- 特殊鱼 / 地图临时正面 Buff ----------
  thornsT = 0;
  overclockT = 0;
  siphonT = 0;
  siphonAteAny = false;
  goldFrenzyT = 0;
  frostArmorT = 0;
  shieldHp = 0;
  ccImmuneCharges = 0;
  inkSurgeT = 0;
  boilSurgeT = 0;

  // ---------- 特殊鱼临时负面 Debuff ----------
  fragileT = 0;
  heavyGutT = 0;
  tauntT = 0;
  chillSlowCdT = 0;
  inkBlindT = 0;

  reset() {
    this.slowT = 0;
    this.slowStrength = 0.38;
    this.stunT = 0;
    this.stunDrWindowT = 0;
    this.stunDrCount = 0;
    this.poisonT = 0;
    this.poisonStacks = 0;
    this.poisonTickT = 0;
    this.atrophyT = 0;
    this.atrophyRate = 3.2;
    this.atrophyFxT = 0;
    this.heavyKnockbackT = 0;
    this.antiHealT = 0;

    this.thornsT = 0;
    this.overclockT = 0;
    this.siphonT = 0;
    this.siphonAteAny = false;
    this.goldFrenzyT = 0;
    this.frostArmorT = 0;
    this.shieldHp = 0;
    this.ccImmuneCharges = 0;
    this.inkSurgeT = 0;
    this.boilSurgeT = 0;

    this.fragileT = 0;
    this.heavyGutT = 0;
    this.tauntT = 0;
    this.chillSlowCdT = 0;
    this.inkBlindT = 0;
  }

  /** 每帧推进全部计时器，返回本帧毒伤、掉体重量与血蛭反噬事件 */
  update(
    dt: number,
    curTargetLen: number,
    curHp: number,
    debuffDurScale = 1,
  ): StatusTickResult {
    const res: StatusTickResult = { poisonDmg: 0, atrophyLoss: 0, siphonBackfired: false };
    const negDt = dt / Math.max(0.5, debuffDurScale);

    if (this.slowT > 0) {
      this.slowT = Math.max(0, this.slowT - negDt);
      if (this.slowT <= 0) this.slowStrength = 0.38;
    }

    if (this.stunT > 0) this.stunT = Math.max(0, this.stunT - dt);
    if (this.stunDrWindowT > 0) {
      this.stunDrWindowT = Math.max(0, this.stunDrWindowT - dt);
      if (this.stunDrWindowT <= 0) this.stunDrCount = 0;
    }

    if (this.heavyKnockbackT > 0) this.heavyKnockbackT = Math.max(0, this.heavyKnockbackT - dt);
    if (this.antiHealT > 0) this.antiHealT = Math.max(0, this.antiHealT - negDt);

    // 中毒持续扣血：每 0.5s 结算一次，留最后 1 HP 绝不直接毒死
    if (this.poisonT > 0 && this.poisonStacks > 0) {
      this.poisonT = Math.max(0, this.poisonT - negDt);
      this.poisonTickT -= dt;
      if (this.poisonTickT <= 0) {
        this.poisonTickT = 0.5;
        const dpsTable = [0, 4.5, 8.5, 13.0];
        const dps = dpsTable[Phaser.Math.Clamp(this.poisonStacks, 1, 3)];
        const tickDmg = dps * 0.5;
        if (curHp > 1) {
          res.poisonDmg = Math.min(tickDmg, curHp - 1);
        }
      }
      if (this.poisonT <= 0) {
        this.poisonStacks = 0;
        this.poisonTickT = 0;
      }
    }

    // 持续掉体重：绝不跌破开局体长 PLAYER.startLen (96)
    if (this.atrophyT > 0) {
      this.atrophyT = Math.max(0, this.atrophyT - negDt);
      this.atrophyFxT -= dt;
      if (curTargetLen > PLAYER.startLen) {
        const loss = this.atrophyRate * dt;
        res.atrophyLoss = Math.min(loss, curTargetLen - PLAYER.startLen);
      }
    }

    // 临时正面 Buff 计时
    if (this.thornsT > 0) this.thornsT = Math.max(0, this.thornsT - dt);
    if (this.overclockT > 0) this.overclockT = Math.max(0, this.overclockT - dt);
    if (this.siphonT > 0) {
      this.siphonT = Math.max(0, this.siphonT - dt);
      if (this.siphonT <= 0 && !this.siphonAteAny) {
        this.applyAtrophy(2.5, 2.6);
        res.siphonBackfired = true;
      }
    }
    if (this.goldFrenzyT > 0) this.goldFrenzyT = Math.max(0, this.goldFrenzyT - dt);
    if (this.frostArmorT > 0) {
      this.frostArmorT = Math.max(0, this.frostArmorT - dt);
      if (this.frostArmorT <= 0) {
        this.shieldHp = Math.max(0, this.shieldHp - 35);
        this.ccImmuneCharges = 0;
      }
    }
    if (this.inkSurgeT > 0) this.inkSurgeT = Math.max(0, this.inkSurgeT - dt);
    if (this.boilSurgeT > 0) this.boilSurgeT = Math.max(0, this.boilSurgeT - dt);

    // 临时特殊鱼 Debuff 计时
    if (this.fragileT > 0) this.fragileT = Math.max(0, this.fragileT - negDt);
    if (this.heavyGutT > 0) this.heavyGutT = Math.max(0, this.heavyGutT - negDt);
    if (this.tauntT > 0) this.tauntT = Math.max(0, this.tauntT - dt);
    if (this.chillSlowCdT > 0) this.chillSlowCdT = Math.max(0, this.chillSlowCdT - negDt);
    if (this.inkBlindT > 0) this.inkBlindT = Math.max(0, this.inkBlindT - negDt);

    return res;
  }

  applySlow(dur: number, strength = 0.38, mapSlowMul = 1, debuffDurMul = 1): boolean {
    if (this.ccImmuneCharges > 0 && strength >= 0.42) {
      this.ccImmuneCharges--;
      return false;
    }
    const effDur = dur * mapSlowMul * debuffDurMul;
    this.slowT = Math.max(this.slowT, effDur);
    this.slowStrength = Math.max(this.slowStrength, Phaser.Math.Clamp(strength, 0.2, 0.52));
    return true;
  }

  applyStun(baseDur: number, resistMul = 1): StunApplyResult {
    if (this.ccImmuneCharges > 0) {
      this.ccImmuneCharges--;
      return { applied: false, duration: 0, reason: 'shield' };
    }
    if (this.stunDrCount >= 2) {
      return { applied: false, duration: 0, reason: 'dr_immune' };
    }
    const drScale = this.stunDrCount === 1 ? 0.5 : 1.0;
    const dur = Math.max(0.22, baseDur * drScale * resistMul);
    this.stunT = Math.max(this.stunT, dur);
    this.stunDrCount++;
    this.stunDrWindowT = 6.0;
    return { applied: true, duration: dur };
  }

  applyPoison(stacks = 1, dur = 4.0, debuffDurMul = 1) {
    this.poisonStacks = Phaser.Math.Clamp(this.poisonStacks + stacks, 1, 3);
    this.poisonT = Math.max(this.poisonT, dur * debuffDurMul);
    if (this.poisonTickT <= 0) this.poisonTickT = 0.45;
  }

  applyAtrophy(dur = 4.2, rate = 3.2, debuffDurMul = 1) {
    this.atrophyT = Math.max(this.atrophyT, dur * debuffDurMul);
    this.atrophyRate = Math.max(this.atrophyRate, rate);
  }

  applyInkBlind(dur = 3.2, debuffDurMul = 1) {
    this.inkBlindT = Math.max(this.inkBlindT, dur * debuffDurMul);
  }

  applyAntiHeal(dur = 4.2, debuffDurMul = 1) {
    this.antiHealT = Math.max(this.antiHealT, dur * debuffDurMul);
  }

  /** 吞噬鱼时主动净除：清 1 层中毒、大幅缩减或净除掉体重，并标记血蛭已进食 */
  onDevourFish(isBig: boolean): { cleansedPoison: boolean; cleansedAtrophy: boolean } {
    if (this.siphonT > 0) this.siphonAteAny = true;
    let cleansedPoison = false;
    let cleansedAtrophy = false;

    if (this.poisonStacks > 0) {
      this.poisonStacks = Math.max(0, this.poisonStacks - (isBig ? 2 : 1));
      if (this.poisonStacks === 0) this.poisonT = 0;
      cleansedPoison = true;
    }

    if (this.atrophyT > 0) {
      if (isBig) {
        this.atrophyT = 0;
      } else {
        this.atrophyT = Math.max(0, this.atrophyT - 1.8);
      }
      cleansedAtrophy = true;
    }
    return { cleansedPoison, cleansedAtrophy };
  }

  cleanseAllDebuffs() {
    this.slowT = 0;
    this.stunT = 0;
    this.poisonT = 0;
    this.poisonStacks = 0;
    this.atrophyT = 0;
    this.fragileT = 0;
    this.heavyGutT = 0;
    this.chillSlowCdT = 0;
    this.inkBlindT = 0;
    this.antiHealT = 0;
  }

  /** 词条/事件赋予临时护盾（受上限约束，不覆盖寒霜免控） */
  grantShield(amount: number, cap: number) {
    if (amount <= 0 || cap <= 0) return;
    this.shieldHp = Math.min(cap, this.shieldHp + amount);
  }

  /** R1 脱战护盾缓慢衰减，防开战前无限囤盾 */
  decayShield(dt: number, rate = 3.5) {
    if (this.frostArmorT > 0 || this.shieldHp <= 0) return;
    this.shieldHp = Math.max(0, this.shieldHp - rate * dt);
  }

  /** R3 霸主过载破盾咆哮：直接震碎指定比例护盾 */
  shatterShield(ratio: number): number {
    if (this.shieldHp <= 0) return 0;
    const lost = this.shieldHp * Phaser.Math.Clamp(ratio, 0, 1);
    this.shieldHp = Math.max(0, this.shieldHp - lost);
    return lost;
  }

  /** 使用护盾吸收伤害（支持破盾词缀对护盾额外 2.5× 破坏） */
  absorbWithShield(dmg: number, breakMul = 1): { remaining: number; absorbed: number; broke: boolean } {
    if (this.shieldHp <= 0 || dmg <= 0) return { remaining: dmg, absorbed: 0, broke: false };
    const mul = Math.max(1, breakMul);
    const shieldCost = dmg * mul;
    if (this.shieldHp >= shieldCost) {
      this.shieldHp -= shieldCost;
      return { remaining: 0, absorbed: dmg, broke: this.shieldHp <= 0.1 };
    }
    const absorbedHp = this.shieldHp / mul;
    this.shieldHp = 0;
    return { remaining: Math.max(0, dmg - absorbedHp), absorbed: absorbedHp, broke: true };
  }

  hasAnyHostileDebuff(): boolean {
    return this.slowT > 0 || this.poisonStacks > 0 || this.atrophyT > 0 || this.inkBlindT > 0 || this.antiHealT > 0;
  }

  // ---------- 汇总属性倍率 ----------

  getMoveSpeedMul(): number {
    let m = 1;
    if (this.slowT > 0) m *= 1 - this.slowStrength;
    if (this.poisonStacks > 0) m *= 0.92;
    if (this.overclockT > 0) m *= 1.24;
    if (this.heavyGutT > 0) m *= 0.88;
    if (this.chillSlowCdT > 0) m *= 0.9;
    return m;
  }

  getDashSpeedMul(): number {
    let m = 1;
    if (this.slowT > 0 && this.slowStrength >= 0.4) m *= 0.78;
    if (this.inkSurgeT > 0) m *= 1.2;
    return m;
  }

  getDashCdMul(): number {
    let m = 1;
    if (this.overclockT > 0) m *= 0.6;
    if (this.chillSlowCdT > 0) m *= 1.22;
    return m;
  }

  getBubbleCdMul(): number {
    let m = 1;
    if (this.overclockT > 0) m *= 0.65;
    if (this.boilSurgeT > 0) m *= 0.85;
    return m;
  }

  getBubbleShrinkMul(): number {
    let m = 1;
    if (this.inkSurgeT > 0) m *= 1.45;
    if (this.boilSurgeT > 0) m *= 1.25;
    return m;
  }

  getExtraBubbleCount(): number {
    return this.inkSurgeT > 0 ? 2 : 0;
  }

  getDevourRatioBonus(): number {
    return this.siphonT > 0 ? 0.15 : 0;
  }

  getDashArmorBreakBonus(): number {
    return this.thornsT > 0 ? 0.2 : 0;
  }

  getGrowthMul(): number {
    let m = 1;
    if (this.thornsT > 0) m *= 1.35;
    if (this.goldFrenzyT > 0) m *= 1.75;
    return m;
  }

  getHealMul(): number {
    let m = 1;
    if (this.siphonT > 0) m *= 1.8;
    if (this.atrophyT > 0) m *= 0.7;
    if (this.antiHealT > 0) m *= 0.25;
    return m;
  }

  getDmgTakenMul(): number {
    return this.fragileT > 0 ? 1.25 : 1;
  }

  getScoreMul(): number {
    return this.goldFrenzyT > 0 ? 2.0 : 1;
  }

  getHudRows(
    currentBuffT: number,
    surgeBuffT: number,
    bloodScentT: number,
    shrineGuards: number,
  ): { buffs: string; debuffs: string } {
    const buffs: string[] = [];
    const debuffs: string[] = [];

    const sec = (v: number) => `${Math.ceil(v)}s`;
    if (currentBuffT > 0) buffs.push(`» 涡流加速 ${sec(currentBuffT)}`);
    if (surgeBuffT > 0) buffs.push(`◉ 狂涌气泡 ${sec(surgeBuffT)}`);
    if (this.thornsT > 0) buffs.push(`✦ 棘刺狂怒 ${sec(this.thornsT)}`);
    if (this.overclockT > 0) buffs.push(`⚡ 超频电流 ${sec(this.overclockT)}`);
    if (this.siphonT > 0) buffs.push(`◒ 贪食虹吸 ${sec(this.siphonT)}`);
    if (this.goldFrenzyT > 0) buffs.push(`★ 黄金狂宴 ${sec(this.goldFrenzyT)}`);
    if (this.frostArmorT > 0) buffs.push(`❄ 寒霜护膜(${Math.ceil(this.shieldHp)}) ${sec(this.frostArmorT)}`);
    else if (this.shieldHp > 0) buffs.push(`⛨ 护盾 ${Math.ceil(this.shieldHp)}`);
    if (this.inkSurgeT > 0) buffs.push(`◈ 墨影狂涌 ${sec(this.inkSurgeT)}`);
    if (this.boilSurgeT > 0) buffs.push(`▲ 沸腾激流 ${sec(this.boilSurgeT)}`);
    if (shrineGuards > 0) buffs.push(`✦ 祭坛守卫剩 ${shrineGuards}`);

    if (this.antiHealT > 0) debuffs.push(`✖ 禁疗-75% ${sec(this.antiHealT)}`);
    if (this.stunT > 0) debuffs.push(`⚡ 麻痹眩晕 ${sec(this.stunT)}`);
    if (this.poisonStacks > 0) debuffs.push(`☠ 剧毒×${this.poisonStacks} ${sec(this.poisonT)}`);
    if (this.atrophyT > 0) debuffs.push(`▼ 持续掉体重 ${sec(this.atrophyT)}`);
    if (this.slowT > 0) debuffs.push(`💧 减速-${Math.round(this.slowStrength * 100)}% ${sec(this.slowT)}`);
    if (this.fragileT > 0) debuffs.push(`⚠ 过载脆甲 ${sec(this.fragileT)}`);
    if (this.heavyGutT > 0) debuffs.push(`⚠ 消化沉重 ${sec(this.heavyGutT)}`);
    if (this.tauntT > 0) debuffs.push(`♦ 金辉嘲讽 ${sec(this.tauntT)}`);
    if (this.chillSlowCdT > 0) debuffs.push(`⚠ 低温迟滞 ${sec(this.chillSlowCdT)}`);
    if (this.inkBlindT > 0) debuffs.push(`◉ 墨雾视野 ${sec(this.inkBlindT)}`);
    if (bloodScentT > 0) debuffs.push(`♦ 血腥味仇恨 ${sec(bloodScentT)}`);

    return {
      buffs: buffs.join('   '),
      debuffs: debuffs.join('   '),
    };
  }
}
