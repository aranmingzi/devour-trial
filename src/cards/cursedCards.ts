import type { BuffDef } from './types';

/** 12 张高风险高回报「禁忌诅咒卡」（绯红边框，明确列出代价，打破无脑堆砌） */
export const CURSED_CARDS: readonly BuffDef[] = [
  {
    id: 'curse_glass_cannon',
    name: '玻璃巨炮',
    tag: 'bubble',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '☠',
    accent: '#ff4d6d',
    maxStack: 1,
    cursePenalty: '代价：生命上限 -30%',
    desc: () => '水泡削弱与对霸主伤害飙升 +65%、弹速 +20%，以极脆身板换取恐怖火力。',
    applyStats: (s) => {
      s.bubbleShrinkMul *= 1.65;
      s.bubbleSpeedMul *= 1.2;
      s.maxHpMul *= 0.7;
    },
  },
  {
    id: 'curse_blood_fuel',
    name: '血肉燃料',
    tag: 'bubble',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '🩸',
    accent: '#ff5277',
    maxStack: 1,
    cursePenalty: '代价：每开火 8 次自损 3 HP（留 1 HP）',
    desc: () => '吐泡攻速 +45%、水泡数量 +2，逼迫你持续吞鱼续命的疯狂弹幕引擎。',
    applyStats: (s) => {
      s.bubbleCdMul *= 0.68;
      s.bubbleCount += 2;
      s.bubbleSpreadRad = Math.max(s.bubbleSpreadRad, 0.28);
      s.bloodFuelCost += 3;
    },
  },
  {
    id: 'curse_no_shield',
    name: '无盾狂战',
    tag: 'defense',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '⚔',
    accent: '#ff664d',
    maxStack: 1,
    cursePenalty: '代价：永久无法获得任何护盾',
    desc: () => '彻底舍弃护盾，换取游速 +16%、受击减伤 +20%、吞噬成长 +35%！',
    applyStats: (s) => {
      s.noShieldCurse = true;
      s.moveSpeedMul *= 1.16;
      s.dmgTakenMul *= 0.8;
      s.growthMul *= 1.35;
    },
  },
  {
    id: 'curse_blood_pact',
    name: '嗜血契约',
    tag: 'devour',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '♦',
    accent: '#ff426b',
    maxStack: 1,
    cursePenalty: '代价：连续 5 秒未吞噬鱼持续掉血 4/s',
    desc: () => '吞噬回血翻倍（×1.9）、连击得分 +60%，停下进食便会失血的嗜血赌约。',
    applyStats: (s) => {
      s.healMul *= 1.9;
      s.comboScoreBonus += 0.6;
      s.starveBleedSec = 5.0;
    },
  },
  {
    id: 'curse_storm_magnet',
    name: '引雷招祸',
    tag: 'ecology',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '⛈',
    accent: '#ff7096',
    maxStack: 1,
    minStage: 2,
    cursePenalty: '代价：全场精英刷新率额外 +22%',
    desc: () => '吸引更多高危精英，换取吞噬成长 +45% 与全场得分 +45%！',
    applyStats: (s) => {
      s.cursedEliteBonus += 0.22;
      s.growthMul *= 1.45;
      s.scoreBonusMul *= 1.45;
    },
  },
  {
    id: 'curse_iron_fortress',
    name: '重装铁龟',
    tag: 'defense',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '⛨',
    accent: '#ff8a5c',
    maxStack: 1,
    cursePenalty: '代价：冲刺冷却 +45% · 游速 -12%',
    desc: () => '生命上限飙升 +65% 且永久免疫击退与麻痹眩晕，化身深海重装堡垒。',
    applyStats: (s) => {
      s.maxHpMul *= 1.65;
      s.ccImmunePassive = true;
      s.knockbackResist = 0;
      s.stunResist = 0;
      s.dashCdMul *= 1.45;
      s.moveSpeedMul *= 0.88;
    },
  },
  {
    id: 'curse_rage_catalyst',
    name: '暴怒催化剂',
    tag: 'element',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '🔥',
    accent: '#ff5a36',
    maxStack: 1,
    minStage: 2,
    cursePenalty: '代价：全敌鱼移速与攻频 +15%',
    desc: () => '激怒全海域敌人，但你对处于攻击前摇或进攻态的敌鱼/霸主削弱 +75%！',
    applyStats: (s) => {
      s.cursedEnemyBoost *= 1.15;
      s.telegraphHunterBonus += 0.75;
    },
  },
  {
    id: 'curse_void_maw',
    name: '虚空巨口',
    tag: 'devour',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '◉',
    accent: '#e052ff',
    maxStack: 1,
    cursePenalty: '代价：自身受击判定体积增大 +16%',
    desc: () => '可吞噬阈值直接放宽 +14%，且吞噬成长额外 +25%，大口吞天但更易吃弹！',
    applyStats: (s) => {
      s.devourRatio += 0.14;
      s.growthMul *= 1.25;
      s.hitboxScale *= 1.16;
    },
  },
  {
    id: 'curse_overdrive',
    name: '极速过载',
    tag: 'dash',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '⚡',
    accent: '#ff6685',
    maxStack: 1,
    cursePenalty: '代价：受到伤害增加 +30%',
    desc: () => '冲刺冷却 -30%、水泡攻速 +32%、移速 +14%，刀尖起舞的高速玻璃流！',
    applyStats: (s) => {
      s.dashCdMul *= 0.7;
      s.bubbleCdMul *= 0.76;
      s.moveSpeedMul *= 1.14;
      s.dmgTakenMul *= 1.3;
    },
  },
  {
    id: 'curse_duelist',
    name: '逆流死斗',
    tag: 'element',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '⚡',
    accent: '#ff5268',
    maxStack: 1,
    minStage: 2,
    cursePenalty: '代价：受击无敌保护缩短 -0.20 秒',
    desc: () => '缩减容错窗口，换取全元素克制削弱与对霸主伤害飙升 +60%！',
    applyStats: (s) => {
      s.invulnPenaltySec += 0.2;
      s.counterShrinkBonus += 0.6;
    },
  },
  {
    id: 'curse_abyss_gambler',
    name: '深渊赌徒',
    tag: 'ecology',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '🎲',
    accent: '#ff4d88',
    maxStack: 1,
    instantBonusDrafts: 2,
    cursePenalty: '代价：本局后续敌鱼伤害永久 +20%',
    desc: () => '立刻连续额外获得 2 次肉鸽三选一抽卡，瞬间起飞但高关容错大降！',
    applyStats: (s) => {
      s.cursedEnemyDmgMul *= 1.2;
    },
  },
  {
    id: 'curse_twin_venom',
    name: '双刃毒腺',
    tag: 'ecology',
    tagLabel: '禁忌诅咒',
    rarity: 'cursed',
    icon: '☣',
    accent: '#a6ff4d',
    maxStack: 1,
    cursePenalty: '代价：自身常驻 1 层微毒（绝不致死）',
    desc: () => '常驻中毒（可直接永久激活以毒攻毒），且每发水泡必挂强酸蚀并增伤 +25%！',
    applyStats: (s) => {
      s.perpetualPoison = true;
      s.bubbleShrinkMul *= 1.25;
    },
    hooks: {
      onBubbleHit: (ctx) => {
        ctx.host.applyAcid(ctx.fish, 2.4, 0.065);
      },
    },
  },
];
