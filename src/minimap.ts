import Phaser from 'phaser';
import { ARENA, ARENA_H, ARENA_W, FONT, H, W, isSpecialFish } from './config';
import { ELITE_AFFIXES } from './difficulty';
import type { Fish } from './fish';
import type { RockObstacle } from './world';
import type { PearlChest, WorldPickup, WorldShrine } from './props';
import { SPECIAL_FISH_META } from './specialFish';

interface OffscreenMarker {
  arrow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  lastLabel: string;
  lastColor: string;
}

/**
 * 预烘焙零重绘声呐小地图 + 屏外方向指示箭头（挂载在独立 uiLayer，不受镜头缩放影响）。
 * 运行时 0 次 Graphics.clear()，所有点位均使用预分配对象池 Sprite。
 */
export class SonarMinimap {
  private readonly x = 1070;
  private readonly y = 524;
  private readonly w = 186;
  private readonly h = 128;
  private readonly pad = 7;
  private readonly topPad = 22;

  private staticG: Phaser.GameObjects.Graphics;
  private rockDots: Phaser.GameObjects.Image[] = [];
  private fishDots: Phaser.GameObjects.Image[] = [];
  private chestDots: Phaser.GameObjects.Image[] = [];
  private pickupDots: Phaser.GameObjects.Image[] = [];
  private shrineDot: Phaser.GameObjects.Image;
  private bossDots: Phaser.GameObjects.Image[] = [];
  private playerDot: Phaser.GameObjects.Image;
  private markers: OffscreenMarker[] = [];

  constructor(private scene: Phaser.Scene, private uiLayer: Phaser.GameObjects.Layer) {
    this.staticG = scene.add.graphics().setDepth(104);
    this.drawFrame();
    uiLayer.add(this.staticG);

    const title = scene.add.text(this.x + 8, this.y + 4, '声呐雷达', {
      fontFamily: FONT, fontSize: '10px', color: '#8fe4ff', fontStyle: 'bold',
    }).setDepth(106).setAlpha(0.75);
    uiLayer.add(title);

    for (let i = 0; i < 10; i++) {
      const d = scene.add.image(0, 0, 'map-dot').setDepth(105).setTint(0x466d7e).setAlpha(0.75).setVisible(false);
      uiLayer.add(d);
      this.rockDots.push(d);
    }

    for (let i = 0; i < 42; i++) {
      const d = scene.add.image(0, 0, 'map-dot').setDepth(105.5).setVisible(false);
      uiLayer.add(d);
      this.fishDots.push(d);
    }

    for (let i = 0; i < 6; i++) {
      const d = scene.add.image(0, 0, 'map-diamond').setDepth(106).setTint(0xffd84d).setScale(0.55).setVisible(false);
      uiLayer.add(d);
      this.chestDots.push(d);
    }

    for (let i = 0; i < 14; i++) {
      const d = scene.add.image(0, 0, 'map-dot').setDepth(105.8).setScale(0.32).setVisible(false);
      uiLayer.add(d);
      this.pickupDots.push(d);
    }

    this.shrineDot = scene.add.image(0, 0, 'map-diamond').setDepth(106.2).setTint(0xd49eff).setScale(0.68).setVisible(false);
    for (let i = 0; i < 2; i++) {
      const bd = scene.add.image(0, 0, 'map-dot').setDepth(106.5).setTint(0xff4d6d).setScale(0.8).setVisible(false);
      uiLayer.add(bd);
      this.bossDots.push(bd);
    }
    this.playerDot = scene.add.image(0, 0, 'map-dot').setDepth(107).setTint(0xffffff).setScale(0.62);
    uiLayer.add([this.shrineDot, this.playerDot]);

    // 4 枚屏外方向指示箭头（双霸主 / 深海祭坛 / 最近宝箱）
    for (let i = 0; i < 4; i++) {
      const arrow = scene.add.image(0, 0, 'offscreen-arrow').setDepth(108).setScale(0.82).setVisible(false);
      const label = scene.add.text(0, 0, '', {
        fontFamily: FONT, fontSize: '11px', color: '#ffffff', fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(108.5).setStroke('#041620', 4).setVisible(false);
      uiLayer.add([arrow, label]);
      this.markers.push({ arrow, label, lastLabel: '', lastColor: '' });
    }
  }

  private drawFrame() {
    const g = this.staticG;
    g.clear();
    g.fillStyle(0x03141f, 0.78);
    g.fillRoundedRect(this.x, this.y, this.w, this.h, 12);
    g.lineStyle(1.5, 0x8fe4ff, 0.25);
    g.strokeRoundedRect(this.x, this.y, this.w, this.h, 12);
    // 顶部标题分隔线（保证声呐点位永不盖住「声呐雷达」文字）
    g.lineStyle(1, 0x8fe4ff, 0.16);
    g.lineBetween(this.x + 6, this.y + this.topPad - 3, this.x + this.w - 6, this.y + this.topPad - 3);
    // 淡淡十字网格
    const plotTop = this.y + this.topPad;
    const plotH = this.h - this.topPad - this.pad;
    g.lineStyle(1, 0x8fe4ff, 0.08);
    g.lineBetween(this.x + this.w / 2, plotTop, this.x + this.w / 2, plotTop + plotH);
    g.lineBetween(this.x + this.pad, plotTop + plotH / 2, this.x + this.w - this.pad, plotTop + plotH / 2);
  }

  private mapX(wx: number) {
    const nx = Phaser.Math.Clamp((wx - ARENA.x0) / ARENA_W, 0, 1);
    return this.x + this.pad + nx * (this.w - this.pad * 2);
  }

  private mapY(wy: number) {
    const ny = Phaser.Math.Clamp((wy - ARENA.y0) / ARENA_H, 0, 1);
    return this.y + this.topPad + ny * (this.h - this.topPad - this.pad);
  }

  setRocks(rocks: RockObstacle[]) {
    for (let i = 0; i < this.rockDots.length; i++) {
      const r = rocks[i];
      if (!r) {
        this.rockDots[i].setVisible(false);
        continue;
      }
      this.rockDots[i]
        .setPosition(this.mapX(r.x), this.mapY(r.y))
        .setScale(Math.max(0.45, (r.radius / ARENA_W) * this.w * 0.24))
        .setVisible(true);
    }
  }

  update(
    t: number,
    worldCam: Phaser.Cameras.Scene2D.Camera,
    px: number,
    py: number,
    fish: Fish[],
    isDevourable: (f: Fish) => boolean,
    bossOrList: Fish | Fish[] | null,
    chests: PearlChest[],
    pickups: WorldPickup[],
    shrine: WorldShrine | null,
    hideArrows: boolean,
  ) {
    this.playerDot.setPosition(this.mapX(px), this.mapY(py));
    const bosses: Fish[] = Array.isArray(bossOrList)
      ? bossOrList.filter((b) => b && !b.dead)
      : bossOrList && !bossOrList.dead
        ? [bossOrList]
        : [];

    // 敌鱼点位
    let fi = 0;
    for (const f of fish) {
      if (f.dead || f.kind === 'boss') continue;
      if (fi >= this.fishDots.length) break;
      const dot = this.fishDots[fi++];
      dot.setPosition(this.mapX(f.spr.x), this.mapY(f.spr.y));
      if (f.isShrineGuard) {
        dot.setTint(0xffd86b).setScale(0.55).setAlpha(0.95);
      } else if (isSpecialFish(f.kind)) {
        dot.setTint(SPECIAL_FISH_META[f.kind].tint).setScale(0.56 + 0.1 * Math.sin(t * 7 + fi)).setAlpha(0.98);
      } else if (isDevourable(f)) {
        dot.setTint(0x9dffb0).setScale(f.kind === 'prey' ? 0.24 : 0.42).setAlpha(f.kind === 'prey' ? 0.55 : 0.92);
      } else if (f.empoweredT > 0) {
        dot.setTint(0xffbe3d).setScale(0.54).setAlpha(0.98);
      } else if (f.affix) {
        dot.setTint(ELITE_AFFIXES[f.affix].tint).setScale(0.5).setAlpha(0.95);
      } else if (f.kind === 'prey' || f.kind === 'silver') {
        dot.setTint(0x7fd6f5).setScale(0.24).setAlpha(0.45);
      } else {
        dot.setTint(0xff9f45).setScale(0.42).setAlpha(0.9);
      }
      dot.setVisible(true);
    }
    for (; fi < this.fishDots.length; fi++) this.fishDots[fi].setVisible(false);

    // 单/双霸主点位
    for (let i = 0; i < this.bossDots.length; i++) {
      const b = bosses[i];
      const bd = this.bossDots[i];
      if (b) {
        bd.setPosition(this.mapX(b.spr.x), this.mapY(b.spr.y))
          .setScale((b.isSplitClone ? 0.68 : 0.78) + 0.18 * Math.sin(t * 7 + i * 2))
          .setTint(b.devourable ? 0x9dffb0 : b.bossInvulnT > 0 ? 0xffe888 : b.isSplitClone ? 0xd975ff : 0xff4d6d)
          .setVisible(true);
      } else {
        bd.setVisible(false);
      }
    }

    // 宝箱点位
    let ci = 0;
    for (const c of chests) {
      if (c.opened || ci >= this.chestDots.length) continue;
      this.chestDots[ci++]
        .setPosition(this.mapX(c.x), this.mapY(c.y))
        .setScale(0.5 + 0.12 * Math.sin(t * 5 + ci))
        .setVisible(true);
    }
    for (; ci < this.chestDots.length; ci++) this.chestDots[ci].setVisible(false);

    // 战术道具点位
    let pi = 0;
    for (const pk of pickups) {
      if (pk.collected || pi >= this.pickupDots.length) continue;
      const col = pk.kind === 'heal' ? 0x6ef7a8 : pk.kind === 'prism' ? 0xe0aaff : 0x5cf0ff;
      this.pickupDots[pi++]
        .setPosition(this.mapX(pk.x), this.mapY(pk.y))
        .setTint(col)
        .setVisible(true);
    }
    for (; pi < this.pickupDots.length; pi++) this.pickupDots[pi].setVisible(false);

    // 祭坛点位
    if (shrine && shrine.state !== 'cleared') {
      this.shrineDot
        .setPosition(this.mapX(shrine.x), this.mapY(shrine.y))
        .setScale(0.65 + 0.16 * Math.sin(t * 6))
        .setTint(shrine.state === 'active' ? 0xff70a6 : 0xd49eff)
        .setVisible(true);
    } else {
      this.shrineDot.setVisible(false);
    }

    // 屏外方向指示箭头
    const targets: { wx: number; wy: number; tint: number; label: string }[] = [];
    if (!hideArrows) {
      for (const b of bosses) {
        targets.push({
          wx: b.spr.x, wy: b.spr.y,
          tint: b.devourable ? 0x9dffb0 : b.isSplitClone ? 0xd975ff : 0xff4d6d,
          label: b.devourable ? `虚弱${b.bossTag || '霸主'}` : b.bossTag || '霸主',
        });
      }
      if (shrine && shrine.state !== 'cleared') {
        targets.push({
          wx: shrine.x, wy: shrine.y,
          tint: shrine.state === 'active' ? 0xff88c2 : 0xd49eff,
          label: shrine.state === 'active' ? '祭坛守卫' : '深海祭坛',
        });
      }
      // 最近未开启宝箱
      let nearChest: PearlChest | null = null;
      let nearD2 = Infinity;
      for (const c of chests) {
        if (c.opened) continue;
        const d2 = (c.x - px) ** 2 + (c.y - py) ** 2;
        if (d2 < nearD2) { nearD2 = d2; nearChest = c; }
      }
      if (nearChest) {
        targets.push({ wx: nearChest.x, wy: nearChest.y, tint: 0xffd84d, label: '秘宝' });
      }
    }

    const view = worldCam.worldView;
    const viewPad = 45;
    for (let i = 0; i < this.markers.length; i++) {
      const m = this.markers[i];
      const tgt = targets[i];
      if (!tgt) {
        m.arrow.setVisible(false);
        m.label.setVisible(false);
        continue;
      }
      const onScreen =
        tgt.wx >= view.x + viewPad &&
        tgt.wx <= view.right - viewPad &&
        tgt.wy >= view.y + viewPad &&
        tgt.wy <= view.bottom - viewPad;
      if (onScreen) {
        m.arrow.setVisible(false);
        m.label.setVisible(false);
        continue;
      }

      // 非对称安全边界投影：上方避开 HUD、下方贴近底栏，并避让右下角声呐小地图区域
      const ang = Math.atan2(tgt.wy - (view.y + view.height / 2), tgt.wx - (view.x + view.width / 2));
      const cx = W / 2;
      const cy = H / 2;
      const minX = 52;
      const maxX = W - 52;
      const minY = 152;
      const maxY = H - 84;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const tx = Math.abs(cos) > 0.001 ? (cos > 0 ? (maxX - cx) / cos : (minX - cx) / cos) : 9999;
      const ty = Math.abs(sin) > 0.001 ? (sin > 0 ? (maxY - cy) / sin : (minY - cy) / sin) : 9999;
      const k = Math.min(tx, ty);
      let ax = Phaser.Math.Clamp(cx + cos * k, minX, maxX);
      let ay = Phaser.Math.Clamp(cy + sin * k, minY, maxY);

      // 若落在右下角小地图区域，则柔和外移到小地图左侧或上方，绝不遮挡雷达
      if (ax > this.x - 24 && ay > this.y - 24) {
        if (ax - (this.x - 24) < ay - (this.y - 24)) ax = this.x - 26;
        else ay = this.y - 24;
      }

      // 若落在左上角 HUD / 悬赏 / Buff 双轨区（x < 404, y < 216），柔和外移避让
      if (ax < 404 && ay < 216) {
        if (404 - ax < 216 - ay) ax = 408;
        else ay = 220;
      }
      // 若落在右上角得分/珍珠面板区（x > 876, y < 162），柔和下移避让
      if (ax > 876 && ay < 162) {
        if (ax - 876 < 162 - ay) ax = 872;
        else ay = 166;
      }

      let lx = ax - cos * 28;
      let ly = ay - sin * 22;
      if (lx < 414 && ly < 220) {
        ly = Math.max(ly, 224);
      }
      if (lx > 870 && ly < 166) {
        ly = Math.max(ly, 170);
      }

      m.arrow.setPosition(ax, ay).setRotation(ang).setTint(tgt.tint).setVisible(true);
      m.label.setPosition(lx, ly).setVisible(true);
      const colStr = '#' + tgt.tint.toString(16).padStart(6, '0');
      if (colStr !== m.lastColor) {
        m.label.style.color = colStr;
        m.lastColor = colStr;
        if (tgt.label === m.lastLabel) m.label.updateText();
      }
      if (tgt.label !== m.lastLabel) {
        m.label.setText(tgt.label);
        m.lastLabel = tgt.label;
      }
    }
  }
}
