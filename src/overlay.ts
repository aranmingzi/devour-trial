import { fishPortrait } from './fishArt';
import { icon } from './icons';
import './overlay.css';
import { RARITY_META } from './buffs';
import type { ActiveBuffEntry, ActiveSynergyInfo, BuffDef } from './buffs';
import type { BiomeId, PortalBonusId, RouteOption, StageConfig } from './stages';
import { ELEMENT_META, ElementId } from './elements';
import {
  GENE_UPGRADES,
  MILESTONES,
  SPECIES_LIST,
  SpeciesDef,
  RunPayoutBreakdown,
  meta,
} from './meta';
import { SPECIAL_FISH_META } from './specialFish';
import { SPECIAL_FISH_KINDS } from './config';
import { DUO_CARDS } from './cards/duoCards';
import { sfx } from './sfx';

export interface DraftChoice {
  def: BuffDef;
  nextStack: number;
  duoHint?: string;
  synergyHint?: string;
}

export interface DraftModalOpts {
  kicker: string;
  title: string;
  subtitle: string;
  choices: DraftChoice[];
  owned: ActiveBuffEntry[];
  synergies?: ActiveSynergyInfo[];
  rerollsLeft?: number;
  banishesLeft?: number;
  runPearls?: number;
  pearlRerollCost?: number;
  onReroll?: (currentIds: string[], paidWithPearls: boolean) => { choices: DraftChoice[]; rerollsLeft: number; runPearls: number } | null;
  onBanish?: (buffId: string, currentIds: string[]) => { replacement: DraftChoice | null; banishesLeft: number } | null;
  onPick: (buffId: string) => void;
}

export type MarketItemId = 'upgrade_card' | 'shield_heal' | 'dice_pack' | 'purge_curse' | 'frenzy_tonic';

export interface MarketOffer {
  id: MarketItemId;
  icon: string;
  name: string;
  desc: string;
  cost: number;
  bought: boolean;
  disabledReason?: string;
}

export interface StageRestModalOpts {
  clearedStage: StageConfig;
  routes: RouteOption[];
  score: number;
  eaten: number;
  timeText: string;
  element: ElementId;
  runPearls: number;
  moltStage: number;
  choices: DraftChoice[];
  owned: ActiveBuffEntry[];
  synergies?: ActiveSynergyInfo[];
  rerollsLeft: number;
  banishesLeft: number;
  marketOffers: MarketOffer[];
  onReroll?: (currentIds: string[]) => { choices: DraftChoice[]; rerollsLeft: number } | null;
  onBanish?: (buffId: string, currentIds: string[]) => { replacement: DraftChoice | null; banishesLeft: number } | null;
  onBuyMarket?: (itemId: MarketItemId) => {
    ok: boolean;
    message: string;
    runPearls: number;
    rerollsLeft: number;
    banishesLeft: number;
    owned: ActiveBuffEntry[];
    synergies: ActiveSynergyInfo[];
    marketOffers: MarketOffer[];
  };
  onPickBonusBuff: (buffId: string) => void;
  onContinue: (chosenBiome: BiomeId, chosenBonus: PortalBonusId) => void;
  onRestart: () => void;
}

export interface RunEndModalOpts {
  victory: boolean;
  canEndless: boolean;
  stageNum: number;
  stageSubtitle: string;
  species: SpeciesDef;
  score: number;
  eaten: number;
  elitesEaten: number;
  bossesDevoured: number;
  maxCombo: number;
  timeText: string;
  owned: ActiveBuffEntry[];
  synergies: ActiveSynergyInfo[];
  payout: RunPayoutBreakdown;
  onContinueEndless?: () => void;
  onRestart: () => void;
  onOpenLab: () => void;
  onMenu: () => void;
}

export interface GeneLabModalOpts {
  onChanged?: () => void;
  onClose?: () => void;
}

export interface CodexModalOpts {
  onClose?: () => void;
}

/**
 * 覆盖在 Phaser Canvas 之上的 HTML/CSS DOM 浮层管理器：
 * - 肉鸽 3 选 1（支持双击/再点确认、超进化组合与羁绊差1提示、免费/珍珠重抽与屏蔽）
 * - 深海休整潜舱（战利品含重抽屏蔽 + 深海珍珠黑市 + 下一海域二选一航线）
 * - 远征制霸 Victory / 失败复盘 Debrief（永久珍珠入账明细 + 无尽入口）
 * - 深海港湾：基因实验室 & 图鉴成就弹窗
 */
export class DomOverlay {
  private root: HTMLElement;
  private modalHost: HTMLDivElement;
  private hudTray: HTMLDivElement;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private visibleModal = false;
  private trayWanted = false;
  private lastOwned: ActiveBuffEntry[] = [];
  private resizeObs: ResizeObserver | null = null;
  private onWinResize: () => void;

  constructor() {
    const el = document.getElementById('ui-overlay');
    if (!el) throw new Error('#ui-overlay missing');
    this.root = el;
    this.root.innerHTML = '';

    this.hudTray = document.createElement('div');
    this.hudTray.className = 'ov-hud-tray';
    this.hudTray.style.display = 'none';
    this.root.appendChild(this.hudTray);

    this.modalHost = document.createElement('div');
    this.root.appendChild(this.modalHost);

    this.onWinResize = () => this.syncTrayRect();
    window.addEventListener('resize', this.onWinResize);
    const canvas = document.querySelector('#game canvas');
    if (canvas && typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.syncTrayRect());
      this.resizeObs.observe(canvas);
    }
    this.syncTrayRect();
  }

  get isOpen() {
    return this.visibleModal;
  }

  private pauseButton?: HTMLButtonElement;

  enablePause(onPause: () => void) {
    const button = this.pauseButton = document.createElement('button');
    button.type = 'button';
    button.className = 'ov-pause';
    button.innerHTML = icon('pause');
    button.title = '暂停 (Esc)';
    button.setAttribute('aria-label', '暂停');
    button.onclick = () => { button.blur(); onPause(); };
    this.root.appendChild(button);
    this.syncTrayRect();
  }

  private mountModal(backdrop: HTMLElement) {
    const panel = backdrop.querySelector<HTMLElement>('.ov-panel')!;
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label',panel.querySelector('.ov-title')!.textContent!);
    panel.tabIndex = -1;
    this.modalHost.appendChild(backdrop);
    panel.focus({preventScroll:true});
    window.addEventListener('keydown',this.modalKeys,true);
  }

  private modalKeys = (e: KeyboardEvent) => {
    if (!this.visibleModal) return;
    if (e.repeat && (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const active = document.activeElement;
    if (e.key === 'Tab') {
      const buttons = Array.from(this.modalHost.querySelectorAll<HTMLButtonElement>('button:enabled'))
        .filter(el => el.getClientRects().length > 0);
      const next = e.shiftKey ? -1 : 1;
      const i = buttons.indexOf(active as HTMLButtonElement);
      if (buttons.length) buttons[(i < 0 ? (e.shiftKey ? buttons.length-1 : 0) : (i+next+buttons.length)%buttons.length)].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!(active instanceof HTMLButtonElement) || !this.modalHost.contains(active)) return;
      if (!e.repeat) active.click();
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  showPause(details: {stage:string; species:SpeciesDef; score:number; eaten:number; time:string;
    resume:()=>void; leave:()=>void}) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();
    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'pause';
    const panel = document.createElement('div');
    panel.className = 'ov-panel ov-pause-panel';
    backdrop.appendChild(panel);
    panel.innerHTML = `
      <div class="ov-header">
        <div class="ov-kicker">${details.stage}</div>
        <h2 class="ov-title">远征暂停</h2>
      </div>
      <div class="ov-dive-info">
        <img src="${fishPortrait(details.species.tex)}" alt="">
        <b>${details.species.name}</b><span>${details.time}</span>
        <span>得分 <b>${details.score.toLocaleString()}</b></span>
        <span>吞噬 <b>${details.eaten}</b></span>
      </div>
      <p class="ov-instructions">左键发射水泡削弱大鱼，绿圈表示可以冲刺吞噬。<br>按空格或右键冲刺，连续吞噬可触发狂食暴走。</p>
      ${this.renderOwnedHtml(this.lastOwned)}
      <div class="ov-actions">
        <button type="button" class="ov-btn secondary" data-action="sound"></button>
        <button type="button" class="ov-btn" data-action="resume">继续远征　Esc</button>
      </div>
      <button type="button" class="ov-leave" data-action="leave">返回港湾</button>`;
    const sound = panel.querySelector<HTMLButtonElement>('[data-action=sound]')!;
    const leave = panel.querySelector<HTMLButtonElement>('[data-action=leave]')!;
    const updateSound = () => { sound.innerHTML = icon(sfx.enabled?'sound':'mute') + (sfx.enabled?'音效开　M':'音效关　M'); };
    const resume = () => {
      this.clearModal();
      sfx.uiClick();
      details.resume();
    };
    let confirming = false;
    leave.onclick = () => {
      if (confirming) {
        this.clearModal();
        details.leave();
        return;
      }
      confirming = true;
      leave.classList.add('confirm');
      leave.textContent = '确认放弃本局并返回港湾？本局奖励将不结算';
    };
    updateSound();
    sound.onclick = () => { sfx.setEnabled(!sfx.enabled); updateSound(); sfx.uiClick(); };
    panel.querySelector<HTMLButtonElement>('[data-action=resume]')!.onclick = resume;
    this.mountModal(backdrop);
    this.keyHandler = e => {
      if (!this.visibleModal) return;
      e.stopPropagation();
      if (e.repeat) return;
      if (e.key === 'Escape' || e.key === 'Enter') resume();
      else if (e.key.toLowerCase() === 'm') sound.click();
    };
    window.addEventListener('keydown',this.keyHandler,true);
  }

  private syncTrayRect() {
    const canvas = document.querySelector('#game canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    if (this.pauseButton) {
      const size = Math.max(34,Math.round(r.width*42/1280));
      Object.assign(this.pauseButton.style, {
        width: `${size}px`, height: `${size}px`,
        left: `${r.left + r.width*1218/1280 - size/2}px`,
        top: `${r.top + r.height*54/720 - size/2}px`,
      });
    }
    const left = r.left + r.width * (398 / 1280);
    const width = r.width * (484 / 1280);
    const top = r.top + r.height * (149 / 720);
    this.hudTray.style.left = `${Math.round(left)}px`;
    this.hudTray.style.top = `${Math.round(top)}px`;
    this.hudTray.style.width = `${Math.round(width)}px`;
  }

  updateBuildTray(owned: ActiveBuffEntry[], show: boolean) {
    this.lastOwned = owned;
    this.trayWanted = show;
    this.renderBuildTray();
  }

  private renderBuildTray() {
    if (this.pauseButton) this.pauseButton.hidden = this.visibleModal;
    this.syncTrayRect();
    if (!this.trayWanted || this.visibleModal || this.lastOwned.length === 0) {
      this.hudTray.style.display = 'none';
      return;
    }
    this.hudTray.style.display = 'flex';
    const maxShow = 6;
    const sliced = this.lastOwned.slice(0, maxShow);
    const extra = this.lastOwned.length - sliced.length;
    this.hudTray.innerHTML =
      sliced
        .map(
          (e) =>
            `<span class="ov-hud-pill" style="--accent:${e.def.accent}"><span class="ico">${e.def.icon}</span>${e.def.name}${e.stacks > 1 ? ` ×${e.stacks}` : ''}</span>`,
        )
        .join('') +
      (extra > 0 ? `<span class="ov-hud-pill">+${extra}</span>` : '');
  }

  private renderSynergiesHtml(synergies?: ActiveSynergyInfo[]): string {
    if (!synergies || synergies.length === 0) return '';
    return `<div class="ov-synergies"><span>流派羁绊：</span>${synergies
      .map(
        (s) =>
          `<span class="ov-syn-pill${s.tier > 0 ? ' active' : ''}" style="--syn:${s.def.color}">${s.def.icon} ${s.def.name} ${s.count}/${s.nextNeed}${s.tier > 0 ? ` · ${s.def.desc[s.tier - 1]}` : ''}</span>`,
      )
      .join('')}</div>`;
  }

  private renderOwnedHtml(owned: ActiveBuffEntry[], label = '当前构筑'): string {
    if (owned.length === 0) return '';
    return `<div class="ov-owned"><span>${label}（${owned.length}）：</span>${owned
      .slice(0, 12)
      .map(
        (e) =>
          `<span class="ov-pill" style="--accent:${e.def.accent}"><span class="ov-pill-ico">${e.def.icon}</span>${e.def.name}${e.stacks > 1 ? ` Lv.${e.stacks}` : ''}</span>`,
      )
      .join('')}${owned.length > 12 ? `<span class="ov-pill">+${owned.length - 12}</span>` : ''}</div>`;
  }

  showDraftModal(opts: DraftModalOpts) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    let curChoices = [...opts.choices];
    let selectedIdx = -1;
    let rerollsLeft = opts.rerollsLeft ?? 0;
    let banishesLeft = opts.banishesLeft ?? 0;
    let runPearls = opts.runPearls ?? 0;
    const pearlCost = opts.pearlRerollCost ?? 12;
    const openedAt = performance.now();

    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'draft';

    const panel = document.createElement('div');
    panel.className = 'ov-panel';

    const rerollBtnHtml = opts.onReroll
      ? `<button type="button" class="ov-btn secondary ov-btn-util" data-action="reroll">↻ 重抽 [R]</button>`
      : '';
    const banishBtnHtml = opts.onBanish
      ? `<button type="button" class="ov-btn secondary ov-btn-util ov-btn-banish" data-action="banish" disabled>✕ 屏蔽 (${banishesLeft}) [B]</button>`
      : '';

    panel.innerHTML = `
      <div class="ov-header">
        <div class="ov-kicker">${opts.kicker}</div>
        <h2 class="ov-title">${opts.title}</h2>
        <p class="ov-sub">${opts.subtitle}</p>
      </div>
      <div class="ov-cards"></div>
      <div class="ov-actions">
        ${rerollBtnHtml}
        <button type="button" class="ov-btn" data-action="confirm" disabled>
          请先选择一项词条（点击卡牌或按 1 / 2 / 3）
        </button>
        ${banishBtnHtml}
      </div>
      ${this.renderSynergiesHtml(opts.synergies)}
      ${this.renderOwnedHtml(opts.owned)}
    `;

    const cardsWrap = panel.querySelector('.ov-cards') as HTMLDivElement;
    const confirmBtn = panel.querySelector('[data-action="confirm"]') as HTMLButtonElement;
    const rerollBtn = panel.querySelector('[data-action="reroll"]') as HTMLButtonElement | null;
    const banishBtn = panel.querySelector('[data-action="banish"]') as HTMLButtonElement | null;
    let cardEls: HTMLButtonElement[] = [];

    const updateUtilButtons = () => {
      if (rerollBtn) {
        if (rerollsLeft > 0) {
          rerollBtn.disabled = false;
          rerollBtn.textContent = `↻ 重抽 (${rerollsLeft}) [R]`;
        } else if (runPearls >= pearlCost) {
          rerollBtn.disabled = false;
          rerollBtn.textContent = `↻ 珍珠重抽 (${pearlCost}◉ / 现有${runPearls}) [R]`;
        } else {
          rerollBtn.disabled = true;
          rerollBtn.textContent = `↻ 重抽已尽 (需${pearlCost}◉)`;
        }
      }
      if (banishBtn) {
        banishBtn.disabled = banishesLeft <= 0 || selectedIdx < 0 || !curChoices[selectedIdx];
        banishBtn.textContent = `✕ 屏蔽 (${banishesLeft}) [B]`;
      }
    };

    const confirmPick = (fromKeyboard = false) => {
      if (!this.visibleModal || selectedIdx < 0 || !curChoices[selectedIdx]) return;
      if (performance.now() - openedAt < (fromKeyboard ? 160 : 120)) return;
      const id = curChoices[selectedIdx].def.id;
      sfx.buffPick();
      this.clearModal();
      opts.onPick(id);
    };

    const selectCard = (idx: number, allowSecondClickConfirm = false) => {
      if (!this.visibleModal || !curChoices[idx]) return;
      if (allowSecondClickConfirm && selectedIdx === idx && performance.now() - openedAt >= 200) {
        confirmPick(false);
        return;
      }
      if (panel.contains(document.activeElement)) panel.focus({preventScroll:true});
      selectedIdx = idx;
      sfx.uiClick();
      const picked = curChoices[idx];
      cardEls.forEach((el, i) => {
        const isSel = i === idx;
        el.setAttribute('aria-pressed', String(isSel));
        el.classList.toggle('selected', isSel);
        el.classList.toggle('unselected', !isSel);
        const hintSpan = el.querySelector('[data-card-hint]');
        if (hintSpan) hintSpan.textContent = isSel ? '✓ 再点一次或 Enter 确认' : '点击切换选中';
      });
      confirmBtn.disabled = false;
      confirmBtn.textContent = `确定选择：${picked.def.name}（Enter）`;
      updateUtilButtons();
    };

    const rebuildCards = () => {
      cardsWrap.innerHTML = '';
      cardEls = [];
      selectedIdx = -1;
      confirmBtn.disabled = true;
      confirmBtn.textContent = '请选择进化方向　1 / 2 / 3';
      curChoices.forEach((choice, idx) => {
        const card = this.createCardElement(choice, idx, () => selectCard(idx, true));
        cardEls.push(card);
        cardsWrap.appendChild(card);
      });
      updateUtilButtons();
    };

    const doReroll = () => {
      if (!this.visibleModal || !opts.onReroll) return;
      const paidWithPearls = rerollsLeft <= 0;
      if (paidWithPearls && runPearls < pearlCost) return;
      const res = opts.onReroll(curChoices.map((c) => c.def.id), paidWithPearls);
      if (!res || res.choices.length === 0) return;
      sfx.uiClick();
      curChoices = [...res.choices];
      rerollsLeft = res.rerollsLeft;
      runPearls = res.runPearls;
      rebuildCards();
    };

    const doBanish = () => {
      if (!this.visibleModal || !opts.onBanish || banishesLeft <= 0 || selectedIdx < 0 || !curChoices[selectedIdx]) return;
      const targetId = curChoices[selectedIdx].def.id;
      const res = opts.onBanish(targetId, curChoices.map((c) => c.def.id));
      if (!res) return;
      sfx.uiClick();
      banishesLeft = res.banishesLeft;
      if (res.replacement) curChoices[selectedIdx] = res.replacement;
      else curChoices.splice(selectedIdx, 1);
      rebuildCards();
    };

    rebuildCards();
    confirmBtn.addEventListener('click', () => confirmPick(false));
    rerollBtn?.addEventListener('click', doReroll);
    banishBtn?.addEventListener('click', doBanish);

    backdrop.appendChild(panel);
    this.mountModal(backdrop);

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.visibleModal) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= curChoices.length) {
        e.preventDefault();
        e.stopPropagation();
        selectCard(n - 1, false);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        const next = selectedIdx <= 0 ? curChoices.length - 1 : selectedIdx - 1;
        selectCard(next, false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        const next = selectedIdx < 0 || selectedIdx >= curChoices.length - 1 ? 0 : selectedIdx + 1;
        selectCard(next, false);
      } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        doReroll();
      } else if ((e.key === 'b' || e.key === 'B') && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        doBanish();
      } else if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        confirmPick(true);
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  /** 深海休整潜舱：霸主战利品三选一（含重抽屏蔽） + 深海珍珠黑市 + 下一海域二选一传送门 */
  showStageRestModal(opts: StageRestModalOpts) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    let curChoices = [...opts.choices];
    let curOffers = [...opts.marketOffers];
    let curOwned = [...opts.owned];
    let curSynergies = opts.synergies ? [...opts.synergies] : [];
    let rerollsLeft = opts.rerollsLeft;
    let banishesLeft = opts.banishesLeft;
    let runPearls = opts.runPearls;
    let selectedCardIdx = -1;
    let selectedRouteIdx = 0;
    const openedAt = performance.now();
    const elem = ELEMENT_META[opts.element];

    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'stage-rest';

    const panel = document.createElement('div');
    panel.className = 'ov-panel ov-panel-wide';

    panel.innerHTML = `
      <div class="ov-header">
        <div class="ov-kicker stage">霸主已吞噬 · ${opts.clearedStage.subtitle} 通关 · 深潜蜕变 Lv.${opts.moltStage}</div>
        <h2 class="ov-title">深海休整潜舱 · 战利品 / 黑市 / 航线抉择</h2>
        <div class="ov-rest-bar">
          <span>得分 <b style="color:#ffe07a">${opts.score.toLocaleString('en-US')}</b></span>
          <span>吞噬 <b style="color:#9dffb0">${opts.eaten}</b></span>
          <span>用时 <b>${opts.timeText}</b></span>
          <span>属性 <b style="color:${elem.color}">${elem.name}${elem.symbol}</b></span>
          <span class="ov-pearl-badge">◉ 本局珍珠：<b data-pearl-val>${runPearls}</b></span>
        </div>
      </div>

      <div class="ov-section-row">
        <span class="ov-section-title">① 战利品进化三选一（必选）</span>
        <div class="ov-inline-utils">
          <button type="button" class="ov-mini-btn" data-action="reroll">↻ 重抽 (${rerollsLeft}) [R]</button>
          <button type="button" class="ov-mini-btn danger" data-action="banish" disabled>✕ 屏蔽 (${banishesLeft}) [B]</button>
        </div>
      </div>
      <div class="ov-cards"></div>

      <div class="ov-rest-lower">
        <div class="ov-rest-col">
          <div class="ov-section-row">
            <span class="ov-section-title">② 深海黑市（消耗本局珍珠）</span>
            <span class="ov-shop-toast" data-shop-toast></span>
          </div>
          <div class="ov-market-grid" data-market-grid></div>
        </div>

        <div class="ov-rest-col">
          <div class="ov-section-row">
            <span class="ov-section-title">③ 下一海域航线二选一 [Q / E]</span>
            <span class="ov-molt-tag">蜕变：下关初始体长+${opts.moltStage * 6} · 血量+${opts.moltStage * 12}</span>
          </div>
          <div class="ov-routes-grid" data-routes-grid></div>
        </div>
      </div>

      <div data-synergy-host>${this.renderSynergiesHtml(curSynergies)}</div>

      <div class="ov-actions">
        <button type="button" class="ov-btn" data-action="next" ${curChoices.length === 0 ? '' : 'disabled'}>
          请先选中一项战利品词条
        </button>
        <button type="button" class="ov-btn secondary" data-action="restart">重新开始</button>
      </div>
    `;

    const cardsWrap = panel.querySelector('.ov-cards') as HTMLDivElement;
    const marketWrap = panel.querySelector('[data-market-grid]') as HTMLDivElement;
    const routesWrap = panel.querySelector('[data-routes-grid]') as HTMLDivElement;
    const pearlValEl = panel.querySelector('[data-pearl-val]') as HTMLElement;
    const toastEl = panel.querySelector('[data-shop-toast]') as HTMLElement;
    const synHost = panel.querySelector('[data-synergy-host]') as HTMLDivElement;
    const nextBtn = panel.querySelector('[data-action="next"]') as HTMLButtonElement;
    const restartBtn = panel.querySelector('[data-action="restart"]') as HTMLButtonElement;
    const rerollBtn = panel.querySelector('[data-action="reroll"]') as HTMLButtonElement;
    const banishBtn = panel.querySelector('[data-action="banish"]') as HTMLButtonElement;
    let cardEls: HTMLButtonElement[] = [];

    const updateNextButton = () => {
      const route = opts.routes[selectedRouteIdx] ?? opts.routes[0];
      if (!route) return;
      if (curChoices.length === 0) {
        nextBtn.disabled = false;
        nextBtn.textContent = `潜入【${route.stageCfg.name} · ${route.bonus.name}】（Enter）`;
        return;
      }
      if (selectedCardIdx < 0 || !curChoices[selectedCardIdx]) {
        nextBtn.disabled = true;
        nextBtn.textContent = '请先选中一项战利品词条（按键 1 / 2 / 3）';
        return;
      }
      nextBtn.disabled = false;
      nextBtn.textContent = `确认【${curChoices[selectedCardIdx].def.name}】并潜入【${route.stageCfg.name}】（Enter）`;
    };

    const updateUtilBtns = () => {
      rerollBtn.disabled = !opts.onReroll || rerollsLeft <= 0 || curChoices.length === 0;
      rerollBtn.textContent = `↻ 重抽 (${rerollsLeft}) [R]`;
      banishBtn.disabled = !opts.onBanish || banishesLeft <= 0 || selectedCardIdx < 0 || !curChoices[selectedCardIdx];
      banishBtn.textContent = `✕ 屏蔽 (${banishesLeft}) [B]`;
      pearlValEl.textContent = `${runPearls}`;
    };

    const selectBonus = (idx: number) => {
      if (!this.visibleModal || !curChoices[idx]) return;
      panel.focus({preventScroll:true});
      selectedCardIdx = idx;
      sfx.uiClick();
      cardEls.forEach((el, i) => {
        const isSel = i === idx;
        el.setAttribute('aria-pressed', String(isSel));
        el.classList.toggle('selected', isSel);
        el.classList.toggle('unselected', !isSel);
        const hintSpan = el.querySelector('[data-card-hint]');
        if (hintSpan) hintSpan.textContent = isSel ? '✓ 已选中战利品' : '点击切换';
      });
      updateUtilBtns();
      updateNextButton();
    };

    const rebuildCards = () => {
      cardsWrap.innerHTML = '';
      cardEls = [];
      selectedCardIdx = -1;
      if (curChoices.length === 0) {
        cardsWrap.style.display = 'none';
      } else {
        cardsWrap.style.display = 'grid';
        curChoices.forEach((choice, idx) => {
          const card = this.createCardElement(choice, idx, () => selectBonus(idx));
          cardEls.push(card);
          cardsWrap.appendChild(card);
        });
      }
      updateUtilBtns();
      updateNextButton();
    };

    const renderMarket = () => {
      marketWrap.innerHTML = '';
      for (const offer of curOffers) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ov-market-item${offer.bought ? ' bought' : ''}`;
        const canAfford = runPearls >= offer.cost;
        btn.disabled = offer.bought || !canAfford || Boolean(offer.disabledReason);
        btn.innerHTML = `
          <div class="ov-mk-head">
            <span class="ov-mk-ico">${offer.icon}</span>
            <span class="ov-mk-name">${offer.name}</span>
            <span class="ov-mk-cost">${offer.bought ? '已购' : `${offer.cost}◉`}</span>
          </div>
          <div class="ov-mk-desc">${offer.disabledReason || offer.desc}</div>
        `;
        btn.addEventListener('click', () => {
          if (!opts.onBuyMarket || offer.bought || runPearls < offer.cost) return;
          const res = opts.onBuyMarket(offer.id);
          if (!res.ok) {
            toastEl.textContent = res.message;
            return;
          }
          sfx.buyItem();
          runPearls = res.runPearls;
          rerollsLeft = res.rerollsLeft;
          banishesLeft = res.banishesLeft;
          curOwned = res.owned;
          curSynergies = res.synergies;
          curOffers = res.marketOffers;
          toastEl.textContent = `✓ ${res.message}`;
          synHost.innerHTML = this.renderSynergiesHtml(curSynergies);
          updateUtilBtns();
          renderMarket();
        });
        marketWrap.appendChild(btn);
      }
    };

    const renderRoutes = () => {
      routesWrap.innerHTML = '';
      opts.routes.forEach((rt, idx) => {
        const isSel = idx === selectedRouteIdx;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ov-route-card${isSel ? ' selected' : ''}`;
        btn.style.setProperty('--accent', rt.stageCfg.mapBuff.accent);
        btn.innerHTML = `
          <div class="ov-rt-top">
            <span class="ov-rt-name">${rt.stageCfg.name}</span>
            <span class="ov-rt-bonus" style="color:${rt.bonus.accent}">${rt.bonus.icon} ${rt.bonus.name}</span>
          </div>
          <div class="ov-rt-buff">增益【${rt.stageCfg.mapBuff.buffName}】${rt.stageCfg.mapBuff.positiveDesc}</div>
          <div class="ov-rt-sub">${rt.bonus.desc} · 霸主：${rt.stageCfg.bossName}</div>
        `;
        btn.addEventListener('click', () => {
          selectedRouteIdx = idx;
          sfx.uiClick();
          renderRoutes();
          updateNextButton();
        });
        routesWrap.appendChild(btn);
      });
    };

    const doReroll = () => {
      if (!opts.onReroll || rerollsLeft <= 0 || curChoices.length === 0) return;
      const res = opts.onReroll(curChoices.map((c) => c.def.id));
      if (!res || res.choices.length === 0) return;
      sfx.uiClick();
      curChoices = [...res.choices];
      rerollsLeft = res.rerollsLeft;
      rebuildCards();
    };

    const doBanish = () => {
      if (!opts.onBanish || banishesLeft <= 0 || selectedCardIdx < 0 || !curChoices[selectedCardIdx]) return;
      const targetId = curChoices[selectedCardIdx].def.id;
      const res = opts.onBanish(targetId, curChoices.map((c) => c.def.id));
      if (!res) return;
      sfx.uiClick();
      banishesLeft = res.banishesLeft;
      if (res.replacement) curChoices[selectedCardIdx] = res.replacement;
      else curChoices.splice(selectedCardIdx, 1);
      rebuildCards();
    };

    const doContinue = (fromKeyboard = false) => {
      if (!this.visibleModal) return;
      if (curChoices.length > 0 && selectedCardIdx < 0) return;
      if (fromKeyboard && performance.now() - openedAt < 180) return;
      if (curChoices.length > 0 && curChoices[selectedCardIdx]) {
        sfx.buffPick();
        opts.onPickBonusBuff(curChoices[selectedCardIdx].def.id);
      } else {
        sfx.uiClick();
      }
      const route = opts.routes[selectedRouteIdx] ?? opts.routes[0];
      this.clearModal();
      opts.onContinue(route.stageCfg.biomeId, route.bonus.id);
    };

    rebuildCards();
    renderMarket();
    renderRoutes();

    rerollBtn.addEventListener('click', doReroll);
    banishBtn.addEventListener('click', doBanish);
    nextBtn.addEventListener('click', () => doContinue(false));
    restartBtn.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onRestart();
    });

    backdrop.appendChild(panel);
    this.mountModal(backdrop);

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.visibleModal) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const n = Number(e.key);
      if (curChoices.length > 0 && n >= 1 && n <= curChoices.length) {
        e.preventDefault();
        e.stopPropagation();
        selectBonus(n - 1);
      } else if (curChoices.length > 0 && e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        selectBonus(selectedCardIdx <= 0 ? curChoices.length - 1 : selectedCardIdx - 1);
      } else if (curChoices.length > 0 && e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        selectBonus(selectedCardIdx < 0 || selectedCardIdx >= curChoices.length - 1 ? 0 : selectedCardIdx + 1);
      } else if ((e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') && opts.routes.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        selectedRouteIdx = (selectedRouteIdx + 1) % opts.routes.length;
        sfx.uiClick();
        renderRoutes();
        updateNextButton();
      } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        doReroll();
      } else if ((e.key === 'b' || e.key === 'B') && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        doBanish();
      } else if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        doContinue(true);
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  /** 远征制霸 Victory / 阵亡复盘 Debrief 统一结算界面 */
  showRunEndModal(opts: RunEndModalOpts) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    const openedAt = performance.now();
    const { payout } = opts;
    const canBuyLab = meta.canAffordAnything();

    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = opts.victory ? 'victory' : 'defeat';

    const panel = document.createElement('div');
    panel.className = `ov-panel ${opts.victory ? 'ov-victory' : 'ov-defeat'}`;

    const unlockHtml =
      payout.newlyUnlockedSpecies.length > 0
        ? `<div class="ov-unlock-banner">✦ 新物种解锁：${payout.newlyUnlockedSpecies
            .map((sp) => `<b style="color:${sp.accent}">${sp.name}（${sp.role}）</b>`)
            .join('、')} — 返回港湾即可切换出战！</div>`
        : '';

    const endlessBtnHtml =
      opts.victory && opts.canEndless && opts.onContinueEndless
        ? `<button type="button" class="ov-btn ov-btn-gold" data-action="endless">✦ 继续潜入 · 无尽深渊 (第 ${opts.stageNum + 1} 关)</button>`
        : '';

    panel.innerHTML = `
      <div class="ov-header">
        <div class="ov-kicker ${opts.victory ? 'stage' : 'danger'}">
          ${opts.victory ? '🏆 五大海域远征制霸 · VICTORY' : `☠ 试炼终结 · ${opts.stageSubtitle}`}
        </div>
        <h2 class="ov-title">${opts.victory ? '深渊之王 · 凯旋而归！' : '被深海吞噬了'}</h2>
        <p class="ov-sub">
          出战物种：<b style="color:${opts.species.accent}">${opts.species.name}</b>
          ${payout.isNewBestScore ? ' · <b style="color:#ffe066">★ 新最高分纪录！</b>' : ''}
          ${payout.isNewBestStage ? ' · <b style="color:#9dffb0">★ 新最深抵达纪录！</b>' : ''}
        </p>
      </div>

      <div class="ov-stats">
        <div class="ov-stat"><div class="ov-stat-k">抵达关卡</div><div class="ov-stat-v" style="color:#7ef2ff">第 ${opts.stageNum} 关</div></div>
        <div class="ov-stat"><div class="ov-stat-k">总得分</div><div class="ov-stat-v" style="color:#ffe07a">${opts.score.toLocaleString('en-US')}</div></div>
        <div class="ov-stat"><div class="ov-stat-k">吞噬 / 霸主</div><div class="ov-stat-v" style="color:#9dffb0">${opts.eaten} / ${opts.bossesDevoured}王</div></div>
        <div class="ov-stat"><div class="ov-stat-k">用时 / 最高连击</div><div class="ov-stat-v">${opts.timeText} · ×${opts.maxCombo}</div></div>
      </div>

      <div class="ov-payout-box">
        <div class="ov-payout-title">◉ 永久珍珠结算（可用于基因实验室与物种解锁）</div>
        <div class="ov-payout-rows">
          <span>海域推进 +${payout.stageBonus}</span>
          <span>弑王赏金 +${payout.bossBonus}</span>
          <span>猎杀(${opts.eaten}鱼/${opts.elitesEaten}精英) +${payout.huntBonus}</span>
          <span>珍珠折算 +${payout.pearlCarry}</span>
          ${payout.victoryBonus > 0 ? `<span style="color:#ffe066;font-weight:800">远征制霸 +${payout.victoryBonus}</span>` : ''}
          ${payout.geneMul > 1.01 ? `<span style="color:#9dffb0">倍率 ×${payout.geneMul.toFixed(2)}</span>` : ''}
        </div>
        <div class="ov-payout-total">
          本次入账 <b class="ov-payout-num">+${payout.totalPearls} ◉</b>
          <span class="ov-payout-wallet">当前持有永久珍珠：<b>${meta.state.pearls} ◉</b></span>
        </div>
      </div>

      ${unlockHtml}
      ${this.renderSynergiesHtml(opts.synergies)}
      ${this.renderOwnedHtml(opts.owned, '本局构筑')}

      <div class="ov-actions">
        ${endlessBtnHtml}
        <button type="button" class="ov-btn" data-action="restart">再来一局（Enter）</button>
        <button type="button" class="ov-btn secondary${canBuyLab ? ' ov-btn-pulse' : ''}" data-action="lab">
          🧬 基因实验室${canBuyLab ? ' · 可强化!' : ''}
        </button>
        <button type="button" class="ov-btn secondary" data-action="menu">返回港湾</button>
      </div>
    `;

    panel.querySelector('[data-action="endless"]')?.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onContinueEndless?.();
    });
    panel.querySelector('[data-action="restart"]')?.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onRestart();
    });
    panel.querySelector('[data-action="lab"]')?.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onOpenLab();
    });
    panel.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onMenu();
    });

    backdrop.appendChild(panel);
    this.mountModal(backdrop);

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.visibleModal) return;
      if (e.key === 'Enter' && !e.repeat && performance.now() - openedAt > 240) {
        e.preventDefault();
        e.stopPropagation();
        sfx.uiClick();
        this.clearModal();
        opts.onRestart();
      } else if (e.key === 'Escape' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        sfx.uiClick();
        this.clearModal();
        opts.onMenu();
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  /** 深海基因实验室（永久强化 + 物种解锁 + 一键洗点） */
  showGeneLabModal(opts: GeneLabModalOpts = {}) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'gene-lab';

    const panel = document.createElement('div');
    panel.className = 'ov-panel ov-panel-wide';

    const render = () => {
      const focused = document.activeElement as HTMLElement | null;
      const st = meta.state;
      const totalSpent = GENE_UPGRADES.reduce((sum, g) => {
        const lv = meta.getUpgradeLevel(g.id);
        for (let i = 0; i < lv; i++) sum += g.baseCost + i * g.costStep;
        return sum;
      }, 0);

      panel.innerHTML = `
        <div class="ov-header">
          <div class="ov-kicker stage">永久成长 · META PROGRESSION</div>
          <h2 class="ov-title">深海基因实验室</h2>
          <div class="ov-rest-bar">
            <span class="ov-pearl-badge">◉ 永久珍珠：<b>${st.pearls}</b></span>
            <span>累计获得 <b>${st.totalPearlsEarned}</b></span>
            <span>出战物种 <b style="color:${meta.getSelectedSpecies().accent}">${meta.getSelectedSpecies().name}</b></span>
          </div>
        </div>

        <div class="ov-section-row"><span class="ov-section-title">物种进化库</span></div>
        <div class="ov-species-grid">
          ${SPECIES_LIST.map((sp) => {
            const unlocked = meta.isSpeciesUnlocked(sp.id);
            const active = st.selectedSpecies === sp.id;
            const canBuy = !unlocked && st.pearls >= sp.unlockCost;
            return `
              <button type="button" class="ov-sp-card${active ? ' active' : ''}${!unlocked ? ' locked' : ''}" data-species="${sp.id}" style="--accent:${sp.accent}" ${!unlocked && !canBuy ? 'disabled' : ''}>
                <img class="ov-portrait" alt="" src="${fishPortrait(sp.tex)}">
                <div class="ov-sp-top">
                  <span class="ov-sp-name">${sp.name}</span>
                  <span class="ov-sp-role">${sp.role}</span>
                </div>
                <div class="ov-sp-trait">${sp.traitDesc}</div>
                <div class="ov-sp-foot">
                  ${
                    active
                      ? '<span style="color:#9dffb0">✓ 当前出战</span>'
                      : unlocked
                        ? '<span style="color:#7ef2ff">点击切换出战</span>'
                        : canBuy
                          ? `<span style="color:#ffe066">◉ 点击解锁 (${sp.unlockCost} 珍珠)</span>`
                          : `<span style="color:#ff9fb4">${sp.unlockHint}</span>`
                  }
                </div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="ov-section-row" style="margin-top:12px">
          <span class="ov-section-title">永久基因强化（全物种通用 · 支持随时免费洗点）</span>
        </div>
        <div class="ov-gene-grid">
          ${GENE_UPGRADES.map((g) => {
            const lv = meta.getUpgradeLevel(g.id);
            const maxed = lv >= g.maxLevel;
            const cost = meta.getUpgradeCost(g.id);
            const canBuy = !maxed && st.pearls >= cost;
            const pips = Array.from({ length: g.maxLevel }, (_, i) => `<span class="ov-pip${i < lv ? ' on' : ''}"></span>`).join('');
            return `
              <button type="button" class="ov-gene-card${maxed ? ' maxed' : ''}" data-gene="${g.id}" style="--accent:${g.accent}" ${!canBuy ? 'disabled' : ''}>
                <div class="ov-gene-head">
                  <span class="ov-gene-ico">${g.icon}</span>
                  <span class="ov-gene-name">${g.name}</span>
                  <span class="ov-gene-cost">${maxed ? 'MAX' : `${cost} ◉`}</span>
                </div>
                <div class="ov-pips">${pips}</div>
                <div class="ov-gene-desc">${g.desc(lv)}</div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="ov-actions">
          <button type="button" class="ov-btn secondary" data-action="refund" ${totalSpent <= 0 ? 'disabled' : ''}>↺ 免费洗点 (+${totalSpent}◉)</button>
          <button type="button" class="ov-btn" data-action="close">返回港湾　Esc</button>
        </div>
      `;

      if (focused?.dataset.gene || focused?.dataset.species) {
        const attr = focused.dataset.gene ? 'gene' : 'species';
        const next = panel.querySelector<HTMLButtonElement>(`[data-${attr}="${focused.dataset[attr]}"]`);
        if (next && !next.disabled) next.focus({preventScroll:true});
        else panel.focus({preventScroll:true});
      }
      panel.querySelectorAll<HTMLButtonElement>('[data-species]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.species as SpeciesDef['id'];
          if (meta.isSpeciesUnlocked(id)) {
            meta.selectSpecies(id);
            sfx.uiClick();
            opts.onChanged?.();
            render();
          } else if (meta.buySpecies(id)) {
            sfx.buyItem();
            opts.onChanged?.();
            render();
          }
        });
      });

      panel.querySelectorAll<HTMLButtonElement>('[data-gene]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.gene as (typeof GENE_UPGRADES)[number]['id'];
          if (meta.buyUpgrade(id)) {
            sfx.buyItem();
            opts.onChanged?.();
            render();
          }
        });
      });

      panel.querySelector('[data-action="refund"]')?.addEventListener('click', () => {
        if (meta.refundAllUpgrades() > 0) {
          sfx.cleanse();
          opts.onChanged?.();
          render();
        }
      });

      panel.querySelector('[data-action="close"]')?.addEventListener('click', () => {
        sfx.uiClick();
        this.clearModal();
        opts.onClose?.();
      });
    };

    render();
    backdrop.appendChild(panel);
    this.mountModal(backdrop);

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.visibleModal) return;
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        sfx.uiClick();
        this.clearModal();
        opts.onClose?.();
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  /** 深海图鉴与成就里程碑弹窗 */
  showCodexModal(opts: CodexModalOpts = {}) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    const st = meta.state;
    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'codex';

    const panel = document.createElement('div');
    panel.className = 'ov-panel ov-panel-wide';

    panel.innerHTML = `
      <div class="ov-header">
        <div class="ov-kicker">深海档案 · CODEX & MILESTONES</div>
        <h2 class="ov-title">生态图鉴与成就</h2>
        <div class="ov-rest-bar">
          <span>出征 <b>${st.stats.runs}</b> 次</span>
          <span>制霸 <b style="color:#ffe066">${st.stats.victories}</b> 次</span>
          <span>最深 <b style="color:#7ef2ff">第 ${st.stats.bestStage} 关</b></span>
          <span>最高分 <b style="color:#ffe07a">${st.stats.bestScore.toLocaleString('en-US')}</b></span>
          <span>累计吞噬 <b style="color:#9dffb0">${st.stats.totalEaten}</b></span>
          <span>最高连击 <b>×${st.stats.bestCombo}</b></span>
        </div>
      </div>

      <div class="ov-section-row">
        <span class="ov-section-title">成就里程碑（${st.milestones.length} / ${MILESTONES.length} · 达成自动发放永久珍珠）</span>
      </div>
      <div class="ov-milestone-grid">
        ${MILESTONES.map((m) => {
          const done = st.milestones.includes(m.id);
          return `
            <div class="ov-ms-card${done ? ' done' : ''}">
              <div class="ov-ms-top">
                <span>${m.icon} <b>${m.name}</b></span>
                <span class="ov-ms-rew">${done ? '✓ 已达成' : `+${m.reward} ◉`}</span>
              </div>
              <div class="ov-ms-desc">${m.desc}</div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="ov-codex-strips">
        <div class="ov-codex-block">
          <div class="ov-section-title">特殊生态鱼图鉴（${st.codex.specials.length} / ${SPECIAL_FISH_KINDS.length}）</div>
          <div class="ov-codex-pills">
            ${SPECIAL_FISH_KINDS.map((k) => {
              const info = SPECIAL_FISH_META[k];
              const seen = st.codex.specials.includes(k);
              return `<span class="ov-pill${seen ? '' : ' locked'}" style="--accent:${info.color}">${seen ? info.name : '??? 未发现'}</span>`;
            }).join('')}
          </div>
        </div>
        <div class="ov-codex-block">
          <div class="ov-section-title">双卡超进化图鉴（${st.codex.duos.length} / ${DUO_CARDS.length}）</div>
          <div class="ov-codex-pills">
            ${DUO_CARDS.map((d) => {
              const seen = st.codex.duos.includes(d.id);
              return `<span class="ov-pill${seen ? '' : ' locked'}" style="--accent:#ffe57a">${seen ? `${d.icon} ${d.name}` : '✧ ???'}</span>`;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="ov-actions">
        <button type="button" class="ov-btn" data-action="close">返回（ESC）</button>
      </div>
    `;

    panel.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onClose?.();
    });

    backdrop.appendChild(panel);
    this.mountModal(backdrop);

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.visibleModal) return;
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        sfx.uiClick();
        this.clearModal();
        opts.onClose?.();
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  private createCardElement(choice: DraftChoice, idx: number, onClick: () => void): HTMLButtonElement {
    const { def, nextStack, duoHint, synergyHint } = choice;
    const rarityMeta = RARITY_META[def.rarity];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ov-card rarity-${def.rarity}`;
    btn.setAttribute('aria-pressed','false');
    btn.dataset.buffId = def.id;
    btn.dataset.rarity = def.rarity;
    btn.style.setProperty('--accent', def.accent);
    btn.style.setProperty('--rarity', rarityMeta.color);
    const lvText =
      def.maxStack === 1
        ? def.rarity === 'duo'
          ? 'EVO'
          : 'MAX'
        : nextStack === 1
          ? 'NEW'
          : `Lv.${nextStack - 1} → Lv.${nextStack}`;
    const penaltyHtml = def.cursePenalty ? `<div class="ov-penalty">${def.cursePenalty}</div>` : '';
    const duoHintHtml = duoHint ? `<div class="ov-duo-hint">${duoHint}</div>` : '';
    const synHintHtml = synergyHint ? `<div class="ov-syn-hint">${synergyHint}</div>` : '';
    const rarityPillHtml =
      rarityMeta.label !== def.tagLabel ? `<span class="ov-rarity-pill">${rarityMeta.label}</span>` : '';
    btn.innerHTML = `
      <div class="ov-card-top">
        <span class="ov-tag">${def.tagLabel}</span>
        ${rarityPillHtml}
        <span class="ov-lv">${lvText}</span>
      </div>
      <div class="ov-card-mid">
        <div class="ov-icon">${def.icon}</div>
        <div class="ov-name">${def.name}</div>
      </div>
      <p class="ov-desc">${def.desc(nextStack)}</p>
      ${duoHintHtml}
      ${synHintHtml}
      ${penaltyHtml}
      <div class="ov-key">
        <span data-card-hint>点击选中（再点确认）</span>
        <span class="ov-kbd">按键 ${idx + 1}</span>
      </div>
    `;
    btn.addEventListener('click', onClick);
    return btn;
  }

  clearModal() {
    window.removeEventListener('keydown',this.modalKeys,true);
    this.visibleModal = false;
    this.modalHost.innerHTML = '';
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler, true);
      this.keyHandler = null;
    }
    this.renderBuildTray();
  }

  destroy() {
    this.clearModal();
    this.pauseButton?.remove();
    this.hudTray.remove();
    this.modalHost.remove();
    window.removeEventListener('resize', this.onWinResize);
    this.resizeObs?.disconnect();
  }
}
