import type { BuffTag, CardRarity, HookHandlers, PlayerStats } from '../stats';

export interface BuffDef {
  id: string;
  name: string;
  tag: BuffTag;
  tagLabel: string;
  rarity: CardRarity;
  icon: string;
  accent: string;
  maxStack: number;
  /** 禁忌诅咒卡的明确负面代价提示 */
  cursePenalty?: string;
  /** 双卡超进化（Duo）所需前置词条 ID 列表 */
  requires?: readonly [string, string];
  /** 最低出现关卡（默认 1） */
  minStage?: number;
  /** 选择瞬间触发的额外效果标识（例如深渊赌徒立即送 2 次抽卡） */
  instantBonusDrafts?: number;
  desc: (nextStack: number) => string;
  applyStats?: (s: PlayerStats, stacks: number) => void;
  hooks?: HookHandlers;
}

export interface RarityMeta {
  id: CardRarity;
  label: string;
  color: string;
  weight: number;
}

export const RARITY_META: Record<CardRarity, RarityMeta> = {
  common: { id: 'common', label: '普通', color: '#9ee8ff', weight: 1.0 },
  rare: { id: 'rare', label: '稀有', color: '#58b8ff', weight: 0.78 },
  epic: { id: 'epic', label: '史诗', color: '#cf82ff', weight: 0.56 },
  legendary: { id: 'legendary', label: '传说', color: '#ffd86b', weight: 0.38 },
  cursed: { id: 'cursed', label: '禁忌诅咒', color: '#ff5c7c', weight: 0.44 },
  duo: { id: 'duo', label: '双卡超进化', color: '#ffe57a', weight: 1.9 },
};
