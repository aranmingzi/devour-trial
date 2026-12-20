import { bakeFish, bakePoses, type Palette } from './fishArt';
﻿import Phaser from 'phaser';
import { W, H } from './config';
import { buildFeelAndParallaxArt } from './art2';

/** 每种鱼纹理在生成时使用的“体长”，用于 sprite 缩放换算 */
export const TEX_LEN: Record<string, number> = {};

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

function fishTex(scene: Phaser.Scene, key: string, pal: Palette) {
  TEX_LEN[key] = bakeFish(scene, key, pal);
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

    // Faceted basalt, sea fans and sponges. Keep the rock edge close to the 70px hit radius.
    ctx.translate(c,c);
    ctx.lineJoin = ctx.lineCap = 'round';
    const facet = (d:string, color:string, outline?:string) => {
      const shape = new Path2D(d);
      ctx.fillStyle=color; ctx.fill(shape);
      if (outline) { ctx.lineWidth=3; ctx.strokeStyle=outline; ctx.stroke(shape); }
    };
    facet('M-68 -14 L-55 -44 L-29 -62 L-13 -60 L5 -69 L37 -57 L54 -42 L58 -29 L69 -11 L67 17 L52 44 L18 68 L-14 69 L-46 52 L-65 24Z','#153350','#05182e');
    facet('M-66 -13 L-55 -43 L-29 -60 L-14 -58 L-7 -43 L-43 -9 L-44 18 L-63 22Z','#36708b');
    facet('M-62 -21 L-48 -45 L-27 -59 L-18 -52 L-41 -39Z','#67b8bd');
    facet('M-6 -44 L7 -67 L36 -55 L53 -40 L40 -26 L16 -32Z','#47819e');
    facet('M-4 -46 L8 -67 L37 -54 L13 -56Z','#80d4cc');
    facet('M-42 -7 L-11 -40 L16 -30 L39 -23 L26 6 L-7 22 L-41 13Z','#285574');
    facet('M-41 -8 L-10 -40 L17 -29 L25 -12 L-23 3Z','#3c7189');
    facet('M-34 -10 L-10 -36 L16 -28 L-3 -25Z','#5995ac');
    facet('M30 7 L53 -36 L67 -10 L44 22 L24 28Z','#234b72');
    facet('M-62 25 L-44 19 L-8 27 L-17 43 L-42 47Z','#21496a');
    facet('M-7 29 L22 10 L14 33 L28 46 L-9 56Z','#1b425d');
    facet('M-45 50 L-13 49 L-8 57 L32 49 L54 28 L49 44 L16 67 L-14 67Z','#0b253f');
    const fan = new Path2D('M-25 -14 Q-28 -32 -42 -46 L-40 -64 M-38 -40 L-56 -46 L-61 -56 M-45 -44 L-49 -53 M-31 -30 L-24 -46 L-29 -54 M-25 -43 L-17 -50 M-50 -44 L-56 -36');
    ctx.strokeStyle='#512c56'; ctx.lineWidth=7; ctx.stroke(fan);
    ctx.strokeStyle='#eb6c74'; ctx.lineWidth=4.5; ctx.stroke(fan);
    ctx.strokeStyle='#ffba89'; ctx.lineWidth=1.4; ctx.stroke(fan);
    for (const [x,y,h] of [[23,-10,23],[38,-6,35],[50,-1,21]]) {
      ctx.save(); ctx.translate(x,y); ctx.rotate(x/100);
      const g=ctx.createLinearGradient(-7,0,7,0);
      g.addColorStop(0,'#d6695a'); g.addColorStop(.4,'#ffac64'); g.addColorStop(1,'#803761');
      ctx.fillStyle=g; ctx.fillRect(-6,-h,12,h);
      ctx.fillStyle='#86325a'; ctx.strokeStyle='#ffc67d'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.ellipse(0,-h,7.3,4,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    for(let i=0;i<12;i++){
      const x=-42+i*3.5, y=19+Math.sin(i*.8)*5;
      ctx.fillStyle=i%2 ? '#32848b' : '#4fbba8';
      ctx.beginPath(); ctx.ellipse(x,y,2.6,7+i%5,i*.3,0,Math.PI*2); ctx.fill();
    }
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
  ringTex(scene, 'elite-ring', 192, 5, '#ffffff', 'rgba(255, 255, 255, 0.035)');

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
  fishTex(scene, 'fish-player', {
    body: '#ff9f45', bodyTop: '#ffc06e', belly: '#ffe3b0', fin: '#ff6f2c',
    line: '#3a1c0e', stripes: 2, rim: '#fff6d8', glow: '#ffe27a',
  });

  // 玩家物种 2：疾电剑鱼（青电高速刺客）
  fishTex(scene, 'fish-player-sword', {
    body: '#25b8e8', bodyTop: '#7ef2ff', belly: '#e4fcff', fin: '#ffd84d',
    line: '#062638', stripes: 3, spikes: true, rim: '#ffffff', glow: '#5cf0ff', brow: true,
  });

  // 玩家物种 3：渊毒灯笼鱼（紫荧光弹幕法师）
  fishTex(scene, 'fish-player-angler', {
    body: '#8e44d9', bodyTop: '#cc82ff', belly: '#f0d9ff', fin: '#52f2c8',
    line: '#22093b', spots: true, broodSac: true, teeth: true, rim: '#f8e6ff', glow: '#d47aff',
  });

  // 玩家物种 4：巨颚深海鲨（绯红重装暴食巨兽）
  fishTex(scene, 'fish-player-shark', {
    body: '#d93d5c', bodyTop: '#ff7d96', belly: '#ffd6de', fin: '#8a1b34',
    line: '#29050e', teeth: true, spikes: true, brow: true, rim: '#ffeef2', glow: '#ff6b8a',
  });

  // 浮游小鱼：浅蓝绿
  fishTex(scene, 'fish-prey', {
    body: '#6fd6f2', bodyTop: '#a7ecff', belly: '#dff9ff', fin: '#3ea8cf', line: '#0c3247',
    rim: '#f0feff', glow: '#7ff6ff',
  });

  // 银鳍鱼：淡银蓝
  fishTex(scene, 'fish-silver', {
    body: '#b9c6f2', bodyTop: '#e2e8ff', belly: '#f6f8ff', fin: '#8a9ad8',
    line: '#262a52', stripes: 3, rim: '#ffffff', glow: '#c6d4ff',
  });

  // 猎手：紫红，带牙
  fishTex(scene, 'fish-hunter', {
    body: '#b05ce0', bodyTop: '#d79bff', belly: '#efd6ff', fin: '#7a2bb0',
    line: '#2a0f3d', stripes: 2, teeth: true, rim: '#f6e2ff', glow: '#ff7bf0', brow: true,
  });

  // 巨兽：深青绿，带刺与斑点
  fishTex(scene, 'fish-giant', {
    body: '#2f9c78', bodyTop: '#65d9a8', belly: '#b6f2d4', fin: '#1d6b52',
    line: '#08281f', spikes: true, spots: true, rim: '#e6fff2', glow: '#7dffc4', brow: true,
  });

  // 甲壳鱼（正面重甲、尾部暴露）
  fishTex(scene, 'fish-armored', {
    body: '#5a7d95', bodyTop: '#89b0c7', belly: '#c6dde8', fin: '#395569',
    line: '#13202b', armorFront: true, spikes: true, rim: '#e8f6ff', glow: '#7ef2ff', brow: true,
  });

  // 育雏母鱼（发光腹囊 + 诱饵灯）
  fishTex(scene, 'fish-brood', {
    body: '#c74c8e', bodyTop: '#ee89be', belly: '#ffd2ea', fin: '#8f2962',
    line: '#330b22', spots: true, broodSac: true, rim: '#ffe8f4', glow: '#ffd27a',
  });

  // 第 1 关霸主：深海霸主
  fishTex(scene, 'fish-boss', {
    body: '#3a2358', bodyTop: '#6b4a94', belly: '#8f6fb8', fin: '#22103a',
    line: '#07030d', spikes: true, teeth: true, eyeGlow: '#ff4d6d', boss: true,
    rim: '#e2d0ff', glow: '#ff4d6d', brow: true,
  });

  // 第 2 关霸主：热泉利维坦
  fishTex(scene, 'fish-boss-thermal', {
    body: '#4a1d1f', bodyTop: '#8f392c', belly: '#c45b3b', fin: '#290d10',
    line: '#120405', spikes: true, teeth: true, eyeGlow: '#ffae38', boss: true,
    rim: '#ffd2b0', glow: '#ffae38', brow: true,
  });

  // 第 3+ 关霸主：深渊古鲸 / 磁暴利维坦
  fishTex(scene, 'fish-boss-abyss', {
    body: '#162954', bodyTop: '#355ba8', belly: '#6994de', fin: '#0c1633',
    line: '#040814', spikes: true, teeth: true, eyeGlow: '#5cf0ff', boss: true,
    rim: '#d0e8ff', glow: '#5cf0ff', brow: true,
  });

  // S4 幽毒海藻林霸主：幽毒古蛟
  fishTex(scene, 'fish-boss-kelp', {
    body: '#1d4d32', bodyTop: '#45a858', belly: '#9ee87e', fin: '#10301d',
    line: '#061a0e', spikes: true, teeth: true, spots: true, eyeGlow: '#a6ff4d', boss: true,
    rim: '#d8ffbd', glow: '#76ff7a', brow: true,
  });

  // S4 极寒冰渊霸主：极寒冰鲸
  fishTex(scene, 'fish-boss-glacial', {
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
    bakePoses(scene, 'fish-puffer', w, h, (ctx, phase) => {
      ctx.lineJoin = 'round';
      // 小尾鳍
      ctx.save();
      ctx.translate(cx-44,cy);
      ctx.rotate(0.33*Math.sin(phase));
      ctx.translate(44-cx,-cy);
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
      ctx.restore();
      ctx.strokeStyle = '#203516';
      ctx.lineWidth = 4;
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
      ctx.save();
      ctx.translate(cx-9,cy+7);
      ctx.rotate(Math.cos(phase)*.34);
      ctx.fillStyle = '#d7fb82';
      const flipper = new Path2D('M0 1 Q-31 -10 -20 13 Q-11 21 0 1');
      ctx.fill(flipper); ctx.stroke(flipper);
      ctx.restore();
      ctx.lineWidth = 3;
      ctx.stroke(new Path2D('M135 85 Q142 91 149 83'));
      // 大眼睛
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx + 28, cy - 10, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#142607';
      ctx.beginPath(); ctx.arc(cx + 31, cy - 10, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx + 33, cy - 13, 2.5, 0, Math.PI * 2); ctx.fill();
    });
  }

  // 1b) 毒刺河豚（鼓胀尖刺球态）
  {
    const len = 140;
    const s = 204, c = s / 2;
    TEX_LEN['fish-puffer-inflated'] = len;
    bakePoses(scene, 'fish-puffer-inflated', s, s, (ctx, phase) => {
      // 14 根尖锐毒刺
      const spine = 90 + Math.sin(phase)*5;
      ctx.fillStyle = '#d9ff4d';
      ctx.strokeStyle = '#331438';
      ctx.lineWidth = 3.5;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const a1 = a - 0.16, a2 = a + 0.16;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a1) * 64, c + Math.sin(a1) * 64);
        ctx.lineTo(c + Math.cos(a) * spine, c + Math.sin(a) * spine);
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
      ctx.fillStyle='#204530';
      for (let i=0;i<7;i++) {
        ctx.beginPath();
        ctx.arc(c-24+Math.cos(i*2.4)*23,c+Math.sin(i*2.4)*43,4+i%3,0,Math.PI*2);
        ctx.fill();
      }
      ctx.stroke(new Path2D('M126 128 Q139 115 157 120 M106 61 L146 78'));
      // 愤怒红眼
      ctx.fillStyle = '#fff5f8';
      ctx.beginPath(); ctx.arc(c + 26, c - 14, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff2d55';
      ctx.beginPath(); ctx.arc(c + 29, c - 14, 6.5, 0, Math.PI * 2); ctx.fill();
    });
  }

  // 2) 疾电雷鳗（蛇形细长电蓝+亮黄电纹）
  {
    const len = 176;
    const w = 224, h = 112, cy = h / 2;
    TEX_LEN['fish-eel'] = len;
    bakePoses(scene, 'fish-eel', w, h, (ctx, phase) => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // A travelling wave runs from the gills to the tail.
      const spine = (t: number) => cy-4 + t*19*Math.sin(phase-6.4*t);
      const ribbon = new Path2D();
      ribbon.moveTo(186,spine(0));
      for (let i=1; i<=26; i++) {
        const t=i/26;
        ribbon.lineTo(186-166*t,spine(t));
      }
      const g = ctx.createLinearGradient(20,0,196,0);
      g.addColorStop(0,'#1556a2'); g.addColorStop(.58,'#08c6f2'); g.addColorStop(1,'#82faff');
      ctx.strokeStyle='#38dfff66'; ctx.lineWidth=35; ctx.stroke(ribbon);
      ctx.strokeStyle='#071933'; ctx.lineWidth=29; ctx.stroke(ribbon);
      ctx.strokeStyle=g; ctx.lineWidth=21; ctx.stroke(ribbon);
      ctx.strokeStyle='#ffeb68'; ctx.lineWidth=4;
      ctx.beginPath();
      for (let i=0;i<=10;i++) {
        const t=i/10;
        ctx.lineTo(186-166*t,spine(t)+(i%2?5:-6));
      }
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
    });
  }

  // 3) 噬体血蛭鱼（暗猩红分节体+发光橙吸盘嘴）
  {
    const len = 156;
    const w = 200, h = 112, cy = h / 2;
    TEX_LEN['fish-leech'] = len;
    bakePoses(scene, 'fish-leech', w, h, (ctx, phase) => {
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
      ctx.fillStyle = '#ff8259';
      ctx.globalAlpha=.6+.3*Math.cos(phase);
      ctx.beginPath(); ctx.ellipse(96,cy-14,45,4,0,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha=1;
      // 节环与橙光吸盘口
      ctx.strokeStyle = 'rgba(255, 138, 92, 0.55)';
      ctx.lineWidth = 3;
      for (const sx of [56, 78, 100, 122]) {
        ctx.beginPath(); ctx.moveTo(sx, cy-21); ctx.quadraticCurveTo(sx-13+Math.sin(phase-sx*.07)*8,cy,sx-3,cy+21); ctx.stroke();
      }
      ctx.fillStyle = '#ffae42';
      ctx.strokeStyle = '#2e0814';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.ellipse(172, cy, 11, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2e0814';
      ctx.beginPath(); ctx.ellipse(174, cy, 5+Math.sin(phase)*2, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath(); ctx.arc(150, cy - 9, 6, 0, Math.PI * 2); ctx.fill();
    });
  }

  // 4) 黄金锦鲤（耀眼金白流纱尾鳍）
  {
    const len = 148;
    const w = 210, h = 134, cx = 114, cy = h / 2;
    TEX_LEN['fish-koi'] = len;
    bakePoses(scene, 'fish-koi', w, h, (ctx, phase) => {
      ctx.lineJoin = 'round';
      ctx.save();
      ctx.translate(70,cy);
      ctx.rotate(.23*Math.sin(phase));
      ctx.translate(-70,-cy);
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
      ctx.strokeStyle='#fff9bc';
      ctx.lineWidth=2;
      ctx.stroke(new Path2D('M20 36 L64 67 L21 98 M24 53 L61 67 L24 80'));
      ctx.restore();
      ctx.strokeStyle='#6b3b06';
      ctx.lineWidth=3.5;
      ctx.fillStyle='#ffad2a';
      const dorsal = new Path2D('M148 44 Q134 15 87 20 L96 43Z');
      ctx.fill(dorsal); ctx.stroke(dorsal);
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
      ctx.save();
      ctx.translate(cx+14,cy+6);
      ctx.rotate(-.1+.24*Math.sin(phase));
      const fin = new Path2D('M0 0 Q-9 23 -43 34 Q-25 -2 0 0Z');
      ctx.fillStyle='#fff3b0'; ctx.fill(fin); ctx.stroke(fin);
      ctx.restore();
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
    });
  }

  // 5) 幽渊冰水母（冰蓝发光伞盖+拖曳触须，横向朝 +X 游动）
  {
    const len = 152;
    const w = 196, h = 150, cx = 112, cy = h / 2;
    TEX_LEN['fish-jelly'] = len;
    bakePoses(scene, 'fish-jelly', w, h, (ctx, phase) => {
      ctx.lineCap = 'round';
      // 发光触须（朝左后方拖曳）
      for (let i = -2; i <= 2; i++) {
        const ty = cy + i * 16;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(153, 242, 255, 0.85)' : 'rgba(116, 186, 255, 0.72)';
        ctx.lineWidth = i === 0 ? 6 : 4.5;
        ctx.beginPath();
        ctx.moveTo(cx - 14, ty);
        const bend = Math.sin(phase+i*.6)*21;
        ctx.bezierCurveTo(cx-46,ty+bend,cx-72,ty-bend,18,ty+i*4+7*Math.cos(phase+i));
        ctx.stroke();
      }
      ctx.translate(cx,cy);
      ctx.scale(1+Math.cos(phase)*.09,1-Math.cos(phase)*.10);
      ctx.translate(-cx,-cy);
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
      ctx.strokeStyle='#c9fdffbb'; ctx.lineWidth=2;
      ctx.stroke(new Path2D('M110 26 Q182 75 110 124 M99 53 Q156 75 99 97'));
      // 内部冰晶核
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx + 14, cy, 12, 0, Math.PI * 2); ctx.fill();
    });
  }

  // 6) 幽墨乌贼（深紫流线尖罩+荧光洋红触腕）
  {
    const len = 160;
    const w = 212, h = 132, cx = 110, cy = h / 2;
    TEX_LEN['fish-squid'] = len;
    bakePoses(scene, 'fish-squid', w, h, (ctx, phase) => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // 后拖触腕
      for (let i = -2; i <= 2; i++) {
        const ty = cy + i * 11;
        ctx.strokeStyle = i % 2 === 0 ? '#9c4dff' : '#6520a8';
        ctx.lineWidth = 6.5 - Math.abs(i) * 0.7;
        ctx.beginPath();
        ctx.moveTo(cx - 28, ty);
        const bend = Math.sin(phase+i*.7)*22;
        ctx.bezierCurveTo(cx-48,ty+bend,cx-72,ty-bend,14,ty+i*9+11*Math.cos(phase+i));
        ctx.stroke();
        ctx.strokeStyle='#eda6ffb3'; ctx.lineWidth=2;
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
      ctx.strokeStyle='#ffa1fc';
      ctx.lineWidth=2.5;
      ctx.stroke(new Path2D('M92 45 Q147 33 185 66 M113 51 L122 61 L113 73'));
      ctx.strokeStyle='#160339';
      ctx.lineWidth=3;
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
    });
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

  ringTex(scene, 'devour-ring', 192, 4, '#9dffb0', 'rgba(157, 255, 176, 0.025)');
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
