import Phaser from 'phaser';
import { ARENA, ARENA_CX, ARENA_CY, FONT } from './config';
import { ELEMENT_META, ELEMENTS, ElementId } from './elements';
import type { SeaWorld } from './world';

export interface PearlChest {
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  opened: boolean;
  hitCd: number;
  phase: number;
  spr: Phaser.GameObjects.Image;
  glowSpr: Phaser.GameObjects.Image;
  barBg: Phaser.GameObjects.Image;
  barFill: Phaser.GameObjects.Image;
}

export type PickupKind = 'speed' | 'surge' | 'heal' | 'prism';

export interface WorldPickup {
  kind: PickupKind;
  element?: ElementId;
  x: number;
  y: number;
  radius: number;
  phase: number;
  collected: boolean;
  spr: Phaser.GameObjects.Image;
  badgeSpr?: Phaser.GameObjects.Image;
}

export interface WorldShrine {
  x: number;
  y: number;
  radius: number;
  state: 'idle' | 'active' | 'cleared';
  guardsRemaining: number;
  spr: Phaser.GameObjects.Image;
  ringSpr: Phaser.GameObjects.Image;
  hintTxt: Phaser.GameObjects.Text;
}

/**
 * 大地图探索交互物管理器：
 * - M5-1 珍珠宝箱（外围打破 → 触发额外肉鸽三选一）
 * - M5-2 4 种即时战术道具（涡流加速 / 狂涌气泡泉 / 生命珊瑚 / 元素棱镜）
 * - M5-3 深海挑战祭坛（主动冲刺激活 → 吞噬 2 条精英守卫 → 双倍进化奖励）
 */
export class PropManager {
  chests: PearlChest[] = [];
  pickups: WorldPickup[] = [];
  shrine: WorldShrine | null = null;
  private pickupRespawnT = 6;
  private t = 0;

  constructor(private scene: Phaser.Scene, private worldLayer: Phaser.GameObjects.Layer) {}

  spawnForStage(world: SeaWorld, extraChests = 0) {
    this.clear();
    this.pickupRespawnT = 6;

    // 1) 4 个珍珠宝箱（放在外围 4 个象限，鼓励探索危险区；「秘宝群落」航线可额外追加宝箱）
    const quadrants: [number, number][] = [
      [-1, -1], [1, -1], [-1, 1], [1, 1],
    ];
    for (let i = 0; i < quadrants.length; i++) {
      const [qx, qy] = quadrants[i];
      const pos = this.findSafePoint(
        world,
        ARENA_CX + qx * Phaser.Math.Between(620, 1180),
        ARENA_CY + qy * Phaser.Math.Between(420, 740),
        120,
      );
      this.createChest(pos.x, pos.y);
    }
    for (let e = 0; e < extraChests; e++) {
      const ang = (e * Math.PI) + Math.random() * 1.2;
      const pos = this.findSafePoint(
        world,
        ARENA_CX + Math.cos(ang) * Phaser.Math.Between(520, 1080),
        ARENA_CY + Math.sin(ang) * Phaser.Math.Between(360, 680),
        120,
      );
      this.createChest(pos.x, pos.y);
    }

    // 2) 1 座深海挑战祭坛（随机外围高价值点，远离玩家初始位置）
    const sAng = Math.random() * Math.PI * 2;
    const sPos = this.findSafePoint(
      world,
      ARENA_CX + Math.cos(sAng) * 1020,
      ARENA_CY + Math.sin(sAng) * 680,
      150,
    );
    this.createShrine(sPos.x, sPos.y);

    // 3) 7 个即时战术道具（含 3 枚三元素棱镜保证随时可找水晶切属性）
    const initKinds: { kind: PickupKind; elem?: ElementId }[] = [
      { kind: 'speed' },
      { kind: 'speed' },
      { kind: 'surge' },
      { kind: 'heal' },
      { kind: 'prism', elem: 'volt' },
      { kind: 'prism', elem: 'venom' },
      { kind: 'prism', elem: 'solar' },
    ];
    for (const item of initKinds) {
      this.spawnRandomPickup(world, item.kind, item.elem);
    }
  }

  private findSafePoint(world: SeaWorld, preferX: number, preferY: number, margin: number): { x: number; y: number } {
    for (let i = 0; i < 30; i++) {
      const x = Phaser.Math.Clamp(
        i === 0 ? preferX : preferX + Phaser.Math.Between(-240, 240),
        ARENA.x0 + 130,
        ARENA.x1 - 130,
      );
      const y = Phaser.Math.Clamp(
        i === 0 ? preferY : preferY + Phaser.Math.Between(-220, 220),
        ARENA.y0 + 130,
        ARENA.y1 - 130,
      );
      if (!world.isPositionClearOfRocks(x, y, margin)) continue;
      if (this.chests.some((c) => Math.hypot(c.x - x, c.y - y) < 260)) continue;
      if (this.shrine && Math.hypot(this.shrine.x - x, this.shrine.y - y) < 240) continue;
      return { x, y };
    }
    return {
      x: Phaser.Math.Clamp(preferX, ARENA.x0 + 150, ARENA.x1 - 150),
      y: Phaser.Math.Clamp(preferY, ARENA.y0 + 150, ARENA.y1 - 150),
    };
  }

  private createChest(x: number, y: number) {
    const glowSpr = this.scene.add.image(x, y, 'glow')
      .setDepth(8.8)
      .setTint(0xffd86b)
      .setScale(0.55)
      .setAlpha(0.28)
      .setBlendMode(Phaser.BlendModes.ADD);
    const spr = this.scene.add.image(x, y, 'prop-chest').setDepth(9.2).setScale(0.9);
    const barBg = this.scene.add.image(x, y - 48, 'enemy-bar-bg')
      .setDepth(15.1)
      .setTint(0x1f1404)
      .setDisplaySize(66, 9)
      .setVisible(false);
    const barFill = this.scene.add.image(x - 31, y - 48, 'enemy-bar-fill')
      .setDepth(15.2)
      .setOrigin(0, 0.5)
      .setTint(0xffd84d)
      .setScale(62 / 120, 1)
      .setVisible(false);
    this.worldLayer.add([glowSpr, spr, barBg, barFill]);

    this.chests.push({
      x, y, radius: 34, hp: 3, maxHp: 3, opened: false, hitCd: 0, phase: Math.random() * 6.28,
      spr, glowSpr, barBg, barFill,
    });
  }

  private createShrine(x: number, y: number) {
    const ringSpr = this.scene.add.image(x, y, 'fx-ring')
      .setDepth(8.6)
      .setTint(0xd49eff)
      .setScale(0.68)
      .setAlpha(0.45);
    const spr = this.scene.add.image(x, y, 'prop-shrine').setDepth(9.0).setScale(0.95);
    const hintTxt = this.scene.add.text(x, y - 74, '冲刺激活 · 深海祭坛（双倍词条）', {
      fontFamily: FONT, fontSize: '14px', color: '#f3d9ff', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(15.5).setStroke('#180828', 4).setVisible(false);
    this.worldLayer.add([ringSpr, spr, hintTxt]);

    this.shrine = {
      x, y, radius: 52, state: 'idle', guardsRemaining: 0, spr, ringSpr, hintTxt,
    };
  }

  spawnRandomPickup(world: SeaWorld, kind?: PickupKind, elem?: ElementId) {
    const pickedKind: PickupKind =
      kind ?? (['speed', 'surge', 'heal', 'prism'][Math.floor(Math.random() * 4)] as PickupKind);
    const element = pickedKind === 'prism' ? (elem ?? ELEMENTS[Math.floor(Math.random() * 3)]) : undefined;

    const ang = Math.random() * Math.PI * 2;
    const dist = pickedKind === 'heal'
      ? Phaser.Math.Between(280, 920)
      : Phaser.Math.Between(360, 1180);
    const pos = this.findSafePoint(
      world,
      ARENA_CX + Math.cos(ang) * dist,
      ARENA_CY + Math.sin(ang) * (dist * 0.68),
      80,
    );

    const texMap: Record<PickupKind, string> = {
      speed: 'prop-speed',
      surge: 'prop-surge',
      heal: 'prop-heal',
      prism: 'prop-prism',
    };
    const spr = this.scene.add.image(pos.x, pos.y, texMap[pickedKind]).setDepth(9.4).setScale(0.84);
    let badgeSpr: Phaser.GameObjects.Image | undefined;
    if (pickedKind === 'prism' && element) {
      spr.setTint(ELEMENT_META[element].tint);
      badgeSpr = this.scene.add.image(pos.x, pos.y, ELEMENT_META[element].tex).setDepth(9.5).setScale(0.42);
      this.worldLayer.add(badgeSpr);
    }
    this.worldLayer.add(spr);

    this.pickups.push({
      kind: pickedKind,
      element,
      x: pos.x,
      y: pos.y,
      radius: 26,
      phase: Math.random() * 6.28,
      collected: false,
      spr,
      badgeSpr,
    });
  }

  /** 损伤珍珠宝箱，返回是否在此刻被打开 */
  damageChest(c: PearlChest, dmg: number): boolean {
    if (c.opened || c.hitCd > 0) return false;
    c.hitCd = 0.08;
    c.hp = Math.max(0, c.hp - dmg);
    if (c.hp <= 0) {
      c.opened = true;
      c.spr.setVisible(false);
      c.glowSpr.setVisible(false);
      c.barBg.setVisible(false);
      c.barFill.setVisible(false);
      return true;
    }
    c.barBg.setVisible(true);
    c.barFill.setVisible(true);
    c.barFill.setCrop(0, 0, Math.max(2, Math.round(120 * (c.hp / c.maxHp))), 7);
    return false;
  }

  collectPickup(pk: WorldPickup) {
    pk.collected = true;
    pk.spr.setVisible(false);
    pk.badgeSpr?.setVisible(false);
  }

  update(dt: number, world: SeaWorld, px: number, py: number) {
    this.t += dt;

    for (const c of this.chests) {
      if (c.opened) continue;
      if (c.hitCd > 0) c.hitCd = Math.max(0, c.hitCd - dt);
      const bob = Math.sin(this.t * 2.8 + c.phase) * 4;
      c.spr.setY(c.y + bob);
      c.glowSpr.setY(c.y + bob).setAlpha(0.2 + 0.14 * Math.sin(this.t * 4 + c.phase));
    }

    let alivePickups = 0;
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      alivePickups++;
      const bob = Math.sin(this.t * 3.4 + pk.phase) * 5;
      pk.spr.setY(pk.y + bob);
      pk.spr.setScale(0.8 + 0.07 * Math.sin(this.t * 4.5 + pk.phase));
      if (pk.badgeSpr) pk.badgeSpr.setY(pk.y + bob);
    }

    // 持续补充场上战术道具（维持 6 个左右，补给节奏收紧），鼓励大地图循环探索
    this.pickupRespawnT -= dt;
    if (this.pickupRespawnT <= 0) {
      this.pickupRespawnT = 12.5;
      if (alivePickups < 6) this.spawnRandomPickup(world);
    }

    if (this.shrine) {
      const sh = this.shrine;
      if (sh.state === 'cleared') {
        sh.spr.setAlpha(0.28);
        sh.ringSpr.setVisible(false);
        sh.hintTxt.setVisible(false);
      } else {
        sh.spr.rotation += dt * (sh.state === 'active' ? 1.2 : 0.35);
        sh.ringSpr.setScale(0.65 + 0.14 * Math.sin(this.t * 4.5));
        sh.ringSpr.setTint(sh.state === 'active' ? 0xff70a6 : 0xd49eff);
        const near = Math.hypot(px - sh.x, py - sh.y) < 220;
        sh.hintTxt.setVisible(near && sh.state === 'idle');
      }
    }
  }

  clear() {
    for (const c of this.chests) {
      c.spr.destroy();
      c.glowSpr.destroy();
      c.barBg.destroy();
      c.barFill.destroy();
    }
    this.chests.length = 0;

    for (const pk of this.pickups) {
      pk.spr.destroy();
      pk.badgeSpr?.destroy();
    }
    this.pickups.length = 0;

    if (this.shrine) {
      this.shrine.spr.destroy();
      this.shrine.ringSpr.destroy();
      this.shrine.hintTxt.destroy();
      this.shrine = null;
    }
  }
}
