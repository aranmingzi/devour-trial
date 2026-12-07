import type { BuffDef } from './types';

/** 8 张「双卡超进化（Duo Evolutions）」：同时持有 2 张前置词条后高权重解锁，流派终极质变 */
export const DUO_CARDS: readonly BuffDef[] = [
  {
    id: 'duo_swarm_homing',
    name: '蜂群追踪阵',
    tag: 'bubble',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '✧',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['triple_spread', 'homing_bubble'],
    desc: () => '【三发散射 × 追踪水雷】每次吐泡额外发射 2 发微型高速追踪子泡，全屏自动索敌！',
    applyStats: (s) => {
      s.duoSwarmHoming = true;
      s.bubbleHomingRate = Math.max(s.bubbleHomingRate, 6.2);
      s.bubbleShrinkMul *= 1.18;
    },
  },
  {
    id: 'duo_frost_acid',
    name: '凛冬酸爆',
    tag: 'element',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '❄',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['frost_bubble', 'acid_bubble'],
    desc: () => '【极寒冰泡 × 酸蚀气泡】命中同时受减速与酸蚀的敌人时引爆 190px 霜毒新星，群体削弱！',
    applyStats: (s) => {
      s.duoFrostAcidNova = true;
      s.slowTargetBonus += 0.25;
    },
  },
  {
    id: 'duo_electro_dash',
    name: '电磁破阵龙卷',
    tag: 'dash',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '⚡',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['armor_ram', 'thunder_wake'],
    desc: () => '【冲撞破甲 × 雷霆尾迹】冲刺瞬间震碎 240px 内敌方弹幕，并向最近 2 名敌人降下破甲落雷！',
    applyStats: (s) => {
      s.duoElectroDash = true;
      s.dashArmorBreak += 0.08;
    },
  },
  {
    id: 'duo_glutton_maw',
    name: '暴食深渊魔口',
    tag: 'devour',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '◒',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['greedy_maw', 'blood_leech_fang'],
    desc: () => '【贪婪之口 × 嗜血巨颚】吞噬大鱼自动将 340px 内所有可吞鱼拉向嘴边并获 18 点护盾！',
    applyStats: (s) => {
      s.duoGluttonPull = true;
      s.devourRatio += 0.06;
    },
    hooks: {
      onDevour: (ctx) => {
        if (ctx.fish.len > 95 || ctx.wasBoss) {
          ctx.host.pullPreyToPlayer(340, false);
          ctx.host.grantShield(18, Math.max(48, ctx.host.stats.overhealShieldCap));
        }
      },
    },
  },
  {
    id: 'duo_storm_eye',
    name: '永动风暴眼',
    tag: 'dash',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '🌀',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['chain_dash', 'vortex_dash'],
    desc: () => '【连杀冲刺 × 吸潮涡冲】每次吞噬返还冷却时，自动掀起 280px 清弹涡流并拉近残血鱼！',
    applyStats: (s) => {
      s.duoStormEye = true;
      s.dashSpeedMul *= 1.12;
    },
  },
  {
    id: 'duo_prism_smite',
    name: '三元天罚',
    tag: 'element',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '❖',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['prism_mastery', 'elem_overload'],
    desc: () => '【三元共鸣 × 元素超载】每次切换元素瞬间，向全屏最近 4 名敌人降下克制天罚光束！',
    applyStats: (s) => {
      s.duoPrismSmite = true;
      s.counterShrinkBonus += 0.35;
    },
  },
  {
    id: 'duo_fortress_break',
    name: '深海堡垒',
    tag: 'defense',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '🛡',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['abyssal_carapace', 'coral_regen'],
    desc: () => '【深渊重甲 × 珊瑚再生膜】护盾破碎时瞬间炸出 16 发寒霜反击泡，且生命上限再 +25%！',
    applyStats: (s) => {
      s.duoFortressBreak = true;
      s.shieldBreakBurst = true;
      s.maxHpMul *= 1.25;
    },
  },
  {
    id: 'duo_doom_beam',
    name: '末日狂潮',
    tag: 'ecology',
    tagLabel: '双卡超进化',
    rarity: 'duo',
    icon: '☣',
    accent: '#ffe57a',
    maxStack: 1,
    requires: ['crisis_surge', 'fight_poison'],
    desc: () => '【绝境逆涌 × 以毒攻毒】低血或承受异常状态期间，水泡体积暴涨 +45%、对霸主伤害再 +30%！',
    applyStats: (s) => {
      s.duoDoomBeam = true;
      s.bubbleSizeMul *= 1.2;
    },
  },
];
