import Phaser from 'phaser';

/**
 * 打击手感 + 视差远景所需的预烘焙贴图（全部在 Boot 阶段一次性生成，运行时 0 Graphics 重绘）：
 * - streak：暴击/弱点细长水花闪线
 * - caustic：256×256 无缝 Voronoi 焦散光纹（TileSprite 平铺 + UV 滚动）
 * - far-ridge：1024 宽无缝远景海底山脊剪影
 * - mid-ship / mid-pillar / mid-kelp：中景沉船、遗迹石柱、海藻林剪影
 * - far-whale：远景巨鲸剪影
 * 所有剪影用白色绘制，运行时按关卡主题 setTint 做大气透视着色。
 */

function canvas(scene: Phaser.Scene, key: string, w: number, h: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error('canvas texture failed: ' + key);
  return { tex, ctx: tex.getContext() };
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 竖向雾化：底部实、顶部虚，用 source-in 叠渐变 alpha */
function fogFade(ctx: CanvasRenderingContext2D, w: number, h: number, topAlpha: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(255,255,255,${topAlpha})`);
  g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function buildFeelAndParallaxArt(scene: Phaser.Scene) {
  // ---------- 暴击闪线 ----------
  {
    const w = 72, h = 12;
    const { tex, ctx } = canvas(scene, 'streak', w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2 - 1, h / 2 - 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
  }

  // ---------- 焦散光纹（无缝 Voronoi F2-F1 边缘） ----------
  {
    const S = 256;
    const { tex, ctx } = canvas(scene, 'caustic', S, S);
    const rand = rng(7331);
    const pts: [number, number][] = [];
    for (let i = 0; i < 20; i++) pts.push([rand() * S, rand() * S]);
    const img = ctx.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let f1 = 1e9, f2 = 1e9;
        for (const [px, py] of pts) {
          let dx = Math.abs(x - px); if (dx > S / 2) dx = S - dx;
          let dy = Math.abs(y - py); if (dy > S / 2) dy = S - dy;
          const dd = dx * dx + dy * dy;
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
        const edge = Math.sqrt(f2) - Math.sqrt(f1);
        const core = Math.max(0, 1 - edge / 5.5);
        const halo = Math.max(0, 1 - edge / 16);
        const v = Math.min(1, core * core * 0.95 + halo * halo * halo * 0.32);
        const i = (y * S + x) * 4;
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
        d[i + 3] = Math.round(v * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
  }

  // ---------- 远景山脊（左右无缝：所有正弦分量取整数周期） ----------
  const ridge = (key: string, seed: number, base: number, amps: number[]) => {
    const w = 1024, h = 420;
    const { tex, ctx } = canvas(scene, key, w, h);
    const rand = rng(seed);
    const comps = amps.map((a, i) => ({ a, k: i + 1 + Math.floor(rand() * 2) * (i + 1), ph: rand() * Math.PI * 2 }));
    const yAt = (x: number) => {
      let y = base;
      for (const c of comps) y -= c.a * Math.sin((Math.PI * 2 * c.k * x) / w + c.ph);
      return y;
    };
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, yAt(x));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // 几座尖塔 / 拱门遗迹轮廓
    for (let i = 0; i < 3; i++) {
      const sx = 120 + i * 330 + rand() * 80;
      const sy = yAt(sx);
      const sh = 60 + rand() * 70;
      ctx.beginPath();
      ctx.moveTo(sx - 18, sy + 10);
      ctx.lineTo(sx - 6, sy - sh);
      ctx.lineTo(sx + 2, sy - sh - 14);
      ctx.lineTo(sx + 9, sy - sh + 6);
      ctx.lineTo(sx + 20, sy + 10);
      ctx.closePath();
      ctx.fill();
    }
    fogFade(ctx, w, h, 0.45);
    tex.refresh();
  };
  ridge('far-ridge', 91, 210, [46, 28, 14, 6]);
  ridge('far-ridge2', 37, 150, [60, 34, 18, 8]);

  // ---------- 中景沉船 ----------
  {
    const w = 560, h = 280;
    const { tex, ctx } = canvas(scene, 'mid-ship', w, h);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    // 倾斜船体
    ctx.save();
    ctx.translate(w / 2, h - 40);
    ctx.rotate(-0.12);
    ctx.beginPath();
    ctx.moveTo(-250, -70);
    ctx.lineTo(230, -78);
    ctx.quadraticCurveTo(268, -70, 250, -40);
    ctx.quadraticCurveTo(170, 30, -10, 34);
    ctx.quadraticCurveTo(-190, 30, -238, -10);
    ctx.closePath();
    ctx.fill();
    // 舱楼
    ctx.fillRect(-200, -118, 110, 52);
    ctx.fillRect(-180, -146, 54, 30);
    // 断桅
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10, -76); ctx.lineTo(-6, -210);
    ctx.moveTo(-6, -170); ctx.lineTo(70, -182);
    ctx.moveTo(140, -76); ctx.lineTo(176, -150);
    ctx.stroke();
    // 舷窗镂空
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(-150 + i * 62, -36, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    // 船体破洞
    ctx.beginPath();
    ctx.moveTo(60, -20); ctx.lineTo(96, -50); ctx.lineTo(120, -12); ctx.lineTo(92, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    fogFade(ctx, w, h, 0.55);
    tex.refresh();
  }

  // ---------- 中景遗迹断柱 ----------
  {
    const w = 160, h = 430;
    const { tex, ctx } = canvas(scene, 'mid-pillar', w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(18, h - 26, w - 36, 26); // 基座
    ctx.fillRect(34, 120, w - 68, h - 146); // 柱身
    ctx.beginPath(); // 断口
    ctx.moveTo(34, 122); ctx.lineTo(56, 92); ctx.lineTo(74, 112); ctx.lineTo(96, 80); ctx.lineTo(126, 122);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 4; i++) ctx.fillRect(46 + i * 18, 140, 6, h - 180); // 凹槽
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    fogFade(ctx, w, h, 0.4);
    tex.refresh();
  }

  // ---------- 中景海藻林 ----------
  {
    const w = 240, h = 540;
    const { tex, ctx } = canvas(scene, 'mid-kelp', w, h);
    const rand = rng(4242);
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const x = 20 + i * 32 + rand() * 10;
      const top = 40 + rand() * 160;
      const amp = 18 + rand() * 22;
      ctx.lineWidth = 9 + rand() * 7;
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.bezierCurveTo(x - amp, h * 0.7, x + amp, h * 0.42, x + amp * 0.3, top);
      ctx.stroke();
      // 叶片
      ctx.fillStyle = '#ffffff';
      for (let j = 0; j < 4; j++) {
        const t = 0.25 + j * 0.17;
        const ly = h - (h - top) * t;
        ctx.beginPath();
        ctx.ellipse(x + (j % 2 ? 12 : -12), ly, 14, 5, j % 2 ? 0.6 : -0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    fogFade(ctx, w, h, 0.3);
    tex.refresh();
  }

  // ---------- 远景巨鲸剪影 ----------
  {
    const w = 640, h = 240;
    const { tex, ctx } = canvas(scene, 'far-whale', w, h);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(600, 118);
    ctx.quadraticCurveTo(590, 52, 470, 46);
    ctx.quadraticCurveTo(300, 40, 170, 92);
    ctx.quadraticCurveTo(110, 112, 60, 102);
    ctx.lineTo(10, 54);
    ctx.quadraticCurveTo(30, 112, 22, 120);
    ctx.quadraticCurveTo(30, 132, 8, 190);
    ctx.lineTo(62, 140);
    ctx.quadraticCurveTo(120, 132, 180, 150);
    ctx.quadraticCurveTo(330, 196, 480, 176);
    ctx.quadraticCurveTo(596, 160, 600, 118);
    ctx.closePath();
    ctx.fill();
    // 胸鳍
    ctx.beginPath();
    ctx.moveTo(420, 168); ctx.quadraticCurveTo(390, 222, 330, 232); ctx.quadraticCurveTo(372, 196, 380, 170);
    ctx.closePath();
    ctx.fill();
    tex.refresh();
  }

  // ---------- P2 银鳍高速水针弹（+X 朝向，高对比亮红描边+白芯，极易辨识） ----------
  {
    const w = 54, h = 24;
    const { tex, ctx } = canvas(scene, 'dart-orb', w, h);
    const glow = ctx.createRadialGradient(w * 0.62, h / 2, 2, w * 0.62, h / 2, 20);
    glow.addColorStop(0, 'rgba(255, 110, 145, 0.72)');
    glow.addColorStop(1, 'rgba(255, 70, 115, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const g = ctx.createLinearGradient(0, h / 2, w, h / 2);
    g.addColorStop(0, 'rgba(120, 230, 255, 0.25)');
    g.addColorStop(0.45, '#9eeeff');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w - 3, h / 2);
    ctx.lineTo(16, 4);
    ctx.lineTo(3, h / 2);
    ctx.lineTo(16, h - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ff4d79';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    tex.refresh();
  }

  // ---------- P2 甲壳鱼正面反弹水泡 ----------
  {
    const s = 40, c = s / 2;
    const { tex, ctx } = canvas(scene, 'reflect-orb', s, s);
    const g = ctx.createRadialGradient(c, c, 2, c, c, 17);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#ffd87a');
    g.addColorStop(0.85, '#ff5d73');
    g.addColorStop(1, 'rgba(255, 93, 115, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(c, c, 11, 0, Math.PI * 2);
    ctx.stroke();
    tex.refresh();
  }

  // ---------- P2 霸主扫射水压射线：红色预警轨 & 高压光束主体（沿 +X，origin(0, 0.5)） ----------
  {
    const w = 256, h = 36;
    const { tex, ctx } = canvas(scene, 'beam-warn', w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255, 61, 99, 0)');
    g.addColorStop(0.5, 'rgba(255, 82, 118, 0.72)');
    g.addColorStop(1, 'rgba(255, 61, 99, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 224, 232, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    tex.refresh();
  }
  {
    const w = 256, h = 64;
    const { tex, ctx } = canvas(scene, 'beam-core', w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255, 56, 98, 0)');
    g.addColorStop(0.24, 'rgba(255, 92, 128, 0.75)');
    g.addColorStop(0.5, 'rgba(255, 252, 245, 0.98)');
    g.addColorStop(0.76, 'rgba(255, 92, 128, 0.75)');
    g.addColorStop(1, 'rgba(255, 56, 98, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    tex.refresh();
  }

  // ---------- P5 精英怪 4 种词缀预烘焙徽记 ----------
  const paintAffix = (key: string, bg: string, stroke: string, drawSym: (ctx: CanvasRenderingContext2D, c: number) => void) => {
    const s = 44, c = s / 2;
    const { tex, ctx } = canvas(scene, key, s, s);
    ctx.fillStyle = bg;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(c, c, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawSym(ctx, c);
    tex.refresh();
  };

  paintAffix('affix-swift', 'rgba(8, 36, 52, 0.94)', '#5cf0ff', (ctx, c) => {
    ctx.strokeStyle = '#d8fcff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const ox of [-4, 4]) {
      ctx.beginPath();
      ctx.moveTo(c + ox - 4, c - 7);
      ctx.lineTo(c + ox + 4, c);
      ctx.lineTo(c + ox - 4, c + 7);
      ctx.stroke();
    }
  });

  paintAffix('affix-frenzied', 'rgba(74, 14, 30, 0.96)', '#ff7b9c', (ctx, c) => {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(c + 3, c - 11);
    ctx.lineTo(c - 8, c + 1);
    ctx.lineTo(c - 1, c + 1);
    ctx.lineTo(c - 3, c + 11);
    ctx.lineTo(c + 8, c - 1);
    ctx.lineTo(c + 1, c - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  paintAffix('affix-splitter', 'rgba(38, 12, 56, 0.94)', '#df85ff', (ctx, c) => {
    ctx.fillStyle = '#f3d2ff';
    for (const [ox, oy] of [[-5, -4], [5, -4], [0, 6]]) {
      ctx.beginPath();
      ctx.arc(c + ox, c + oy, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  paintAffix('affix-iron', 'rgba(20, 30, 44, 0.94)', '#d8e6f5', (ctx, c) => {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = 'rgba(200, 222, 245, 0.4)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(c, c - 9);
    ctx.lineTo(c + 8, c - 5);
    ctx.lineTo(c + 7, c + 3);
    ctx.lineTo(c, c + 10);
    ctx.lineTo(c - 7, c + 3);
    ctx.lineTo(c - 8, c - 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // R2 新增 5 种后期反制型精英词缀徽标
  paintAffix('affix-antiheal', 'rgba(10, 34, 16, 0.95)', '#72ff6e', (ctx, c) => {
    ctx.strokeStyle = '#9dff88';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c, c - 8); ctx.lineTo(c, c + 8);
    ctx.moveTo(c - 8, c); ctx.lineTo(c + 8, c);
    ctx.stroke();
    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(c - 8, c - 8); ctx.lineTo(c + 8, c + 8);
    ctx.stroke();
  });

  paintAffix('affix-breaker', 'rgba(8, 28, 44, 0.95)', '#42f5ff', (ctx, c) => {
    ctx.strokeStyle = '#c8fcff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(c - 7, c - 6); ctx.lineTo(c, c - 9); ctx.lineTo(c + 7, c - 6);
    ctx.lineTo(c + 6, c + 4); ctx.lineTo(c, c + 9); ctx.lineTo(c - 6, c + 4);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(c + 2, c - 8); ctx.lineTo(c - 2, c); ctx.lineTo(c + 3, c + 1); ctx.lineTo(c - 2, c + 9);
    ctx.stroke();
  });

  paintAffix('affix-blinker', 'rgba(34, 10, 48, 0.95)', '#d975ff', (ctx, c) => {
    ctx.fillStyle = '#f3d4ff';
    ctx.beginPath();
    ctx.moveTo(c, c - 10); ctx.lineTo(c + 3, c - 3); ctx.lineTo(c + 10, c);
    ctx.lineTo(c + 3, c + 3); ctx.lineTo(c, c + 10); ctx.lineTo(c - 3, c + 3);
    ctx.lineTo(c - 10, c); ctx.lineTo(c - 3, c - 3);
    ctx.closePath();
    ctx.fill();
  });

  paintAffix('affix-sniper', 'rgba(42, 8, 18, 0.95)', '#ff5775', (ctx, c) => {
    ctx.strokeStyle = '#ff9fb4';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(c, c, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c, c - 11); ctx.lineTo(c, c - 5);
    ctx.moveTo(c, c + 5); ctx.lineTo(c, c + 11);
    ctx.moveTo(c - 11, c); ctx.lineTo(c - 5, c);
    ctx.moveTo(c + 5, c); ctx.lineTo(c + 11, c);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(c, c, 2.2, 0, Math.PI * 2); ctx.fill();
  });

  paintAffix('affix-blazing', 'rgba(44, 18, 6, 0.95)', '#ff8533', (ctx, c) => {
    ctx.fillStyle = '#ffbe66';
    ctx.beginPath();
    ctx.moveTo(c, c - 10);
    ctx.quadraticCurveTo(c + 9, c - 1, c + 6, c + 7);
    ctx.quadraticCurveTo(c, c + 11, c - 6, c + 7);
    ctx.quadraticCurveTo(c - 9, c - 1, c, c - 10);
    ctx.fill();
    ctx.fillStyle = '#fff3cc';
    ctx.beginPath();
    ctx.arc(c, c + 3, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // R3 霸主追踪深渊水雷贴图
  {
    const size = 56;
    const { tex, ctx } = canvas(scene, 'homing-mine', size, size);
    const cx = size / 2, cy = size / 2;
    const glow = ctx.createRadialGradient(cx, cy, 3, cx, cy, 26);
    glow.addColorStop(0, 'rgba(255, 110, 175, 0.95)');
    glow.addColorStop(0.55, 'rgba(186, 52, 255, 0.55)');
    glow.addColorStop(1, 'rgba(120, 20, 180, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#ff85b3';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
      ctx.lineTo(cx + Math.cos(a) * 21, cy + Math.sin(a) * 21);
      ctx.stroke();
    }
    ctx.fillStyle = '#2d0b40';
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff66a3';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#fff0b3';
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // R2 狙击精英高速穿透红枪贴图（指向 +X）
  {
    const w = 68, h = 22;
    const { tex, ctx } = canvas(scene, 'sniper-dart', w, h);
    const g = ctx.createLinearGradient(0, h / 2, w, h / 2);
    g.addColorStop(0, 'rgba(255, 62, 102, 0.12)');
    g.addColorStop(0.45, '#ff426b');
    g.addColorStop(1, '#fff5f7');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w - 2, h / 2);
    ctx.lineTo(16, 4);
    ctx.lineTo(2, h / 2);
    ctx.lineTo(16, h - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    tex.refresh();
  }

  // ---------- S2 新增弹幕与异常状态预烘焙视觉 ----------
  // 毒针弹（亮翠绿+毒紫描边，指向 +X）
  {
    const w = 56, h = 24;
    const { tex, ctx } = canvas(scene, 'venom-dart', w, h);
    const glow = ctx.createRadialGradient(w * 0.62, h / 2, 2, w * 0.62, h / 2, 20);
    glow.addColorStop(0, 'rgba(104, 255, 118, 0.78)');
    glow.addColorStop(1, 'rgba(104, 255, 118, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, h / 2, w, h / 2);
    g.addColorStop(0, 'rgba(130, 255, 145, 0.28)');
    g.addColorStop(0.5, '#76ff7a');
    g.addColorStop(1, '#f4ffdf');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w - 3, h / 2);
    ctx.lineTo(15, 4);
    ctx.lineTo(3, h / 2);
    ctx.lineTo(15, h - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#9c3dff';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    tex.refresh();
  }

  // 寄生掉体重球（橙红脉冲核心）
  {
    const s = 44, c = s / 2;
    const { tex, ctx } = canvas(scene, 'leech-orb', s, s);
    const g = ctx.createRadialGradient(c, c, 2, c, c, 19);
    g.addColorStop(0, '#fff0c8');
    g.addColorStop(0.42, '#ff6b35');
    g.addColorStop(0.78, '#9d174d');
    g.addColorStop(1, 'rgba(157, 23, 77, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(c, c, 10, 0, Math.PI * 2);
    ctx.stroke();
    tex.refresh();
  }

  // 墨汁弹（幽暗紫黑团块+亮紫边）
  {
    const s = 48, c = s / 2;
    const { tex, ctx } = canvas(scene, 'ink-orb', s, s);
    const g = ctx.createRadialGradient(c, c, 2, c, c, 21);
    g.addColorStop(0, '#3a1a5e');
    g.addColorStop(0.55, '#120721');
    g.addColorStop(0.86, 'rgba(84, 34, 138, 0.72)');
    g.addColorStop(1, 'rgba(18, 7, 33, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b97aff';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(c, c, 12, 0.3, Math.PI * 1.8);
    ctx.stroke();
    tex.refresh();
  }

  // 玩家头顶眩晕电弧星环
  {
    const w = 104, h = 44;
    const { tex, ctx } = canvas(scene, 'stun-halo', w, h);
    ctx.strokeStyle = '#6cf4ff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, 38, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    const stars = [[18, h / 2], [w / 2, 10], [w - 18, h / 2], [w / 2, h - 10]];
    for (const [sx, sy] of stars) {
      ctx.fillStyle = '#ffe866';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 7.5 : 3;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    tex.refresh();
  }

  // 寒霜护膜冰晶环（外圈 6 枚晶菱节点增强团战辨识度）
  {
    const s = 192, c = s / 2;
    const { tex, ctx } = canvas(scene, 'shield-ring', s, s);
    const g = ctx.createRadialGradient(c, c, 64, c, c, 92);
    g.addColorStop(0, 'rgba(126, 242, 255, 0)');
    g.addColorStop(0.72, 'rgba(126, 242, 255, 0.28)');
    g.addColorStop(0.92, 'rgba(215, 254, 255, 0.88)');
    g.addColorStop(1, 'rgba(126, 242, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e6fdff';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(c, c, 84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nx = c + Math.cos(a) * 84;
      const ny = c + Math.sin(a) * 84;
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(6, 0); ctx.lineTo(0, 4); ctx.lineTo(-6, 0); ctx.lineTo(0, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    tex.refresh();
  }

  // 墨雾视野收缩屏幕覆盖层（640×360 放大 2× 省显存）
  {
    const w = 640, h = 360;
    const { tex, ctx } = canvas(scene, 'ink-vignette', w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.22, w / 2, h / 2, h * 0.74);
    g.addColorStop(0, 'rgba(12, 4, 24, 0)');
    g.addColorStop(0.55, 'rgba(16, 6, 32, 0.56)');
    g.addColorStop(1, 'rgba(8, 2, 18, 0.94)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    tex.refresh();
  }

  // ---------- S4 生态地图互动地貌预烘焙纹理 ----------
  const paintZoneDisc = (
    key: string,
    inner: string,
    mid: string,
    ringCol: string,
    dashed = false,
  ) => {
    const s = 256, c = s / 2;
    const { tex, ctx } = canvas(scene, key, s, s);
    const g = ctx.createRadialGradient(c, c, 12, c, c, 120);
    g.addColorStop(0, inner);
    g.addColorStop(0.68, mid);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 3.2;
    if (dashed) ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(c, c, 104, 0, Math.PI * 2);
    ctx.stroke();
    tex.refresh();
  };

  paintZoneDisc('zone-sun', 'rgba(255, 244, 180, 0.36)', 'rgba(157, 255, 210, 0.14)', 'rgba(255, 236, 150, 0.58)');
  paintZoneDisc('zone-vent', 'rgba(255, 168, 72, 0.42)', 'rgba(255, 84, 58, 0.18)', 'rgba(255, 148, 82, 0.72)');

  // 幽毒海藻林：高对比「酸绿 + 瘴紫」漂移孢子毒云（带亮孢子颗粒与双层虚线警示圈）
  {
    const s = 256, c = s / 2;
    const { tex, ctx } = canvas(scene, 'zone-poison', s, s);
    const g = ctx.createRadialGradient(c, c, 14, c, c, 122);
    g.addColorStop(0, 'rgba(176, 255, 92, 0.52)');
    g.addColorStop(0.45, 'rgba(152, 62, 228, 0.4)');
    g.addColorStop(0.78, 'rgba(92, 34, 146, 0.24)');
    g.addColorStop(1, 'rgba(20, 8, 36, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 122, 0, Math.PI * 2);
    ctx.fill();
    // 内部气团软斑与浮游孢子点
    const spores = [
      [-42, -26, 18, 'rgba(182, 255, 104, 0.36)'],
      [34, -36, 22, 'rgba(196, 112, 255, 0.34)'],
      [44, 28, 16, 'rgba(164, 255, 92, 0.36)'],
      [-32, 42, 20, 'rgba(196, 112, 255, 0.32)'],
      [0, 6, 26, 'rgba(180, 255, 98, 0.32)'],
    ] as const;
    for (const [ox, oy, rr, col] of spores) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(c + ox, c + oy, rr, 0, Math.PI * 2); ctx.fill();
    }
    const rgen = rng(9173);
    for (let i = 0; i < 16; i++) {
      const a = rgen() * Math.PI * 2;
      const d = 16 + rgen() * 82;
      ctx.fillStyle = i % 2 === 0 ? '#ccff70' : '#df9eff';
      ctx.beginPath(); ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 2.5 + rgen() * 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(186, 255, 104, 0.82)';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(c, c, 108, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(208, 134, 255, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 14]);
    ctx.beginPath(); ctx.arc(c, c, 96, 0.4, Math.PI * 2 + 0.4); ctx.stroke();
    tex.refresh();
  }

  // 极寒冰渊：6 向冰晶雪花 + 旋转滑流弧（旋转清晰可见，与冰水母光环彻底区分）
  {
    const s = 256, c = s / 2;
    const { tex, ctx } = canvas(scene, 'zone-ice', s, s);
    const g = ctx.createRadialGradient(c, c, 12, c, c, 120);
    g.addColorStop(0, 'rgba(210, 252, 255, 0.34)');
    g.addColorStop(0.68, 'rgba(84, 198, 255, 0.16)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c, c, 120, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(216, 252, 255, 0.68)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 26, c + Math.sin(a) * 26);
      ctx.lineTo(c + Math.cos(a) * 96, c + Math.sin(a) * 96);
      ctx.stroke();
      // 冰晶分叉小枝
      const bx = c + Math.cos(a) * 66;
      const by = c + Math.sin(a) * 66;
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a + sgn * 0.65) * 18, by + Math.sin(a + sgn * 0.65) * 18);
        ctx.stroke();
      }
      // 外圈旋流短弧
      ctx.beginPath();
      ctx.arc(c, c, 106, a + 0.12, a + 0.66);
      ctx.stroke();
    }
    tex.refresh();
  }

  paintZoneDisc('zone-storm', 'rgba(142, 234, 255, 0.44)', 'rgba(126, 98, 255, 0.22)', 'rgba(126, 242, 255, 0.85)', true);

  // 磁暴充能晶柱（192×192 精确匹配 radius=96 触发范围环 + 六角法阵底座 + 高对比电光晶柱）
  {
    const s = 192, c = s / 2;
    const { tex, ctx } = canvas(scene, 'zone-pylon', s, s);
    // 外圈发光范围环（半径 86px）
    const glow = ctx.createRadialGradient(c, c, 10, c, c, 90);
    glow.addColorStop(0, 'rgba(130, 246, 255, 0.52)');
    glow.addColorStop(0.55, 'rgba(92, 180, 255, 0.2)');
    glow.addColorStop(1, 'rgba(92, 180, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c, c, 90, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = 'rgba(126, 242, 255, 0.82)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.arc(c, c, 84, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // 六角法阵底座
    ctx.strokeStyle = 'rgba(195, 252, 255, 0.72)';
    ctx.fillStyle = 'rgba(20, 62, 104, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = c + Math.cos(a) * 44;
      const py = c + Math.sin(a) * 44;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 醒目多面体电光晶柱（高 ~98px）
    const cg = ctx.createLinearGradient(c - 24, c - 48, c + 24, c + 48);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.45, '#5cf0ff');
    cg.addColorStop(1, '#4f6bff');
    ctx.fillStyle = cg;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c, c - 49);
    ctx.lineTo(c + 24, c);
    ctx.lineTo(c, c + 49);
    ctx.lineTo(c - 24, c);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 中心亮白脊线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(c, c - 40); ctx.lineTo(c, c + 40);
    ctx.stroke();
    tex.refresh();
  }

  // ---------- Boss 全面升级预烘焙贴图（无敌护穹 / 反伤刺壳 / 逆属性晶壁 / 进化冠冕 / 猎食标记 / 新弹幕） ----------
  // 1) 绝对无敌银金六角光穹
  {
    const s = 220, c = s / 2;
    const { tex, ctx } = canvas(scene, 'boss-invuln-dome', s, s);
    const rg = ctx.createRadialGradient(c, c, 36, c, c, 102);
    rg.addColorStop(0, 'rgba(255, 252, 232, 0.08)');
    rg.addColorStop(0.68, 'rgba(255, 224, 128, 0.24)');
    rg.addColorStop(0.92, 'rgba(255, 248, 200, 0.78)');
    rg.addColorStop(1, 'rgba(255, 224, 128, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(c, c, 102, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 250, 220, 0.95)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const px = c + Math.cos(a) * 90;
      const py = c + Math.sin(a) * 90;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 214, 102, 0.78)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.arc(c, c, 74, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    tex.refresh();
  }

  // 2) 荆棘反伤血红尖刺壳
  {
    const s = 220, c = s / 2;
    const { tex, ctx } = canvas(scene, 'boss-thorn-shell', s, s);
    const rg = ctx.createRadialGradient(c, c, 44, c, c, 104);
    rg.addColorStop(0, 'rgba(255, 40, 80, 0.04)');
    rg.addColorStop(0.7, 'rgba(255, 58, 96, 0.34)');
    rg.addColorStop(1, 'rgba(255, 40, 80, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(c, c, 104, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff4268';
    ctx.strokeStyle = '#ffd4dc';
    ctx.lineWidth = 2;
    const spikes = 16;
    ctx.beginPath();
    for (let i = 0; i < spikes; i++) {
      const a0 = (i / spikes) * Math.PI * 2;
      const a1 = ((i + 0.5) / spikes) * Math.PI * 2;
      const a2 = ((i + 1) / spikes) * Math.PI * 2;
      ctx.moveTo(c + Math.cos(a0) * 76, c + Math.sin(a0) * 76);
      ctx.lineTo(c + Math.cos(a1) * 104, c + Math.sin(a1) * 104);
      ctx.lineTo(c + Math.cos(a2) * 76, c + Math.sin(a2) * 76);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ff708c';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(c, c, 76, 0, Math.PI * 2); ctx.stroke();
    tex.refresh();
  }

  // 3) 逆属性结晶免疫壁垒（纯白基底，运行时按元素动态 setTint）
  {
    const s = 220, c = s / 2;
    const { tex, ctx } = canvas(scene, 'boss-elem-shield', s, s);
    const rg = ctx.createRadialGradient(c, c, 40, c, c, 100);
    rg.addColorStop(0, 'rgba(255,255,255,0.05)');
    rg.addColorStop(0.72, 'rgba(255,255,255,0.32)');
    rg.addColorStop(0.95, 'rgba(255,255,255,0.85)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(c, c, 100, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = c + Math.cos(a) * 88;
      const py = c + Math.sin(a) * 88;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 62, c + Math.sin(a) * 62);
      ctx.lineTo(c + Math.cos(a) * 88, c + Math.sin(a) * 88);
      ctx.stroke();
    }
    tex.refresh();
  }

  // 4) 霸主进化帝王冠冕
  {
    const w = 64, h = 44;
    const { tex, ctx } = canvas(scene, 'boss-evo-crown', w, h);
    const g = ctx.createLinearGradient(0, 4, 0, 38);
    g.addColorStop(0, '#fff7c2');
    g.addColorStop(0.5, '#ffbe3d');
    g.addColorStop(1, '#ff5938');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#fff5d6';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(8, 36);
    ctx.lineTo(6, 12);
    ctx.lineTo(20, 23);
    ctx.lineTo(32, 6);
    ctx.lineTo(44, 23);
    ctx.lineTo(58, 12);
    ctx.lineTo(56, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const [jx, jy] of [[18, 30], [32, 26], [46, 30]]) {
      ctx.beginPath(); ctx.arc(jx, jy, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    tex.refresh();
  }

  // 5) 霸主捕食锁定准星（金红双颚预警）
  {
    const s = 96, c = s / 2;
    const { tex, ctx } = canvas(scene, 'boss-feast-mark', s, s);
    ctx.strokeStyle = '#ff6b42';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.arc(c, c, 38, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffe07a';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 24, c + Math.sin(a) * 24);
      ctx.lineTo(c + Math.cos(a) * 44, c + Math.sin(a) * 44);
      ctx.stroke();
    }
    tex.refresh();
  }

  // 6) 反伤尖刺针
  {
    const w = 44, h = 18;
    const { tex, ctx } = canvas(scene, 'thorn-needle', w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#ff2a55');
    g.addColorStop(0.65, '#ff7b9c');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w - 2, h / 2);
    ctx.lineTo(12, 2);
    ctx.lineTo(18, h / 2);
    ctx.lineTo(12, h - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 120, 150, 0.7)';
    ctx.fillRect(2, h / 2 - 2, 14, 4);
    tex.refresh();
  }

  // 7) 三元属性反转干扰球
  {
    const s = 48, c = s / 2;
    const { tex, ctx } = canvas(scene, 'scramble-orb', s, s);
    const cols = ['#38e8ff', '#cf7aff', '#ffd84d'];
    for (let i = 0; i < 3; i++) {
      const a0 = (i / 3) * Math.PI * 2;
      const a1 = ((i + 1) / 3) * Math.PI * 2;
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, 18, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(c, c, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(c, c, 6, 0, Math.PI * 2); ctx.fill();
    tex.refresh();
  }

  // 8) 深渊浮雷牢笼节点
  {
    const s = 54, c = s / 2;
    const { tex, ctx } = canvas(scene, 'cage-mine', s, s);
    const rg = ctx.createRadialGradient(c, c, 4, c, c, 25);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.35, '#ff6088');
    rg.addColorStop(0.75, 'rgba(190, 62, 255, 0.55)');
    rg.addColorStop(1, 'rgba(190, 62, 255, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(c, c, 25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd4f0';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(c, c, 14, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 13, c + Math.sin(a) * 13);
      ctx.lineTo(c + Math.cos(a) * 21, c + Math.sin(a) * 21);
      ctx.stroke();
    }
    tex.refresh();
  }

  // 9) 纯白基底虹吸/猎食链接射线（按招式动态着色：猎食亮金橙 / 献祭电光紫，零重绘）
  {
    const w = 256, h = 28;
    const { tex, ctx } = canvas(scene, 'siphon-beam', w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.26, 'rgba(255, 255, 255, 0.82)');
    g.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.74, 'rgba(255, 255, 255, 0.82)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    tex.refresh();
  }
}
