import Phaser from 'phaser';
import { W, H } from './config';
import { buildFeelAndParallaxArt } from './art2';

/** 每种鱼纹理在生成时使用的“体长”，用于 sprite 缩放换算 */
export const TEX_LEN: Record<string, number> = {};

interface Palette {
  body: string;
  bodyTop: string;
  belly: string;
  fin: string;
  line: string;
  eyeGlow?: string;
  stripes?: number;
  spots?: boolean;
  spikes?: boolean;
  teeth?: boolean;
  boss?: boolean;
  armorFront?: boolean;
  broodSac?: boolean;
  /** 顶背冷色边缘光 */
  rim?: string;
  /** 腹侧逆光 / 生物荧光色（侧线荧光点同色） */
  glow?: string;
  /** 掠食者怒眉 */
  brow?: boolean;
}

/**
 * 在鱼身椭圆内绘制一道柔和月牙光（边缘光）：
 * 先填满身体，再用偏移+模糊的椭圆 destination-out 挖掉，只留下贴边的一圈渐隐高光。
 */
function bodyCrescent(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  cx: number, cy: number, rx: number, ry: number,
  color: string, sx: number, sy: number, blur: number, alpha: number,
) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const o = c.getContext('2d');
  if (!o) return;
  o.fillStyle = color;
  o.beginPath();
  o.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  o.fill();
  o.globalCompositeOperation = 'destination-out';
  o.filter = `blur(${blur}px)`;
  o.beginPath();
  o.ellipse(cx + sx, cy + sy, rx * 1.02, ry * 1.02, 0, 0, Math.PI * 2);
  o.fill();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(c, 0, 0);
  ctx.restore();
}

function getCtx(scene: Phaser.Scene, key: string, w: number, h: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error('canvas texture failed: ' + key);
  const ctx = tex.getContext();
  return { tex, ctx };
}

function fishTex(scene: Phaser.Scene, key: string, L: number, pal: Palette) {
  const w = Math.round(L * 1.62);
  const h = Math.round(L * 1.06);
  const { tex, ctx } = getCtx(scene, key, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const rx = L * 0.44;
  const ry = L * 0.29;
  const lw = Math.max(2.6, L * 0.03);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = lw;
  ctx.strokeStyle = pal.line;

  const paint = (fill: string | CanvasGradient, stroke = true) => {
    ctx.fillStyle = fill as string;
    ctx.fill();
    if (stroke) ctx.stroke();
  };

  // 鳍条纹理：在当前路径（鳍）内裁剪绘制放射细线
  const finRays = (ox: number, oy: number, pts: [number, number][]) => {
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(1, L * 0.009);
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
    // 鳍缘半透明亮边
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = pal.rim ?? '#ffffff';
    ctx.lineWidth = Math.max(2, L * 0.03);
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = lw;
    ctx.strokeStyle = pal.line;
  };

  // ---------- 整体暗色外晕（让鱼在亮色海水中“抠”出来） ----------
  ctx.save();
  ctx.shadowColor = 'rgba(0, 12, 22, 0.55)';
  ctx.shadowBlur = L * 0.075;
  ctx.fillStyle = 'rgba(0, 10, 18, 0.32)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 1.01, ry * 1.01, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ---------- 尾鳍 ----------
  const tailX = cx - rx * 0.9;
  const tl = L * 0.31;
  const th = ry * 0.9;
  ctx.beginPath();
  ctx.moveTo(tailX, cy);
  ctx.quadraticCurveTo(tailX - tl * 0.5, cy - th * 1.15, tailX - tl, cy - th);
  ctx.quadraticCurveTo(tailX - tl * 0.55, cy, tailX - tl, cy + th);
  ctx.quadraticCurveTo(tailX - tl * 0.5, cy + th * 1.15, tailX, cy);
  ctx.closePath();
  paint(pal.fin);
  finRays(tailX + tl * 0.05, cy, [
    [tailX - tl, cy - th * 0.95], [tailX - tl * 0.9, cy - th * 0.5], [tailX - tl * 0.7, cy - th * 0.12],
    [tailX - tl * 0.7, cy + th * 0.12], [tailX - tl * 0.9, cy + th * 0.5], [tailX - tl, cy + th * 0.95],
  ]);

  // ---------- 背鳍 ----------
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.62, cy - ry * 0.78);
  ctx.quadraticCurveTo(cx - rx * 0.1, cy - ry - L * 0.19, cx + rx * 0.5, cy - ry * 0.72);
  ctx.quadraticCurveTo(cx + rx * 0.05, cy - ry * 1.02, cx - rx * 0.62, cy - ry * 0.78);
  ctx.closePath();
  paint(pal.fin);
  finRays(cx - rx * 0.1, cy - ry * 0.7, [
    [cx - rx * 0.55, cy - ry - L * 0.06], [cx - rx * 0.3, cy - ry - L * 0.14],
    [cx - rx * 0.05, cy - ry - L * 0.17], [cx + rx * 0.22, cy - ry - L * 0.1],
  ]);

  // ---------- 腹鳍 ----------
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.05, cy + ry * 0.82);
  ctx.quadraticCurveTo(cx + rx * 0.1, cy + ry + L * 0.11, cx + rx * 0.34, cy + ry * 0.7);
  ctx.quadraticCurveTo(cx + rx * 0.2, cy + ry * 0.95, cx - rx * 0.05, cy + ry * 0.82);
  ctx.closePath();
  paint(pal.fin);

  // ---------- 胸鳍 ----------
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.08, cy + ry * 0.5, L * 0.115, L * 0.05, 0.55, 0, Math.PI * 2);
  ctx.closePath();
  ctx.globalAlpha = 0.95;
  paint(pal.fin);
  ctx.globalAlpha = 1;
  ctx.restore();

  // ---------- 身体 ----------
  const grd = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry * 1.1);
  grd.addColorStop(0, pal.bodyTop);
  grd.addColorStop(0.62, pal.body);
  grd.addColorStop(1, pal.body);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.closePath();
  paint(grd);

  // 腹部浅色
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.34, rx * 0.72, ry * 0.56, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.belly;
  ctx.fill();
  ctx.restore();

  // 鳞片纹理（身体内裁剪，头部留白）
  {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - lw * 0.5, ry - lw * 0.5, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, L * 0.008);
    const sr = L * 0.052;
    for (let row = -4; row <= 4; row++) {
      for (let col = 0; col < 11; col++) {
        const x = cx - rx * 0.85 + col * sr * 1.45 + (row & 1 ? sr * 0.72 : 0);
        const y = cy + row * sr * 0.92;
        if (x > cx + rx * 0.28) continue;
        ctx.beginPath();
        ctx.arc(x, y, sr * 0.68, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 顶部高光
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.08, cy - ry * 0.44, rx * 0.42, ry * 0.24, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // ---------- 边缘光（Rim Light）：顶背冷色月牙 + 腹侧荧光逆光 ----------
  const ins = lw * 0.5;
  bodyCrescent(ctx, w, h, cx, cy, rx - ins, ry - ins, pal.rim ?? '#eafcff', -rx * 0.05, ry * 0.2, Math.max(2, L * 0.022), 0.62);
  if (pal.glow) {
    bodyCrescent(ctx, w, h, cx, cy, rx - ins, ry - ins, pal.glow, rx * 0.05, -ry * 0.15, Math.max(2, L * 0.025), 0.5);
  }

  // 鳃裂
  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = Math.max(1.6, L * 0.016);
  ctx.beginPath();
  ctx.arc(cx - rx * 0.16, cy + ry * 0.04, ry * 0.6, -Math.PI * 0.3, Math.PI * 0.3);
  ctx.stroke();
  ctx.restore();

  // 侧线生物荧光点
  if (pal.glow) {
    ctx.save();
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = L * 0.05;
    ctx.fillStyle = pal.glow;
    ctx.globalAlpha = 0.85;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = cx - rx * 0.66 + t * rx * 0.72;
      const y = cy + ry * 0.08 + Math.sin(t * Math.PI) * -ry * 0.06;
      ctx.beginPath();
      ctx.arc(x, y, L * (0.011 + 0.004 * Math.sin(t * Math.PI)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 条纹
  if (pal.stripes) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(3, L * 0.035);
    for (let i = 0; i < pal.stripes; i++) {
      const x = cx - rx * 0.2 + i * rx * 0.34;
      ctx.beginPath();
      ctx.moveTo(x, cy - ry * 0.86);
      ctx.quadraticCurveTo(x + rx * 0.12, cy, x, cy + ry * 0.86);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 斑点
  if (pal.spots) {
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#ffffff';
    const pts = [
      [-0.35, -0.2, 0.09], [-0.1, 0.12, 0.07], [0.1, -0.34, 0.06],
      [-0.52, 0.16, 0.06], [0.26, 0.24, 0.05],
    ];
    for (const [px, py, pr] of pts) {
      ctx.beginPath();
      ctx.arc(cx + px * rx, cy + py * ry, pr * L, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 甲壳鱼专属：正面重型甲片 + 尾部亮色弱点
  if (pal.armorFront) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.42, cy, rx * 0.42, ry * 0.65, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(130, 232, 255, 0.25)';
    ctx.fill();

    const plateGrad = ctx.createLinearGradient(cx, cy - ry, cx + rx, cy + ry);
    plateGrad.addColorStop(0, '#c8d6e5');
    plateGrad.addColorStop(0.5, '#7c8ea3');
    plateGrad.addColorStop(1, '#3c4a5c');
    ctx.fillStyle = plateGrad;
    ctx.strokeStyle = '#182230';
    ctx.lineWidth = Math.max(3, L * 0.032);
    ctx.beginPath();
    ctx.ellipse(cx + rx * 0.16, cy, rx * 0.86, ry * 1.03, 0, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.quadraticCurveTo(cx + rx * 0.02, cy + ry * 0.45, cx - rx * 0.02, cy);
    ctx.quadraticCurveTo(cx + rx * 0.02, cy - ry * 0.45, cx + rx * 0.16, cy - ry * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(2, L * 0.018);
    ctx.beginPath();
    ctx.arc(cx + rx * 0.18, cy, ry * 0.88, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = lw;
    ctx.strokeStyle = pal.line;
  }

  // 育雏母鱼专属：发光育雏囊 + 顶灯触须
  if (pal.broodSac) {
    ctx.save();
    const sacG = ctx.createRadialGradient(cx - rx * 0.14, cy + ry * 0.45, 2, cx - rx * 0.14, cy + ry * 0.45, ry * 0.65);
    sacG.addColorStop(0, 'rgba(255, 238, 175, 0.95)');
    sacG.addColorStop(0.6, 'rgba(255, 165, 210, 0.72)');
    sacG.addColorStop(1, 'rgba(205, 86, 160, 0.15)');
    ctx.fillStyle = sacG;
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.14, cy + ry * 0.42, rx * 0.48, ry * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff5cc';
    for (const [ox, oy] of [[-0.28, 0.42], [-0.1, 0.52], [0.05, 0.36]]) {
      ctx.beginPath();
      ctx.arc(cx + ox * rx, cy + oy * ry, L * 0.042, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#ff9ed2';
    ctx.lineWidth = Math.max(2.2, L * 0.02);
    ctx.beginPath();
    ctx.moveTo(cx + rx * 0.35, cy - ry * 0.78);
    ctx.quadraticCurveTo(cx + rx * 0.88, cy - ry * 1.32, cx + rx * 1.05, cy - ry * 0.68);
    ctx.stroke();
    ctx.fillStyle = '#ffe588';
    ctx.beginPath();
    ctx.arc(cx + rx * 1.05, cy - ry * 0.68, L * 0.052, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = lw;
    ctx.strokeStyle = pal.line;
  }

  // 背刺
  if (pal.spikes) {
    ctx.fillStyle = pal.fin;
    const n = pal.boss ? 6 : 4;
    const spread = pal.boss ? rx * 0.22 : rx * 0.26;
    const tall = pal.boss ? L * 0.17 : L * 0.14;
    for (let i = 0; i < n; i++) {
      const bx = cx - rx * 0.48 + i * spread;
      const by = cy - ry * 0.9;
      const lean = pal.boss ? -L * 0.02 : 0;
      ctx.beginPath();
      ctx.moveTo(bx, by + L * 0.02);
      ctx.lineTo(bx + L * 0.045 + lean, by - tall);
      ctx.lineTo(bx + L * 0.1, by + L * 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // ---------- 眼睛 ----------
  const ex = cx + rx * 0.52;
  const ey = cy - ry * 0.28;
  const er = L * 0.082;
  if (pal.eyeGlow) {
    ctx.save();
    ctx.shadowColor = pal.eyeGlow;
    ctx.shadowBlur = L * 0.14;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = pal.eyeGlow;
    ctx.globalAlpha = 0.4;
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();

  const pupilR = er * 0.52;
  ctx.beginPath();
  ctx.arc(ex + er * 0.2, ey + er * 0.08, pupilR, 0, Math.PI * 2);
  ctx.fillStyle = pal.eyeGlow ? '#1a0b14' : '#17202b';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ex - er * 0.22, ey - er * 0.3, er * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.beginPath();
  ctx.arc(ex, ey, er * 1.16, Math.PI * 0.95, Math.PI * 1.65);
  ctx.stroke();

  // 掠食者怒眉（向嘴部压低的斜眉，凶相一眼可辨）
  if (pal.brow) {
    ctx.save();
    ctx.lineWidth = Math.max(2.6, L * 0.034);
    ctx.strokeStyle = pal.line;
    ctx.beginPath();
    ctx.moveTo(ex - er * 1.25, ey - er * 1.45);
    ctx.lineTo(ex + er * 1.15, ey - er * 0.72);
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = lw;
  }

  // ---------- 霸主专属：额甲 + 疤痕 ----------
  if (pal.boss) {
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.5, cy - ry * 0.84);
    ctx.quadraticCurveTo(cx + rx * 0.1, cy - ry * 1.02, cx + rx * 0.7, cy - ry * 0.62);
    ctx.quadraticCurveTo(cx + rx * 0.1, cy - ry * 0.62, cx - rx * 0.5, cy - ry * 0.84);
    ctx.closePath();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = pal.bodyTop;
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = pal.eyeGlow ?? '#ff8fa3';
    ctx.lineWidth = Math.max(2, L * 0.018);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + rx * 0.1 + i * L * 0.028, cy + ry * 0.04);
      ctx.lineTo(cx + rx * 0.22 + i * L * 0.028, cy + ry * 0.3);
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = lw;
    ctx.strokeStyle = pal.line;
  }

  // ---------- 嘴 ----------
  const mx = cx + rx * 0.62;
  const my = cy + ry * 0.34;
  ctx.beginPath();
  ctx.lineWidth = Math.max(2, L * 0.022);
  if (pal.teeth) {
    ctx.moveTo(mx - L * 0.04, my);
    ctx.lineTo(mx + L * 0.1, my);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      const tx = mx - L * 0.02 + i * L * 0.033;
      ctx.beginPath();
      ctx.moveTo(tx, my - L * 0.045);
      ctx.lineTo(tx + L * 0.026, my - L * 0.045);
      ctx.lineTo(tx + L * 0.013, my - L * 0.005);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.arc(cx + rx * 0.5, cy + ry * 0.24, L * 0.085, Math.PI * 0.1, Math.PI * 0.78);
    ctx.stroke();
  }
  ctx.lineWidth = lw;

  tex.refresh();
  TEX_LEN[key] = L * 1.15;
  return { w, h };
}

function softCircle(scene: Phaser.Scene, key: string, size: number, inner: string, outer: string, stop = 1) {
  const { tex, ctx } = getCtx(scene, key, size, size);
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, inner);
  g.addColorStop(stop, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  tex.refresh();
}

function roundedBarTex(scene: Phaser.Scene, key: string, w: number, h: number, r: number) {
  const { tex, ctx } = getCtx(scene, key, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, r);
  ctx.fill();
  tex.refresh();
}

function ringTex(scene: Phaser.Scene, key: string, size: number, lineWidth: number, color: string, fillColor?: string) {
  const { tex, ctx } = getCtx(scene, key, size, size);
  const r = size / 2 - lineWidth - 2;
  if (fillColor) {
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
  ctx.stroke();
  tex.refresh();
}

function buildElementBadges(scene: Phaser.Scene) {
  const size = 64;
  const cx = size / 2;
  const cy = size / 2;

  const paintBase = (ctx: CanvasRenderingContext2D, bg: string, stroke: string) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  };

  {
    const { tex, ctx } = getCtx(scene, 'elem-volt', size, size);
    paintBase(ctx, 'rgba(5, 32, 44, 0.92)', '#38e8ff');
    ctx.strokeStyle = '#7bf2ff';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dy of [-5.5, 5.5]) {
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy + dy);
      ctx.quadraticCurveTo(cx - 6.5, cy + dy - 7, cx, cy + dy);
      ctx.quadraticCurveTo(cx + 6.5, cy + dy + 7, cx + 13, cy + dy);
      ctx.stroke();
    }
    tex.refresh();
  }

  {
    const { tex, ctx } = getCtx(scene, 'elem-venom', size, size);
    paintBase(ctx, 'rgba(32, 11, 52, 0.92)', '#c46cff');
    ctx.strokeStyle = '#e4b3ff';
    ctx.fillStyle = 'rgba(196, 108, 255, 0.35)';
    ctx.lineWidth = 4.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + 12, cy);
    ctx.lineTo(cx, cy + 13);
    ctx.lineTo(cx - 12, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    tex.refresh();
  }

  {
    const { tex, ctx } = getCtx(scene, 'elem-solar', size, size);
    paintBase(ctx, 'rgba(46, 33, 6, 0.92)', '#ffd84d');
    ctx.strokeStyle = '#fff09c';
    ctx.fillStyle = 'rgba(255, 216, 77, 0.32)';
    ctx.lineWidth = 4.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + 13, cy + 10);
    ctx.lineTo(cx - 13, cy + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    tex.refresh();
  }
}

/** 预烘焙大地图地形、探索道具、宝箱、祭坛与导航小地图贴图 */
function buildWorldAndPropArt(scene: Phaser.Scene) {
  // 1) 圆形海底礁石障碍（视觉轮廓与碰撞圆严丝合缝）
  {
    const s = 180;
    const c = s / 2;
    const { tex, ctx } = getCtx(scene, 'reef-pillar', s, s);
    // 外阴影光圈
    const sg = ctx.createRadialGradient(c, c, 54, c, c, 86);
    sg.addColorStop(0, 'rgba(4, 18, 28, 0.65)');
    sg.addColorStop(1, 'rgba(4, 18, 28, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(c, c, 86, 0, Math.PI * 2);
    ctx.fill();

    // 不规则多边形岩体（贴近半径 72 的碰撞圆）
    ctx.beginPath();
    const pts = 11;
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r = 68 + ((i * 19) % 9) - 3;
      const px = c + Math.cos(a) * r;
      const py = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(c - 18, c - 20, 8, c, c, 76);
    g.addColorStop(0, '#6a97a8');
    g.addColorStop(0.55, '#355c6e');
    g.addColorStop(1, '#193240');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0c1f2b';
    ctx.stroke();

    // 顶面高光棱面 + 裂纹
    ctx.fillStyle = 'rgba(205, 244, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(c - 14, c - 16, 32, 22, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(11, 30, 42, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c - 24, c + 12);
    ctx.lineTo(c + 4, c + 24);
    ctx.lineTo(c + 28, c + 6);
    ctx.stroke();
    tex.refresh();
  }

  // 2) 洋流加速带箭头纹理（向右指向 +X）
  {
    const w = 96, h = 64;
    const { tex, ctx } = getCtx(scene, 'current-chevron', w, h);
    ctx.strokeStyle = 'rgba(155, 242, 255, 0.85)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const ox of [24, 54]) {
      ctx.beginPath();
      ctx.moveTo(ox - 12, 14);
      ctx.lineTo(ox + 10, h / 2);
      ctx.lineTo(ox - 12, h - 14);
      ctx.stroke();
    }
    tex.refresh();
  }

  // 3) 珍珠宝箱 / 巨型珍珠贝
  {
    const s = 96;
    const c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-chest', s, s);
    // 柔金外晕
    const aura = ctx.createRadialGradient(c, c, 8, c, c, 46);
    aura.addColorStop(0, 'rgba(255, 224, 122, 0.55)');
    aura.addColorStop(1, 'rgba(255, 210, 70, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, s, s);

    // 贝壳下瓣
    ctx.fillStyle = '#a3682e';
    ctx.strokeStyle = '#361b08';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(c, c + 12, 32, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 内部发光大珍珠
    const pg = ctx.createRadialGradient(c - 4, c - 3, 2, c, c + 2, 16);
    pg.addColorStop(0, '#ffffff');
    pg.addColorStop(0.55, '#fff0b3');
    pg.addColorStop(1, '#ffb830');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(c, c + 2, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#d48b1c';
    ctx.stroke();

    // 贝壳上盖（半开，露出耀眼金光）
    const topG = ctx.createLinearGradient(c, c - 26, c, c + 2);
    topG.addColorStop(0, '#ffd873');
    topG.addColorStop(1, '#c77c28');
    ctx.fillStyle = topG;
    ctx.strokeStyle = '#361b08';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(c, c - 12, 30, 15, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(c, c - 2, c - 30, c - 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    tex.refresh();
  }

  // 4) 战术道具：涡流加速球
  {
    const s = 64, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-speed', s, s);
    ctx.fillStyle = 'rgba(8, 36, 52, 0.9)';
    ctx.strokeStyle = '#5cf0ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(c, c, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#d8fcff';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const ox of [-5, 5]) {
      ctx.beginPath();
      ctx.moveTo(c + ox - 5, c - 9);
      ctx.lineTo(c + ox + 5, c);
      ctx.lineTo(c + ox - 5, c + 9);
      ctx.stroke();
    }
    tex.refresh();
  }

  // 5) 战术道具：狂涌气泡泉
  {
    const s = 64, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-surge', s, s);
    ctx.fillStyle = 'rgba(10, 32, 62, 0.9)';
    ctx.strokeStyle = '#70b8ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(c, c, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ccebff';
    for (const [bx, by, br] of [[-7, 4, 6], [6, 5, 5], [0, -7, 7]]) {
      ctx.beginPath();
      ctx.arc(c + bx, c + by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    tex.refresh();
  }

  // 6) 战术道具：生命珊瑚
  {
    const s = 64, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-heal', s, s);
    ctx.fillStyle = 'rgba(9, 44, 34, 0.9)';
    ctx.strokeStyle = '#6ef7a8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(c, c, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c2ffd9';
    ctx.fillRect(c - 4, c - 12, 8, 24);
    ctx.fillRect(c - 12, c - 4, 24, 8);
    tex.refresh();
  }

  // 7) 战术道具：元素棱镜底座（可按元素着色）
  {
    const s = 68, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-prism', s, s);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#091b26';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(c, 8);
    ctx.lineTo(s - 12, c);
    ctx.lineTo(c, s - 8);
    ctx.lineTo(12, c);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(c, 12);
    ctx.lineTo(c + 12, c);
    ctx.lineTo(c, c + 6);
    ctx.lineTo(c - 8, c - 2);
    ctx.closePath();
    ctx.fill();
    tex.refresh();
  }

  // 8) 深海挑战祭坛
  {
    const s = 136, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-shrine', s, s);
    const g = ctx.createRadialGradient(c, c, 12, c, c, 64);
    g.addColorStop(0, 'rgba(206, 122, 255, 0.65)');
    g.addColorStop(0.65, 'rgba(130, 88, 255, 0.25)');
    g.addColorStop(1, 'rgba(130, 88, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 64, 0, Math.PI * 2);
    ctx.fill();

    // 外符文环
    ctx.strokeStyle = '#d49eff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(c, c, 44, 0, Math.PI * 2);
    ctx.stroke();

    // 石碑六边形核心
    ctx.fillStyle = '#2c1747';
    ctx.strokeStyle = '#ffd86b';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = c + Math.cos(a) * 28;
      const py = c + Math.sin(a) * 28;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 中心星芒
    ctx.fillStyle = '#ffe999';
    ctx.beginPath();
    ctx.moveTo(c, c - 15);
    ctx.lineTo(c + 6, c - 4);
    ctx.lineTo(c + 15, c);
    ctx.lineTo(c + 6, c + 4);
    ctx.lineTo(c, c + 15);
    ctx.lineTo(c - 6, c + 4);
    ctx.lineTo(c - 15, c);
    ctx.lineTo(c - 6, c - 4);
    ctx.closePath();
    ctx.fill();
    tex.refresh();
  }

  // 9) 深海珍珠货币球（磁吸掉落物）
  {
    const s = 44, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'prop-pearl', s, s);
    const halo = ctx.createRadialGradient(c, c, 4, c, c, 21);
    halo.addColorStop(0, 'rgba(255, 240, 160, 0.95)');
    halo.addColorStop(0.5, 'rgba(255, 206, 84, 0.45)');
    halo.addColorStop(1, 'rgba(255, 206, 84, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(c, c, 21, 0, Math.PI * 2);
    ctx.fill();

    const orb = ctx.createRadialGradient(c - 3, c - 4, 2, c, c, 12);
    orb.addColorStop(0, '#ffffff');
    orb.addColorStop(0.35, '#fff4bf');
    orb.addColorStop(0.78, '#ffc94d');
    orb.addColorStop(1, '#c97b18');
    ctx.fillStyle = orb;
    ctx.strokeStyle = '#3b2104';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(c, c, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(c - 3.5, c - 4, 3.2, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
  }

  // 10) 狂食暴走金环光晕（Feeding Frenzy 专属零重绘光环）
  {
    const s = 220, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'frenzy-ring', s, s);
    const g = ctx.createRadialGradient(c, c, 54, c, c, 108);
    g.addColorStop(0, 'rgba(255, 224, 96, 0)');
    g.addColorStop(0.62, 'rgba(255, 204, 72, 0.16)');
    g.addColorStop(0.84, 'rgba(255, 238, 148, 0.72)');
    g.addColorStop(0.93, 'rgba(130, 255, 224, 0.48)');
    g.addColorStop(1, 'rgba(255, 224, 96, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 108, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 240, 150, 0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(c, c, 88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    tex.refresh();
  }

  // 9) 育雏母鱼缓速黏液泡
  {
    const s = 44, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'spore-orb', s, s);
    const g = ctx.createRadialGradient(c - 3, c - 3, 2, c, c, 18);
    g.addColorStop(0, '#ffe0f5');
    g.addColorStop(0.55, '#e8489c');
    g.addColorStop(1, 'rgba(160, 22, 92, 0.15)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffb3df';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(c, c, 13, 0, Math.PI * 2);
    ctx.stroke();
    tex.refresh();
  }

  // 10) 索敌发现叹号 `!`
  {
    const s = 40, c = s / 2;
    const { tex, ctx } = getCtx(scene, 'alert-icon', s, s);
    ctx.fillStyle = 'rgba(42, 8, 16, 0.9)';
    ctx.strokeStyle = '#ff6b81';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe699';
    ctx.fillRect(c - 2.5, c - 9, 5, 11);
    ctx.beginPath();
    ctx.arc(c, c + 7, 3, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
  }

  // 11) 祭坛/精英皇冠光环（加粗外圈便于词缀着色一眼辨识）
  ringTex(scene, 'elite-ring', 192, 9, '#ffffff', 'rgba(255, 255, 255, 0.1)');

  // 12) 小地图与屏外指示箭头纹理
  {
    const { tex, ctx } = getCtx(scene, 'map-dot', 16, 16);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8, 8, 6, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
  }
  {
    const { tex, ctx } = getCtx(scene, 'map-diamond', 18, 18);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(9, 1);
    ctx.lineTo(17, 9);
    ctx.lineTo(9, 17);
    ctx.lineTo(1, 9);
    ctx.closePath();
    ctx.fill();
    tex.refresh();
  }
  {
    // 指向 +X 的屏外方向箭头
    const { tex, ctx } = getCtx(scene, 'offscreen-arrow', 34, 34);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#061a24';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(30, 17);
    ctx.lineTo(8, 5);
    ctx.lineTo(13, 17);
    ctx.lineTo(8, 29);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    tex.refresh();
  }
}

export function buildArt(scene: Phaser.Scene) {
  // 玩家物种 1：珊瑚猎鳍（默认均衡）
  fishTex(scene, 'fish-player', 288, {
    body: '#ff9f45', bodyTop: '#ffc06e', belly: '#ffe3b0', fin: '#ff6f2c',
    line: '#3a1c0e', stripes: 2, rim: '#fff6d8', glow: '#ffe27a',
  });

  // 玩家物种 2：疾电剑鱼（青电高速刺客）
  fishTex(scene, 'fish-player-sword', 288, {
    body: '#25b8e8', bodyTop: '#7ef2ff', belly: '#e4fcff', fin: '#ffd84d',
    line: '#062638', stripes: 3, spikes: true, rim: '#ffffff', glow: '#5cf0ff', brow: true,
  });

  // 玩家物种 3：渊毒灯笼鱼（紫荧光弹幕法师）
  fishTex(scene, 'fish-player-angler', 288, {
    body: '#8e44d9', bodyTop: '#cc82ff', belly: '#f0d9ff', fin: '#52f2c8',
    line: '#22093b', spots: true, broodSac: true, teeth: true, rim: '#f8e6ff', glow: '#d47aff',
  });

  // 玩家物种 4：巨颚深海鲨（绯红重装暴食巨兽）
  fishTex(scene, 'fish-player-shark', 288, {
    body: '#d93d5c', bodyTop: '#ff7d96', belly: '#ffd6de', fin: '#8a1b34',
    line: '#29050e', teeth: true, spikes: true, brow: true, rim: '#ffeef2', glow: '#ff6b8a',
  });

  // 浮游小鱼：浅蓝绿
  fishTex(scene, 'fish-prey', 160, {
    body: '#6fd6f2', bodyTop: '#a7ecff', belly: '#dff9ff', fin: '#3ea8cf', line: '#0c3247',
    rim: '#f0feff', glow: '#7ff6ff',
  });

  // 银鳍鱼：淡银蓝
  fishTex(scene, 'fish-silver', 160, {
    body: '#b9c6f2', bodyTop: '#e2e8ff', belly: '#f6f8ff', fin: '#8a9ad8',
    line: '#262a52', stripes: 3, rim: '#ffffff', glow: '#c6d4ff',
  });

  // 猎手：紫红，带牙
  fishTex(scene, 'fish-hunter', 160, {
    body: '#b05ce0', bodyTop: '#d79bff', belly: '#efd6ff', fin: '#7a2bb0',
    line: '#2a0f3d', stripes: 2, teeth: true, rim: '#f6e2ff', glow: '#ff7bf0', brow: true,
  });

  // 巨兽：深青绿，带刺与斑点
  fishTex(scene, 'fish-giant', 160, {
    body: '#2f9c78', bodyTop: '#65d9a8', belly: '#b6f2d4', fin: '#1d6b52',
    line: '#08281f', spikes: true, spots: true, rim: '#e6fff2', glow: '#7dffc4', brow: true,
  });

  // 甲壳鱼（正面重甲、尾部暴露）
  fishTex(scene, 'fish-armored', 180, {
    body: '#5a7d95', bodyTop: '#89b0c7', belly: '#c6dde8', fin: '#395569',
    line: '#13202b', armorFront: true, spikes: true, rim: '#e8f6ff', glow: '#7ef2ff', brow: true,
  });

  // 育雏母鱼（发光腹囊 + 诱饵灯）
  fishTex(scene, 'fish-brood', 180, {
    body: '#c74c8e', bodyTop: '#ee89be', belly: '#ffd2ea', fin: '#8f2962',
    line: '#330b22', spots: true, broodSac: true, rim: '#ffe8f4', glow: '#ffd27a',
  });

  // 第 1 关霸主：深海霸主
  fishTex(scene, 'fish-boss', 288, {
    body: '#3a2358', bodyTop: '#6b4a94', belly: '#8f6fb8', fin: '#22103a',
    line: '#07030d', spikes: true, teeth: true, eyeGlow: '#ff4d6d', boss: true,
    rim: '#e2d0ff', glow: '#ff4d6d', brow: true,
  });

  // 第 2 关霸主：热泉利维坦
  fishTex(scene, 'fish-boss-thermal', 288, {
    body: '#4a1d1f', bodyTop: '#8f392c', belly: '#c45b3b', fin: '#290d10',
    line: '#120405', spikes: true, teeth: true, eyeGlow: '#ffae38', boss: true,
    rim: '#ffd2b0', glow: '#ffae38', brow: true,
  });

  // 第 3+ 关霸主：深渊古鲸 / 磁暴利维坦
  fishTex(scene, 'fish-boss-abyss', 288, {
    body: '#162954', bodyTop: '#355ba8', belly: '#6994de', fin: '#0c1633',
    line: '#040814', spikes: true, teeth: true, eyeGlow: '#5cf0ff', boss: true,
    rim: '#d0e8ff', glow: '#5cf0ff', brow: true,
  });

  // S4 幽毒海藻林霸主：幽毒古蛟
  fishTex(scene, 'fish-boss-kelp', 288, {
    body: '#1d4d32', bodyTop: '#45a858', belly: '#9ee87e', fin: '#10301d',
    line: '#061a0e', spikes: true, teeth: true, spots: true, eyeGlow: '#a6ff4d', boss: true,
    rim: '#d8ffbd', glow: '#76ff7a', brow: true,
  });

  // S4 极寒冰渊霸主：极寒冰鲸
  fishTex(scene, 'fish-boss-glacial', 288, {
    body: '#2d6c99', bodyTop: '#76d0f5', belly: '#dff8ff', fin: '#174266',
    line: '#091f36', spikes: true, teeth: true, eyeGlow: '#c8fcff', boss: true,
    rim: '#ffffff', glow: '#99f2ff', brow: true,
  });

  // ---------- S3 6 种特殊生态鱼专属程序化造型（高辨识度剪影 + 荧光） ----------
  // 1a) 毒刺河豚（常态）
  {
    const len = 140;
    const w = 180, h = 150, cx = w * 0.52, cy = h * 0.5;
    TEX_LEN['fish-puffer'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-puffer', w, h);
    ctx.lineJoin = 'round';
    // 小尾鳍
    ctx.fillStyle = '#84b830';
    ctx.strokeStyle = '#1f360a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 50, cy);
    ctx.lineTo(cx - 78, cy - 22);
    ctx.lineTo(cx - 78, cy + 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 圆胖身体
    const bg = ctx.createLinearGradient(cx, cy - 52, cx, cy + 52);
    bg.addColorStop(0, '#c8f558');
    bg.addColorStop(0.55, '#89d43b');
    bg.addColorStop(1, '#fff3b8');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    bodyCrescent(ctx, w, h, cx, cy, 54, 44, '#f4ffbd', 0, 12, 5, 0.55);
    // 毒斑与小刺
    ctx.fillStyle = '#3f7a18';
    for (const [ox, oy, r] of [[-18, -16, 7], [6, -24, 6], [-28, 6, 5], [14, -4, 6]]) {
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#eaff99';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 42);
      ctx.lineTo(cx + Math.cos(a) * 64, cy + Math.sin(a) * 53);
      ctx.lineTo(cx + Math.cos(a + 0.14) * 51, cy + Math.sin(a + 0.14) * 41);
      ctx.closePath();
      ctx.fill();
    }
    // 大眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx + 28, cy - 10, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#142607';
    ctx.beginPath(); ctx.arc(cx + 31, cy - 10, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx + 33, cy - 13, 2.5, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 1b) 毒刺河豚（鼓胀尖刺球态）
  {
    const len = 140;
    const s = 204, c = s / 2;
    TEX_LEN['fish-puffer-inflated'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-puffer-inflated', s, s);
    // 14 根尖锐毒刺
    ctx.fillStyle = '#d9ff4d';
    ctx.strokeStyle = '#331438';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const a1 = a - 0.16, a2 = a + 0.16;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a1) * 64, c + Math.sin(a1) * 64);
      ctx.lineTo(c + Math.cos(a) * 94, c + Math.sin(a) * 94);
      ctx.lineTo(c + Math.cos(a2) * 64, c + Math.sin(a2) * 64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(c - 16, c - 18, 8, c, c, 70);
    g.addColorStop(0, '#f2ff80');
    g.addColorStop(0.55, '#8ee036');
    g.addColorStop(1, '#58227a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c, c, 68, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1f0b2e'; ctx.lineWidth = 5; ctx.stroke();
    // 愤怒红眼
    ctx.fillStyle = '#fff5f8';
    ctx.beginPath(); ctx.arc(c + 26, c - 14, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff2d55';
    ctx.beginPath(); ctx.arc(c + 29, c - 14, 6.5, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 2) 疾电雷鳗（蛇形细长电蓝+亮黄电纹）
  {
    const len = 176;
    const w = 224, h = 112, cy = h / 2;
    TEX_LEN['fish-eel'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-eel', w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 背部电弧光晕
    ctx.strokeStyle = 'rgba(92, 240, 255, 0.45)';
    ctx.lineWidth = 36;
    ctx.beginPath();
    ctx.moveTo(22, cy + 8);
    ctx.bezierCurveTo(64, cy - 28, 118, cy + 28, 178, cy - 4);
    ctx.stroke();
    // 蛇形主体
    const g = ctx.createLinearGradient(20, 0, 196, 0);
    g.addColorStop(0, '#105882');
    g.addColorStop(0.5, '#19b6e6');
    g.addColorStop(1, '#7cf7ff');
    ctx.strokeStyle = '#07243b';
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(20, cy + 8);
    ctx.bezierCurveTo(64, cy - 26, 118, cy + 26, 184, cy - 4);
    ctx.stroke();
    ctx.strokeStyle = g;
    ctx.lineWidth = 22;
    ctx.stroke();
    // 金黄闪电脊纹
    ctx.strokeStyle = '#ffe866';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(34, cy + 2);
    ctx.lineTo(58, cy - 16);
    ctx.lineTo(84, cy - 2);
    ctx.lineTo(112, cy + 12);
    ctx.lineTo(140, cy - 6);
    ctx.lineTo(166, cy - 2);
    ctx.stroke();
    // 头部与电眼
    ctx.fillStyle = '#7cf7ff';
    ctx.strokeStyle = '#07243b';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(186, cy - 4, 22, 15, -0.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffe866';
    ctx.beginPath(); ctx.arc(194, cy - 8, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#061a2e';
    ctx.beginPath(); ctx.arc(196, cy - 8, 3, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 3) 噬体血蛭鱼（暗猩红分节体+发光橙吸盘嘴）
  {
    const len = 156;
    const w = 200, h = 112, cy = h / 2;
    TEX_LEN['fish-leech'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-leech', w, h);
    ctx.lineJoin = 'round';
    // 锯齿背鳍
    ctx.fillStyle = '#ff6b42';
    ctx.strokeStyle = '#2e0814';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(34, cy - 12);
    for (let x = 44; x <= 144; x += 20) {
      ctx.lineTo(x, cy - 34);
      ctx.lineTo(x + 10, cy - 14);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 暗红流线体
    const g = ctx.createLinearGradient(0, cy - 28, 0, cy + 28);
    g.addColorStop(0, '#c4274b');
    g.addColorStop(0.55, '#801336');
    g.addColorStop(1, '#3d081c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(98, cy, 74, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 节环与橙光吸盘口
    ctx.strokeStyle = 'rgba(255, 138, 92, 0.55)';
    ctx.lineWidth = 3;
    for (const sx of [56, 78, 100, 122]) {
      ctx.beginPath(); ctx.moveTo(sx, cy - 22); ctx.lineTo(sx - 6, cy + 22); ctx.stroke();
    }
    ctx.fillStyle = '#ffae42';
    ctx.strokeStyle = '#2e0814';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(172, cy, 11, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2e0814';
    ctx.beginPath(); ctx.ellipse(174, cy, 5, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.beginPath(); ctx.arc(150, cy - 9, 6, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 4) 黄金锦鲤（耀眼金白流纱尾鳍）
  {
    const len = 148;
    const w = 210, h = 134, cx = 114, cy = h / 2;
    TEX_LEN['fish-koi'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-koi', w, h);
    ctx.lineJoin = 'round';
    // 流纱尾鳍
    const tg = ctx.createLinearGradient(12, cy, 72, cy);
    tg.addColorStop(0, 'rgba(255, 240, 160, 0.35)');
    tg.addColorStop(0.6, '#ffbd38');
    tg.addColorStop(1, '#fff3b0');
    ctx.fillStyle = tg;
    ctx.strokeStyle = '#6b3b06';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(70, cy);
    ctx.quadraticCurveTo(36, cy - 48, 12, cy - 36);
    ctx.quadraticCurveTo(34, cy, 12, cy + 36);
    ctx.quadraticCurveTo(36, cy + 48, 70, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 锦鲤流线金白体
    const bg = ctx.createLinearGradient(cx, cy - 36, cx, cy + 36);
    bg.addColorStop(0, '#fff7d1');
    bg.addColorStop(0.45, '#ffd447');
    bg.addColorStop(1, '#ff8e2b');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy, 62, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 朱红锦鲤斑
    ctx.fillStyle = '#ff4d42';
    ctx.beginPath(); ctx.ellipse(cx + 22, cy - 10, 18, 11, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - 18, cy + 4, 15, 9, 0.3, 0, Math.PI * 2); ctx.fill();
    bodyCrescent(ctx, w, h, cx + 8, cy, 60, 28, '#ffffff', 0, 10, 4, 0.65);
    // 眼与金须
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx + 46, cy - 6, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#291504';
    ctx.beginPath(); ctx.arc(cx + 48, cy - 6, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe588';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + 66, cy + 6);
    ctx.quadraticCurveTo(cx + 78, cy + 20, cx + 68, cy + 30);
    ctx.stroke();
    tex.refresh();
  }

  // 5) 幽渊冰水母（冰蓝发光伞盖+拖曳触须，横向朝 +X 游动）
  {
    const len = 152;
    const w = 196, h = 150, cx = 112, cy = h / 2;
    TEX_LEN['fish-jelly'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-jelly', w, h);
    ctx.lineCap = 'round';
    // 发光触须（朝左后方拖曳）
    for (let i = -2; i <= 2; i++) {
      const ty = cy + i * 16;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(153, 242, 255, 0.85)' : 'rgba(116, 186, 255, 0.72)';
      ctx.lineWidth = i === 0 ? 6 : 4.5;
      ctx.beginPath();
      ctx.moveTo(cx - 14, ty);
      ctx.bezierCurveTo(cx - 46, ty + (i % 2 ? 14 : -14), cx - 72, ty - (i % 2 ? 12 : -12), 18, ty + i * 4);
      ctx.stroke();
    }
    // 冰晶钟形伞盖
    const g = ctx.createRadialGradient(cx + 12, cy - 10, 6, cx + 4, cy, 62);
    g.addColorStop(0, 'rgba(245, 254, 255, 0.96)');
    g.addColorStop(0.5, 'rgba(126, 232, 255, 0.84)');
    g.addColorStop(1, 'rgba(42, 128, 210, 0.72)');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#eafcff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.quadraticCurveTo(cx - 26, cy + 32, cx - 16, cy);
    ctx.quadraticCurveTo(cx - 26, cy - 32, cx, cy - 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 内部冰晶核
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx + 14, cy, 12, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 6) 幽墨乌贼（深紫流线尖罩+荧光洋红触腕）
  {
    const len = 160;
    const w = 212, h = 132, cx = 110, cy = h / 2;
    TEX_LEN['fish-squid'] = len;
    const { tex, ctx } = getCtx(scene, 'fish-squid', w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 后拖触腕
    for (let i = -2; i <= 2; i++) {
      const ty = cy + i * 11;
      ctx.strokeStyle = i % 2 === 0 ? '#9c4dff' : '#6520a8';
      ctx.lineWidth = 6.5 - Math.abs(i) * 0.7;
      ctx.beginPath();
      ctx.moveTo(cx - 28, ty);
      ctx.quadraticCurveTo(cx - 64, ty + i * 6, 16, ty + i * 10);
      ctx.stroke();
    }
    // 尖顶外套膜（指向 +X）
    const g = ctx.createLinearGradient(cx - 34, cy - 38, cx + 76, cy + 38);
    g.addColorStop(0, '#3a1463');
    g.addColorStop(0.55, '#7e2ed4');
    g.addColorStop(1, '#e87aff');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#18052e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + 82, cy);
    ctx.quadraticCurveTo(cx + 42, cy - 42, cx - 32, cy - 26);
    ctx.lineTo(cx - 32, cy + 26);
    ctx.quadraticCurveTo(cx + 42, cy + 42, cx + 82, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 侧翼小鳍与发光黄眼
    ctx.fillStyle = '#c86bff';
    ctx.beginPath();
    ctx.moveTo(cx + 52, cy - 22); ctx.lineTo(cx + 76, cy - 36); ctx.lineTo(cx + 74, cy - 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 52, cy + 22); ctx.lineTo(cx + 76, cy + 36); ctx.lineTo(cx + 74, cy + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffeb66';
    ctx.beginPath(); ctx.arc(cx - 12, cy - 11, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a0630';
    ctx.beginPath(); ctx.arc(cx - 10, cy - 11, 4, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 水泡
  {
    const size = 48;
    const { tex, ctx } = getCtx(scene, 'bubble', size, size);
    const r = size / 2 - 3;
    const g = ctx.createRadialGradient(size / 2 - 4, size / 2 - 5, 1, size / 2, size / 2, r);
    g.addColorStop(0, 'rgba(255,255,255,0.96)');
    g.addColorStop(0.35, 'rgba(210,245,255,0.62)');
    g.addColorStop(0.85, 'rgba(150,222,250,0.32)');
    g.addColorStop(1, 'rgba(120,198,235,0.12)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size * 0.36, size * 0.34, size * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    tex.refresh();
  }

  // 霸主热泉岩浆弹幕
  {
    const size = 48;
    const { tex, ctx } = getCtx(scene, 'hazard-orb', size, size);
    const r = size / 2 - 3;
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, r);
    g.addColorStop(0, '#fff2b0');
    g.addColorStop(0.45, '#ff5242');
    g.addColorStop(0.82, '#c81d48');
    g.addColorStop(1, 'rgba(200, 29, 72, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff9cb0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r * 0.65, 0, Math.PI * 2);
    ctx.stroke();
    tex.refresh();
  }

  softCircle(scene, 'spark', 32, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)', 0.6);
  buildFeelAndParallaxArt(scene);
  softCircle(scene, 'ember', 28, 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0)', 0.72);
  softCircle(scene, 'glow', 256, 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)', 0.55);

  buildElementBadges(scene);
  buildWorldAndPropArt(scene);

  ringTex(scene, 'devour-ring', 192, 6, '#9dffb0', 'rgba(157, 255, 176, 0.05)');
  ringTex(scene, 'range-ring', 192, 3, 'rgba(255, 255, 255, 0.45)');
  ringTex(scene, 'fx-ring', 256, 8, '#ffffff');
  ringTex(scene, 'telegraph-ring', 256, 6, '#ff7b9c', 'rgba(255, 61, 99, 0.14)');

  // 红色扑咬扇形预警
  {
    const w = 256, h = 256;
    const { tex, ctx } = getCtx(scene, 'telegraph-cone', w, h);
    const g = ctx.createLinearGradient(0, h / 2, w, h / 2);
    g.addColorStop(0, 'rgba(255, 61, 99, 0.52)');
    g.addColorStop(0.75, 'rgba(255, 61, 99, 0.24)');
    g.addColorStop(1, 'rgba(255, 61, 99, 0.06)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, 2);
    ctx.lineTo(w, h - 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 130, 160, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, 2);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h - 2);
    ctx.stroke();
    tex.refresh();
  }

  // 准星纹理
  {
    const s = 48;
    const c = s / 2;
    const { tex, ctx } = getCtx(scene, 'reticle', s, s);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(c, c, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c - 18, c); ctx.lineTo(c - 7, c);
    ctx.moveTo(c + 7, c); ctx.lineTo(c + 18, c);
    ctx.moveTo(c, c - 18); ctx.lineTo(c, c - 7);
    ctx.moveTo(c, c + 7); ctx.lineTo(c, c + 18);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(c, c, 2, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
  }

  roundedBarTex(scene, 'hud-bar-hp', 298, 16, 8);
  roundedBarTex(scene, 'hud-bar-size', 298, 10, 5);
  roundedBarTex(scene, 'hud-bar-dash', 190, 12, 6);
  roundedBarTex(scene, 'hud-bar-boss', 440, 16, 8);
  roundedBarTex(scene, 'enemy-bar-bg', 124, 10, 4);
  roundedBarTex(scene, 'enemy-bar-fill', 120, 7, 3);

  // 光柱（两侧横向柔和羽化，杜绝生硬斜边）
  {
    const w = 240, h = 900;
    const { tex, ctx } = getCtx(scene, 'ray', w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(190,240,255,0.32)');
    g.addColorStop(0.55, 'rgba(150,225,255,0.12)');
    g.addColorStop(1, 'rgba(120,200,240,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, 0);
    ctx.lineTo(w * 0.72, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const xg = ctx.createLinearGradient(0, 0, w, 0);
    xg.addColorStop(0, 'rgba(255,255,255,0)');
    xg.addColorStop(0.24, 'rgba(255,255,255,0.88)');
    xg.addColorStop(0.5, 'rgba(255,255,255,1)');
    xg.addColorStop(0.76, 'rgba(255,255,255,0.88)');
    xg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = xg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    tex.refresh();
  }

  // 暗角
  {
    const { tex, ctx } = getCtx(scene, 'vignette', W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.86);
    g.addColorStop(0, 'rgba(2,14,20,0)');
    g.addColorStop(1, 'rgba(2,14,20,0.68)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    tex.refresh();
  }

  // 珊瑚
  {
    const w = 180, h = 240;
    const { tex, ctx } = getCtx(scene, 'coral', w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const branches: [number, number, number, number, number][] = [
      [w * 0.5, h, w * 0.5, h * 0.42, w * 0.24],
      [w * 0.5, h * 0.72, w * 0.24, h * 0.42, w * 0.2],
      [w * 0.5, h * 0.7, w * 0.76, h * 0.36, w * 0.2],
      [w * 0.5, h * 0.55, w * 0.58, h * 0.2, w * 0.16],
    ];
    for (const [x1, y1, x2, y2, lw] of branches) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(x1 + (x2 - x1) * 0.2, y1 - (y1 - y2) * 0.6, x2, y2);
      ctx.strokeStyle = '#4a1533';
      ctx.lineWidth = lw + 8;
      ctx.stroke();
      ctx.strokeStyle = '#ff7d9c';
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x2, y2, lw * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb3c6';
      ctx.fill();
    }
    tex.refresh();
  }

  // 海草
  {
    const w = 140, h = 260;
    const { tex, ctx } = getCtx(scene, 'weed', w, h);
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const x = w * (0.2 + i * 0.2);
      const amp = w * (0.09 + i * 0.015);
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.bezierCurveTo(x - amp, h * 0.66, x + amp, h * 0.36, x + amp * 0.3, h * 0.06);
      ctx.strokeStyle = i % 2 ? '#1e7f5c' : '#2aa06f';
      ctx.lineWidth = 14 - i * 1.5;
      ctx.stroke();
    }
    tex.refresh();
  }

  // 礁石装饰
  {
    const w = 220, h = 150;
    const { tex, ctx } = getCtx(scene, 'rock', w, h);
    ctx.beginPath();
    ctx.moveTo(w * 0.06, h * 0.92);
    ctx.quadraticCurveTo(w * 0.1, h * 0.36, w * 0.4, h * 0.16);
    ctx.quadraticCurveTo(w * 0.72, h * 0.02, w * 0.9, h * 0.46);
    ctx.quadraticCurveTo(w * 0.98, h * 0.72, w * 0.9, h * 0.94);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3f6b78');
    g.addColorStop(1, '#1c3c48');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#0b222b';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(w * 0.42, h * 0.42, w * 0.16, h * 0.1, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    tex.refresh();
  }
}
