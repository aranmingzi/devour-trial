import { BuffTag, BubbleHitCtx, DamagedCtx, DashStartCtx, DevourCtx, PlayerStats, createBaseStats } from '../stats';
import { meta } from '../meta';
import { ADVANCED_CARDS } from './advancedCards';
import { CORE_CARDS } from './coreCards';
import { CURSED_CARDS } from './cursedCards';
import { DUO_CARDS } from './duoCards';
import { ActiveSynergyInfo, SYNERGIES, SYNERGY_ORDER, applySynergyBonuses, computeSynergyTier } from './synergies';
import { BuffDef, RARITY_META } from './types';

export type { BuffDef, RarityMeta } from './types';
export type { ActiveSynergyInfo, SynergyDef } from './synergies';
export { RARITY_META, SYNERGIES, SYNERGY_ORDER };

/** 完整 66 张分层肉鸽卡池（27 核心 + 19 流派扩展 + 12 禁忌诅咒 + 8 双卡超进化） */
export const BUFFS: readonly BuffDef[] = [
  ...CORE_CARDS,
  ...ADVANCED_CARDS,
  ...CURSED_CARDS,
  ...DUO_CARDS,
];

export const BUFF_MAP: Record<string, BuffDef> = Object.fromEntries(BUFFS.map((b) => [b.id, b]));

export interface ActiveBuffEntry {
  def: BuffDef;
  stacks: number;
}

export interface RollChoicesOpts {
  stageNum?: number;
  excludeIds?: readonly string[];
}

/** 构筑管理器：保存已选词条、计算 6 大流派羁绊与 R1 软上限、稀有度+流派权重抽卡、重抽与屏蔽。 */
export class BuildManager {
  private stacks = new Map<string, number>();
  private banished = new Set<string>();
  rerollsLeft = 2;
  banishesLeft = 3;
  stats: PlayerStats = createBaseStats();

  reset() {
    this.stacks.clear();
    this.banished.clear();
    this.rerollsLeft = 2 + meta.getBonusRerolls();
    this.banishesLeft = 3 + meta.getBonusBanishes();
    this.recompute();
  }

  /** 跨关时补给重抽次数（结合幸运基因永久加成） */
  refillStageRerolls() {
    this.rerollsLeft = Math.max(this.rerollsLeft, 2 + meta.getBonusRerolls());
  }

  /** 市场/悬赏增加重抽与屏蔽次数 */
  addUtilCharges(rerolls: number, banishes = 0) {
    this.rerollsLeft += rerolls;
    this.banishesLeft += banishes;
  }

  /** 升级一张已持有但未满级的词条（深海黑市用） */
  upgradeRandomOwnedCard(): { def: BuffDef; newStack: number } | null {
    const upgradable: BuffDef[] = [];
    for (const [id, count] of this.stacks.entries()) {
      const def = BUFF_MAP[id];
      if (def && count > 0 && count < def.maxStack) upgradable.push(def);
    }
    if (upgradable.length === 0) return null;
    const picked = upgradable[Math.floor(Math.random() * upgradable.length)];
    const newStack = this.addBuff(picked.id);
    return { def: picked, newStack };
  }

  getOwnedCurses(): ActiveBuffEntry[] {
    return this.getActiveList().filter((e) => e.def.rarity === 'cursed');
  }

  /** 净化移除一张随机禁忌诅咒（深海黑市用） */
  purgeOneCurse(): BuffDef | null {
    const curses = this.getOwnedCurses();
    if (curses.length === 0) return null;
    const picked = curses[Math.floor(Math.random() * curses.length)].def;
    this.stacks.delete(picked.id);
    this.recompute();
    return picked;
  }

  /** 计算候选卡的超进化组合提示与羁绊差1激活提示，让三选一决策更直观 */
  getCardHints(def: BuffDef): { duoHint?: string; synergyHint?: string } {
    let duoHint: string | undefined;
    if (def.rarity === 'duo') {
      duoHint = '★ 双卡超进化 · 终极流派质变！';
    } else {
      for (const duo of DUO_CARDS) {
        if (!duo.requires || this.getStacks(duo.id) > 0) continue;
        const [a, b] = duo.requires;
        if (a === def.id || b === def.id) {
          const partnerId = a === def.id ? b : a;
          const partner = BUFF_MAP[partnerId];
          if (!partner) continue;
          if (this.getStacks(partnerId) > 0) {
            duoHint = `★ 集齐【${partner.name}】→ 解锁超进化「${duo.name}」!`;
            break;
          } else if (!duoHint) {
            duoHint = `◇ 可与【${partner.name}】解锁「${duo.name}」`;
          }
        }
      }
    }

    let synergyHint: string | undefined;
    if (this.getStacks(def.id) === 0) {
      const counts = this.getTagCounts();
      const syn = SYNERGIES[def.tag];
      const curCount = counts[def.tag];
      const nextCount = curCount + 1;
      const curTier = computeSynergyTier(curCount, syn.tiers);
      const nextTier = computeSynergyTier(nextCount, syn.tiers);
      if (nextTier > curTier) {
        synergyHint = `▲ 选中即激活【${syn.name} ${nextCount}件套】：${syn.desc[nextTier - 1]}`;
      }
    }
    return { duoHint, synergyHint };
  }

  getStacks(id: string): number {
    return this.stacks.get(id) ?? 0;
  }

  isBanished(id: string): boolean {
    return this.banished.has(id);
  }

  banishCard(id: string): boolean {
    if (this.banishesLeft <= 0 || this.banished.has(id)) return false;
    this.banished.add(id);
    this.banishesLeft--;
    return true;
  }

  consumeReroll(): boolean {
    if (this.rerollsLeft <= 0) return false;
    this.rerollsLeft--;
    return true;
  }

  getActiveList(): ActiveBuffEntry[] {
    const out: ActiveBuffEntry[] = [];
    for (const [id, count] of this.stacks.entries()) {
      const def = BUFF_MAP[id];
      if (def && count > 0) out.push({ def, stacks: count });
    }
    return out;
  }

  getTagCounts(): Record<BuffTag, number> {
    const counts: Record<BuffTag, number> = {
      bubble: 0, dash: 0, devour: 0, defense: 0, element: 0, ecology: 0,
    };
    for (const [id, count] of this.stacks.entries()) {
      const def = BUFF_MAP[id];
      if (def && count > 0) counts[def.tag]++;
    }
    return counts;
  }

  getActiveSynergies(): ActiveSynergyInfo[] {
    const counts = this.getTagCounts();
    return SYNERGY_ORDER.map((tag) => {
      const def = SYNERGIES[tag];
      const count = counts[tag];
      const tier = computeSynergyTier(count, def.tiers);
      const nextNeed = tier === 0 ? def.tiers[0] : tier === 1 ? def.tiers[1] : def.tiers[2];
      return { def, count, tier, nextNeed };
    }).filter((x) => x.count > 0);
  }

  addBuff(id: string): number {
    const def = BUFF_MAP[id];
    if (!def) return 0;
    const next = Math.min(def.maxStack, this.getStacks(id) + 1);
    this.stacks.set(id, next);
    this.recompute();
    return next;
  }

  recompute() {
    const s = createBaseStats();
    meta.applyMetaToStats(s);
    for (const [id, count] of this.stacks.entries()) {
      const def = BUFF_MAP[id];
      if (def?.applyStats && count > 0) {
        def.applyStats(s, count);
      }
    }
    applySynergyBonuses(s, this.getTagCounts());
    // R1 软上限护栏：防止无上限减伤与异常体积
    s.dmgTakenMul = Math.max(0.52, s.dmgTakenMul);
    s.hitboxScale = Math.max(0.74, Math.min(1.25, s.hitboxScale));
    this.stats = s;
  }

  private isEligible(b: BuffDef, stageNum: number, excludeSet?: Set<string>): boolean {
    if (this.getStacks(b.id) >= b.maxStack) return false;
    if (this.banished.has(b.id)) return false;
    if (excludeSet?.has(b.id)) return false;
    if (b.minStage && stageNum < b.minStage) return false;
    if (b.requires) {
      if (this.getStacks(b.requires[0]) <= 0 || this.getStacks(b.requires[1]) <= 0) return false;
    }
    return true;
  }

  /** 按稀有度、前置门控、流派倾向加权抽取 3 张词条卡（兼容旧无参调用） */
  rollChoices(count = 3, opts?: RollChoicesOpts): { def: BuffDef; nextStack: number }[] {
    const stageNum = opts?.stageNum ?? 1;
    const excludeSet = opts?.excludeIds ? new Set(opts.excludeIds) : undefined;
    let eligible = BUFFS.filter((b) => this.isEligible(b, stageNum, excludeSet));
    if (eligible.length < count && excludeSet) {
      eligible = BUFFS.filter((b) => this.isEligible(b, stageNum));
    }
    if (eligible.length === 0) return [];

    const tagCounts = this.getTagCounts();
    const weightOf = (b: BuffDef): number => {
      let w = RARITY_META[b.rarity].weight;
      // 已解锁的双卡超进化显著加权
      if (b.rarity === 'duo') return w * 2.4;
      // 随关卡提高史诗/传说/禁忌出现率
      if (stageNum >= 2 && (b.rarity === 'epic' || b.rarity === 'legendary' || b.rarity === 'cursed')) {
        w *= 1 + Math.min(0.9, (stageNum - 1) * 0.25);
      }
      // 轻度流派亲和加权：已投入该流派 1~3 张时更易凑羁绊，但不锁死其他流派
      const tc = tagCounts[b.tag];
      if (tc >= 1 && tc <= 4) w *= 1 + tc * 0.14;
      // 已经拥有 Lv.1 的卡略微加权便于升满
      if (this.getStacks(b.id) > 0) w *= 1.18;
      return w;
    };

    const picked: BuffDef[] = [];
    const usedTags = new Set<BuffTag>();
    const remaining = [...eligible];

    const pickWeighted = (preferNewTag: boolean): BuffDef | null => {
      const candidates = preferNewTag
        ? remaining.filter((b) => !usedTags.has(b.tag))
        : remaining;
      const list = candidates.length > 0 ? candidates : remaining;
      if (list.length === 0) return null;
      let total = 0;
      const weights = list.map((b) => {
        const w = weightOf(b);
        total += w;
        return w;
      });
      let r = Math.random() * total;
      let chosen = list[list.length - 1];
      for (let i = 0; i < list.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          chosen = list[i];
          break;
        }
      }
      const idx = remaining.indexOf(chosen);
      if (idx >= 0) remaining.splice(idx, 1);
      return chosen;
    };

    for (let i = 0; i < count; i++) {
      const c = pickWeighted(true);
      if (!c) break;
      picked.push(c);
      usedTags.add(c.tag);
    }

    return picked.map((def) => ({ def, nextStack: this.getStacks(def.id) + 1 }));
  }

  emitBubbleHit(ctx: Omit<BubbleHitCtx, 'stacks'>) {
    for (const [id, count] of this.stacks.entries()) {
      const fn = BUFF_MAP[id]?.hooks?.onBubbleHit;
      if (fn && count > 0) fn({ ...ctx, stacks: count });
    }
  }

  emitDashStart(ctx: Omit<DashStartCtx, 'stacks'>) {
    for (const [id, count] of this.stacks.entries()) {
      const fn = BUFF_MAP[id]?.hooks?.onDashStart;
      if (fn && count > 0) fn({ ...ctx, stacks: count });
    }
  }

  emitDevour(ctx: Omit<DevourCtx, 'stacks'>) {
    for (const [id, count] of this.stacks.entries()) {
      const fn = BUFF_MAP[id]?.hooks?.onDevour;
      if (fn && count > 0) fn({ ...ctx, stacks: count });
    }
  }

  emitDamaged(ctx: Omit<DamagedCtx, 'stacks'>) {
    for (const [id, count] of this.stacks.entries()) {
      const fn = BUFF_MAP[id]?.hooks?.onDamaged;
      if (fn && count > 0) fn({ ...ctx, stacks: count });
    }
  }
}
