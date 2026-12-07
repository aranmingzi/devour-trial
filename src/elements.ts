/**
 * 三元素克制链：电(青 ≈) > 毒(紫 ◇) > 光(黄 △) > 电(青 ≈)
 * 严格避开绿色（可吞噬）与红色（扑咬预警）两个高优先级战斗信号。
 */

export type ElementId = 'volt' | 'venom' | 'solar';

export const ELEMENTS: readonly ElementId[] = ['volt', 'venom', 'solar'] as const;

export interface ElementMeta {
  id: ElementId;
  name: string;
  symbol: string;
  shapeName: string;
  color: string;
  tint: number;
  darkBg: string;
  tex: string;
  counters: ElementId;
  counteredBy: ElementId;
}

export const ELEMENT_META: Record<ElementId, ElementMeta> = {
  volt: {
    id: 'volt',
    name: '电',
    symbol: '≈',
    shapeName: '波浪',
    color: '#38e8ff',
    tint: 0x38e8ff,
    darkBg: '#062c3a',
    tex: 'elem-volt',
    counters: 'venom',
    counteredBy: 'solar',
  },
  venom: {
    id: 'venom',
    name: '毒',
    symbol: '◇',
    shapeName: '菱形',
    color: '#c46cff',
    tint: 0xc46cff,
    darkBg: '#250d3b',
    tex: 'elem-venom',
    counters: 'solar',
    counteredBy: 'volt',
  },
  solar: {
    id: 'solar',
    name: '光',
    symbol: '△',
    shapeName: '三角',
    color: '#ffd84d',
    tint: 0xffd84d,
    darkBg: '#332506',
    tex: 'elem-solar',
    counters: 'volt',
    counteredBy: 'venom',
  },
};

export function doesCounter(attacker: ElementId, defender: ElementId): boolean {
  return ELEMENT_META[attacker].counters === defender;
}

export function randomElement(): ElementId {
  return ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];
}

export function counterOf(target: ElementId): ElementId {
  return ELEMENT_META[target].counteredBy;
}
