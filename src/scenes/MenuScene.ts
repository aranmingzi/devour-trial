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
import { sfx } from '../sfx';

export class MenuScene extends Phaser.Scene {
  private bg!: Backdrop;
  private diffSummaryT!: Phaser.GameObjects.Text;
  private biomeSummaryT!: Phaser.GameObjects.Text;
  private diffBtns: { id: DifficultyId; bg: Phaser.GameObjects.Rectangle; title: Phaser.GameObjects.Text; tag: Phaser.GameObjects.Text }[] = [];
  private biomeBtns: { id: BiomeId; bg: Phaser.GameObjects.Rectangle; title: Phaser.GameObjects.Text; sub: Phaser.GameObjects.Text }[] = [];

  constructor() {
    super('Menu');
  }

  create() {
    this.bg = new Backdrop(this, false, STAGE_THEMES[getStartBiome()]);
    this.diffBtns = [];
    this.biomeBtns = [];

    this.spawnBackgroundFish();

    const title = this.add.text(W / 2, 86, '吞噬试炼', {
      fontFamily: FONT,
      fontSize: '74px',
      color: '#ffe3b0',
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100);
    title.setStroke('#3a1c0e', 13);
    title.setShadow(0, 10, 'rgba(0,0,0,0.55)', 18, true, true);

    this.add.text(W / 2, 146, 'BIG  EATS  BIG   ·   多海域生态吞噬肉鸽', {
      fontFamily: FONT,
      fontSize: '16px',
      color: '#bfe9f5',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.9);

    this.tweens.add({
      targets: title,
      y: 78,
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // 规则卡（紧凑排版，为下方难度与 5 海域选择留足呼吸感）
    const panel = this.add.graphics().setDepth(99);
    panel.fillStyle(0x041b26, 0.84);
    panel.fillRoundedRect(W / 2 - 348, 170, 696, 128, 18);
    panel.lineStyle(2, 0x8fe4ff, 0.28);
    panel.strokeRoundedRect(W / 2 - 348, 170, 696, 128, 18);

    const rules = [
      ['水泡只削体型、绝不致死 · 压到阈值以下冲刺吞噬 · 吞鱼可主动解毒与止损掉体重', '#9dffb0'],
      ['多样鱼群攻击：减速、麻痹眩晕(含抗性递减)、重击退撞石、剧毒叠层与持续掉体重', '#ff9fb4'],
      ['6 种特殊生态鱼（河豚/雷鳗/血蛭/锦鲤/冰水母/乌贼）：吃下获短暂强力增益 + 风险 Debuff', '#ffe066'],
      ['元素克制：青电≈ > 紫毒◇ > 黄光△ · 5 大海域各自带专属环境 Buff 与互动地貌', '#57c7ff'],
    ];
    rules.forEach(([text, color], i) => {
      const y = 192 + i * 28;
      this.add.text(W / 2 - 322, y, '◆', {
        fontFamily: FONT, fontSize: '13px', color,
      }).setOrigin(0.5).setDepth(100).setAlpha(0.92);
      this.add.text(W / 2 - 302, y, text, {
        fontFamily: FONT, fontSize: '14.5px', color: '#e6f9ff',
      }).setOrigin(0, 0.5).setDepth(100).setAlpha(0.96);
    });

    // 3 档难度选择（普通 / 试炼[默认] / 深渊噩梦）
    DIFFICULTY_ORDER.forEach((id, idx) => {
      const cfg = DIFFICULTIES[id];
      const bx = W / 2 + (idx - 1) * 214;
      const by = 334;
      const bgRect = this.add.rectangle(bx, by, 198, 42, 0x072636, 0.92).setDepth(100);
      bgRect.setStrokeStyle(2, cfg.tint, 0.45);
      bgRect.setInteractive({ useHandCursor: true });

      const t = this.add.text(bx, by - 7, cfg.name, {
        fontFamily: FONT, fontSize: '17px', color: cfg.color, fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(101);
      const tag = this.add.text(bx, by + 11, cfg.tag, {
        fontFamily: FONT, fontSize: '11px', color: '#cdeeff',
      }).setOrigin(0.5).setDepth(101).setAlpha(0.84);

      bgRect.on('pointerdown', () => {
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
      fontFamily: FONT, fontSize: '13px', color: '#d7f4ff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.96).setStroke('#02131d', 5);
    this.refreshDifficultyUI();

    // 5 大起始海域选择（自由切换起始海域 + 跨关顺次推进，实时预览海域背景主题！）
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
      fontFamily: FONT, fontSize: '13px', color: '#eafcff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.98).setStroke('#02131d', 5);
    this.refreshBiomeUI();

    const btn = this.add.container(W / 2, 534).setDepth(100);
    const bg = this.add.rectangle(0, 0, 260, 58, 0x1b8fb8, 1);
    bg.setStrokeStyle(3, 0xbdf3ff, 0.85);
    bg.setInteractive({ useHandCursor: true });
    const label = this.add.text(0, 0, '开始吞噬', {
      fontFamily: FONT, fontSize: '27px', color: '#f2fdff', fontStyle: 'bold',
    }).setOrigin(0.5);
    btn.add([bg, label]);
    bg.on('pointerover', () => { bg.setFillStyle(0x27aada, 1); label.setScale(1.04); });
    bg.on('pointerout', () => { bg.setFillStyle(0x1b8fb8, 1); label.setScale(1); });
    bg.on('pointerdown', () => this.startGame());

    this.tweens.add({ targets: btn, scale: 1.03, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add.text(W / 2, 602, 'WASD 游动   ·   鼠标瞄准   ·   左键水泡   ·   空格 / 右键冲刺   ·   ESC 暂停', {
      fontFamily: FONT, fontSize: '14.5px', color: '#e6f7ff',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.94).setStroke('#02131d', 6);

    const hintPill = this.add.graphics().setDepth(99);
    hintPill.fillStyle(0x03141d, 0.78);
    hintPill.fillRoundedRect(W / 2 - 310, 662, 620, 30, 15);
    hintPill.lineStyle(1, 0x8fe4ff, 0.24);
    hintPill.strokeRoundedRect(W / 2 - 310, 662, 620, 30, 15);

    this.add.text(W / 2, 677, '1/2/3 或 ←/→ 切难度   ·   Q/E 或 ↑/↓ 切起始海域   ·   Enter 开始   ·   M 静音', {
      fontFamily: FONT, fontSize: '13.5px', color: '#f2fbff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(100).setAlpha(0.98).setStroke('#02131d', 4);

    this.input.keyboard!.on('keydown-ENTER', () => this.startGame());
    this.input.keyboard!.on('keydown-M', () => sfx.setEnabled(!sfx.enabled));
    this.input.keyboard!.on('keydown-ONE', () => { setDifficulty('normal'); sfx.uiClick(); this.refreshDifficultyUI(); });
    this.input.keyboard!.on('keydown-TWO', () => { setDifficulty('trial'); sfx.uiClick(); this.refreshDifficultyUI(); });
    this.input.keyboard!.on('keydown-THREE', () => { setDifficulty('abyss'); sfx.uiClick(); this.refreshDifficultyUI(); });
    this.input.keyboard!.on('keydown-LEFT', () => this.stepDifficulty(-1));
    this.input.keyboard!.on('keydown-RIGHT', () => this.stepDifficulty(1));
    this.input.keyboard!.on('keydown-Q', () => this.stepBiome(-1));
    this.input.keyboard!.on('keydown-E', () => this.stepBiome(1));
    this.input.keyboard!.on('keydown-UP', () => this.stepBiome(-1));
    this.input.keyboard!.on('keydown-DOWN', () => this.stepBiome(1));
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
