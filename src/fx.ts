import Phaser from 'phaser';
import { FONT } from './config';

interface Particle {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
  max: number;
  drag: number;
  base: number;
  streak: boolean;
}

interface GhostFx {
  img: Phaser.GameObjects.Image;
  life: number;
  max: number;
  a0: number;
  sx: number;
  sy: number;
}

interface RingFx {
  img: Phaser.GameObjects.Image;
  fromScale: number;
  toScale: number;
  life: number;
  max: number;
}

interface PopFx {
  txt: Phaser.GameObjects.Text;
  startY: number;
  life: number;
  max: number;
}

interface BurstOpts {
  speed?: number;
  life?: number;
  size?: number;
  spread?: number;
  angle?: number;
  blend?: boolean;
  drag?: number;
}

/**
 * 全对象池轻量特效系统：
 * - 粒子池（260 枚预烘焙 spark Sprite）
 * - 冲击环池（36 枚预烘焙 fx-ring Sprite，彻底替代每帧重绘的 Arc + setStrokeStyle）
 * - 飘字池（24 枚复用 Text，避免频繁销毁/重建离屏 Canvas 纹理）
 */
export class Fx {
  private freeParticles: Phaser.GameObjects.Image[] = [];
  private liveParticles: Particle[] = [];

  private freeRings: Phaser.GameObjects.Image[] = [];
  private liveRings: RingFx[] = [];

  private freePops: Phaser.GameObjects.Text[] = [];
  private livePops: PopFx[] = [];

  private freeGhosts: Phaser.GameObjects.Image[] = [];
  private liveGhosts: GhostFx[] = [];

  constructor(private scene: Phaser.Scene, worldLayer?: Phaser.GameObjects.Layer) {
    // 残影池：冲刺/扑咬时复制鱼身剪影，实色填充 + 加法发光渐隐
    for (let i = 0; i < 40; i++) {
      const img = scene.add.image(0, 0, 'fish-player');
      img.setVisible(false);
      img.setBlendMode(Phaser.BlendModes.ADD);
      worldLayer?.add(img);
      this.freeGhosts.push(img);
    }

    for (let i = 0; i < 260; i++) {
      const img = scene.add.image(0, 0, 'spark');
      img.setVisible(false);
      img.setDepth(22);
      worldLayer?.add(img);
      this.freeParticles.push(img);
    }

    for (let i = 0; i < 36; i++) {
      const img = scene.add.image(0, 0, 'fx-ring');
      img.setVisible(false);
      img.setDepth(21);
      worldLayer?.add(img);
      this.freeRings.push(img);
    }

    for (let i = 0; i < 24; i++) {
      const t = scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '20px',
        color: '#9dffb0',
        fontStyle: 'bold',
      });
      t.setOrigin(0.5);
      t.setDepth(24);
      t.setStroke('#041b26', 3);
      t.setVisible(false);
      worldLayer?.add(t);
      this.freePops.push(t);
    }
  }

  get activeParticles() { return this.liveParticles.length; }
  get pooledParticles() { return this.freeParticles.length; }
  get activeRings() { return this.liveRings.length; }
  get pooledRings() { return this.freeRings.length; }
  get activeGhosts() { return this.liveGhosts.length; }
  get pooledGhosts() { return this.freeGhosts.length; }

  /** 鱼身残影（对象池、实色 tintFill 剪影、加法发光、渐隐微膨胀） */
  ghost(
    tex: string, x: number, y: number, sx: number, sy: number,
    rotation: number, flipX: boolean, tint: number,
    alpha = 0.5, life = 0.24, depth = 13.6,
  ) {
    const img = this.freeGhosts.pop();
    if (!img) return;
    img.setTexture(tex);
    img.setPosition(x, y);
    img.setScale(sx, sy);
    img.setRotation(rotation);
    img.setFlipX(flipX);
    img.setTintFill(tint);
    img.setAlpha(alpha);
    img.setDepth(depth);
    img.setVisible(true);
    this.liveGhosts.push({ img, life, max: life, a0: alpha, sx, sy });
  }

  /** 暴击/弱点细长水花闪线（沿速度方向拉伸） */
  streaks(x: number, y: number, count: number, tint: number, opts: BurstOpts = {}) {
    this.burst(x, y, count, tint, { blend: true, drag: 5.5, ...opts }, true);
  }

  private takeParticle(): Phaser.GameObjects.Image | null {
    return this.freeParticles.pop() ?? null;
  }

  burst(x: number, y: number, count: number, tint: number, opts: BurstOpts = {}, streak = false) {
    const speed = opts.speed ?? 180;
    const life = opts.life ?? 0.5;
    const size = opts.size ?? 0.3;
    const spread = opts.spread ?? Math.PI * 2;
    const baseAngle = opts.angle ?? 0;
    for (let i = 0; i < count; i++) {
      const img = this.takeParticle();
      if (!img) return;
      const a = baseAngle + Phaser.Math.FloatBetween(-spread / 2, spread / 2);
      const sp = speed * Phaser.Math.FloatBetween(0.35, 1.15);
      img.setPosition(x, y);
      img.setTexture(streak ? 'streak' : 'spark');
      img.setRotation(streak ? a : 0);
      img.setTint(tint);
      img.setAlpha(1);
      img.setVisible(true);
      img.setBlendMode(opts.blend ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      const s = size * Phaser.Math.FloatBetween(0.6, 1.5);
      img.setScale(s);
      this.liveParticles.push({
        img,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        max: life,
        drag: opts.drag ?? 3.2,
        base: s,
        streak,
      });
    }
  }

  /** 定向水花，比如鱼尾后方 */
  cone(x: number, y: number, angle: number, count: number, tint: number, opts: BurstOpts = {}) {
    this.burst(x, y, count, tint, { spread: Math.PI * 0.55, angle, ...opts });
  }

  /** 对象池冲击环（预烘焙 fx-ring 贴图，0 分配、0 Graphics 重绘） */
  ring(x: number, y: number, fromR: number, toR: number, tint: number, dur = 340, _width = 4) {
    const img = this.freeRings.pop();
    if (!img) return;
    // fx-ring 纹理直径 256，实际圆环半径约为 118px
    const baseRadius = 118;
    const fromScale = Math.max(0.05, fromR / baseRadius);
    const toScale = Math.max(fromScale + 0.05, toR / baseRadius);
    img.setPosition(x, y);
    img.setTint(tint);
    img.setScale(fromScale);
    img.setAlpha(0.92);
    img.setVisible(true);
    const sec = Math.max(0.08, dur / 1000);
    this.liveRings.push({ img, fromScale, toScale, life: sec, max: sec });
  }

  pop(x: number, y: number, text: string, color = '#9dffb0', size = 22) {
    // 密集战斗防飘字风暴：活跃飘字较多时跳过低优先级小字，防止单帧多次 Canvas 纹理上传
    if (this.livePops.length >= 14 && size <= 16) return;

    // 防止同位置连续飘字重叠，同时限制不越入顶部 HUD 安全区（防止遮挡霸主血条与得分栏）
    const view = this.scene.cameras?.main?.worldView;
    const minY = view && view.height > 0 ? view.y + 188 : -Infinity;
    let py = Math.max(y, minY);
    for (let pass = 0; pass < 4; pass++) {
      let bumped = false;
      for (const existing of this.livePops) {
        if (existing.life > existing.max * 0.45 && Math.abs(existing.txt.x - x) < 130 && Math.abs(existing.txt.y - py) < 26) {
          py = py - 26 >= minY ? existing.txt.y - 26 : existing.txt.y + 26;
          bumped = true;
        }
      }
      if (!bumped) break;
    }
    let t = this.freePops.pop();
    if (!t) {
      const oldest = this.livePops.shift();
      if (!oldest) return;
      t = oldest.txt;
    }
    t.setPosition(x, py);
    // 合并所有样式变更后再单次 updateText，消除 4 倍冗余 Canvas2D 重绘与 gl.texImage2D 上传
    const fontStr = `${size}px`;
    const strokeW = Math.max(2.5, Math.round(size * 0.17));
    const styleChanged =
      t.style.color !== color ||
      t.style.fontSize !== fontStr ||
      t.style.strokeThickness !== strokeW;
    if (styleChanged) {
      t.style.color = color;
      t.style.fontSize = fontStr;
      t.style.stroke = '#041b26';
      t.style.strokeThickness = strokeW;
      t.style.syncFont(t.canvas, t.context);
    }
    if (t.text !== text) {
      t.setText(text);
    } else if (styleChanged) {
      t.updateText();
    }
    t.setAlpha(1);
    t.setScale(1);
    t.setVisible(true);
    this.livePops.push({ txt: t, startY: py, life: 0.78, max: 0.78 });
  }

  update(dt: number) {
    // 粒子
    for (let i = this.liveParticles.length - 1; i >= 0; i--) {
      const p = this.liveParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.img.setVisible(false);
        this.freeParticles.push(p.img);
        const last = this.liveParticles.length - 1;
        if (i !== last) this.liveParticles[i] = this.liveParticles[last];
        this.liveParticles.pop();
        continue;
      }
      p.img.x += p.vx * dt;
      p.img.y += p.vy * dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      const k = p.life / p.max;
      p.img.setAlpha(k);
      if (p.streak) {
        const st = 0.35 + 0.65 * k;
        p.img.setScale(p.base * 2.4 * st, p.base * 0.9 * st);
      } else {
        p.img.setScale(p.base * (0.35 + 0.75 * k));
      }
    }

    // 残影
    for (let i = this.liveGhosts.length - 1; i >= 0; i--) {
      const g = this.liveGhosts[i];
      g.life -= dt;
      if (g.life <= 0) {
        g.img.setVisible(false);
        this.freeGhosts.push(g.img);
        const last = this.liveGhosts.length - 1;
        if (i !== last) this.liveGhosts[i] = this.liveGhosts[last];
        this.liveGhosts.pop();
        continue;
      }
      const k = g.life / g.max;
      g.img.setAlpha(g.a0 * Math.pow(k, 1.35));
      const grow = 1 + (1 - k) * 0.08;
      g.img.setScale(g.sx * grow, g.sy * grow);
    }

    // 冲击环（Cubic.easeOut）
    for (let i = this.liveRings.length - 1; i >= 0; i--) {
      const r = this.liveRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        r.img.setVisible(false);
        this.freeRings.push(r.img);
        const last = this.liveRings.length - 1;
        if (i !== last) this.liveRings[i] = this.liveRings[last];
        this.liveRings.pop();
        continue;
      }
      const p = 1 - r.life / r.max;
      const ease = 1 - Math.pow(1 - p, 3);
      r.img.setScale(r.fromScale + (r.toScale - r.fromScale) * ease);
      r.img.setAlpha((1 - ease) * 0.9);
    }

    // 飘字
    for (let i = this.livePops.length - 1; i >= 0; i--) {
      const pop = this.livePops[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.txt.setVisible(false);
        this.freePops.push(pop.txt);
        const last = this.livePops.length - 1;
        if (i !== last) this.livePops[i] = this.livePops[last];
        this.livePops.pop();
        continue;
      }
      const p = 1 - pop.life / pop.max;
      const ease = 1 - Math.pow(1 - p, 3);
      pop.txt.y = pop.startY - 46 * ease;
      pop.txt.setAlpha(Math.min(1, Math.pow(Math.max(0, 1 - ease), 1.45) * 1.9));
      pop.txt.setScale(1 + 0.22 * ease);
    }
  }

  clear() {
    for (const p of this.liveParticles) {
      p.img.setVisible(false);
      this.freeParticles.push(p.img);
    }
    this.liveParticles.length = 0;

    for (const r of this.liveRings) {
      r.img.setVisible(false);
      this.freeRings.push(r.img);
    }
    this.liveRings.length = 0;

    for (const pop of this.livePops) {
      pop.txt.setVisible(false);
      this.freePops.push(pop.txt);
    }
    this.livePops.length = 0;

    for (const g of this.liveGhosts) {
      g.img.setVisible(false);
      this.freeGhosts.push(g.img);
    }
    this.liveGhosts.length = 0;
  }
}
