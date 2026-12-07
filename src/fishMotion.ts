import Phaser from 'phaser';
import { ARENA, SPECS } from './config';
import type { Fish } from './fish';
import type { RockObstacle, SeaWorld } from './world';

const clamp = Phaser.Math.Clamp;

export function canSwim(f: Fish): boolean {
  return f.state === 'wander' || f.state === 'flee' || f.state === 'chase';
}

/** 同一套半径感知转向给巡游、逃跑和追击用；保留墙边的切向速度。 */
export function steerToward(f: Fish, tx: number, ty: number, desiredSpeed: number, dt: number, turnScale = 1) {
  const x = f.spr.x;
  const y = f.spr.y;
  const r = f.radius;
  let dx = tx - x;
  let dy = ty - y;
  if (f.wallEscapeT > 0) {
    dx = f.wallEscapeX;
    dy = f.wallEscapeY;
  }
  const len = Math.hypot(dx, dy);
  if (len < 0.01) return;
  dx /= len;
  dy /= len;

  const band = 54 + r * 0.35;
  const influence = (gap: number) => Math.max(0, 1 - Math.max(0, gap) / band) ** 2;
  const left = influence(x - ARENA.x0 - r);
  const right = influence(ARENA.x1 - r - x);
  const top = influence(y - ARENA.y0 - r);
  const bottom = influence(ARENA.y1 - r - y);
  if (left > 0) dx = Math.max(dx * (1 - left), left * 0.68);
  if (right > 0) dx = Math.min(dx * (1 - right), -right * 0.68);
  if (top > 0) dy = Math.max(dy * (1 - top), top * 0.68);
  if (bottom > 0) dy = Math.min(dy * (1 - bottom), -bottom * 0.68);

  const affixTurn = f.affix === 'swift' ? 1.35 : 1;
  const turnRate = SPECS[f.kind].turnRate * turnScale * affixTurn;
  const maxTurn = (f.wallEscapeT > 0 ? Math.max(7, turnRate) : turnRate) * dt;
  const diff = Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - f.facing);
  f.facing = Phaser.Math.Angle.Wrap(f.facing + clamp(diff, -maxTurn, maxTurn));

  const blend = 1 - Math.exp(-5.2 * dt);
  f.vx += (Math.cos(f.facing) * desiredSpeed - f.vx) * blend;
  f.vy += (Math.sin(f.facing) * desiredSpeed - f.vy) * blend;
}

/**只移除撞墙方向的速度。贴墙低位移持续一小段时间才触发脱困。 */
export function constrainFishToArena(f: Fish, fromX: number, fromY: number, dt: number) {
  const r = f.radius;
  const minX = ARENA.x0 + r, maxX = ARENA.x1 - r;
  const minY = ARENA.y0 + r, maxY = ARENA.y1 - r;
  f.spr.x = clamp(f.spr.x, minX, maxX);
  f.spr.y = clamp(f.spr.y, minY, maxY);
  if (f.spr.x <= minX) f.vx = Math.max(0, f.vx);
  if (f.spr.x >= maxX) f.vx = Math.min(0, f.vx);
  if (f.spr.y <= minY) f.vy = Math.max(0, f.vy);
  if (f.spr.y >= maxY) f.vy = Math.min(0, f.vy);

  f.wallEscapeT = Math.max(0, f.wallEscapeT - dt);
  if (!canSwim(f) || f.wallEscapeT > 0) {
    f.wallStallT = 0;
    return;
  }
  // 连续被鱼群推住时，离硬边界还有几像素也可能卡住。
  const wallProximity = 22;
  const nx = f.spr.x <= minX + wallProximity ? 1 : f.spr.x >= maxX - wallProximity ? -1 : 0;
  const ny = f.spr.y <= minY + wallProximity ? 1 : f.spr.y >= maxY - wallProximity ? -1 : 0;
  const progress = Math.hypot(f.spr.x - fromX, f.spr.y - fromY);
  f.wallStallT = (nx || ny) && progress < f.speed * 0.22 * dt
    ? f.wallStallT + dt
    : Math.max(0, f.wallStallT - dt * 3);
  if (f.wallStallT < 0.18) return;

  f.wallStallT = 0;
  f.wallEscapeT = 0.86;
  f.wallEscapeX = nx || f.flankSign * 0.45;
  f.wallEscapeY = ny || f.flankSign * 0.45;
  f.wanderAngle = Math.atan2(f.wallEscapeY, f.wallEscapeX);
}

/** 检测整条线段；clearance 为鱼身绕行时预留的宽度。 */
export function blockingReef(world: SeaWorld, x: number, y: number, tx: number, ty: number, clearance = 0): RockObstacle | null {
  const dx = tx - x, dy = ty - y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.01) return null;
  let best = Infinity;
  let obstacle: RockObstacle | null = null;
  for (const rock of world.rocks) {
    const cx = rock.x - x, cy = rock.y - y;
    const along = clamp((cx * dx + cy * dy) / lenSq, 0, 1);
    const ex = cx - dx * along, ey = cy - dy * along;
    const r = rock.radius + clearance;
    if (ex * ex + ey * ey >= r * r) continue;
    const distanceSq = cx * cx + cy * cy;
    if (distanceSq < best) {
      best = distanceSq;
      obstacle = rock;
    }
  }
  return obstacle;
}

/** 当前路线上有礁石就绕到一侧，记住绕行方向直到直线泳道再次畅通。 */
export function steerAroundReefs(world: SeaWorld, f: Fish, tx: number, ty: number, speed: number, dt: number, turnScale = 1) {
  const pad = f.radius + 4;
  const minX = ARENA.x0 + pad, maxX = ARENA.x1 - pad;
  const minY = ARENA.y0 + pad, maxY = ARENA.y1 - pad;
  tx = clamp(tx, minX, maxX);
  ty = clamp(ty, minY, maxY);
  const x = f.spr.x, y = f.spr.y;
  const clearance = f.radius * 0.82 + 14;
  const rock = f.wallEscapeT > 0 ? null : blockingReef(world, x, y, tx, ty, clearance);
  if (!rock) {
    f.routeReef = null;
    steerToward(f, tx, ty, speed, dt, turnScale);
    return;
  }

  const radialX = x - rock.x, radialY = y - rock.y;
  const radialDist = Math.hypot(radialX, radialY);
  const radial = radialDist > 0.01 ? Math.atan2(radialY, radialX) : f.facing;
  const safeR = rock.radius + clearance;
  const orbit = safeR + 30;
  if (rock !== f.routeReef) {
    f.routeReef = rock;
    let best = Infinity;
    for (const side of [-1, 1]) {
      const a = radial + side * 0.83;
      const wx = rock.x + Math.cos(a) * orbit, wy = rock.y + Math.sin(a) * orbit;
      const wallPenalty = Math.hypot(wx - clamp(wx, minX, maxX), wy - clamp(wy, minY, maxY));
      const score = Math.hypot(tx - wx, ty - wy) + wallPenalty * 5 + (side === f.flankSign ? 0 : 8);
      if (score < best) {
        best = score;
        f.routeSide = side;
      }
    }
  }

  const a = radial + f.routeSide * 0.83;
  let wx = rock.x + Math.cos(a) * orbit, wy = rock.y + Math.sin(a) * orbit;
  if (radialDist < safeR + 18) {
    // 擦到礁石时沿切线并稍向外游，避免路径的弦切进碰撞圈。
    const nx = Math.cos(radial), ny = Math.sin(radial);
    const inward = (wx - x) * nx + (wy - y) * ny;
    const push = Math.max(0, (safeR + 18 - radialDist) * 0.8 - inward);
    wx += nx * push;
    wy += ny * push;
  }
  steerToward(f, clamp(wx, minX, maxX), clamp(wy, minY, maxY), speed, dt, turnScale);
}
