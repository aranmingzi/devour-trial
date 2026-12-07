import type { BuffTag, PlayerStats } from '../stats';

export interface SynergyDef {
  tag: BuffTag;
  name: string;
  icon: string;
  color: string;
  tiers: readonly [number, number, number];
  desc: readonly [string, string, string];
}

export interface ActiveSynergyInfo {
  def: SynergyDef;
  count: number;
  tier: 0 | 1 | 2 | 3;
  nextNeed: number;
}

/** 6 大流派羁绊（每类 2 / 4 / 6 张不同词条解锁递进被动，鼓励有意识构筑成型） */
export const SYNERGIES: Record<BuffTag, SynergyDef> = {
  bubble: {
    tag: 'bubble',
    name: '狂澜弹幕',
    icon: '≋',
    color: '#38e8ff',
    tiers: [2, 4, 6],
    desc: ['水泡攻速 +10%', '水泡削弱 +15% · 弹速 +12%', '水泡穿透 +1 · 削弱再 +18%'],
  },
  dash: {
    tag: 'dash',
    name: '疾风破阵',
    icon: '⚡',
    color: '#ffbe4d',
    tiers: [2, 4, 6],
    desc: ['冲刺冷却 -10%', '冲刺速度 +14% · 游速 +6%', '冲刺破甲 +6% · 冷却再 -10%'],
  },
  devour: {
    tag: 'devour',
    name: '深渊饕餮',
    icon: '▲',
    color: '#9dffb0',
    tiers: [2, 4, 6],
    desc: ['吞噬成长 +12%', '吞噬回血 +20% · 连击窗 +1s', '可吞阈值 +5% · 得分 +25%'],
  },
  defense: {
    tag: 'defense',
    name: '不灭重鳞',
    icon: '⛨',
    color: '#88d8ff',
    tiers: [2, 4, 6],
    desc: ['生命上限 +18', '击退/眩晕抗性 +18%', '受击减伤 +10% · 生命 +12%'],
  },
  element: {
    tag: 'element',
    name: '三元天象',
    icon: '❖',
    color: '#ffe066',
    tiers: [2, 4, 6],
    desc: ['克制削弱 +20%', '非克制暴击 +10% · 克制阈值 +4%', '克制削弱再 +35% · 全速 +8%'],
  },
  ecology: {
    tag: 'ecology',
    name: '海渊主宰',
    icon: '★',
    color: '#7ef7c8',
    tiers: [2, 4, 6],
    desc: ['特殊鱼增益 +20%', '负面异常时长 -18% · 特殊鱼刷新 +35%', '吞噬成长 +20% · 特殊鱼负面 -30%'],
  },
};

export const SYNERGY_ORDER: readonly BuffTag[] = ['bubble', 'dash', 'devour', 'defense', 'element', 'ecology'];

export function computeSynergyTier(count: number, tiers: readonly [number, number, number]): 0 | 1 | 2 | 3 {
  if (count >= tiers[2]) return 3;
  if (count >= tiers[1]) return 2;
  if (count >= tiers[0]) return 1;
  return 0;
}

export function applySynergyBonuses(s: PlayerStats, tagCounts: Record<BuffTag, number>) {
  s.synergyBubbleTier = computeSynergyTier(tagCounts.bubble, SYNERGIES.bubble.tiers);
  s.synergyDashTier = computeSynergyTier(tagCounts.dash, SYNERGIES.dash.tiers);
  s.synergyDevourTier = computeSynergyTier(tagCounts.devour, SYNERGIES.devour.tiers);
  s.synergyDefenseTier = computeSynergyTier(tagCounts.defense, SYNERGIES.defense.tiers);
  s.synergyElementTier = computeSynergyTier(tagCounts.element, SYNERGIES.element.tiers);
  s.synergyEcologyTier = computeSynergyTier(tagCounts.ecology, SYNERGIES.ecology.tiers);

  if (s.synergyBubbleTier >= 1) s.bubbleCdMul *= 0.9;
  if (s.synergyBubbleTier >= 2) { s.bubbleShrinkMul *= 1.15; s.bubbleSpeedMul *= 1.12; }
  if (s.synergyBubbleTier >= 3) { s.bubblePierce += 1; s.bubbleShrinkMul *= 1.18; }

  if (s.synergyDashTier >= 1) s.dashCdMul *= 0.9;
  if (s.synergyDashTier >= 2) { s.dashSpeedMul *= 1.14; s.moveSpeedMul *= 1.06; }
  if (s.synergyDashTier >= 3) { s.dashArmorBreak = Math.max(s.dashArmorBreak, 0.06) + 0.06; s.dashCdMul *= 0.9; }

  if (s.synergyDevourTier >= 1) s.growthMul *= 1.12;
  if (s.synergyDevourTier >= 2) { s.healMul *= 1.2; s.comboWindowBonus += 1.0; }
  if (s.synergyDevourTier >= 3) { s.devourRatio += 0.05; s.scoreBonusMul *= 1.25; }

  if (s.synergyDefenseTier >= 1) s.maxHpFlat += 18;
  if (s.synergyDefenseTier >= 2) { s.knockbackResist *= 0.82; s.stunResist *= 0.82; }
  if (s.synergyDefenseTier >= 3) { s.dmgTakenMul *= 0.9; s.maxHpMul *= 1.12; }

  if (s.synergyElementTier >= 1) s.counterShrinkBonus += 0.2;
  if (s.synergyElementTier >= 2) { s.bubbleCritChance = Math.min(0.5, s.bubbleCritChance + 0.1); s.counterDevourBonus += 0.04; }
  if (s.synergyElementTier >= 3) { s.counterShrinkBonus += 0.35; s.moveSpeedMul *= 1.08; }

  if (s.synergyEcologyTier >= 1) s.specialBuffDurMul *= 1.2;
  if (s.synergyEcologyTier >= 2) { s.debuffDurMul *= 0.82; s.specialSpawnMul *= 1.35; }
  if (s.synergyEcologyTier >= 3) { s.growthMul *= 1.2; s.specialDebuffDurMul *= 0.7; }
}
