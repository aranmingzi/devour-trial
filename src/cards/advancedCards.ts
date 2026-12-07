import type { BuffDef } from './types';

/** 19 张全新流派扩展卡（元素异变 6 + 生态猎杀 5 + 水泡/冲刺/吞噬/生存深化 8） */
export const ADVANCED_CARDS: readonly BuffDef[] = [
  // ======================== 元素异变（+6 张） ========================
  {
    id: 'elem_overload',
    name: '元素超载',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'rare',
    icon: '✺',
    accent: '#6cf0ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每次吞噬切换元素时，以自身为中心爆出 10 发高能克制水泡波！'
        : '切元素爆出 16 发强力穿透水泡波，且水泡削弱额外 +15%。',
    applyStats: (s, lv) => {
      s.elemSwitchNovaCount = Math.max(s.elemSwitchNovaCount, lv === 1 ? 10 : 16);
      if (lv >= 2) s.bubbleShrinkMul *= 1.15;
    },
    hooks: {
      onDevour: (ctx) => {
        if (ctx.switchedElement) {
          const count = ctx.stacks >= 2 ? 16 : 10;
          ctx.host.spawnRadialBubbles(ctx.host.playerX, ctx.host.playerY, count, {
            speed: 740,
            life: 0.78,
            scale: ctx.stacks >= 2 ? 0.46 : 0.38,
            knockback: 110,
            shrinkMul: ctx.stacks >= 2 ? 1.45 : 1.2,
          });
          if (ctx.host.stats.duoPrismSmite) {
            ctx.host.smiteNearestEnemies(4);
          }
        }
      },
    },
  },
  {
    id: 'tri_prism_shot',
    name: '三色棱光',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'epic',
    icon: '◈',
    accent: '#ffe47a',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每第 5 次吐泡化为全属性棱光齐射，必定触发元素克制与暴击火花！'
        : '缩短至每第 3 次吐泡必发全属性棱光，克制削弱再 +25%！',
    applyStats: (s, lv) => {
      s.omniCounterEvery = s.omniCounterEvery > 0 ? Math.min(s.omniCounterEvery, lv === 1 ? 5 : 3) : lv === 1 ? 5 : 3;
      if (lv >= 2) s.counterShrinkBonus += 0.25;
    },
  },
  {
    id: 'arc_chain',
    name: '电弧链泡',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'epic',
    icon: '↯',
    accent: '#56e8ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡命中敌鱼时释放电弧，自动弹跳削弱附近 220px 内 1 名敌人。'
        : '电弧连续弹跳 2 名敌人并提升 35% 传导削弱，群战压血神技！',
    applyStats: (s, lv) => {
      s.arcChainTargets = Math.max(s.arcChainTargets, lv);
    },
    hooks: {
      onBubbleHit: (ctx) => {
        ctx.host.arcLightning(ctx.fish, ctx.stacks, ctx.stacks >= 2 ? 0.85 : 0.62);
      },
    },
  },
  {
    id: 'venom_contagion',
    name: '毒爆传染',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'rare',
    icon: '☢',
    accent: '#c87aff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '吞噬处于酸蚀或减速状态的敌鱼时，炸出 240px 剧毒雾环传染周边敌群。'
        : '毒爆半径与酸蚀强度大增，且吞噬任意大鱼都会额外挂酸蚀冲击。',
    applyStats: (s, lv) => {
      s.acidDeathCloud = true;
      if (lv >= 2) s.counterShrinkBonus += 0.2;
    },
  },
  {
    id: 'solar_sear',
    name: '炽光灼烧',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'common',
    icon: '☀',
    accent: '#ffd052',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '克制命中或光属性水泡额外附带 2 秒炽光灼蚀（每秒持续压体型）。'
        : '灼蚀翻倍并全属性生效，对高血霸主持久战收益极高。',
    applyStats: (s, lv) => {
      s.solarBurnRate = Math.max(s.solarBurnRate, lv === 1 ? 0.045 : 0.075);
    },
    hooks: {
      onBubbleHit: (ctx) => {
        if (ctx.stacks >= 2 || ctx.countered || ctx.host.playerElement === 'solar') {
          ctx.host.applyAcid(ctx.fish, 2.0, ctx.stacks >= 2 ? 0.075 : 0.045);
        }
      },
    },
  },
  {
    id: 'counter_ward',
    name: '逆克制反震',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'rare',
    icon: '△',
    accent: '#ffd86b',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '受到克制自己的敌鱼攻击时减伤 14%，并反震削弱攻击者 10% 体型。'
        : '反震削弱提升至 18%，且全元素克制吞噬阈值额外放宽 +6%！',
    applyStats: (s, lv) => {
      s.counteredReflect = Math.max(s.counteredReflect, lv === 1 ? 0.1 : 0.18);
      if (lv >= 2) s.counterDevourBonus += 0.06;
    },
  },

  // ======================== 生态猎杀（+5 张） ========================
  {
    id: 'deep_angler',
    name: '深海垂钓者',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'rare',
    icon: '🎣',
    accent: '#6ef2d6',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '特殊生态鱼刷新率 +60%、同屏上限 +1，更频繁获取强力双向生态增益。'
        : '特殊生态鱼刷新率 +120%、同屏上限 +2，且吃特殊鱼正面时长再 +25%！',
    applyStats: (s, lv) => {
      s.specialSpawnMul *= lv === 1 ? 1.6 : 2.2;
      s.specialCapBonus += lv;
      if (lv >= 2) s.specialBuffDurMul *= 1.25;
    },
  },
  {
    id: 'symbiotic_feast',
    name: '双生消化',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'epic',
    icon: '☯',
    accent: '#8cf7b2',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '同时持有 2 种以上限时正面增益时，水泡削弱与攻速额外 +22%！'
        : '双增益共鸣飙升至 +38% 削弱与攻速，并缩短特殊鱼负面 25%。',
    applyStats: (s, lv) => {
      s.dualSpecialBonus = Math.max(s.dualSpecialBonus, lv === 1 ? 0.22 : 0.38);
      if (lv >= 2) s.specialDebuffDurMul *= 0.75;
    },
  },
  {
    id: 'apex_bounty',
    name: '猎皇赏金',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'legendary',
    icon: '👑',
    accent: '#ffe066',
    maxStack: 1,
    minStage: 2,
    desc: () => '每吞噬 1 条精英词缀鱼，永久获得 +6 生命上限与 +3% 水泡削弱（最多叠 10 层，跨关保留）！',
    applyStats: (s) => {
      s.eliteBountyActive = true;
    },
  },
  {
    id: 'reef_ambush',
    name: '礁石伏击',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'common',
    icon: '⛰',
    accent: '#78e0c8',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '贴近任意海底礁石 155px 内作战时，受击减伤 16% 且吐泡攻速 +22%。'
        : '贴礁伏击升级为减伤 24% 且攻速 +35%，躲射线反打绝配！',
    applyStats: (s, lv) => {
      s.reefAmbushLevel = Math.max(s.reefAmbushLevel, lv);
    },
  },
  {
    id: 'current_master',
    name: '洋流主宰',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'common',
    icon: '〰',
    accent: '#5ce8ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '在单向洋流中启动冲刺可返还 60% 冲刺冷却并获 2 秒游速爆发。'
        : '洋流冲刺直接返还 90% 冷却并获 3 秒加速与水泡加速，全图机动之王！',
    applyStats: (s, lv) => {
      s.currentMastery = true;
      if (lv >= 2) s.moveSpeedMul *= 1.08;
    },
  },

  // ======================== 四大流派深度变体（+8 张） ========================
  {
    id: 'boomerang_bubble',
    name: '回旋折返泡',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'epic',
    icon: '↩',
    accent: '#63e8ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡飞至射程后段自动向你折返并清空命中表，造成二次回旋削弱！'
        : '折返泡弹程再 +25%、削弱 +18%，来回切割整片鱼群。',
    applyStats: (s, lv) => {
      s.bubbleBoomerang = true;
      if (lv >= 2) { s.bubbleLifeMul *= 1.25; s.bubbleShrinkMul *= 1.18; }
    },
  },
  {
    id: 'blast_bubble',
    name: '重压爆裂泡',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'rare',
    icon: '✸',
    accent: '#ff9d5c',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡命中敌鱼或礁石时发生 95px 爆裂溅射，震荡削弱周围敌鱼。'
        : '爆裂半径扩至 135px 且水泡体积 +18%，清剿集群幼鱼/护卫利器！',
    applyStats: (s, lv) => {
      s.bubbleExplodeRadius = Math.max(s.bubbleExplodeRadius, lv === 1 ? 95 : 135);
      if (lv >= 2) s.bubbleSizeMul *= 1.18;
    },
  },
  {
    id: 'charge_cannon',
    name: '蓄力巨炮',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'legendary',
    icon: '◉',
    accent: '#ffbe6b',
    maxStack: 2,
    minStage: 2,
    desc: (lv) =>
      lv === 1
        ? '停火 1.2 秒后自动蓄满一发 2.2 倍超大穿透巨泡（双倍削弱与高击退）。'
        : '蓄力缩短至 0.85 秒，巨泡削弱飙升至 2.8 倍且必定触发克制火花！',
    applyStats: (s, lv) => {
      s.chargeShotSec = s.chargeShotSec > 0 ? Math.min(s.chargeShotSec, lv === 1 ? 1.2 : 0.85) : lv === 1 ? 1.2 : 0.85;
    },
  },
  {
    id: 'mirage_decoy',
    name: '折跃诱饵',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'epic',
    icon: '◎',
    accent: '#b49eff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '启动冲刺在原地释放 1.2 秒脉冲波，震散 160px 内飞来的普通弹幕。'
        : '清弹半径扩至 230px 且冲刺冷却 -12%，高关穿弹核心卡！',
    applyStats: (s, lv) => {
      s.dashDecoySec = Math.max(s.dashDecoySec, lv === 1 ? 1.2 : 1.8);
      if (lv >= 2) s.dashCdMul *= 0.88;
    },
    hooks: {
      onDashStart: (ctx) => {
        ctx.host.clearNearbyHazards(ctx.x, ctx.y, ctx.stacks >= 2 ? 230 : 160);
      },
    },
  },
  {
    id: 'momentum_ram',
    name: '蓄能冲撞',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'common',
    icon: '➔',
    accent: '#ffb84d',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '冲刺速度 +15%，冲刺期间每吞噬或破甲撞击 1 条鱼延长 0.04 秒冲程。'
        : '冲刺速度 +26%，每撞击延长 0.06 秒冲程且直接附带 8% 基础冲撞破甲！',
    applyStats: (s, lv) => {
      s.dashSpeedMul *= lv === 1 ? 1.15 : 1.26;
      s.dashRamExtend = Math.max(s.dashRamExtend, lv === 1 ? 0.04 : 0.06);
      if (lv >= 2) s.dashArmorBreak = Math.max(s.dashArmorBreak, 0.08);
    },
  },
  {
    id: 'blood_vengeance',
    name: '血债血偿',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'rare',
    icon: '✦',
    accent: '#ff708c',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '受击后 3 秒内吞噬任意鱼回复 1.8 倍血量，并立刻解除禁疗与剧毒。'
        : '复仇回血提升至 2.4 倍并返还 50% 冲刺冷却，硬拼反杀神技！',
    applyStats: (s, lv) => {
      s.vengeanceHealMul = Math.max(s.vengeanceHealMul, lv === 1 ? 1.8 : 2.4);
    },
  },
  {
    id: 'nimble_frame',
    name: '微缩闪避',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'rare',
    icon: '◇',
    accent: '#8ef5ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '自身受击判定半径缩小 14% 且游速 +8%，钻过密集激光与弹缝更轻松。'
        : '判定半径缩小 22%、游速 +14%，高难弹幕走位天花板！',
    applyStats: (s, lv) => {
      s.hitboxScale *= lv === 1 ? 0.86 : 0.78;
      s.moveSpeedMul *= lv === 1 ? 1.08 : 1.14;
    },
  },
  {
    id: 'aegis_shatter',
    name: '临危逆鳞',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'epic',
    icon: '✧',
    accent: '#9cf2ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '护盾被击碎瞬间获 1.2 秒 +30% 移速爆发，并震碎周围 240px 弹幕！'
        : '同时炸出 12 发反击冰泡，且每关开局自带 28 点护盾。',
    applyStats: (s, lv) => {
      s.shieldBreakBurst = true;
      if (lv >= 2) s.overhealShieldCap = Math.max(s.overhealShieldCap, 42);
    },
  },
];
