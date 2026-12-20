import Phaser from 'phaser';
import { ARENA, ARENA_CX, ARENA_CY } from './config';
import type { BiomeId, StageTheme } from './stages';

export interface RockObstacle {
  x: number;
  y: number;
  radius: number;
  spr: Phaser.GameObjects.Image;
}

export interface CurrentZone {
  x: number;
  y: number;
  length: number;
  halfWidth: number;
  angle: number;
  cos: number;
  sin: number;
  force: number;
  laneBg: Phaser.GameObjects.Rectangle;
  chevrons: { img: Phaser.GameObjects.Image; offset: number }[];
}

export type BiomeZoneKind = 'sun' | 'vent' | 'poison' | 'ice' | 'storm' | 'pylon';

export interface BiomeZone {
  kind: BiomeZoneKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  cycleT: number;
  /** 热泉 / 雷暴状态机：calm -> warn -> erupt */
  state: 'calm' | 'warn' | 'erupt';
  cooldown: number;
  spr: Phaser.GameObjects.Image;
}

export type SeaZone = 'shoal' | 'mid' | 'outer';

/**
 * 扩大海域（2800×1800）地形管理器：
 * - 海底礁石障碍（阻挡鱼身、水泡与弹幕，支持卡视角绕后 & 甲壳鱼撞石眩晕）
 * - 单向洋流加速带（穿行提速、甩开追兵、风筝霸主）
 * - S4 生态地图互动地貌（阳光光斑 / 间歇热泉 / 漂移毒云 / 极寒冰流 / 磁暴雷圈与充能晶柱）
 * 运行时 0 Graphics.clear()，仅变换预烘焙 Sprite。
 */
export class SeaWorld {
  rocks: RockObstacle[] = [];
  currents: CurrentZone[] = [];
  zones: BiomeZone[] = [];
  private layer: Phaser.GameObjects.Layer;
  private t = 0;

  constructor(private scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.layer = layer;
  }

  getZone(x: number, y: number): SeaZone {
    const d = Math.hypot(x - ARENA_CX, y - ARENA_CY);
    if (d < 520) return 'shoal';
    if (d < 980) return 'mid';
    return 'outer';
  }

  buildForStage(stageNum: number, theme: StageTheme, biomeId: BiomeId = 'coral', currentForceMul = 1) {
    this.clear();
    this.t = 0;

    // 1) 7 座分布均衡的海底礁石柱（留足中心出生区 380px 安全圈，避免卡死通道）
    const rockTemplates: [number, number, number][] = [
      [-640, -390, 74],
      [660, -370, 78],
      [-740, 340, 80],
      [690, 380, 72],
      [0, -590, 68],
      [-120, 560, 72],
      [1120, 20, 76],
    ];
    const jitterAngle = (stageNum - 1) * 0.65;
    const cosJ = Math.cos(jitterAngle);
    const sinJ = Math.sin(jitterAngle);

    for (let i = 0; i < rockTemplates.length; i++) {
      const [ox, oy, baseR] = rockTemplates[i];
      // 跨关轻微旋转偏移，保持每关地形新鲜但绝不封死路线
      const rx = i < 6 ? ox * cosJ - oy * sinJ * 0.55 : ox;
      const ry = i < 6 ? ox * sinJ * 0.35 + oy * cosJ : oy;
      const x = Phaser.Math.Clamp(ARENA_CX + rx, ARENA.x0 + 210, ARENA.x1 - 210);
      const y = Phaser.Math.Clamp(ARENA_CY + ry, ARENA.y0 + 190, ARENA.y1 - 190);
      if (Math.hypot(x - ARENA_CX, y - ARENA_CY) < 340) continue;

      const spr = this.scene.add.image(x, y, 'reef-pillar');
      spr.setDepth(8.5);
      // reef-pillar 内部实体半径约 70px
      spr.setScale(baseR / 70);
      spr.setFlipX((i+stageNum)%2 === 0).setRotation(0.21*Math.sin(i*1.7 + stageNum));
      spr.setTint(theme.decoTint === 0xffffff ? 0xdff5ff : theme.decoTint);
      this.layer.add(spr);
      this.rocks.push({ x, y, radius: baseR, spr });
    }

    // 2) 4 条单向环流加速带（形成顺时针高速环道，方便穿图与拉扯）
    const currentDefs: { x: number; y: number; len: number; hw: number; angle: number; force: number }[] = [
      { x: ARENA_CX - 340, y: ARENA_CY - 690, len: 560, hw: 56, angle: 0.06, force: 310 },
      { x: ARENA_CX + 1020, y: ARENA_CY - 120, len: 540, hw: 56, angle: Math.PI * 0.48, force: 310 },
      { x: ARENA_CX + 300, y: ARENA_CY + 680, len: 560, hw: 56, angle: Math.PI + 0.05, force: 310 },
      { x: ARENA_CX - 1030, y: ARENA_CY + 80, len: 540, hw: 56, angle: -Math.PI * 0.48, force: 310 },
    ];

    const cTint = theme.edgeTint;
    for (const def of currentDefs) {
      const laneBg = this.scene.add.rectangle(def.x, def.y, def.len, def.hw * 2, cTint, 0.09);
      laneBg.setRotation(def.angle);
      laneBg.setDepth(7.5);
      laneBg.setStrokeStyle(1.5, cTint, 0.22);
      this.layer.add(laneBg);

      const cos = Math.cos(def.angle);
      const sin = Math.sin(def.angle);
      const chevrons: { img: Phaser.GameObjects.Image; offset: number }[] = [];
      const count = 5;
      for (let i = 0; i < count; i++) {
        const offset = (i / count) * def.len;
        const img = this.scene.add.image(def.x, def.y, 'current-chevron');
        img.setDepth(7.7);
        img.setRotation(def.angle);
        img.setScale(0.72);
        img.setTint(cTint);
        img.setBlendMode(Phaser.BlendModes.ADD);
        this.layer.add(img);
        chevrons.push({ img, offset });
      }

      this.currents.push({
        x: def.x,
        y: def.y,
        length: def.len,
        halfWidth: def.hw,
        angle: def.angle,
        cos,
        sin,
        force: def.force * currentForceMul,
        laneBg,
        chevrons,
      });
    }

    // 3) S4 按生态海域生成专属互动地貌（零 Graphics.clear）
    this.buildBiomeZones(biomeId);
    this.update(0);
  }

  private addBiomeZone(
    kind: BiomeZoneKind,
    x: number,
    y: number,
    radius: number,
    tex: string,
    vx = 0,
    vy = 0,
    cycleOffset = 0,
  ) {
    const spr = this.scene.add.image(x, y, tex)
      .setDepth(kind === 'pylon' ? 9.1 : kind === 'poison' ? 8.7 : 7.8)
      .setScale(kind === 'pylon' ? 1.0 : (radius * 2) / 236)
      .setBlendMode(kind === 'poison' ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD)
      .setAlpha(kind === 'pylon' ? 0.94 : kind === 'poison' ? 0.78 : 0.64);
    this.layer.add(spr);
    this.zones.push({
      kind,
      x,
      y,
      vx,
      vy,
      radius,
      phase: Math.random() * 6.28,
      cycleT: cycleOffset,
      state: 'calm',
      cooldown: 0,
      spr,
    });
  }

  private buildBiomeZones(biomeId: BiomeId) {
    if (biomeId === 'coral') {
      const pts: [number, number][] = [[-360, -220], [410, 180], [-120, 360]];
      for (const [ox, oy] of pts) {
        this.addBiomeZone('sun', ARENA_CX + ox, ARENA_CY + oy, 145, 'zone-sun');
      }
    } else if (biomeId === 'thermal') {
      const pts: [number, number][] = [[-420, -240], [440, -210], [-360, 290], [380, 270]];
      pts.forEach(([ox, oy], i) => {
        this.addBiomeZone('vent', ARENA_CX + ox, ARENA_CY + oy, 125, 'zone-vent', 0, 0, i * 1.9);
      });
    } else if (biomeId === 'kelp') {
      const defs: [number, number, number, number][] = [
        [-480, -180, 34, 22],
        [460, 140, -30, 26],
        [40, -420, 26, -24],
      ];
      for (const [ox, oy, vx, vy] of defs) {
        this.addBiomeZone('poison', ARENA_CX + ox, ARENA_CY + oy, 138, 'zone-poison', vx, vy);
      }
    } else if (biomeId === 'glacial') {
      const pts: [number, number][] = [[-420, -120], [420, 120], [0, -390]];
      for (const [ox, oy] of pts) {
        this.addBiomeZone('ice', ARENA_CX + ox, ARENA_CY + oy, 148, 'zone-ice');
      }
    } else if (biomeId === 'abyss') {
      this.addBiomeZone('pylon', ARENA_CX - 480, ARENA_CY, 96, 'zone-pylon');
      this.addBiomeZone('pylon', ARENA_CX + 480, ARENA_CY, 96, 'zone-pylon');
      this.addBiomeZone('storm', ARENA_CX - 220, ARENA_CY - 290, 132, 'zone-storm', 0, 0, 0.5);
      this.addBiomeZone('storm', ARENA_CX + 260, ARENA_CY + 280, 132, 'zone-storm', 0, 0, 3.6);
    }
  }

  update(dt: number) {
    this.t += dt;
    for (const c of this.currents) {
      const halfLen = c.length * 0.5;
      for (const ch of c.chevrons) {
        ch.offset = (ch.offset + 210 * dt) % c.length;
        const localX = ch.offset - halfLen;
        ch.img.setPosition(c.x + c.cos * localX, c.y + c.sin * localX);
        // 首尾淡入淡出，无生硬截断
        const edgeFade = Math.min(ch.offset / 85, (c.length - ch.offset) / 85, 1);
        ch.img.setAlpha(0.42 * edgeFade);
      }
    }

    for (const z of this.zones) {
      if (z.cooldown > 0) z.cooldown = Math.max(0, z.cooldown - dt);

      if (z.kind === 'poison') {
        z.x += z.vx * dt;
        z.y += z.vy * dt;
        if (z.x < ARENA.x0 + 220 || z.x > ARENA.x1 - 220) z.vx = -z.vx;
        if (z.y < ARENA.y0 + 200 || z.y > ARENA.y1 - 200) z.vy = -z.vy;
        z.spr.setPosition(z.x, z.y);
        z.spr.setRotation(this.t * 0.35 + z.phase);
        z.spr.setAlpha(0.74 + 0.14 * Math.sin(this.t * 2.4 + z.phase));
      } else if (z.kind === 'sun') {
        const pulse = 1 + 0.06 * Math.sin(this.t * 2.1 + z.phase);
        z.spr.setScale(((z.radius * 2) / 236) * pulse).setAlpha(0.52 + 0.18 * Math.sin(this.t * 2.1 + z.phase));
      } else if (z.kind === 'ice') {
        z.spr.setRotation(this.t * 0.25 + z.phase).setAlpha(0.56 + 0.16 * Math.sin(this.t * 2.6 + z.phase));
      } else if (z.kind === 'pylon') {
        const ready = z.cooldown <= 0;
        z.spr
          .setScale(ready ? 1.04 + 0.06 * Math.sin(this.t * 5 + z.phase) : 0.9)
          .setAlpha(ready ? 0.95 : 0.56)
          .setTint(ready ? 0x9ef6ff : 0x628ea8);
      } else if (z.kind === 'vent') {
        z.cycleT = (z.cycleT + dt) % 7.2;
        if (z.cycleT < 5.6) {
          z.state = 'calm';
          z.spr.setTint(0xffb86b).setAlpha(0.42 + 0.14 * Math.sin(this.t * 3 + z.phase));
        } else if (z.cycleT < 6.8) {
          z.state = 'warn';
          z.spr.setTint(0xff4d42).setAlpha(0.45 + 0.45 * Math.sin(this.t * 26));
        } else {
          z.state = 'erupt';
          z.spr.setTint(0xffea8a).setAlpha(0.95);
        }
      } else if (z.kind === 'storm') {
        z.cycleT = (z.cycleT + dt) % 6.4;
        if (z.cycleT < 4.8) {
          z.state = 'calm';
          z.spr.setTint(0x6b88ff).setAlpha(0.28 + 0.08 * Math.sin(this.t * 3 + z.phase));
        } else if (z.cycleT < 6.1) {
          z.state = 'warn';
          z.spr.setTint(0x7ef2ff).setAlpha(0.45 + 0.45 * Math.sin(this.t * 28));
        } else {
          z.state = 'erupt';
          z.spr.setTint(0xffffff).setAlpha(0.96);
        }
      }
    }
  }

  isPositionClearOfRocks(x: number, y: number, margin: number): boolean {
    for (const r of this.rocks) {
      const minD = r.radius + margin;
      const dx = x - r.x;
      const dy = y - r.y;
      if (dx * dx + dy * dy < minD * minD) return false;
    }
    return true;
  }

  hitsAnyRock(x: number, y: number, radius: number): RockObstacle | null {
    for (const r of this.rocks) {
      const sum = r.radius + radius;
      const dx = x - r.x;
      const dy = y - r.y;
      if (dx * dx + dy * dy < sum * sum) return r;
    }
    return null;
  }

  resolveCircleVsRocks(x: number, y: number, radius: number): {
    x: number;
    y: number;
    hitRock: RockObstacle | null;
    nx: number;
    ny: number;
  } {
    let px = x;
    let py = y;
    let hitRock: RockObstacle | null = null;
    let nx = 0;
    let ny = 0;

    for (const r of this.rocks) {
      const dx = px - r.x;
      const dy = py - r.y;
      const minD = r.radius + radius;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2) || 0.001;
        const ux = dx / d;
        const uy = dy / d;
        px = r.x + ux * minD;
        py = r.y + uy * minD;
        hitRock = r;
        nx = ux;
        ny = uy;
      }
    }
    return { x: px, y: py, hitRock, nx, ny };
  }

  /** 返回该位置受到的洋流加速向量 */
  getCurrentForceAt(x: number, y: number): { fx: number; fy: number; inCurrent: boolean } {
    let fx = 0;
    let fy = 0;
    let inCurrent = false;
    for (const c of this.currents) {
      const dx = x - c.x;
      const dy = y - c.y;
      const localX = dx * c.cos + dy * c.sin;
      const localY = -dx * c.sin + dy * c.cos;
      if (Math.abs(localX) <= c.length * 0.5 && Math.abs(localY) <= c.halfWidth) {
        fx += c.cos * c.force;
        fy += c.sin * c.force;
        inCurrent = true;
      }
    }
    return { fx, fy, inCurrent };
  }

  /** 敌鱼绕石转向斥力：切线 + 径向，避免贴礁石抖动 */
  getObstacleAvoidance(x: number, y: number, radius: number, vx: number, vy: number): { ax: number; ay: number } {
    let ax = 0;
    let ay = 0;
    const margin = radius + 68;
    for (const r of this.rocks) {
      const dx = x - r.x;
      const dy = y - r.y;
      const avoidR = r.radius + margin;
      const d2 = dx * dx + dy * dy;
      if (d2 >= avoidR * avoidR) continue;
      const d = Math.sqrt(d2) || 1;
      const weight = (avoidR - d) / avoidR;
      const ux = dx / d;
      const uy = dy / d;
      // 选顺向切线方向滑过礁石
      const tx = -uy;
      const ty = ux;
      const sign = vx * tx + vy * ty >= 0 ? 1 : -1;
      ax += (ux * 1.1 + tx * sign * 0.9) * weight;
      ay += (uy * 1.1 + ty * sign * 0.9) * weight;
    }
    return { ax, ay };
  }

  /** 计算射线到最近海底礁石的距离（用于霸主扫射射线被礁石阻挡） */
  raycastRockDistance(ox: number, oy: number, angle: number, maxDist: number): number {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let best = maxDist;
    for (const r of this.rocks) {
      const dx = r.x - ox;
      const dy = r.y - oy;
      const proj = dx * cos + dy * sin;
      if (proj <= 0 || proj >= best) continue;
      const perp2 = dx * dx + dy * dy - proj * proj;
      const rr = r.radius * 0.94;
      if (perp2 >= rr * rr) continue;
      const hitD = proj - Math.sqrt(rr * rr - perp2);
      if (hitD > 0 && hitD < best) best = hitD;
    }
    return best;
  }

  clear() {
    for (const r of this.rocks) r.spr.destroy();
    this.rocks.length = 0;
    for (const c of this.currents) {
      c.laneBg.destroy();
      for (const ch of c.chevrons) ch.img.destroy();
    }
    this.currents.length = 0;
    for (const z of this.zones) z.spr.destroy();
    this.zones.length = 0;
  }
}
