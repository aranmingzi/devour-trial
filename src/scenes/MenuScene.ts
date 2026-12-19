import Phaser from 'phaser';
import { FONT, H, W } from '../config';
import { Backdrop } from '../backdrop';
import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  DifficultyId,
  getDifficultyId,
  setDifficulty,
} from '../difficulty';
import {
  BIOME_ORDER,
  BiomeId,
  MAP_BUFFS,
  STAGE_THEMES,
  getStartBiome,
  setStartBiome,
} from '../stages';
import { DomOverlay } from '../overlay';
import { MILESTONES, SPECIES_LIST, SpeciesId, meta } from '../meta';
import { sfx } from '../sfx';

export class MenuScene extends Phaser.Scene {
  private bg!: Backdrop;
  private overlay!: DomOverlay;
  private diffSummaryT!: Phaser.GameObjects.Text;
  private biomeSummaryT!: Phaser.GameObjects.Text;
  private speciesSummaryT!: Phaser.GameObjects.Text;
  private walletT!: Phaser.GameObjects.Text;
  private careerT!: Phaser.GameObjects.Text;
  private labBtnBg!: Phaser.GameObjects.Rectangle;
  private labBtnTxt!: Phaser.GameObjects.Text;
  private codexBtnTxt!: Phaser.GameObjects.Text;

  private speciesBtns: {
    id: SpeciesId;
    bg: Phaser.GameObjects.Rectangle;
    spr: Phaser.GameObjects.Image;
    nameT: Phaser.GameObjects.Text;
    roleT: Phaser.GameObjects.Text;
    lockT: Phaser.GameObjects.Text;
  }[] = [];
  private diffBtns: {
    id: DifficultyId;
    bg: Phaser.GameObjects.Rectangle;
    title: Phaser.GameObjects.Text;
    tag: Phaser.GameObjects.Text;
  }[] = [];
  private biomeBtns: {
    id: BiomeId;
    bg: Phaser.GameObjects.Rectangle;
    title: Phaser.GameObjects.Text;
    sub: Phaser.GameObjects.Text;
  }[] = [];

  constructor() {
    super('Menu');
  }

  create(data?: { openLab?: boolean }) {
    this.bg = new Backdrop(this, false, STAGE_THEMES[getStartBiome()]);
    this.overlay = new DomOverlay();
    this.events.once('shutdown', () => this.overlay.destroy());

    this.speciesBtns = [];
    this.diffBtns = [];
    this.biomeBtns = [];

    this.spawnBackgroundFish();

    // 顶部左：生涯战绩徽章
    const careerBg = this.add.rectangle(24, 22, 340, 38, 0x041a25, 0.84).setOrigin(0, 0).setDepth(99);
    careerBg.setStrokeStyle(1.5, 0x8fe4ff, 0.28);
    this.careerT = this.add.text(38, 41, '', {
      fontFamily: FONT, fontSize: '12.5px', color: '#cdeeff', fontStyle: 'bold',
    }).setOrigin(0, 0.5).setDepth(100);

    // 顶部右：永久珍珠钱包 + 基因实验室 + 图鉴成就按钮
    const walletBg = this.add.rectangle(872, 41, 146, 38, 0x1a1608, 0.88).setDepth(99);
    walletBg.setStrokeStyle(1.5, 0xffd86b, 0.55);
    this.walletT = this.add.text(872, 41, '', {
      fontFamily: FONT, fontSize: '14px', color: '#ffe47a', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100);

    this.labBtnBg = this.add.rectangle(1024, 41, 138, 38, 0x0b3446, 0.94).setDepth(99);
    this.labBtnBg.setStrokeStyle(2, 0x7ef2ff, 0.65);
    this.labBtnBg.setInteractive({ useHandCursor: true });
    this.labBtnTxt = this.add.text(1024, 41, '🧬 基因实验室', {
      fontFamily: FONT, fontSize: '13.5px', color: '#eafcff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100);
    this.labBtnBg.on('pointerover', () => this.labBtnBg.setFillStyle(0x134e66, 0.98));
    this.labBtnBg.on('pointerout', () => this.refreshMetaBar());
    this.labBtnBg.on('pointerdown', () => this.openGeneLab());

    const codexBg = this.add.rectangle(1176, 41, 142, 38, 0x092838, 0.94).setDepth(99);
    codexBg.setStrokeStyle(1.5, 0xcf9eff, 0.52);
    codexBg.setInteractive({ useHandCursor: true });
    this.codexBtnTxt = this.add.text(1176, 41, '', {
      fontFamily: FONT, fontSize: '13px', color: '#e9d6ff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100);
    codexBg.on('pointerover', () => codexBg.setFillStyle(0x183c54, 0.98));
    codexBg.on('pointerout', () => codexBg.setFillStyle(0x092838, 0.94));
    codexBg.on('pointerdown', () => this.openCodex());

    // 主标题（紧凑大气，留给物种与海域选择充足呼吸感）
    const title = this.add.text(W / 2, 92, '吞噬试炼', {
      fontFamily: FONT,
      fontSize: '68px',
      color: '#ffe3b0',
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100);
    title.setStroke('#3a1c0e', 12);
    title.setShadow(0, 8, 'rgba(0,0,0,0.55)', 16, true, true);

    this.add.text(W / 2, 146, '打缩水 → 冲刺处决吞噬 → 狂食暴走 → 进化征服五大海域', {
      fontFamily: FONT,
      fontSize: '15px',
      color: '#bfe9f5',
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setStroke('#031520', 5);

    this.tweens.add({
      targets: title,
      y: 85,
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // ① 4 大可玩初始物种选择卡片（带真实鱼类贴图预览！）
    SPECIES_LIST.forEach((sp, idx) => {
      const bx = W / 2 + (idx - 1.5) * 238;
      const by = 224;
      const bgRect = this.add.rectangle(bx, by, 224, 92, 0x05202e, 0.92).setDepth(99);
      bgRect.setStrokeStyle(2, sp.tint, 0.48);
      bgRect.setInteractive({ useHandCursor: true });

      const spr = this.add.image(bx - 64, by - 2, sp.tex).setDepth(100).setScale(0.182);
      const nameT = this.add.text(bx - 20, by - 22, sp.name, {
        fontFamily: FONT, fontSize: '16px', color: sp.accent, fontStyle: 'bold',
      }).setOrigin(0, 0.5).setDepth(101);
      const roleT = this.add.text(bx - 20, by + 1, sp.role, {
        fontFamily: FONT, fontSize: '12px', color: '#d8f4ff',
      }).setOrigin(0, 0.5).setDepth(101);
      const lockT = this.add.text(bx - 20, by + 24, '', {
        fontFamily: FONT, fontSize: '11px', color: '#ffe066', fontStyle: 'bold',
      }).setOrigin(0, 0.5).setDepth(101);

      bgRect.on('pointerdown', () => {
        if (this.overlay.isOpen) return;
        sfx.init();
        if (meta.isSpeciesUnlocked(sp.id)) {
          sfx.uiClick();
          meta.selectSpecies(sp.id);
          this.refreshSpeciesUI();
        } else {
          this.openGeneLab();
        }
      });
      bgRect.on('pointerover', () => {
        if (meta.state.selectedSpecies !== sp.id) bgRect.setFillStyle(0x0d364b, 0.96);
      });
      bgRect.on('pointerout', () => this.refreshSpeciesUI());

      this.speciesBtns.push({ id: sp.id, bg: bgRect, spr, nameT, roleT, lockT });
    });

    this.speciesSummaryT = this.add.text(W / 2, 286, '', {
      fontFamily: FONT, fontSize: '13px', color: '#fff3cf', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setStroke('#02131d', 5);

    // ② 3 档难度选择
    DIFFICULTY_ORDER.forEach((id, idx) => {
      const cfg = DIFFICULTIES[id];
      const bx = W / 2 + (idx - 1) * 214;
      const by = 336;
      const bgRect = this.add.rectangle(bx, by, 198, 40, 0x072636, 0.92).setDepth(100);
      bgRect.setStrokeStyle(2, cfg.tint, 0.45);
      bgRect.setInteractive({ useHandCursor: true });

      const t = this.add.text(bx, by - 7, cfg.name, {
        fontFamily: FONT, fontSize: '16.5px', color: cfg.color, fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(101);
      const tag = this.add.text(bx, by + 10, cfg.tag, {
        fontFamily: FONT, fontSize: '11px', color: '#cdeeff',
      }).setOrigin(0.5).setDepth(101).setAlpha(0.84);

      bgRect.on('pointerdown', () => {
        if (this.overlay.isOpen) return;
        sfx.init();
        sfx.uiClick();
        setDifficulty(id);
        this.refreshDifficultyUI();
      });
      bgRect.on('pointerover', () => {
        if (getDifficultyId() !== id) bgRect.setFillStyle(0x0d384d, 0.95);
      });
      bgRect.on('pointerout', () => this.refreshDifficultyUI());

      this.diffBtns.push({ id, bg: bgRect, title: t, tag });
    });

    this.diffSummaryT = this.add.text(W / 2, 370, '', {
      fontFamily: FONT, fontSize: '12.5px', color: '#d7f4ff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.96).setStroke('#02131d', 5);

    // ③ 5 大起始海域选择
    BIOME_ORDER.forEach((id, idx) => {
      const mb = MAP_BUFFS[id];
      const bx = W / 2 + (idx - 2) * 144;
      const by = 418;
      const bgRect = this.add.rectangle(bx, by, 134, 44, 0x06202e, 0.92).setDepth(100);
      bgRect.setStrokeStyle(2, mb.tint, 0.45);
      bgRect.setInteractive({ useHandCursor: true });

      const t = this.add.text(bx, by - 8, mb.shortName, {
        fontFamily: FONT, fontSize: '14.5px', color: mb.accent, fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(101);
      const sub = this.add.text(bx, by + 11, mb.buffName, {
        fontFamily: FONT, fontSize: '11px', color: '#e2f7ff',
      }).setOrigin(0.5).setDepth(101).setAlpha(0.85);

      bgRect.on('pointerdown', () => {
        if (this.overlay.isOpen) return;
        sfx.init();
        sfx.uiClick();
        setStartBiome(id);
        this.refreshBiomeUI();
      });
      bgRect.on('pointerover', () => {
        if (getStartBiome() !== id) bgRect.setFillStyle(0x0d384d, 0.96);
      });
      bgRect.on('pointerout', () => this.refreshBiomeUI());

      this.biomeBtns.push({ id, bg: bgRect, title: t, sub });
    });

    this.biomeSummaryT = this.add.text(W / 2, 462, '', {
      fontFamily: FONT, fontSize: '12.5px', color: '#eafcff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.98).setStroke('#02131d', 5);

    // ④ 主出征按钮
    const btn = this.add.container(W / 2, 534).setDepth(100);
    const bg = this.add.rectangle(0, 0, 274, 58, 0x1b8fb8, 1);
    bg.setStrokeStyle(3, 0xbdf3ff, 0.88);
    bg.setInteractive({ useHandCursor: true });
    const label = this.add.text(0, 0, '开始深潜远征', {
      fontFamily: FONT, fontSize: '26px', color: '#f2fdff', fontStyle: 'bold',
    }).setOrigin(0.5);
    btn.add([bg, label]);
    bg.on('pointerover', () => { bg.setFillStyle(0x27aada, 1); label.setScale(1.04); });
    bg.on('pointerout', () => { bg.setFillStyle(0x1b8fb8, 1); label.setScale(1); });
    bg.on('pointerdown', () => {
      if (!this.overlay.isOpen) this.startGame();
    });

    this.tweens.add({ targets: btn, scale: 1.03, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add.text(W / 2, 602, 'WASD 游动 · 鼠标瞄准 · 左键水泡 · 空格/右键冲刺 · 连续吞噬触发【狂食暴走】', {
      fontFamily: FONT, fontSize: '14px', color: '#e6f7ff',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.94).setStroke('#02131d', 6);

    const hintPill = this.add.graphics().setDepth(99);
    hintPill.fillStyle(0x03141d, 0.78);
    hintPill.fillRoundedRect(W / 2 - 360, 660, 720, 32, 16);
    hintPill.lineStyle(1, 0x8fe4ff, 0.24);
    hintPill.strokeRoundedRect(W / 2 - 360, 660, 720, 32, 16);

    this.add.text(W / 2, 676, '1/2/3 切难度 · Q/E 切起始海域 · L 基因实验室 · C 图鉴成就 · Enter 开始 · M 静音', {
      fontFamily: FONT, fontSize: '13px', color: '#f2fbff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.98).setStroke('#02131d', 4);

    this.refreshMetaBar();
    this.refreshSpeciesUI();
    this.refreshDifficultyUI();
    this.refreshBiomeUI();

    this.input.keyboard!.on('keydown-ENTER', () => { if (!this.overlay.isOpen) this.startGame(); });
    this.input.keyboard!.on('keydown-M', () => sfx.setEnabled(!sfx.enabled));
    this.input.keyboard!.on('keydown-L', () => { if (!this.overlay.isOpen) this.openGeneLab(); });
    this.input.keyboard!.on('keydown-C', () => { if (!this.overlay.isOpen) this.openCodex(); });
    this.input.keyboard!.on('keydown-ONE', () => { if (this.overlay.isOpen) return; setDifficulty('normal'); sfx.uiClick(); this.refreshDifficultyUI(); });
    this.input.keyboard!.on('keydown-TWO', () => { if (this.overlay.isOpen) return; setDifficulty('trial'); sfx.uiClick(); this.refreshDifficultyUI(); });
    this.input.keyboard!.on('keydown-THREE', () => { if (this.overlay.isOpen) return; setDifficulty('abyss'); sfx.uiClick(); this.refreshDifficultyUI(); });
    this.input.keyboard!.on('keydown-LEFT', () => { if (!this.overlay.isOpen) this.stepDifficulty(-1); });
    this.input.keyboard!.on('keydown-RIGHT', () => { if (!this.overlay.isOpen) this.stepDifficulty(1); });
    this.input.keyboard!.on('keydown-Q', () => { if (!this.overlay.isOpen) this.stepBiome(-1); });
    this.input.keyboard!.on('keydown-E', () => { if (!this.overlay.isOpen) this.stepBiome(1); });
    this.input.keyboard!.on('keydown-UP', () => { if (!this.overlay.isOpen) this.stepBiome(-1); });
    this.input.keyboard!.on('keydown-DOWN', () => { if (!this.overlay.isOpen) this.stepBiome(1); });

    if (data?.openLab) {
      this.time.delayedCall(60, () => this.openGeneLab());
    }
  }

  private openGeneLab() {
    sfx.init();
    sfx.uiClick();
    this.overlay.showGeneLabModal({
      onChanged: () => {
        this.refreshMetaBar();
        this.refreshSpeciesUI();
      },
      onClose: () => {
        this.refreshMetaBar();
        this.refreshSpeciesUI();
      },
    });
  }

  private openCodex() {
    sfx.init();
    sfx.uiClick();
    this.overlay.showCodexModal({
      onClose: () => this.refreshMetaBar(),
    });
  }

  private refreshMetaBar() {
    const st = meta.state;
    this.walletT.setText(`◉ 珍珠 ${st.pearls}`);
    if (st.stats.runs > 0) {
      this.careerT.setText(`最深第 ${st.stats.bestStage} 关 · 最高分 ${st.stats.bestScore.toLocaleString('en-US')} · 制霸 ${st.stats.victories} 次`);
    } else {
      this.careerT.setText('远征目标：征服 5 大深海海域 · 解锁全部物种');
    }
    const canBuy = meta.canAffordAnything();
    this.labBtnBg.setFillStyle(canBuy ? 0x11493f : 0x0b3446, 0.95);
    this.labBtnBg.setStrokeStyle(2, canBuy ? 0x9dffb0 : 0x7ef2ff, canBuy ? 0.95 : 0.65);
    this.labBtnTxt.setText(canBuy ? '🧬 基因强化 ✦' : '🧬 基因实验室').setColor(canBuy ? '#b8ffd0' : '#eafcff');
    this.codexBtnTxt.setText(`📖 图鉴 ${st.milestones.length}/${MILESTONES.length}`);
  }

  private refreshSpeciesUI() {
    const curId = meta.state.selectedSpecies;
    const activeSp = meta.getSelectedSpecies();
    for (const b of this.speciesBtns) {
      const sp = SPECIES_LIST.find((x) => x.id === b.id)!;
      const unlocked = meta.isSpeciesUnlocked(b.id);
      const selected = b.id === curId;
      b.bg.setFillStyle(selected ? 0x124b64 : unlocked ? 0x05202e : 0x071520, selected ? 0.98 : 0.9);
      b.bg.setStrokeStyle(selected ? 3 : 1.5, selected ? 0x9dffb0 : sp.tint, selected ? 0.98 : unlocked ? 0.5 : 0.25);
      b.spr.setAlpha(unlocked ? 1 : 0.56).setTint(unlocked ? 0xffffff : 0x7ca2b8);
      b.nameT.setAlpha(unlocked ? 1 : 0.65);
      b.roleT.setAlpha(unlocked ? 0.9 : 0.55);
      if (selected) {
        b.lockT.setText('✓ 当前出战').setColor('#9dffb0');
      } else if (unlocked) {
        b.lockT.setText('点击切换').setColor('#7ef2ff');
      } else {
        b.lockT.setText(`🔒 ${sp.unlockCost}◉ 或成就解锁`).setColor('#ffe066');
      }
    }
    this.speciesSummaryT
      .setText(`【${activeSp.name} · ${activeSp.traitTitle}】 ${activeSp.traitDesc}`)
      .setColor(activeSp.accent);
  }

  private stepDifficulty(delta: number) {
    const idx = DIFFICULTY_ORDER.indexOf(getDifficultyId());
    const next = DIFFICULTY_ORDER[(idx + delta + DIFFICULTY_ORDER.length) % DIFFICULTY_ORDER.length];
    setDifficulty(next);
    sfx.uiClick();
    this.refreshDifficultyUI();
  }

  private stepBiome(delta: number) {
    const idx = BIOME_ORDER.indexOf(getStartBiome());
    const next = BIOME_ORDER[(idx + delta + BIOME_ORDER.length) % BIOME_ORDER.length];
    setStartBiome(next);
    sfx.uiClick();
    this.refreshBiomeUI();
  }

  private refreshDifficultyUI() {
    const cur = getDifficultyId();
    const activeCfg = DIFFICULTIES[cur];
    for (const b of this.diffBtns) {
      const cfg = DIFFICULTIES[b.id];
      const selected = b.id === cur;
      b.bg.setFillStyle(selected ? 0x114963 : 0x06202e, selected ? 0.98 : 0.92);
      b.bg.setStrokeStyle(selected ? 3 : 1.5, cfg.tint, selected ? 0.96 : 0.45);
      b.title.setScale(selected ? 1.05 : 0.97).setAlpha(selected ? 1 : 0.88);
      b.tag.setColor('#e2f7ff').setAlpha(selected ? 0.98 : 0.85);
    }
    this.diffSummaryT.setText(`${activeCfg.name}难度：${activeCfg.summary}`).setColor(activeCfg.color);
  }

  private refreshBiomeUI() {
    const cur = getStartBiome();
    const active = MAP_BUFFS[cur];
    for (const b of this.biomeBtns) {
      const mb = MAP_BUFFS[b.id];
      const selected = b.id === cur;
      b.bg.setFillStyle(selected ? 0x134c66 : 0x051c29, selected ? 0.98 : 0.9);
      b.bg.setStrokeStyle(selected ? 3 : 1.5, mb.tint, selected ? 0.98 : 0.42);
      b.title.setScale(selected ? 1.05 : 0.96).setAlpha(selected ? 1 : 0.86);
      b.sub.setAlpha(selected ? 1 : 0.78);
    }
    this.biomeSummaryT
      .setText(`起始海域【${active.shortName} · ${active.buffName}】 ${active.positiveDesc}  |  ${active.hazardDesc}`)
      .setColor(active.accent);
    this.bg.setTheme(STAGE_THEMES[cur]);
  }

  update(_time: number, delta: number) {
    this.bg.update(Math.min(delta, 50) / 1000);
  }

  private startGame() {
    if (this.scene.isActive('Game')) return;
    sfx.init();
    sfx.uiClick();
    this.cameras.main.fadeOut(220, 3, 20, 28);
    this.time.delayedCall(220, () => this.scene.start('Game'));
  }

  private spawnBackgroundFish() {
    const kinds = ['fish-koi', 'fish-eel', 'fish-puffer', 'fish-jelly', 'fish-squid'];
    const initXs = [210, 1060, 440, 880, 150];
    kinds.forEach((key, i) => {
      const dir = i % 2 === 0 ? 1 : -1;
      const y = 104 + i * 102 + (i % 2) * 16;
      const startX = initXs[i];
      const endX = dir === 1 ? W + 220 : -220;
      const resetX = dir === 1 ? -220 : W + 220;
      const fullSpan = Math.abs(endX - resetX);
      const dur = 14000 + i * 2400;
      const img = this.add.image(startX, y, key).setDepth(8);
      img.setAlpha(0.38);
      img.setScale(0.36 + (i % 3) * 0.08);
      if (dir === -1) img.setFlipX(true);

      const startLoop = () => {
        img.x = resetX;
        img.y = 104 + Math.random() * 440;
        this.tweens.add({
          targets: img,
          x: endX,
          duration: dur,
          repeat: -1,
          ease: 'Linear',
          onRepeat: () => { img.y = 104 + Math.random() * 440; },
        });
      };

      this.tweens.add({
        targets: img,
        x: endX,
        duration: Math.max(1200, dur * (Math.abs(endX - startX) / fullSpan)),
        ease: 'Linear',
        onComplete: startLoop,
      });

      this.tweens.add({
        targets: img,
        scaleY: img.scaleY * 0.92,
        duration: 900 + i * 120,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    });
  }
}
