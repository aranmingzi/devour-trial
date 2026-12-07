import './overlay.css';
import { RARITY_META } from './buffs';
import type { ActiveBuffEntry, ActiveSynergyInfo, BuffDef } from './buffs';
import type { StageConfig } from './stages';
import { ELEMENT_META, ElementId } from './elements';
import { sfx } from './sfx';

export interface DraftChoice {
  def: BuffDef;
  nextStack: number;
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
  onReroll?: (currentIds: string[]) => { choices: DraftChoice[]; rerollsLeft: number } | null;
  onBanish?: (buffId: string, currentIds: string[]) => { replacement: DraftChoice | null; banishesLeft: number } | null;
  onPick: (buffId: string) => void;
}

export interface StageRestModalOpts {
  clearedStage: StageConfig;
  nextStage: StageConfig;
  score: number;
  eaten: number;
  timeText: string;
  element: ElementId;
  choices: DraftChoice[];
  owned: ActiveBuffEntry[];
  synergies?: ActiveSynergyInfo[];
  rerollsLeft?: number;
  banishesLeft?: number;
  onReroll?: (currentIds: string[]) => { choices: DraftChoice[]; rerollsLeft: number } | null;
  onBanish?: (buffId: string, currentIds: string[]) => { replacement: DraftChoice | null; banishesLeft: number } | null;
  onPickBonusBuff: (buffId: string) => void;
  onContinue: () => void;
  onRestart: () => void;
}

/**
 * 覆盖在 Phaser Canvas 之上的 HTML/CSS DOM 浮层管理器：
 * - 肉鸽 3 选 1 构筑界面（支持鼠标点击 & 键盘 1/2/3）
 * - 跨关休整 + 战利品三选一 + 下一关机制预览
 * - 局内轻量已获得词条条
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

  /** 将局内构筑胶囊条精准锚定到 Phaser Canvas 顶部安全区，自适应任意窗口比例 */
  private syncTrayRect() {
    const canvas = document.querySelector('#game canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    // 锚定在霸主血条与地图增益铭牌正下方（y≈149），保持顶部紧凑视野且与增益条留白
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

  showDraftModal(opts: DraftModalOpts) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    let curChoices = [...opts.choices];
    let selectedIdx = -1;
    let rerollsLeft = opts.rerollsLeft ?? 0;
    let banishesLeft = opts.banishesLeft ?? 0;
    const openedAt = performance.now();

    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'draft';

    const panel = document.createElement('div');
    panel.className = 'ov-panel';

    const ownedHtml =
      opts.owned.length > 0
        ? `<div class="ov-owned"><span>当前构筑（${opts.owned.length}）：</span>${opts.owned
            .slice(0, 12)
            .map(
              (e) =>
                `<span class="ov-pill" style="--accent:${e.def.accent}"><span class="ov-pill-ico">${e.def.icon}</span>${e.def.name}${e.stacks > 1 ? ` Lv.${e.stacks}` : ''}</span>`,
            )
            .join('')}${opts.owned.length > 12 ? `<span class="ov-pill">+${opts.owned.length - 12}</span>` : ''}</div>`
        : '';

    const rerollBtnHtml = opts.onReroll
      ? `<button type="button" class="ov-btn secondary ov-btn-util" data-action="reroll" ${rerollsLeft <= 0 ? 'disabled' : ''}>↻ 重抽 (${rerollsLeft}) [R]</button>`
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
      ${ownedHtml}
    `;

    const cardsWrap = panel.querySelector('.ov-cards') as HTMLDivElement;
    const confirmBtn = panel.querySelector('[data-action="confirm"]') as HTMLButtonElement;
    const rerollBtn = panel.querySelector('[data-action="reroll"]') as HTMLButtonElement | null;
    const banishBtn = panel.querySelector('[data-action="banish"]') as HTMLButtonElement | null;
    let cardEls: HTMLButtonElement[] = [];

    const updateUtilButtons = () => {
      if (rerollBtn) {
        rerollBtn.disabled = rerollsLeft <= 0;
        rerollBtn.textContent = `↻ 重抽 (${rerollsLeft}) [R]`;
      }
      if (banishBtn) {
        banishBtn.disabled = banishesLeft <= 0 || selectedIdx < 0 || !curChoices[selectedIdx];
        banishBtn.textContent = `✕ 屏蔽 (${banishesLeft}) [B]`;
      }
    };

    const selectCard = (idx: number) => {
      if (!this.visibleModal || !curChoices[idx]) return;
      selectedIdx = idx;
      sfx.uiClick();
      const picked = curChoices[idx];
      cardEls.forEach((el, i) => {
        const isSel = i === idx;
        el.classList.toggle('selected', isSel);
        el.classList.toggle('unselected', !isSel);
        const hintSpan = el.querySelector('[data-card-hint]');
        if (hintSpan) hintSpan.textContent = isSel ? '✓ 已选中（Enter 确定）' : '点击切换选中';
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
      confirmBtn.textContent = '请先选择一项词条（点击卡牌或按 1 / 2 / 3）';
      curChoices.forEach((choice, idx) => {
        const card = this.createCardElement(choice, idx, () => selectCard(idx));
        cardEls.push(card);
        cardsWrap.appendChild(card);
      });
      updateUtilButtons();
    };

    const doReroll = () => {
      if (!this.visibleModal || !opts.onReroll || rerollsLeft <= 0) return;
      const res = opts.onReroll(curChoices.map((c) => c.def.id));
      if (!res || res.choices.length === 0) return;
      sfx.uiClick();
      curChoices = [...res.choices];
      rerollsLeft = res.rerollsLeft;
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

    const confirmPick = (fromKeyboard = false) => {
      if (!this.visibleModal || selectedIdx < 0 || !curChoices[selectedIdx]) return;
      if (fromKeyboard && performance.now() - openedAt < 160) return;
      const id = curChoices[selectedIdx].def.id;
      sfx.buffPick();
      this.clearModal();
      opts.onPick(id);
    };

    rebuildCards();
    confirmBtn.addEventListener('click', () => confirmPick(false));
    rerollBtn?.addEventListener('click', doReroll);
    banishBtn?.addEventListener('click', doBanish);

    backdrop.appendChild(panel);
    this.modalHost.appendChild(backdrop);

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
        selectCard(n - 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        const next = selectedIdx <= 0 ? curChoices.length - 1 : selectedIdx - 1;
        selectCard(next);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        const next = selectedIdx < 0 || selectedIdx >= curChoices.length - 1 ? 0 : selectedIdx + 1;
        selectCard(next);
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

  showStageRestModal(opts: StageRestModalOpts) {
    this.clearModal();
    this.visibleModal = true;
    this.renderBuildTray();

    const noChoices = opts.choices.length === 0;
    let selectedIdx = -1;
    const openedAt = performance.now();
    const elem = ELEMENT_META[opts.element];

    const backdrop = document.createElement('div');
    backdrop.className = 'ov-backdrop';
    backdrop.dataset.modal = 'stage-rest';

    const panel = document.createElement('div');
    panel.className = 'ov-panel';

    const ownedHtml =
      opts.owned.length > 0
        ? `<div class="ov-owned" data-owned-strip><span>保留构筑：</span>${opts.owned
            .map(
              (e) =>
                `<span class="ov-pill" style="--accent:${e.def.accent}"><span class="ov-pill-ico">${e.def.icon}</span>${e.def.name} Lv.${e.stacks}</span>`,
            )
            .join('')}</div>`
        : '<div class="ov-owned" data-owned-strip><span>保留构筑：</span><span>尚未选择词条</span></div>';

    panel.innerHTML = `
      <div class="ov-header">
        <div class="ov-kicker stage">霸主已吞噬 · ${opts.clearedStage.subtitle} 通关</div>
        <h2 class="ov-title">休整与构筑强化</h2>
        <p class="ov-sub">${
          opts.choices.length > 0
            ? '先点击或按 1/2/3 选中战利品词条（可随时改选），再点「确定」或按 Enter 潜入下一海域'
            : '全部词条已满级！点击按钮或按 Enter 潜入下一海域'
        }</p>
      </div>
      <div class="ov-stats">
        <div class="ov-stat"><div class="ov-stat-k">当前得分</div><div class="ov-stat-v" style="color:#ffe07a">${opts.score.toLocaleString('en-US')}</div></div>
        <div class="ov-stat"><div class="ov-stat-k">累计吞噬</div><div class="ov-stat-v" style="color:#9dffb0">${opts.eaten} 条</div></div>
        <div class="ov-stat"><div class="ov-stat-k">累计用时</div><div class="ov-stat-v">${opts.timeText}</div></div>
        <div class="ov-stat"><div class="ov-stat-k">当前属性</div><div class="ov-stat-v" style="color:${elem.color}">${elem.name} ${elem.symbol}</div></div>
      </div>
      <div class="ov-cards"></div>
      <div class="ov-preview">
        <div class="ov-preview-title">下一关预告：${opts.nextStage.subtitle} · 地图增益【${opts.nextStage.mapBuff.buffName}】（体长重置回 96，保留词条）</div>
        <ul>${opts.nextStage.previewHighlights.map((h) => `<li>${h}</li>`).join('')}</ul>
      </div>
      ${ownedHtml}
      <div class="ov-actions">
        <button type="button" class="ov-btn" data-action="next" ${noChoices ? '' : 'disabled'}>
          ${noChoices ? `确定潜入第 ${opts.nextStage.stageNum} 关（Enter）` : '请先选择一项战利品词条'}
        </button>
        <button type="button" class="ov-btn secondary" data-action="restart">重新开始</button>
      </div>
    `;

    const cardsWrap = panel.querySelector('.ov-cards') as HTMLDivElement;
    const nextBtn = panel.querySelector('[data-action="next"]') as HTMLButtonElement;
    const restartBtn = panel.querySelector('[data-action="restart"]') as HTMLButtonElement;
    const cardEls: HTMLButtonElement[] = [];

    const selectBonus = (idx: number) => {
      if (!this.visibleModal || !opts.choices[idx]) return;
      selectedIdx = idx;
      const picked = opts.choices[idx];
      sfx.uiClick();
      cardEls.forEach((el, i) => {
        const isSel = i === idx;
        el.classList.toggle('selected', isSel);
        el.classList.toggle('unselected', !isSel);
        const hintSpan = el.querySelector('[data-card-hint]');
        if (hintSpan) hintSpan.textContent = isSel ? '✓ 已选中（Enter 确定）' : '点击切换选中';
      });
      nextBtn.disabled = false;
      nextBtn.textContent = `确定【${picked.def.name}】并潜入第 ${opts.nextStage.stageNum} 关（Enter）`;
    };

    if (noChoices) {
      cardsWrap.style.display = 'none';
    } else {
      opts.choices.forEach((choice, idx) => {
        const card = this.createCardElement(choice, idx, () => selectBonus(idx));
        cardEls.push(card);
        cardsWrap.appendChild(card);
      });
    }

    const doContinue = (fromKeyboard = false) => {
      if (!this.visibleModal) return;
      if (!noChoices && selectedIdx < 0) return;
      if (fromKeyboard && performance.now() - openedAt < 160) return;
      if (!noChoices && opts.choices[selectedIdx]) {
        sfx.buffPick();
        opts.onPickBonusBuff(opts.choices[selectedIdx].def.id);
      } else {
        sfx.uiClick();
      }
      this.clearModal();
      opts.onContinue();
    };

    nextBtn.addEventListener('click', () => doContinue(false));
    restartBtn.addEventListener('click', () => {
      sfx.uiClick();
      this.clearModal();
      opts.onRestart();
    });

    backdrop.appendChild(panel);
    this.modalHost.appendChild(backdrop);

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.visibleModal) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const n = Number(e.key);
      if (!noChoices && n >= 1 && n <= opts.choices.length) {
        e.preventDefault();
        e.stopPropagation();
        selectBonus(n - 1);
      } else if (!noChoices && e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        const next = selectedIdx <= 0 ? opts.choices.length - 1 : selectedIdx - 1;
        selectBonus(next);
      } else if (!noChoices && e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        const next = selectedIdx < 0 || selectedIdx >= opts.choices.length - 1 ? 0 : selectedIdx + 1;
        selectBonus(next);
      } else if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        doContinue(true);
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  private createCardElement(choice: DraftChoice, idx: number, onClick: () => void): HTMLButtonElement {
    const { def, nextStack } = choice;
    const rarityMeta = RARITY_META[def.rarity];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ov-card rarity-${def.rarity}`;
    btn.dataset.buffId = def.id;
    btn.dataset.rarity = def.rarity;
    btn.style.setProperty('--accent', def.accent);
    btn.style.setProperty('--rarity', rarityMeta.color);
    const lvText = def.maxStack === 1 ? (def.rarity === 'duo' ? 'EVO' : 'MAX') : nextStack === 1 ? 'NEW' : `Lv.${nextStack - 1} → Lv.${nextStack}`;
    const penaltyHtml = def.cursePenalty ? `<div class="ov-penalty">${def.cursePenalty}</div>` : '';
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
      ${penaltyHtml}
      <div class="ov-key">
        <span data-card-hint>点击选中</span>
        <span class="ov-kbd">按键 ${idx + 1}</span>
      </div>
    `;
    btn.addEventListener('click', onClick);
    return btn;
  }

  clearModal() {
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
    this.hudTray.remove();
    this.modalHost.remove();
    window.removeEventListener('resize', this.onWinResize);
    this.resizeObs?.disconnect();
  }
}
