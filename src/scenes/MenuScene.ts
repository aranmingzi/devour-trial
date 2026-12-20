import Phaser from 'phaser';
import { H, W } from '../config';
import { DIFFICULTIES, DIFFICULTY_ORDER, getDifficulty, getDifficultyId, setDifficulty } from '../difficulty';
import { BIOME_ORDER, MAP_BUFFS, getStartBiome, setStartBiome } from '../stages';
import { DomOverlay } from '../overlay';
import { MILESTONES, SPECIES_LIST, meta } from '../meta';
import { sfx } from '../sfx';
import { fishPortrait, paintFish } from '../fishArt';
import { icon } from '../icons';
import './menu.css';

const wrap = (i: number, n: number) => (i+n)%n;
const waters = [
  ['#ff927a','#047eca','#093470'], ['#ffa265','#b4392a','#421434'],
  ['#a9f87a','#197f66','#0b3c44'], ['#acf7ff','#428bcc','#203a83'],
  ['#d898ff','#663aac','#250e5a'],
];

export class MenuScene extends Phaser.Scene {
  private overlay!: DomOverlay;
  private screen!: HTMLElement;
  private hero!: CanvasRenderingContext2D;
  private preview = meta.getSelectedSpecies();
  private leaving = false;
  private clock = 0;
  private lastPaint = 0;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor() { super('Menu'); }

  private find<T extends HTMLElement = HTMLElement>(selector:string) {
    return this.screen.querySelector<T>(selector)!;
  }

  create(data?: {openLab?: boolean}) {
    this.leaving = false;
    this.preview = meta.getSelectedSpecies();
    this.overlay = new DomOverlay();
    const screen = this.screen = document.createElement('main');
    screen.className = 'expedition';
    screen.innerHTML = `
      <div class="reef"></div>
      <div class="sea-dust" aria-hidden="true">${Array.from({length: 34},(_,i)=>
        `<i style="left:${(i*53)%100}%;--r:${3+i%7}px;animation-delay:-${(i*7)%19}s;animation-duration:${11+i%9}s"></i>`).join('')}</div>
      <div class="dock">
        <header>
          <div class="wordmark"><h1>吞噬<span>试炼</span></h1><small>DEVOUR TRIAL</small></div>
          <nav>
            <span class="wallet"><i></i><span id="balance"></span></span>
            <button id="lab">${icon('dna')}基因实验室 <kbd>L</kbd></button>
            <button id="codex">${icon('book')}图鉴 <span id="progress"></span><kbd>C</kbd></button>
            <button id="sound" title="切换音效 (M)"></button>
          </nav>
        </header>

        <section class="showcase" aria-label="选择出战物种">
          <canvas width="1000" height="640" aria-hidden="true"></canvas>
          <button id="prev" aria-label="上个物种 (A)">${icon('left')}</button>
          <button id="next" aria-label="下个物种 (D)">${icon('right')}</button>
          <div class="profile" aria-live="polite"></div>
          <div class="school">${SPECIES_LIST.map((s,i) =>
            `<button data-fish="${i}" style="--accent:${s.accent}"><img alt="" draggable="false" src="${fishPortrait(s.tex)}"><span>${s.name}</span><i></i></button>`
          ).join('')}</div>
        </section>

        <section class="voyage" aria-label="远征设置">
          <h2>${icon('level')}远征难度 <small><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd></small></h2>
          <div class="levels">${DIFFICULTY_ORDER.map((id,i)=>
            `<button data-level="${i}" title="${DIFFICULTIES[id].summary}"><span class="diamonds">${'<i></i>'.repeat(i+1)}</span>${DIFFICULTIES[id].name}</button>`
          ).join('')}</div>
          <div class="rates" aria-live="polite"></div>
          <h2>${icon('wave')}起始海域 <small><kbd>Q</kbd><kbd>E</kbd></small></h2>
          <div class="seas">${BIOME_ORDER.map((id,i)=>
            `<button data-sea="${i}" style="--tone:${waters[i][0]};--light:${waters[i][1]};--deep:${waters[i][2]}">
              ${icon(id)}<span>${MAP_BUFFS[id].shortName}</span></button>`
          ).join('')}</div>
          <div class="forecast" aria-live="polite"></div>
          <button id="dive"></button>
        </section>
        <footer>
          <div><kbd>WASD</kbd> 游动</div><div>${icon('target')} 鼠标瞄准</div>
          <div>${icon('mouse')} 左键发射水泡</div><div><kbd>空格</kbd> / 右键冲刺</div>
          <div><kbd>Esc</kbd> 暂停</div>
          <div id="career"></div>
        </footer>
      </div>`;
    document.body.appendChild(screen);
    this.hero = this.find<HTMLCanvasElement>('.showcase > canvas').getContext('2d')!;
    const dock = this.find('.dock');
    const resize = () => { dock.style.zoom = String(Math.min(innerWidth/W,innerHeight/H)); };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', this.onKey);
    this.events.once('shutdown', () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', this.onKey);
      this.overlay.destroy();
      screen.remove();
    });
    screen.addEventListener('click', e => {
      const btn = (e.target as Element).closest('button');
      if (!btn || this.overlay.isOpen || this.leaving) return;
      if (e.detail) btn.blur();
      const { fish, level, sea } = btn.dataset;
      if (fish != null) this.select(+fish);
      else if (level != null) this.configure(+level);
      else if (sea != null) this.configure(undefined,+sea);
      else if (btn.id === 'prev' || btn.id === 'next') this.step(btn.id === 'prev' ? -1 : 1);
      else if (btn.id === 'sound') this.mute();
      else if (btn.id === 'lab' || btn.id === 'codex') this.open(btn.id);
      else if (btn.id === 'dive') this.launch();
    });
    this.sync();
    if (data?.openLab) {
      data.openLab = false;
      this.open('lab');
    }
  }

  private onKey = (e: KeyboardEvent) => {
    if (this.leaving || this.overlay.isOpen || e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
    const d = DIFFICULTY_ORDER.indexOf(getDifficultyId());
    const b = BIOME_ORDER.indexOf(getStartBiome());
    switch(e.key.toLowerCase()) {
      case 'enter':
        if (e.target instanceof HTMLButtonElement) return;
        this.launch(); break;
      case 'escape': this.select(SPECIES_LIST.indexOf(meta.getSelectedSpecies())); break;
      case 'l': this.open('lab'); break;
      case 'c': this.open('codex'); break;
      case 'm': this.mute(); break;
      case 'a': this.step(-1); break;
      case 'd': this.step(1); break;
      case '1': case '2': case '3': this.configure(+e.key-1); break;
      case 'arrowleft': this.configure(d-1); break;
      case 'arrowright': this.configure(d+1); break;
      case 'q': case 'arrowup': this.configure(undefined,b-1); break;
      case 'e': case 'arrowdown': this.configure(undefined,b+1); break;
      default: return;
    }
    e.preventDefault();
  };

  private feedback() { sfx.init(); sfx.uiClick(); }

  private mute() {
    sfx.setEnabled(!sfx.enabled);
    this.feedback();
    this.sync();
  }

  private open(id:'lab'|'codex') {
    this.feedback();
    const focus = document.activeElement;
    this.screen.inert = true;
    const onClose = () => {
      this.screen.inert = false;
      this.preview = meta.getSelectedSpecies();
      this.sync();
      if (focus instanceof HTMLButtonElement) focus.focus();
    };
    if (id === 'lab') this.overlay.showGeneLabModal({onClose});
    else this.overlay.showCodexModal({onClose});
  }

  private step(delta: number) { this.select(SPECIES_LIST.indexOf(this.preview)+delta); }

  private select(idx: number) {
    this.feedback();
    this.preview = SPECIES_LIST[wrap(idx,SPECIES_LIST.length)];
    if (meta.isSpeciesUnlocked(this.preview.id)) meta.selectSpecies(this.preview.id);
    this.sync();
  }

  private configure(level?:number, biome?:number) {
    this.feedback();
    if (level != null) setDifficulty(DIFFICULTY_ORDER[wrap(level,DIFFICULTY_ORDER.length)]);
    if (biome != null) setStartBiome(BIOME_ORDER[wrap(biome,BIOME_ORDER.length)]);
    this.sync();
  }

  private sync() {
    const st = meta.state;
    this.find('#balance').textContent = st.pearls.toLocaleString();
    this.find('.wallet').title = '永久珍珠，可在基因实验室消费';
    this.find('#progress').textContent = `${st.milestones.length}/${MILESTONES.length}`;
    this.find('#lab').classList.toggle('available',meta.canAffordAnything());
    this.find('#sound').innerHTML = icon(sfx.enabled ? 'sound' : 'mute');
    this.find('#sound').setAttribute('aria-label', sfx.enabled ? '关闭音效' : '开启音效');
    const stats = st.stats;
    this.find('#career').innerHTML = icon('trophy') + (stats.runs
      ? `最深 ${stats.bestStage} 关　最高分 ${stats.bestScore.toLocaleString()}　制霸 ${stats.victories} 次`
      : '吞噬成长，征服五大海域');

    const sp = this.preview;
    const locked = !meta.isSpeciesUnlocked(sp.id);
    this.screen.style.setProperty('--fish',sp.accent);
    this.find('.profile').innerHTML = `
      <h2>${sp.name}<span>${sp.role}</span></h2>
      <div><b>${sp.traitTitle}</b>　${sp.traitDesc}</div>
      ${locked ? `<small>${icon('lock')} ${sp.unlockHint}</small>` : ''}`;
    SPECIES_LIST.forEach((s,i) => {
      const btn = this.find(`[data-fish="${i}"]`);
      const available = meta.isSpeciesUnlocked(s.id);
      btn.setAttribute('aria-pressed',String(sp.id === s.id));
      btn.setAttribute('aria-label',s.name + (available ? '，可出战' : '，预览，'+s.unlockHint));
      btn.classList.toggle('locked',!available);
      btn.querySelector('i')!.innerHTML = !available ? icon('lock') : st.selectedSpecies === s.id ? icon('tick') : '';
    });
    const cfg = getDifficulty();
    const biome = getStartBiome();
    const mb = MAP_BUFFS[biome];
    this.screen.dataset.biome = biome;
    this.screen.style.setProperty('--sea',mb.accent);
    this.screen.querySelectorAll<HTMLElement>('[data-level]').forEach((btn,i) =>
      btn.setAttribute('aria-pressed', String(cfg.id === DIFFICULTY_ORDER[i])));
    this.screen.querySelectorAll<HTMLElement>('[data-sea]').forEach((btn,i) =>
      btn.setAttribute('aria-pressed',String(biome === BIOME_ORDER[i])));
    this.find('.rates').innerHTML = `<span>承受伤害 <b>${cfg.enemyDmgMul.toFixed(2)}×</b></span>
      <span>精英概率 <b>${Math.round(cfg.eliteChance*100)}%</b></span>
      <span>得分倍率 <b>${cfg.scoreMul.toFixed(2)}×</b></span>`;
    this.find('.forecast').innerHTML = `<strong>${mb.buffName}</strong>
      <div>${icon('plus')}${mb.positiveDesc}</div>
      <div>${icon('warning')}${mb.hazardDesc}</div>`;
    this.find('#dive').innerHTML = `${locked ? icon('lock')+'前往基因实验室' : '开始远征'+icon('arrow')}<kbd>Enter</kbd>`;
    this.paint();
  }

  private paint() {
    const t = this.reduced.matches ? 0 : this.clock;
    const c = this.hero;
    c.clearRect(0,0,c.canvas.width,c.canvas.height);
    c.save();
    c.translate(this.preview.id === 'volt_sword' ? 500 : 568,330+14*Math.sin(t*1.7));
    c.rotate(-.095 + .03*Math.cos(t*1.7));
    c.scale(2.72,2.72);
    paintFish(c,this.preview.tex,t*3.7,Math.max(0,1-Math.abs((t%4.8)-3)*11));
    c.restore();
    this.lastPaint = this.clock;
  }

  update(_time:number, delta:number) {
    if (this.reduced.matches || this.overlay.isOpen) return;
    this.clock += Math.min(delta,50)/1000;
    if (this.clock-this.lastPaint >= 1/32) this.paint();
  }

  private launch() {
    if (!meta.isSpeciesUnlocked(this.preview.id)) { this.open('lab'); return; }
    this.leaving = true;
    this.screen.inert = true;
    this.feedback();
    this.screen.classList.add('leaving');
    this.time.delayedCall(this.reduced.matches ? 0 : 180, () => this.scene.start('Game'));
  }
}
