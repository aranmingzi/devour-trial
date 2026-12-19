import type { SpecialFishKind } from './config';
import type { ElementId } from './elements';
import type { PlayerStats } from './stats';

export type SpeciesId = 'coral_fin' | 'volt_sword' | 'venom_angler' | 'abyss_shark';

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  role: string;
  tex: string;
  accent: string;
  tint: number;
  startElement: ElementId;
  unlockCost: number;
  unlockHint: string;
  traitTitle: string;
  traitDesc: string;
  /** 开局基础属性修正（叠加在基础属性与词条之上） */
  applyBaseStats: (s: PlayerStats) => void;
  /** 是否天生自带冲刺吞噬刷新全部冷却 */
  dashEatFullRefund?: boolean;
  /** 是否天生水泡自带微酸蚀 */
  innateAcid?: boolean;
  /** 元素切换后攻速爆发时长（秒） */
  elemShiftHasteSec?: number;
  /** 狂食暴走充能倍率 */
  frenzyGainMul?: number;
  /** 狂食磁吸半径倍率 */
  frenzyPullMul?: number;
}

export const SPECIES_LIST: readonly SpeciesDef[] = [
  {
    id: 'coral_fin',
    name: '珊瑚猎鳍',
    role: '均衡全能',
    tex: 'fish-player',
    accent: '#ffae57',
    tint: 0xffae57,
    startElement: 'volt',
    unlockCost: 0,
    unlockHint: '初始解锁',
    traitTitle: '适应变色',
    traitDesc: '均衡灵活，每次切换元素后获 2.5s 攻速 +18% 与移速 +10%，适配全部流派。',
    applyBaseStats: () => {},
    elemShiftHasteSec: 2.5,
  },
  {
    id: 'volt_sword',
    name: '疾电剑鱼',
    role: '高速破甲刺客',
    tex: 'fish-player-sword',
    accent: '#56e8ff',
    tint: 0x56e8ff,
    startElement: 'volt',
    unlockCost: 60,
    unlockHint: '60 永久珍珠 或 累计吞噬 60 条鱼解锁',
    traitTitle: '雷刃突刺',
    traitDesc: '天生 12% 冲撞破甲 · 冲刺冷却 -18% · 冲速 +14% · 冲刺吞噬直接刷新冷却（生命上限 -12%）。',
    applyBaseStats: (s) => {
      s.dashArmorBreak = Math.max(s.dashArmorBreak, 0.12) + (s.dashArmorBreak > 0 ? 0.06 : 0);
      s.dashCdMul *= 0.82;
      s.dashSpeedMul *= 1.14;
      s.moveSpeedMul *= 1.07;
      s.maxHpMul *= 0.88;
    },
    dashEatFullRefund: true,
  },
  {
    id: 'venom_angler',
    name: '渊毒灯笼鱼',
    role: '元素弹幕法师',
    tex: 'fish-player-angler',
    accent: '#cf7aff',
    tint: 0xcf7aff,
    startElement: 'venom',
    unlockCost: 90,
    unlockHint: '90 永久珍珠 或 抵达第 3 关自动解锁',
    traitTitle: '双生毒灯',
    traitDesc: '开局双发水泡并自带微酸蚀 · 元素克制削弱 +25% · 初始「毒◇」属性（移速 -5%）。',
    applyBaseStats: (s) => {
      s.bubbleCount += 1;
      s.bubbleSpreadRad = Math.max(s.bubbleSpreadRad, 0.16);
      s.counterShrinkBonus += 0.25;
      s.moveSpeedMul *= 0.95;
    },
    innateAcid: true,
  },
  {
    id: 'abyss_shark',
    name: '巨颚深海鲨',
    role: '狂食碾压巨兽',
    tex: 'fish-player-shark',
    accent: '#ff708c',
    tint: 0xff708c,
    startElement: 'solar',
    unlockCost: 120,
    unlockHint: '120 永久珍珠 或 通关 5 海域远征解锁',
    traitTitle: '深渊巨口',
    traitDesc: '可吞噬阈值 +8% · 生命上限 +28 · 成长 +18% · 狂食暴走充能 +30% 且磁吸 +40%（受击体积 +8%）。',
    applyBaseStats: (s) => {
      s.devourRatio += 0.08;
      s.maxHpFlat += 28;
      s.growthMul *= 1.18;
      s.hitboxScale *= 1.08;
    },
    frenzyGainMul: 1.3,
    frenzyPullMul: 1.4,
  },
];

export const SPECIES_MAP: Record<SpeciesId, SpeciesDef> = Object.fromEntries(
  SPECIES_LIST.map((sp) => [sp.id, sp]),
) as Record<SpeciesId, SpeciesDef>;

export type GeneUpgradeId = 'vitality' | 'predator' | 'jetfin' | 'frenzy' | 'fortune' | 'pearl_sense';

export interface GeneUpgradeDef {
  id: GeneUpgradeId;
  name: string;
  icon: string;
  accent: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  desc: (lv: number) => string;
}

export const GENE_UPGRADES: readonly GeneUpgradeDef[] = [
  {
    id: 'vitality',
    name: '强健深海鳞',
    icon: '♥',
    accent: '#6ef7a8',
    maxLevel: 5,
    baseCost: 20,
    costStep: 18,
    desc: (lv) => `每级初始生命上限 +14（当前 +${lv * 14} HP，每关开局自带 ${lv * 5} 点护盾）`,
  },
  {
    id: 'predator',
    name: '掠食进化腺',
    icon: '▲',
    accent: '#ffe066',
    maxLevel: 5,
    baseCost: 25,
    costStep: 20,
    desc: (lv) => `每级吞噬成长 +7%、水泡削弱 +5%（当前成长 +${lv * 7}% · 削弱 +${lv * 5}%）`,
  },
  {
    id: 'jetfin',
    name: '激流尾鳍',
    icon: '⚡',
    accent: '#5cf0ff',
    maxLevel: 4,
    baseCost: 25,
    costStep: 24,
    desc: (lv) => `每级基础移速 +3%、冲刺冷却 -4%（当前移速 +${lv * 3}% · 冷却 -${lv * 4}%）`,
  },
  {
    id: 'frenzy',
    name: '狂食激素',
    icon: '🔥',
    accent: '#ff9b42',
    maxLevel: 4,
    baseCost: 30,
    costStep: 25,
    desc: (lv) => `每级狂食暴走充能 +12%、暴走时长 +0.6s（当前 +${lv * 12}% · +${(lv * 0.6).toFixed(1)}s）`,
  },
  {
    id: 'fortune',
    name: '幸运基因',
    icon: '🎲',
    accent: '#cf9eff',
    maxLevel: 3,
    baseCost: 35,
    costStep: 35,
    desc: (lv) =>
      lv >= 2
        ? `每关额外重抽 +${lv} 次，且每局开局立刻赠送 1 次免费进化三选一！（Lv.3 屏蔽 +2）`
        : `每关额外重抽 +${lv} 次（升至 Lv.2 解锁开局免费进化三选一！）`,
  },
  {
    id: 'pearl_sense',
    name: '珍珠嗅觉',
    icon: '◉',
    accent: '#ffd86b',
    maxLevel: 4,
    baseCost: 22,
    costStep: 22,
    desc: (lv) => `每级本局与永久珍珠收益 +15%、磁吸拾取半径 +18%（当前 +${lv * 15}%）`,
  },
];

export type MilestoneId =
  | 'first_feast'
  | 'first_boss'
  | 'frenzy_master'
  | 'combo_12'
  | 'eco_hunter'
  | 'shrine_clear'
  | 'duo_unlock'
  | 'expedition_win';

export interface MilestoneDef {
  id: MilestoneId;
  name: string;
  desc: string;
  reward: number;
  icon: string;
}

export const MILESTONES: readonly MilestoneDef[] = [
  { id: 'first_feast', name: '深海初啼', desc: '单局累计吞噬 20 条鱼', reward: 25, icon: '🐟' },
  { id: 'first_boss', name: '初次弑王', desc: '吞噬任意一只关底霸主', reward: 40, icon: '👑' },
  { id: 'frenzy_master', name: '狂食觉醒', desc: '单局触发 2 次「狂食暴走」', reward: 30, icon: '🔥' },
  { id: 'combo_12', name: '连击狂潮', desc: '单局达成 ×12 及以上连击', reward: 35, icon: '⚡' },
  { id: 'eco_hunter', name: '生态猎手', desc: '累计吞噬过 3 种不同的特殊生态鱼', reward: 40, icon: '★' },
  { id: 'shrine_clear', name: '祭坛征服者', desc: '激活并通关任意深海挑战祭坛', reward: 40, icon: '✦' },
  { id: 'duo_unlock', name: '超进化构筑', desc: '在单局中合成任意 1 张双卡超进化', reward: 50, icon: '✧' },
  { id: 'expedition_win', name: '深渊制霸', desc: '通关 5 大海域远征，击败第 5 关终焉霸主', reward: 100, icon: '🏆' },
];

export interface MetaSave {
  version: number;
  pearls: number;
  totalPearlsEarned: number;
  selectedSpecies: SpeciesId;
  unlockedSpecies: SpeciesId[];
  upgrades: Record<GeneUpgradeId, number>;
  milestones: MilestoneId[];
  stats: {
    runs: number;
    victories: number;
    bestStage: number;
    bestScore: number;
    bestCombo: number;
    totalEaten: number;
    totalBosses: number;
  };
  codex: {
    specials: SpecialFishKind[];
    bosses: string[];
    duos: string[];
  };
}

export interface RunSummaryInput {
  victory: boolean;
  stageReached: number;
  bossesDevoured: number;
  eaten: number;
  elitesEaten: number;
  score: number;
  maxCombo: number;
  runPearlsCollected: number;
  difficultyScoreMul: number;
}

export interface RunPayoutBreakdown {
  stageBonus: number;
  bossBonus: number;
  huntBonus: number;
  pearlCarry: number;
  victoryBonus: number;
  geneMul: number;
  totalPearls: number;
  newlyUnlockedSpecies: SpeciesDef[];
  isNewBestScore: boolean;
  isNewBestStage: boolean;
}

const STORAGE_KEY = 'devour_trial_save_v1';

function createDefaultSave(): MetaSave {
  return {
    version: 1,
    pearls: 0,
    totalPearlsEarned: 0,
    selectedSpecies: 'coral_fin',
    unlockedSpecies: ['coral_fin'],
    upgrades: {
      vitality: 0,
      predator: 0,
      jetfin: 0,
      frenzy: 0,
      fortune: 0,
      pearl_sense: 0,
    },
    milestones: [],
    stats: {
      runs: 0,
      victories: 0,
      bestStage: 0,
      bestScore: 0,
      bestCombo: 0,
      totalEaten: 0,
      totalBosses: 0,
    },
    codex: {
      specials: [],
      bosses: [],
      duos: [],
    },
  };
}

class MetaProgressionManager {
  private data: MetaSave = createDefaultSave();

  constructor() {
    this.load();
  }

  private load() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<MetaSave>;
      const def = createDefaultSave();
      this.data = {
        ...def,
        ...parsed,
        upgrades: { ...def.upgrades, ...(parsed.upgrades ?? {}) },
        stats: { ...def.stats, ...(parsed.stats ?? {}) },
        codex: {
          specials: Array.isArray(parsed.codex?.specials) ? parsed.codex!.specials : [],
          bosses: Array.isArray(parsed.codex?.bosses) ? parsed.codex!.bosses : [],
          duos: Array.isArray(parsed.codex?.duos) ? parsed.codex!.duos : [],
        },
        unlockedSpecies: Array.isArray(parsed.unlockedSpecies) && parsed.unlockedSpecies.length > 0
          ? Array.from(new Set(['coral_fin', ...parsed.unlockedSpecies])) as SpeciesId[]
          : ['coral_fin'],
        milestones: Array.isArray(parsed.milestones) ? parsed.milestones : [],
      };
      if (!SPECIES_MAP[this.data.selectedSpecies] || !this.data.unlockedSpecies.includes(this.data.selectedSpecies)) {
        this.data.selectedSpecies = 'coral_fin';
      }
    } catch {
      this.data = createDefaultSave();
    }
  }

  save() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      }
    } catch {
      // 忽略无痕模式或存储配额异常
    }
  }

  get state(): Readonly<MetaSave> {
    return this.data;
  }

  getSelectedSpecies(): SpeciesDef {
    return SPECIES_MAP[this.data.selectedSpecies] ?? SPECIES_LIST[0];
  }

  isSpeciesUnlocked(id: SpeciesId): boolean {
    return this.data.unlockedSpecies.includes(id);
  }

  selectSpecies(id: SpeciesId): boolean {
    if (!this.isSpeciesUnlocked(id)) return false;
    this.data.selectedSpecies = id;
    this.save();
    return true;
  }

  buySpecies(id: SpeciesId): boolean {
    const def = SPECIES_MAP[id];
    if (!def || this.isSpeciesUnlocked(id)) return false;
    if (this.data.pearls < def.unlockCost) return false;
    this.data.pearls -= def.unlockCost;
    this.data.unlockedSpecies.push(id);
    this.data.selectedSpecies = id;
    this.save();
    return true;
  }

  getUpgradeLevel(id: GeneUpgradeId): number {
    return this.data.upgrades[id] ?? 0;
  }

  getUpgradeCost(id: GeneUpgradeId): number {
    const def = GENE_UPGRADES.find((g) => g.id === id);
    if (!def) return 9999;
    const lv = this.getUpgradeLevel(id);
    if (lv >= def.maxLevel) return 0;
    return def.baseCost + lv * def.costStep;
  }

  canAffordAnything(): boolean {
    for (const g of GENE_UPGRADES) {
      const lv = this.getUpgradeLevel(g.id);
      if (lv < g.maxLevel && this.data.pearls >= this.getUpgradeCost(g.id)) return true;
    }
    for (const sp of SPECIES_LIST) {
      if (!this.isSpeciesUnlocked(sp.id) && this.data.pearls >= sp.unlockCost) return true;
    }
    return false;
  }

  buyUpgrade(id: GeneUpgradeId): boolean {
    const def = GENE_UPGRADES.find((g) => g.id === id);
    if (!def) return false;
    const lv = this.getUpgradeLevel(id);
    if (lv >= def.maxLevel) return false;
    const cost = this.getUpgradeCost(id);
    if (this.data.pearls < cost) return false;
    this.data.pearls -= cost;
    this.data.upgrades[id] = lv + 1;
    this.save();
    return true;
  }

  /** 一键免费洗点：全额返还所有基因升级投入的永久珍珠 */
  refundAllUpgrades(): number {
    let refunded = 0;
    for (const def of GENE_UPGRADES) {
      const lv = this.getUpgradeLevel(def.id);
      for (let i = 0; i < lv; i++) {
        refunded += def.baseCost + i * def.costStep;
      }
      this.data.upgrades[def.id] = 0;
    }
    if (refunded > 0) {
      this.data.pearls += refunded;
      this.save();
    }
    return refunded;
  }

  /** 将选定物种与基因实验室永久加成注入当前局 PlayerStats */
  applyMetaToStats(s: PlayerStats) {
    const sp = this.getSelectedSpecies();
    sp.applyBaseStats(s);

    const u = this.data.upgrades;
    if (u.vitality > 0) s.maxHpFlat += u.vitality * 14;
    if (u.predator > 0) {
      s.growthMul *= 1 + u.predator * 0.07;
      s.bubbleShrinkMul *= 1 + u.predator * 0.05;
    }
    if (u.jetfin > 0) {
      s.moveSpeedMul *= 1 + u.jetfin * 0.03;
      s.dashCdMul *= Math.max(0.75, 1 - u.jetfin * 0.04);
    }
  }

  getStartShield(): number {
    return this.getUpgradeLevel('vitality') * 5;
  }

  getBonusRerolls(): number {
    return this.getUpgradeLevel('fortune');
  }

  getBonusBanishes(): number {
    return this.getUpgradeLevel('fortune') >= 3 ? 2 : 0;
  }

  hasOpeningFreeDraft(): boolean {
    return this.getUpgradeLevel('fortune') >= 2;
  }

  getFrenzyGainMul(): number {
    const sp = this.getSelectedSpecies();
    return (sp.frenzyGainMul ?? 1) * (1 + this.getUpgradeLevel('frenzy') * 0.12);
  }

  getFrenzyDurationSec(): number {
    return 5.5 + this.getUpgradeLevel('frenzy') * 0.6;
  }

  getFrenzyPullMul(): number {
    const sp = this.getSelectedSpecies();
    return sp.frenzyPullMul ?? 1;
  }

  getPearlGainMul(): number {
    return 1 + this.getUpgradeLevel('pearl_sense') * 0.15;
  }

  getPearlMagnetMul(): number {
    return 1 + this.getUpgradeLevel('pearl_sense') * 0.18;
  }

  /** 解锁单条里程碑并立刻发放永久珍珠奖励，返回新解锁定义（已解锁则返回 null） */
  unlockMilestone(id: MilestoneId): MilestoneDef | null {
    if (this.data.milestones.includes(id)) return null;
    const def = MILESTONES.find((m) => m.id === id);
    if (!def) return null;
    this.data.milestones.push(id);
    this.data.pearls += def.reward;
    this.data.totalPearlsEarned += def.reward;
    this.save();
    return def;
  }

  recordSpecialFish(kind: SpecialFishKind): MilestoneDef | null {
    if (!this.data.codex.specials.includes(kind)) {
      this.data.codex.specials.push(kind);
      this.save();
    }
    if (this.data.codex.specials.length >= 3) {
      return this.unlockMilestone('eco_hunter');
    }
    return null;
  }

  recordBossDevoured(bossName: string): MilestoneDef | null {
    if (!this.data.codex.bosses.includes(bossName)) {
      this.data.codex.bosses.push(bossName);
      this.save();
    }
    return this.unlockMilestone('first_boss');
  }

  recordDuoUnlocked(duoId: string): MilestoneDef | null {
    if (!this.data.codex.duos.includes(duoId)) {
      this.data.codex.duos.push(duoId);
      this.save();
    }
    return this.unlockMilestone('duo_unlock');
  }

  /** 结算单局结果（胜利或阵亡均可获得永久珍珠并检查免费物种解锁） */
  settleRun(input: RunSummaryInput): RunPayoutBreakdown {
    const isNewBestScore = input.score > this.data.stats.bestScore;
    const isNewBestStage = input.stageReached > this.data.stats.bestStage;

    this.data.stats.runs += 1;
    if (input.victory) this.data.stats.victories += 1;
    this.data.stats.bestStage = Math.max(this.data.stats.bestStage, input.stageReached);
    this.data.stats.bestScore = Math.max(this.data.stats.bestScore, input.score);
    this.data.stats.bestCombo = Math.max(this.data.stats.bestCombo, input.maxCombo);
    this.data.stats.totalEaten += input.eaten;
    this.data.stats.totalBosses += input.bossesDevoured;

    const stageBonus = Math.max(4, input.stageReached * 10);
    const bossBonus = input.bossesDevoured * 18;
    const huntBonus = Math.floor(input.eaten * 0.45 + input.elitesEaten * 3);
    const pearlCarry = Math.floor(input.runPearlsCollected * 0.35);
    const victoryBonus = input.victory ? 75 : 0;
    const geneMul = this.getPearlGainMul() * Math.max(1, input.difficultyScoreMul);
    const totalPearls = Math.max(
      8,
      Math.round((stageBonus + bossBonus + huntBonus + pearlCarry + victoryBonus) * geneMul),
    );

    this.data.pearls += totalPearls;
    this.data.totalPearlsEarned += totalPearls;

    // 检查免费玩法解锁的物种
    const newlyUnlockedSpecies: SpeciesDef[] = [];
    const tryUnlock = (id: SpeciesId, cond: boolean) => {
      if (cond && !this.isSpeciesUnlocked(id)) {
        this.data.unlockedSpecies.push(id);
        newlyUnlockedSpecies.push(SPECIES_MAP[id]);
      }
    };
    tryUnlock('volt_sword', this.data.stats.totalEaten >= 60);
    tryUnlock('venom_angler', this.data.stats.bestStage >= 3);
    tryUnlock('abyss_shark', this.data.stats.victories >= 1);

    this.save();

    return {
      stageBonus,
      bossBonus,
      huntBonus,
      pearlCarry,
      victoryBonus,
      geneMul,
      totalPearls,
      newlyUnlockedSpecies,
      isNewBestScore,
      isNewBestStage,
    };
  }
}

export const meta = new MetaProgressionManager();
