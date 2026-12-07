import type { SpecialFishKind } from './config';
import type { PlayerStatusManager } from './status';

export interface SpecialFishMeta {
  kind: SpecialFishKind;
  name: string;
  color: string;
  tint: number;
  buffName: string;
  debuffName: string;
  summary: string;
}

export const SPECIAL_FISH_META: Record<SpecialFishKind, SpecialFishMeta> = {
  puffer: {
    kind: 'puffer',
    name: '毒刺河豚',
    color: '#c8ff57',
    tint: 0xc8ff57,
    buffName: '棘刺狂怒',
    debuffName: '河豚微毒',
    summary: '冲刺20%破甲+受击反震+成长+35% / 微毒(偷袭未鼓胀可免毒)',
  },
  eel: {
    kind: 'eel',
    name: '疾电雷鳗',
    color: '#5cf0ff',
    tint: 0x5cf0ff,
    buffName: '超频电流',
    debuffName: '过载脆甲',
    summary: '攻速+35%+移速+24%+冲刺CD-40% / 受击易伤+25%',
  },
  leech: {
    kind: 'leech',
    name: '噬体血蛭鱼',
    color: '#ff7b54',
    tint: 0xff7b54,
    buffName: '贪食虹吸',
    debuffName: '消化沉重',
    summary: '解掉体重+越级强吞+15%+回血+80% / 移速-12%(不进食将反噬)',
  },
  koi: {
    kind: 'koi',
    name: '黄金锦鲤',
    color: '#ffe066',
    tint: 0xffe066,
    buffName: '黄金狂宴',
    debuffName: '金辉嘲讽',
    summary: '净化全异常+成长×1.75+得分×2.0 / 周边掠食者警戒+55%集火',
  },
  jelly: {
    kind: 'jelly',
    name: '幽渊冰水母',
    color: '#99f2ff',
    tint: 0x99f2ff,
    buffName: '寒霜护膜',
    debuffName: '低温迟滞',
    summary: '35护盾+冰泡减速+1次免控 / 冲刺CD+22%+移速-10%',
  },
  squid: {
    kind: 'squid',
    name: '幽墨乌贼',
    color: '#d48cff',
    tint: 0xd48cff,
    buffName: '墨影狂涌',
    debuffName: '墨雾余波',
    summary: '水泡+2+削弱+45%+冲速+20% / 墨雾外圈视野略缩',
  },
};

export interface SpecialEatResult {
  buffBanner: string;
  debuffBanner: string;
  color: string;
  tint: number;
  stealthBonus: boolean;
  triggerTauntAlert: boolean;
  bonusHealRatio: number;
}

/**
 * 吞噬特殊生态鱼时统一结算「短暂正向 Buff + 短暂负面 Debuff」双向效果。
 */
export function applySpecialFishEffect(
  kind: SpecialFishKind,
  status: PlayerStatusManager,
  opts: {
    wasEverPuffed?: boolean;
    buffDurMul?: number;
    debuffDurMul?: number;
    eelDoubleBonus?: boolean;
  } = {},
): SpecialEatResult {
  const bMul = opts.buffDurMul ?? 1;
  const dMul = opts.debuffDurMul ?? 1;
  const meta = SPECIAL_FISH_META[kind];

  switch (kind) {
    case 'puffer': {
      const bDur = 6.0 * bMul;
      status.thornsT = Math.max(status.thornsT, bDur);
      const stealth = !opts.wasEverPuffed;
      if (!stealth) {
        status.applyPoison(1, 3.5 * dMul);
      }
      return {
        buffBanner: `✦ 棘刺狂怒 ${bDur.toFixed(0)}s（破甲/反震/成长+35%）`,
        debuffBanner: stealth ? '潜行偷袭成功 · 免除河豚毒！' : `☠ 河豚微毒 ${(3.5 * dMul).toFixed(1)}s`,
        color: meta.color,
        tint: meta.tint,
        stealthBonus: stealth,
        triggerTauntAlert: false,
        bonusHealRatio: 0.08,
      };
    }

    case 'eel': {
      const eelBoost = opts.eelDoubleBonus ? 1.5 : 1.0;
      const bDur = 6.5 * bMul * eelBoost;
      const dDur = 4.0 * dMul;
      status.overclockT = Math.max(status.overclockT, bDur);
      status.fragileT = Math.max(status.fragileT, dDur);
      return {
        buffBanner: `⚡ 超频电流 ${bDur.toFixed(0)}s（极速连吐/疾冲）`,
        debuffBanner: `⚠ 过载脆甲 ${dDur.toFixed(1)}s（易伤+25%）`,
        color: meta.color,
        tint: meta.tint,
        stealthBonus: false,
        triggerTauntAlert: false,
        bonusHealRatio: 0.06,
      };
    }

    case 'leech': {
      const bDur = 6.0 * bMul;
      const dDur = 4.5 * dMul;
      status.atrophyT = 0;
      status.siphonT = Math.max(status.siphonT, bDur);
      status.siphonAteAny = false;
      status.heavyGutT = Math.max(status.heavyGutT, dDur);
      return {
        buffBanner: `◒ 贪食虹吸 ${bDur.toFixed(0)}s（越级强吞+15% · 净除掉体重）`,
        debuffBanner: `⚠ 消化沉重 ${dDur.toFixed(1)}s（移速-12% · 需继续进食）`,
        color: meta.color,
        tint: meta.tint,
        stealthBonus: false,
        triggerTauntAlert: false,
        bonusHealRatio: 0.14,
      };
    }

    case 'koi': {
      const bDur = 7.0 * bMul;
      const dDur = 7.0 * dMul;
      status.cleanseAllDebuffs();
      status.goldFrenzyT = Math.max(status.goldFrenzyT, bDur);
      status.tauntT = Math.max(status.tauntT, dDur);
      return {
        buffBanner: `★ 黄金狂宴 ${bDur.toFixed(0)}s（全净化 · 成长×1.75 · 双倍分）`,
        debuffBanner: `♦ 金辉嘲讽 ${dDur.toFixed(1)}s（周边掠食者集体围猎！）`,
        color: meta.color,
        tint: meta.tint,
        stealthBonus: false,
        triggerTauntAlert: true,
        bonusHealRatio: 0.22,
      };
    }

    case 'jelly': {
      const bDur = 7.0 * bMul;
      const dDur = 4.5 * dMul;
      status.frostArmorT = Math.max(status.frostArmorT, bDur);
      status.shieldHp = Math.max(status.shieldHp, 35);
      status.ccImmuneCharges = Math.max(status.ccImmuneCharges, 1);
      status.chillSlowCdT = Math.max(status.chillSlowCdT, dDur);
      return {
        buffBanner: `❄ 寒霜护膜 ${bDur.toFixed(0)}s（35护盾 · 冰泡减速 · 免控1次）`,
        debuffBanner: `⚠ 低温迟滞 ${dDur.toFixed(1)}s（冲刺CD+22%）`,
        color: meta.color,
        tint: meta.tint,
        stealthBonus: false,
        triggerTauntAlert: false,
        bonusHealRatio: 0.1,
      };
    }

    case 'squid': {
      const bDur = 6.0 * bMul;
      const dDur = 4.0 * dMul;
      status.inkSurgeT = Math.max(status.inkSurgeT, bDur);
      status.applyInkBlind(dDur);
      return {
        buffBanner: `◈ 墨影狂涌 ${bDur.toFixed(0)}s（水泡+2 · 削弱+45% · 冲速+20%）`,
        debuffBanner: `◉ 墨雾余波 ${dDur.toFixed(1)}s（外圈视野略缩）`,
        color: meta.color,
        tint: meta.tint,
        stealthBonus: false,
        triggerTauntAlert: false,
        bonusHealRatio: 0.08,
      };
    }
  }
}
