import type { BuffDef } from './types';

/** 27 张既有核心基础词条（已按 5 档稀有度分层，并完成 R1 反无敌平衡校准） */
export const CORE_CARDS: readonly BuffDef[] = [
  // ======================== 水泡强化 ========================
  {
    id: 'triple_spread',
    name: '三发扇形散射',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'rare',
    icon: '≋',
    accent: '#38e8ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每次吐泡射出 3 发扇形水泡，大幅扩展控场与压血覆盖面。'
        : '进阶为 5 发宽幅扇形水泡，覆盖大半水域（仍绝不致死）。',
    applyStats: (s, lv) => {
      s.bubbleCount += lv === 1 ? 2 : 4;
      s.bubbleSpreadRad = Math.max(s.bubbleSpreadRad, lv === 1 ? 0.24 : 0.4);
    },
  },
  {
    id: 'high_pressure',
    name: '高压水泡',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'common',
    icon: '◎',
    accent: '#57c7ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡附带强劲击退，命中非霸体敌人的红色前摇可直接打断并硬直。'
        : '击退与打断硬直全面增强，且水泡削弱效率额外 +15%。',
    applyStats: (s, lv) => {
      s.bubbleKnockback += lv === 1 ? 140 : 210;
      s.bubbleInterrupt = true;
      if (lv >= 2) s.bubbleShrinkMul *= 1.15;
    },
    hooks: {
      onBubbleHit: (ctx) => {
        const force = ctx.stacks >= 2 ? 210 : 140;
        ctx.host.knockbackFish(ctx.fish, ctx.bulletAngle, force);
        if (ctx.wasTelegraph) {
          const ok = ctx.host.interruptFish(ctx.fish, ctx.stacks >= 2 ? 1.05 : 0.8);
          if (ok) {
            ctx.host.popText(ctx.fish.spr.x, ctx.fish.spr.y - ctx.fish.radius - 26, '打断！', '#7ef0ff', 20);
            ctx.host.ringFx(ctx.fish.spr.x, ctx.fish.spr.y, ctx.fish.radius * 0.7, ctx.fish.radius * 2.1, 0x57c7ff, 360);
          }
        }
      },
    },
  },
  {
    id: 'acid_bubble',
    name: '酸蚀气泡',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'common',
    icon: '✦',
    accent: '#c46cff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡命中后在 2 秒内持续酸蚀缩水（每秒 -5.5%，止步于可吞噬线）。'
        : '酸蚀延长至 2.6 秒，每秒持续缩水 -8.5%，对巨兽与霸主极有效。',
    hooks: {
      onBubbleHit: (ctx) => {
        const dur = ctx.stacks >= 2 ? 2.6 : 2.0;
        const rate = ctx.stacks >= 2 ? 0.085 : 0.055;
        ctx.host.applyAcid(ctx.fish, dur, rate);
        if (ctx.host.stats.duoFrostAcidNova && ctx.fish.slowT > 0) {
          ctx.host.triggerFrostAcidNova(ctx.fish);
        }
      },
    },
  },
  {
    id: 'rapid_stream',
    name: '激流连吐',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'common',
    icon: '»',
    accent: '#70f0ff',
    maxStack: 3,
    desc: (lv) => `水泡发射间隔再降 20%、弹速 +16%（当前第 ${lv} 层），风筝手感极快。`,
    applyStats: (s, lv) => {
      s.bubbleCdMul *= Math.pow(0.8, lv);
      s.bubbleSpeedMul *= Math.pow(1.16, lv);
    },
  },
  {
    id: 'pierce_bubble',
    name: '穿透巨泡',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'rare',
    icon: '◉',
    accent: '#85b8ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡体积 +28%，可穿透 1 条敌人同时削弱后排目标。'
        : '水泡体积 +50%，可连续穿透 2 条敌人且削弱效率 +12%。',
    applyStats: (s, lv) => {
      s.bubbleSizeMul *= lv === 1 ? 1.28 : 1.5;
      s.bubblePierce += lv;
      if (lv >= 2) s.bubbleShrinkMul *= 1.12;
    },
  },
  {
    id: 'frost_bubble',
    name: '极寒冰泡',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'rare',
    icon: '❄',
    accent: '#8cf2ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡附带寒霜减速（敌鱼移速 -26%，持续 1.8 秒），拉扯追兵极佳。'
        : '寒霜升级为 -36% 减速（2.5 秒），且对减速敌鱼与霸主削弱效率额外 +22%！',
    applyStats: (s, lv) => {
      s.bubbleSlowSec = Math.max(s.bubbleSlowSec, lv === 1 ? 1.8 : 2.5);
      s.bubbleSlowStrength = Math.max(s.bubbleSlowStrength, lv === 1 ? 0.26 : 0.36);
      if (lv >= 2) s.slowTargetBonus += 0.22;
    },
    hooks: {
      onBubbleHit: (ctx) => {
        const dur = ctx.stacks >= 2 ? 2.5 : 1.8;
        const mul = ctx.stacks >= 2 ? 0.64 : 0.74;
        ctx.host.applyFishSlow(ctx.fish, dur, mul);
        if (ctx.host.stats.duoFrostAcidNova && ctx.fish.acidT > 0) {
          ctx.host.triggerFrostAcidNova(ctx.fish);
        }
      },
    },
  },
  {
    id: 'homing_bubble',
    name: '追踪水雷',
    tag: 'bubble',
    tagLabel: '水泡强化',
    rarity: 'epic',
    icon: '⌖',
    accent: '#6be0ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '水泡飞行中自动弯折追踪前方敌鱼，且弹程 +25%，高速游击必中。'
        : '追踪锁敌转向翻倍、弹程 +42%，且水泡削弱与对霸主伤害 +15%！',
    applyStats: (s, lv) => {
      s.bubbleHomingRate = Math.max(s.bubbleHomingRate, lv === 1 ? 2.8 : 5.4);
      s.bubbleLifeMul *= lv === 1 ? 1.25 : 1.42;
      if (lv >= 2) s.bubbleShrinkMul *= 1.15;
    },
  },
  {
    id: 'fight_poison',
    name: '以毒攻毒',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'rare',
    icon: '☣',
    accent: '#8eff7a',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '承受中毒/减速/掉体重/禁疗期间水泡削弱 +30%、攻速 +20%，异常时长 -25%。'
        : '异常期间水泡削弱 +50%、攻速 +30%，负面异常持续时间 -40%！',
    applyStats: (s, lv) => {
      s.venomPower = lv;
      s.debuffDurMul *= lv === 1 ? 0.75 : 0.6;
    },
  },
  {
    id: 'prism_mastery',
    name: '三元共鸣',
    tag: 'element',
    tagLabel: '元素异变',
    rarity: 'epic',
    icon: '❖',
    accent: '#ffe26a',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '元素克制削弱与对霸主伤害额外 +45%，切属性爆发质变。'
        : '元素克制增伤飙升至 +90%，且非克制水泡也有 25% 概率触发暴击火花（+35% 削弱）！',
    applyStats: (s, lv) => {
      s.counterShrinkBonus += lv === 1 ? 0.45 : 0.9;
      if (lv >= 2) s.bubbleCritChance = Math.max(s.bubbleCritChance, 0.25);
    },
  },

  // ======================== 冲刺强化 ========================
  {
    id: 'armor_ram',
    name: '冲撞破甲',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'rare',
    icon: '⚡',
    accent: '#ffbe4d',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '冲刺撞击尚不可吞噬的大鱼不受伤，弹开对方并直接削减 15% 体型！'
        : '破甲撞击削减提升至 22% 体型，且可无视甲壳鱼正面重甲。',
    applyStats: (s, lv) => {
      s.dashArmorBreak = lv === 1 ? 0.15 : 0.22;
    },
  },
  {
    id: 'chain_dash',
    name: '连杀冲刺',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'rare',
    icon: '↻',
    accent: '#ffd84d',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每次吞噬成功后立刻返还 75% 冲刺冷却，连续近战收割节奏极快。'
        : '吞噬直接返还 100% 冲刺冷却，且冲刺速度额外 +14%（连冲受疲劳约束）。',
    applyStats: (s, lv) => {
      if (lv >= 2) s.dashSpeedMul *= 1.14;
    },
    hooks: {
      onDevour: (ctx) => {
        ctx.host.refundDashCd(ctx.stacks >= 2 ? 1.0 : 0.75);
        if (ctx.host.stats.duoStormEye) {
          ctx.host.clearNearbyHazards(ctx.host.playerX, ctx.host.playerY, 280);
          ctx.host.pullPreyToPlayer(320, false);
        }
      },
    },
  },
  {
    id: 'slipstream',
    name: '激波尾流',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'common',
    icon: '☄',
    accent: '#ffa257',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每次启动冲刺瞬间向前方扇面喷射 5 发水泡，贴脸起手自带削弱。'
        : '启动冲刺喷射 8 发高速水泡，且冲刺冷却额外 -12%。',
    applyStats: (s, lv) => {
      if (lv >= 2) s.dashCdMul *= 0.88;
    },
    hooks: {
      onDashStart: (ctx) => {
        const count = ctx.stacks >= 2 ? 8 : 5;
        const spread = 0.72;
        for (let i = 0; i < count; i++) {
          const frac = i / (count - 1) - 0.5;
          ctx.host.spawnExtraBubble({
            x: ctx.x,
            y: ctx.y,
            angle: ctx.dir + frac * spread,
            speed: 860,
            life: 0.75,
            scale: 0.36,
            knockback: 65,
          });
        }
      },
    },
  },
  {
    id: 'phantom_dash',
    name: '幽影长冲',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'epic',
    icon: '»',
    accent: '#90f7ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '冲刺距离 +22%、冲刺冷却 -14%，穿越密集弹幕更游刃有余。'
        : '冲刺距离 +38%、冷却 -22%，且首次非疲劳冲刺结束追加 0.18 秒残影闪避！',
    applyStats: (s, lv) => {
      s.dashTimeMul *= lv === 1 ? 1.22 : 1.38;
      s.dashCdMul *= lv === 1 ? 0.86 : 0.78;
      if (lv >= 2) s.dashEndInvuln = Math.max(s.dashEndInvuln, 0.18);
    },
  },
  {
    id: 'vortex_dash',
    name: '吸潮涡冲',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'rare',
    icon: '🌀',
    accent: '#5be6ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '启动冲刺瞬间掀起 260px 涡流，将附近可吞噬小鱼吸向嘴边并缓速大鱼。'
        : '涡流扩至 360px，强吸猎物并直接震荡削弱范围内大鱼！',
    applyStats: (s, lv) => {
      s.dashVortexRadius = Math.max(s.dashVortexRadius, lv === 1 ? 260 : 360);
      s.dashVortexLevel = Math.max(s.dashVortexLevel, lv);
    },
    hooks: {
      onDashStart: (ctx) => {
        ctx.host.pullPreyToPlayer(ctx.stacks >= 2 ? 360 : 260, ctx.stacks >= 2);
      },
    },
  },
  {
    id: 'thunder_wake',
    name: '雷霆尾迹',
    tag: 'dash',
    tagLabel: '冲刺强化',
    rarity: 'epic',
    icon: '⚡',
    accent: '#ffd84d',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '冲刺启动时向后方扇面留下 4 枚滞空高压电泡，自动震退并削弱追兵。'
        : '留下 7 枚强力高伤滞空电泡，风筝高速猎手与霸主追击神技！',
    applyStats: (s, lv) => {
      s.thunderWakeCount = Math.max(s.thunderWakeCount, lv === 1 ? 4 : 7);
    },
    hooks: {
      onDashStart: (ctx) => {
        const count = ctx.stacks >= 2 ? 7 : 4;
        const spread = 1.1;
        for (let i = 0; i < count; i++) {
          const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
          ctx.host.spawnExtraBubble({
            x: ctx.x,
            y: ctx.y,
            angle: ctx.dir + Math.PI + frac * spread,
            speed: 145 + (i % 2) * 55,
            life: ctx.stacks >= 2 ? 2.1 : 1.6,
            scale: ctx.stacks >= 2 ? 0.5 : 0.44,
            knockback: 180,
            shrinkMul: ctx.stacks >= 2 ? 1.4 : 1.15,
            tint: 0xffe46b,
          });
        }
        if (ctx.host.stats.duoElectroDash) {
          ctx.host.clearNearbyHazards(ctx.x, ctx.y, 240);
          ctx.host.smiteNearestEnemies(2);
        }
      },
    },
  },

  // ======================== 吞噬变异 ========================
  {
    id: 'greedy_maw',
    name: '贪婪之口',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'rare',
    icon: '◒',
    accent: '#7ef7b2',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '可吞噬体型阈值从 90% 放宽至 100%，同体型直接一口生吞！'
        : '可吞噬阈值放宽至 108%，配合元素克制最高 128% 越级强吞！',
    applyStats: (s, lv) => {
      s.devourRatio += lv === 1 ? 0.1 : 0.18;
    },
  },
  {
    id: 'digest_shock',
    name: '消化震荡',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'common',
    icon: '✳',
    accent: '#6ef2d6',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每次吞噬后以自身为中心炸出一圈 10 发削弱水泡，自动铺垫下一口。'
        : '炸出 16 发大号高能削弱水泡，清群滚雪球效率翻倍。',
    hooks: {
      onDevour: (ctx) => {
        const count = ctx.stacks >= 2 ? 16 : 10;
        ctx.host.spawnRadialBubbles(ctx.host.playerX, ctx.host.playerY, count, {
          speed: ctx.stacks >= 2 ? 680 : 620,
          life: 0.7,
          scale: ctx.stacks >= 2 ? 0.44 : 0.36,
          knockback: 80,
          shrinkMul: ctx.stacks >= 2 ? 1.25 : 1.0,
        });
      },
    },
  },
  {
    id: 'feast_frenzy',
    name: '饕餮进食',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'common',
    icon: '▲',
    accent: '#a8ff78',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '吞噬成长 +26%、回血 +35%，且吞噬后 2 秒内游速 +18%。'
        : '吞噬成长 +50%、回血 +65%，吞噬后 3 秒内游速 +26%。',
    applyStats: (s, lv) => {
      s.growthMul *= lv === 1 ? 1.26 : 1.5;
      s.healMul *= lv === 1 ? 1.35 : 1.65;
    },
    hooks: {
      onDevour: (ctx) => {
        ctx.host.grantSpeedBoost(ctx.stacks >= 2 ? 1.26 : 1.18, ctx.stacks >= 2 ? 3.0 : 2.0);
      },
    },
  },
  {
    id: 'gourmet_stomach',
    name: '深海饕餮胃',
    tag: 'ecology',
    tagLabel: '生态猎杀',
    rarity: 'rare',
    icon: '★',
    accent: '#ffe066',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '吞噬特殊生态鱼时，正面 Buff 时长 +40%，负面 Debuff 时长 -45%。'
        : '特殊鱼正面 Buff 时长 +75%，负面 Debuff 时长骤减 -65%！',
    applyStats: (s, lv) => {
      s.specialBuffDurMul *= lv === 1 ? 1.4 : 1.75;
      s.specialDebuffDurMul *= lv === 1 ? 0.55 : 0.35;
    },
  },
  {
    id: 'blood_leech_fang',
    name: '嗜血巨颚',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'epic',
    icon: '🩸',
    accent: '#ff6b8a',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '生命上限 +26、吞噬回血 +30%，溢出治疗转化为护盾（最高 38 点）。'
        : '生命上限 +56、吞噬回血 +58%，溢出护盾上限提升至 68 点（受总盾上限约束）！',
    applyStats: (s, lv) => {
      s.maxHpFlat += lv === 1 ? 26 : 56;
      s.healMul *= lv === 1 ? 1.3 : 1.58;
      s.overhealShieldCap = Math.max(s.overhealShieldCap, lv === 1 ? 38 : 68);
    },
  },
  {
    id: 'combo_overdrive',
    name: '连击狂热',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'epic',
    icon: '🔥',
    accent: '#ff9b42',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '连击断连时间 +2.0 秒；每层连击提供 +2.5% 移速与 +3.5% 吐泡攻速（最多 10 层）。'
        : '每层连击提供 +3.8% 移速与 +5.2% 攻速，且连击得分额外 +30%！',
    applyStats: (s, lv) => {
      s.comboWindowBonus += lv === 1 ? 2.0 : 3.0;
      s.comboMovePerStack = Math.max(s.comboMovePerStack, lv === 1 ? 0.025 : 0.038);
      s.comboFirePerStack = Math.max(s.comboFirePerStack, lv === 1 ? 0.035 : 0.052);
      if (lv >= 2) s.comboScoreBonus += 0.3;
    },
  },
  {
    id: 'predator_instinct',
    name: '深海猎手本能',
    tag: 'devour',
    tagLabel: '吞噬变异',
    rarity: 'rare',
    icon: '🦈',
    accent: '#78ffb5',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '游速 +10%、成长 +18%；吞噬大鱼/精英后 4 秒内水泡削弱 +35%。'
        : '游速 +18%、成长 +34%；吞噬大鱼后 6 秒内水泡削弱飙升 +55%！',
    applyStats: (s, lv) => {
      s.moveSpeedMul *= lv === 1 ? 1.1 : 1.18;
      s.growthMul *= lv === 1 ? 1.18 : 1.34;
      s.predatorFrenzySec = Math.max(s.predatorFrenzySec, lv === 1 ? 4.0 : 6.0);
      s.predatorFrenzyBonus = Math.max(s.predatorFrenzyBonus, lv === 1 ? 0.35 : 0.55);
    },
    hooks: {
      onDevour: (ctx) => {
        if (ctx.fish.len > 95 || ctx.fish.affix) {
          const dur = ctx.stacks >= 2 ? 6.0 : 4.0;
          const bonus = ctx.stacks >= 2 ? 0.55 : 0.35;
          ctx.host.grantPredatorFrenzy(dur, bonus);
        }
      },
    },
  },

  // ======================== 生存反制 ========================
  {
    id: 'reactive_nova',
    name: '应激反震',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'common',
    icon: '◈',
    accent: '#ff8ec7',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '受击减伤 16%，并在受伤瞬间炸出 12 发击退水泡逼退周围大鱼。'
        : '受击减伤 26%，炸出 18 发水泡并立刻返还 80% 冲刺冷却脱离险境。',
    applyStats: (s, lv) => {
      s.dmgTakenMul *= lv === 1 ? 0.84 : 0.74;
    },
    hooks: {
      onDamaged: (ctx) => {
        const count = ctx.stacks >= 2 ? 18 : 12;
        ctx.host.spawnRadialBubbles(ctx.host.playerX, ctx.host.playerY, count, {
          speed: 700,
          life: 0.62,
          scale: 0.4,
          knockback: 200,
          shrinkMul: 1.25,
          tint: 0xffb3e6,
        });
        ctx.host.ringFx(ctx.host.playerX, ctx.host.playerY, 24, 210, 0xff8ec7, 360);
        if (ctx.stacks >= 2) ctx.host.refundDashCd(0.8);
      },
    },
  },
  {
    id: 'steady_scales',
    name: '稳固重鳞',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'common',
    icon: '⛨',
    accent: '#9ef2ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '击退距离 -40%、眩晕时长 -40%，且受到重击退时向四周炸出击退水泡。'
        : '击退距离 -60%、眩晕时长 -60%，且生命上限额外 +32。',
    applyStats: (s, lv) => {
      s.knockbackResist *= lv === 1 ? 0.6 : 0.4;
      s.stunResist *= lv === 1 ? 0.6 : 0.4;
      s.heavyScaleCounter = true;
      if (lv >= 2) s.maxHpFlat += 32;
    },
  },
  {
    id: 'abyssal_carapace',
    name: '深渊重甲',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'rare',
    icon: '🛡',
    accent: '#7ec8ff',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '生命上限 +22%，受击无敌保护时间 +0.16 秒（总无敌上限 0.85s）。'
        : '生命上限 +38%、受击减伤 12%，受击无敌保护 +0.26 秒！',
    applyStats: (s, lv) => {
      s.maxHpMul *= lv === 1 ? 1.22 : 1.38;
      s.invulnBonusSec += lv === 1 ? 0.16 : 0.26;
      if (lv >= 2) s.dmgTakenMul *= 0.88;
    },
  },
  {
    id: 'coral_regen',
    name: '珊瑚再生膜',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'epic',
    icon: '✚',
    accent: '#88ffbe',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '每 10 秒自动生成 22 点再生护盾，脱战 3.5 秒后每秒缓慢回血 +2.0 HP。'
        : '每 8 秒生成 36 点再生护盾，脱战持续回血提升至 +3.5 HP/秒！',
    applyStats: (s, lv) => {
      s.regenShieldPeriod = lv === 1 ? 10.0 : 8.0;
      s.regenShieldAmt = lv === 1 ? 22 : 36;
      s.regenHpPerSec = lv === 1 ? 2.0 : 3.5;
    },
  },
  {
    id: 'crisis_surge',
    name: '绝境逆涌',
    tag: 'defense',
    tagLabel: '生存反制',
    rarity: 'epic',
    icon: '⚠',
    accent: '#ff7096',
    maxStack: 2,
    desc: (lv) =>
      lv === 1
        ? '生命低于 45% 激发绝境：移速 +20%、攻速 +32%、冲刺冷却 -28%、水泡削弱 +30%。'
        : '阈值放宽至 52%，且每关首次跌破 30% 血自动爆发 48 点保命护盾与清场震荡波！',
    applyStats: (s, lv) => {
      s.crisisThreshold = Math.max(s.crisisThreshold, lv === 1 ? 0.45 : 0.52);
      s.crisisLevel = Math.max(s.crisisLevel, lv);
    },
  },
];
