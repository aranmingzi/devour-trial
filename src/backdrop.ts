import Phaser from 'phaser';
import { W, H, ARENA, ARENA_CX, ARENA_CY, WORLD_W, WORLD_H } from './config';
import { STAGE_THEMES, StageTheme } from './stages';

interface DriftParticle {
  img: Phaser.GameObjects.Image;
  vy: number;
  vx: number;
  phase: number;
  baseScale: number;
}

interface Caustic {
  img: Phaser.GameObjects.Image;
  base: number;
  speed: number;
  phase: number;
  isRay: boolean;
}

interface ParallaxItem {
  img: Phaser.GameObjects.Image;
  layer: 'far' | 'ridge' | 'ruin';
  baseAlpha: number;
}

interface Mote {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  phase: number;
  baseAlpha: number;
}

/** 视差层滚动系数：越小越远 */
const SF = { far: 0.16, whale: 0.22, ridge: 0.3, ruin: 0.55, mote: 1.35 };

/**
 * 卡通海底背景：同时支持菜单页（单屏 1280×720）与大海域模式（2960×1960 卷轴世界）。
 * 跨关动态换肤（浅海珊瑚 / 深海热泉 / 无尽海沟），运行时每帧仅操作 Sprite，0 Graphics 重绘。
 */
export class Backdrop {
  private bubbles: DriftParticle[] = [];
  private caustics: Caustic[] = [];
  private decoImgs: Phaser.GameObjects.Image[] = [];
  private waterG: Phaser.GameObjects.Graphics;
  private floorG: Phaser.GameObjects.Graphics | null = null;
  private dotsG: Phaser.GameObjects.Graphics | null = null;
  private edgeG: Phaser.GameObjects.Graphics | null = null;
  private ventGlows: Phaser.GameObjects.Image[] = [];
  private dotCoords: { x: number; y: number; r: number }[] = [];
  private theme: StageTheme;
  private t = 0;
  private bw: number;
  private bh: number;
  private worldMode: boolean;
  private parallax: ParallaxItem[] = [];
  private panorama?: Phaser.GameObjects.Image;
  private whale: Phaser.GameObjects.Image | null = null;
  private whaleDir = 1;
  private causticTiles: Phaser.GameObjects.TileSprite[] = [];
  private motes: Mote[] = [];

  constructor(
    private scene: Phaser.Scene,
    decorate = true,
    theme: StageTheme = STAGE_THEMES.coral,
    worldMode = false,
    layer?: Phaser.GameObjects.Layer,
  ) {
    this.theme = theme;
    this.worldMode = worldMode;
    this.bw = worldMode ? WORLD_W : W;
    this.bh = worldMode ? WORLD_H : H;

    const addObj = <T extends Phaser.GameObjects.GameObject>(obj: T): T => {
      if (layer) layer.add(obj);
      return obj;
    };

    this.waterG = addObj(scene.add.graphics().setDepth(0));

    // ---------- P1 多速视差远景（大气透视：越远越淡、越接近水色） ----------
    if (worldMode) {
      // Cover the full camera travel including the late-game 0.78x zoom.
      if (scene.textures.exists('reef-panorama')) {
        const scroll = 0.09;
        this.panorama = addObj(scene.add.image(
          W/2 + (WORLD_W-W)/2*scroll, H/2 + (WORLD_H-H)/2*scroll, 'reef-panorama',
        )).setScrollFactor(scroll).setDisplaySize(1904,1071).setDepth(0.1);
      }
      // 最远山脉（0.16×）：始终浮在画面下半部
      for (let i = 0; i < 3; i++) {
        const img = addObj(scene.add.image(-300 + i * 1240, 760, 'far-ridge2'));
        img.setOrigin(0, 1).setScale(1.22, 1.05).setScrollFactor(SF.far).setDepth(0.2);
        if (i % 2) img.setFlipX(true);
        this.parallax.push({ img, layer: 'far', baseAlpha: 0.55 });
      }
      // 远景巨鲸（0.22×）：缓慢游过
      this.whale = addObj(scene.add.image(-400, 330, 'far-whale'));
      this.whale.setScrollFactor(SF.whale).setDepth(0.25).setScale(0.9).setAlpha(0.13);
      // 近山脊（0.3×）：下潜越深越升入视野
      for (let i = 0; i < 3; i++) {
        const img = addObj(scene.add.image(-360 + i * 1300, 1260, 'far-ridge'));
        img.setOrigin(0, 1).setScale(1.27, 1.1).setScrollFactor(SF.ridge).setDepth(0.3);
        if (i % 2 === 0) img.setFlipX(true);
        this.parallax.push({ img, layer: 'ridge', baseAlpha: 0.72 });
      }
      // 中景遗迹（0.55×）：沉船 / 断柱 / 海藻林
      const ruins: { key: string; x: number; y: number; s: number; flip?: boolean }[] = [
        { key: 'mid-kelp', x: 120, y: 1330, s: 1.1 },
        { key: 'mid-pillar', x: 420, y: 1320, s: 0.9 },
        { key: 'mid-ship', x: 820, y: 1340, s: 1.15 },
        { key: 'mid-kelp', x: 1260, y: 1330, s: 0.95, flip: true },
        { key: 'mid-pillar', x: 1480, y: 1310, s: 1.15, flip: true },
        { key: 'mid-pillar', x: 1590, y: 1325, s: 0.7 },
        { key: 'mid-kelp', x: 1900, y: 1335, s: 1.2 },
        { key: 'mid-ship', x: 2300, y: 1345, s: 0.9, flip: true },
        { key: 'mid-kelp', x: 2620, y: 1330, s: 1.0, flip: true },
      ];
      for (const r of ruins) {
        const img = addObj(scene.add.image(r.x, r.y, r.key));
        img.setOrigin(0.5, 1).setScale(r.s).setScrollFactor(SF.ruin).setDepth(0.5);
        if (r.flip) img.setFlipX(true);
        this.parallax.push({ img, layer: 'ruin', baseAlpha: 0.78 });
      }
    }

    // 光柱（大海域模式下沿整个顶部分布 10 道光柱）
    const raySpots = worldMode
      ? [
          { x: 260, rot: -0.15, a: 0.2, h: 1.5 },
          { x: 640, rot: -0.09, a: 0.16, h: 1.75 },
          { x: 1020, rot: -0.04, a: 0.18, h: 1.6 },
          { x: 1460, rot: 0.02, a: 0.22, h: 1.85 },
          { x: 1860, rot: 0.07, a: 0.17, h: 1.65 },
          { x: 2260, rot: 0.12, a: 0.15, h: 1.8 },
          { x: 2660, rot: 0.18, a: 0.12, h: 1.55 },
        ]
      : [
          { x: 210, rot: -0.16, a: 0.22, h: 1.1 },
          { x: 470, rot: -0.08, a: 0.16, h: 1.35 },
          { x: 760, rot: 0.06, a: 0.19, h: 1.2 },
          { x: 1010, rot: 0.14, a: 0.13, h: 1.45 },
          { x: 1180, rot: 0.22, a: 0.1, h: 1.0 },
        ];
    for (const s of raySpots) {
      const img = addObj(scene.add.image(s.x, worldMode ? 0 : H * 0.1, 'ray'));
      img.setOrigin(0.5, 0);
      img.setRotation(s.rot);
      img.setAlpha(s.a);
      img.setScale(worldMode ? 1.5 : 1.1, s.h);
      img.setBlendMode(Phaser.BlendModes.ADD);
      img.setDepth(1);
      this.caustics.push({
        img, base: s.a, speed: 0.18 + Math.random() * 0.14, phase: Math.random() * 6.28, isRay: true,
      });
    }

    // 水底光斑（大海域分布 16 处，含中心浅滩亮斑帮助玩家感知方位）
    const glowCount = worldMode ? 16 : 7;
    for (let i = 0; i < glowCount; i++) {
      const gx = i === 0 && worldMode ? ARENA_CX : Phaser.Math.Between(140, this.bw - 140);
      const gy = i === 0 && worldMode ? ARENA_CY : Phaser.Math.Between(160, this.bh - 160);
      const img = addObj(scene.add.image(gx, gy, 'glow'));
      img.setDepth(2);
      img.setBlendMode(Phaser.BlendModes.ADD);
      img.setScale(i === 0 && worldMode ? 2.4 : Phaser.Math.FloatBetween(0.45, 1.05));
      img.setAlpha(0.05);
      this.caustics.push({
        img,
        base: i === 0 && worldMode ? 0.09 : Phaser.Math.FloatBetween(0.035, 0.07),
        speed: Phaser.Math.FloatBetween(0.25, 0.6),
        phase: Math.random() * 6.28,
        isRay: false,
      });
    }

    if (decorate) {
      this.floorG = addObj(scene.add.graphics().setDepth(3));
      this.dotsG = addObj(scene.add.graphics().setDepth(4));
      if (worldMode) this.edgeG = addObj(scene.add.graphics().setDepth(7));

      const floorY = worldMode ? ARENA.y1 : 646;
      const dotCount = worldMode ? 180 : 90;
      for (let i = 0; i < dotCount; i++) {
        this.dotCoords.push({
          x: Phaser.Math.Between(0, this.bw),
          y: Phaser.Math.Between(floorY + 14, this.bh - 4),
          r: Phaser.Math.FloatBetween(1.2, 2.8),
        });
      }

      const deco: { key: string; x: number; y: number; s: number; flip?: boolean }[] = worldMode
        ? [
            { key: 'rock', x: 140, y: WORLD_H + 10, s: 0.8 },
            { key: 'coral', x: 340, y: WORLD_H + 8, s: 1.1, flip: true },
            { key: 'weed', x: 560, y: WORLD_H + 6, s: 1.0 },
            { key: 'rock', x: 820, y: WORLD_H + 14, s: 0.7 },
            { key: 'coral', x: 1080, y: WORLD_H + 8, s: 0.9, flip: true },
            { key: 'weed', x: 1360, y: WORLD_H + 6, s: 1.15 },
            { key: 'rock', x: 1640, y: WORLD_H + 12, s: 0.85 },
            { key: 'coral', x: 1920, y: WORLD_H + 8, s: 1.05 },
            { key: 'weed', x: 2220, y: WORLD_H + 6, s: 0.95, flip: true },
            { key: 'rock', x: 2520, y: WORLD_H + 14, s: 0.8 },
            { key: 'coral', x: 2780, y: WORLD_H + 8, s: 1.0, flip: true },
          ]
        : [
            // 菜单页珊瑚与海草靠左右两侧构图，中间留空确保底部操作文字清爽可读
            { key: 'rock', x: 46, y: H + 10, s: 0.62 },
            { key: 'coral', x: 142, y: H + 12, s: 0.82, flip: true },
            { key: 'weed', x: 236, y: H + 10, s: 0.72 },
            { key: 'rock', x: 430, y: H + 16, s: 0.42 },
            { key: 'rock', x: 850, y: H + 16, s: 0.44 },
            { key: 'weed', x: 1044, y: H + 10, s: 0.74, flip: true },
            { key: 'coral', x: 1142, y: H + 12, s: 0.84 },
            { key: 'rock', x: 1244, y: H + 10, s: 0.6 },
          ];

      for (const d of deco) {
        const img = addObj(scene.add.image(d.x, d.y, d.key));
        img.setOrigin(0.5, 1);
        img.setScale(d.s);
        img.setDepth(4);
        if (d.flip) img.setFlipX(true);
        img.setAlpha(0.92);
        this.decoImgs.push(img);
      }

      const ventPts = worldMode
        ? [
            [360, floorY - 12], [900, floorY - 14], [1480, floorY - 10], [2060, floorY - 14], [2600, floorY - 12],
            [720, 1480], [1480, 1520], [2200, 1460],
          ]
        : [[240, floorY + 12], [560, floorY + 12], [880, floorY + 12], [1110, floorY + 12]];
      for (const [vx, vy] of ventPts) {
        const gImg = addObj(scene.add.image(vx, vy, 'glow'));
        gImg.setDepth(3.5);
        gImg.setBlendMode(Phaser.BlendModes.ADD);
        gImg.setTint(0xff6b2b);
        gImg.setScale(worldMode ? 1.85 : 0.9, worldMode ? 0.82 : 0.42);
        gImg.setAlpha(0);
        this.ventGlows.push(gImg);
      }
    }

    // 漂浮气泡 / 热泉余烬
    const bubbleCount = worldMode ? 64 : 28;
    for (let i = 0; i < bubbleCount; i++) {
      const scale = Phaser.Math.FloatBetween(0.18, 0.55);
      const img = addObj(
        scene.add.image(
          Phaser.Math.Between(10, this.bw - 10),
          Phaser.Math.Between(0, this.bh),
          'bubble',
        ),
      );
      img.setDepth(5);
      img.setAlpha(Phaser.Math.FloatBetween(0.08, 0.28));
      img.setScale(scale);
      this.bubbles.push({
        img,
        vy: -Phaser.Math.FloatBetween(14, 46),
        vx: Phaser.Math.FloatBetween(-8, 8),
        phase: Math.random() * 6.28,
        baseScale: scale,
      });
    }

    // ---------- P1 焦散光纹：两层不同尺度/方向滚动的无缝 TileSprite 叠加干涉闪烁 ----------
    for (let i = 0; i < 2; i++) {
      const ts = addObj(scene.add.tileSprite(0, 0, this.bw, this.bh, 'caustic'));
      ts.setOrigin(0, 0).setDepth(4.5).setBlendMode(Phaser.BlendModes.ADD);
      ts.setTileScale(i === 0 ? 2.3 : 1.55, i === 0 ? 2.3 : 1.55);
      this.causticTiles.push(ts);
    }

    // ---------- P1 前景漂浮微粒（1.35× 视差，压在鱼上方，制造镜头前纵深） ----------
    if (worldMode) {
      for (let i = 0; i < 16; i++) {
        const img = addObj(scene.add.image(
          Phaser.Math.Between(0, 2400), Phaser.Math.Between(0, 1500), 'glow',
        ));
        const baseAlpha = Phaser.Math.FloatBetween(0.05, 0.12);
        img.setScrollFactor(SF.mote).setDepth(26).setBlendMode(Phaser.BlendModes.ADD)
          .setScale(Phaser.Math.FloatBetween(0.07, 0.2)).setAlpha(baseAlpha);
        this.motes.push({
          img,
          vx: Phaser.Math.FloatBetween(-10, 10),
          vy: Phaser.Math.FloatBetween(-16, -4),
          phase: Math.random() * 6.28,
          baseAlpha,
        });
      }
    }

    // 暗角仅在非 worldMode（菜单页）自带；GameScene 会挂到独立 uiLayer
    if (!worldMode) {
      const vig = addObj(scene.add.image(W / 2, H / 2, 'vignette'));
      vig.setDepth(6);
    }

    this.setTheme(theme);
  }

  /** 关卡切换时调用一次，重绘静态图层并切换粒子纹理/着色 */
  setTheme(theme: StageTheme) {
    this.theme = theme;

    this.panorama?.setAlpha(theme === STAGE_THEMES.coral ? 0.46 : 0.34)
      .setTint(theme === STAGE_THEMES.coral ? 0xbbddff : theme.rayTint);
    this.waterG.clear();
    this.waterG.fillGradientStyle(
      theme.waterTopLeft, theme.waterTopRight, theme.waterBotLeft, theme.waterBotRight, 1,
    );
    this.waterG.fillRect(0, 0, this.bw, this.bh);

    // 大海域模式下画极淡的区域同心参照线，提升方位感
    if (this.worldMode) {
      this.waterG.lineStyle(2, theme.edgeTint, 0.055);
      this.waterG.strokeCircle(ARENA_CX, ARENA_CY, 520);
      this.waterG.lineStyle(2, theme.edgeTint, 0.04);
      this.waterG.strokeCircle(ARENA_CX, ARENA_CY, 980);
    }

    for (const c of this.caustics) {
      c.img.setTint(c.isRay ? theme.rayTint : theme.glowTint);
    }

    for (const img of this.decoImgs) {
      img.setTint(theme.decoTint);
      if (this.worldMode && img.texture.key === 'coral') {
        // 仅浅海珊瑚主题保留粉色大珊瑚，避免压暗的深海/冰渊/毒林混入浅海粉珊瑚
        img.setVisible(theme.decoTint === 0xffffff);
      }
    }

    for (const b of this.bubbles) {
      b.img.setTexture(theme.driftTex);
      b.img.setTint(theme.driftTint);
      b.img.setBlendMode(theme.driftTex === 'ember' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      b.img.setScale(theme.driftTex === 'ember' ? b.baseScale * 0.9 : b.baseScale);
    }

    if (this.floorG && this.dotsG) this.paintFloor(theme);
    if (this.edgeG) this.paintArenaEdge(theme);

    for (const vg of this.ventGlows) {
      vg.setVisible(!!theme.thermalVents);
    }

    for (const it of this.parallax) {
      it.img.setTint(it.layer === 'far' ? theme.farTint : it.layer === 'ridge' ? theme.ridgeTint : theme.ruinTint);
      it.img.setAlpha(it.baseAlpha);
    }
    this.whale?.setTint(theme.farTint);
    for (const ts of this.causticTiles) {
      ts.setTint(theme.causticTint);
      ts.setAlpha(theme.causticAlpha);
    }
    for (const m of this.motes) {
      m.img.setTint(theme.driftTex === 'ember' ? theme.driftTint : 0xd8f6ff);
    }
  }

  private paintFloor(theme: StageTheme) {
    const g = this.floorG!;
    g.clear();
    const floorY = this.worldMode ? ARENA.y1 : 646;

    g.fillStyle(theme.floorBase, 1);
    g.fillRect(0, floorY - 6, this.bw, this.bh - floorY + 6);
    g.fillStyle(theme.floorMain, 1);
    g.beginPath();
    g.moveTo(0, floorY + 14);
    for (let x = 0; x <= this.bw; x += 48) {
      g.lineTo(x, floorY + 14 + Math.sin(x * 0.01) * 10);
    }
    g.lineTo(this.bw, this.bh);
    g.lineTo(0, this.bh);
    g.closePath();
    g.fillPath();

    g.fillStyle(theme.floorShade, 0.55);
    g.beginPath();
    g.moveTo(0, this.bh);
    for (let x = 0; x <= this.bw; x += 48) {
      g.lineTo(x, floorY + 34 + Math.sin(x * 0.008 + 1.4) * 10);
    }
    g.lineTo(this.bw, this.bh);
    g.closePath();
    g.fillPath();

    const dots = this.dotsG!;
    dots.clear();
    dots.fillStyle(theme.sandDot, theme.thermalVents ? 0.55 : 0.35);
    for (const d of this.dotCoords) {
      dots.fillCircle(d.x, d.y, d.r);
    }
  }

  private paintArenaEdge(theme: StageTheme) {
    const g = this.edgeG!;
    g.clear();
    const x0 = this.worldMode ? ARENA.x0 : 72;
    const y0 = this.worldMode ? ARENA.y0 : 148;
    const w = this.worldMode ? ARENA.x1 - ARENA.x0 : 1136;
    const h = this.worldMode ? ARENA.y1 - ARENA.y0 : 498;
    g.lineStyle(22, theme.edgeTint, 0.035);
    g.strokeRoundedRect(x0 + 6, y0 + 6, w - 12, h - 12, 42);
    g.lineStyle(3, theme.edgeTint, 0.14);
    g.strokeRoundedRect(x0, y0, w, h, 34);
  }

  update(dt: number, cam?: Phaser.Cameras.Scene2D.Camera) {
    this.t += dt;
    const rayMul = this.theme.rayAlphaMul;
    for (const c of this.caustics) {
      const m = c.isRay ? rayMul : 1;
      c.img.setAlpha(c.base * m * (0.65 + 0.35 * Math.sin(this.t * c.speed + c.phase)));
    }

    // 焦散：两层反向漂移 + 微幅呼吸缩放；镜头越深光纹越弱（水面光线衰减）
    if (this.causticTiles.length) {
      const depthK = cam ? Phaser.Math.Clamp(cam.midPoint.y / this.bh, 0, 1) : 0.3;
      const a = this.theme.causticAlpha * (this.panorama ? 0.42 : 1) * (1 - 0.55 * depthK);
      const [c0, c1] = this.causticTiles;
      c0.tilePositionX = this.t * 9;
      c0.tilePositionY = this.t * 5 + Math.sin(this.t * 0.6) * 12;
      c1.tilePositionX = -this.t * 7 + Math.sin(this.t * 0.45) * 16;
      c1.tilePositionY = this.t * 11;
      const br = 2.3 + Math.sin(this.t * 0.8) * 0.08;
      c0.setTileScale(br, br);
      c0.setAlpha(a * (0.8 + 0.2 * Math.sin(this.t * 1.3)));
      c1.setAlpha(a * (0.75 + 0.25 * Math.sin(this.t * 1.7 + 1.2)));
    }

    // 远景巨鲸缓慢巡游
    if (this.whale) {
      const wh = this.whale;
      wh.x += this.whaleDir * 24 * dt;
      wh.y += Math.sin(this.t * 0.35) * 4 * dt;
      if ((this.whaleDir > 0 && wh.x > 2700) || (this.whaleDir < 0 && wh.x < -500)) {
        this.whaleDir *= -1;
        wh.setFlipX(this.whaleDir < 0);
        wh.y = Phaser.Math.Between(220, 520);
      }
    }

    // 前景微粒：漂移 + 围绕镜头视口环绕重排
    if (this.motes.length && cam) {
      const z = cam.zoom || 1;
      const vw = cam.width / z + 320;
      const vh = cam.height / z + 320;
      const left = cam.scrollX * SF.mote + cam.width / 2 - vw / 2;
      const top = cam.scrollY * SF.mote + cam.height / 2 - vh / 2;
      for (const m of this.motes) {
        m.img.x += (m.vx + Math.sin(this.t * 0.9 + m.phase) * 8) * dt;
        m.img.y += m.vy * dt;
        if (m.img.x < left) m.img.x += vw;
        else if (m.img.x > left + vw) m.img.x -= vw;
        if (m.img.y < top) m.img.y += vh;
        else if (m.img.y > top + vh) m.img.y -= vh;
        m.img.setAlpha(m.baseAlpha * (0.7 + 0.3 * Math.sin(this.t * 1.4 + m.phase)));
      }
    }
    if (this.theme.thermalVents) {
      for (let i = 0; i < this.ventGlows.length; i++) {
        this.ventGlows[i].setAlpha(0.26 + 0.16 * Math.sin(this.t * 2.2 + i * 1.7));
      }
    }
    const speedMul = this.theme.driftTex === 'ember' ? 1.35 : 1.0;
    for (const b of this.bubbles) {
      b.img.y += b.vy * speedMul * dt;
      b.img.x += (b.vx + Math.sin(this.t * 1.2 + b.phase) * 10) * dt;
      if (b.img.y < -30) {
        b.img.y = this.bh + 30;
        b.img.x = Phaser.Math.Between(10, this.bw - 10);
      }
      if (b.img.x < -30) b.img.x = this.bw + 30;
      if (b.img.x > this.bw + 30) b.img.x = -30;
    }
  }
}
