import Phaser from 'phaser';
import { FishKind, FishState, SPECS } from './config';
import type { EliteAffix } from './difficulty';
import { ELEMENT_META, ElementId } from './elements';
import { TEX_LEN } from './art';
import type { RockObstacle } from './world';

export interface Fish {
  kind: FishKind;
  texKey: string;
  spr: Phaser.GameObjects.Image;
  /** 预烘焙零重绘附属 Sprite */
  ringSpr: Phaser.GameObjects.Image;
  elemSpr: Phaser.GameObjects.Image;
  affixSpr: Phaser.GameObjects.Image;
  barBgSpr: Phaser.GameObjects.Image;
  barFillSpr: Phaser.GameObjects.Image;
  teleConeSpr: Phaser.GameObjects.Image;
  teleRingSpr: Phaser.GameObjects.Image;
  alertSpr: Phaser.GameObjects.Image;
  eliteRingSpr: Phaser.GameObjects.Image;
  beamSpr: Phaser.GameObjects.Image | null;
  beamSpr2: Phaser.GameObjects.Image | null;
  bossShellSpr: Phaser.GameObjects.Image | null;
  bossCrownSpr: Phaser.GameObjects.Image | null;
  bossFeastMarkSpr: Phaser.GameObjects.Image | null;
  bossSiphonSprs: Phaser.GameObjects.Image[];

  element: ElementId;
  len: number;
  spawnLen: number;
  radius: number;
  vx: number;
  vy: number;
  speed: number;
  facing: number;
  state: FishState;
  timer: number;
  telegraphTotal: number;
  attackCd: number;
  contactCd: number;
  ramCd: number;
  interruptCd: number;

  /** M2 索敌与领地 */
  homeX: number;
  homeY: number;
  aggro: boolean;
  aggroLostT: number;
  lastSeenX: number;
  lastSeenY: number;
  alertT: number;
  preyTarget: Fish | null;

  /** 贴墙脱困与礁石绕行方向 */
  wallStallT: number;
  wallEscapeT: number;
  wallEscapeX: number;
  wallEscapeY: number;
  routeReef: RockObstacle | null;
  routeSide: number;

  /** M3 差异化游动 */
  flankSign: number;
  zigzagT: number;

  /** M4 专属招式与霸主二阶段 */
  lungeCombo: number;
  bossAction:
    | 'lunge'
    | 'charge'
    | 'nova'
    | 'spiral'
    | 'beam'
    | 'cross_beam'
    | 'homing_mines'
    | 'vortex'
    | 'barrage'
    | 'quake'
    | 'blink'
    | 'feast'
    | 'pack_roar'
    | 'thorn'
    | 'sacrifice'
    | 'cage'
    | 'scramble'
    | 'mirage';
  phase2Triggered: boolean;
  exposedT: number;

  /** 霸主独立血量池、无敌/反伤/免疫、双生分裂与吞鱼进化全套状态 */
  bossHp: number;
  bossMaxHp: number;
  bossHitChain: number;
  bossHitWinT: number;
  superArmorT: number;
  superArmorPopCd: number;
  lowHpEnrageTriggered: boolean;
  barrageLeft: number;
  barrageTickT: number;
  novaEchoT: number;
  chargeTrailT: number;
  comboFollowup: 'barrage' | null;

  /** Boss 全面升级字段（Phase B1–B4） */
  isSplitClone: boolean;
  hasSplit: boolean;
  bossTag: string;
  loneKingEnraged: boolean;
  isMirage: boolean;
  mirageLife: number;
  bossInvulnT: number;
  burstDmgAccum: number;
  burstWinT: number;
  burstGateCd: number;
  thornReflectT: number;
  thornCd: number;
  thornRetaliateCd: number;
  elemBarrierT: number;
  elemBarrierCd: number;
  elemBarrierHits: number;
  statusPurgeCd: number;
  overloadInvulnCd: number;
  bossEvoLevel: number;
  bossEvoExp: number;
  feastCd: number;
  feastTarget: Fish | null;
  bossFrenzyT: number;
  packRoarCd: number;
  blinkCd: number;
  blinkComboLeft: number;
  sacrificeCd: number;
  sacrificeTargets: Fish[];
  cageCd: number;
  scrambleCd: number;
  mirageCd: number;
  /** 受海皇号令强化的普通敌鱼计时 */
  empoweredT: number;

  /** R1 敌鱼 CC 递减与霸体反扑 + R2 进阶反制词缀状态 */
  ccCount: number;
  ccWinT: number;
  ccUnstoppableT: number;
  secondAffix: EliteAffix | null;
  affixCd: number;
  trailCd: number;
  blinkX: number;
  blinkY: number;

  /** P2 / P5 新招式与精英词缀 */
  mobbing: boolean;
  reflectCd: number;
  affix: EliteAffix | null;
  splitterTriggered: boolean;
  beamAngle: number;
  beamSweepDir: number;
  spiralAngle: number;
  spiralTickT: number;

  /** M5 祭坛精英守卫标记 */
  isShrineGuard: boolean;

  /** 酸蚀气泡状态（严格止步于可吞噬线，绝不致死） */
  acidT: number;
  acidRate: number;
  acidFxT: number;

  /** S2/S3 敌鱼受寒冰减速 & 特殊生态鱼专属字段 */
  slowT: number;
  slowMul: number;
  puffed: boolean;
  everPuffed: boolean;
  puffHits: number;
  despawnT: number;

  /** 育雏母鱼/幼鱼关联 */
  broodCd: number;
  broodParent: Fish | null;
  broodAge: number;

  wanderAngle: number;
  lockAngle: number;
  devourable: boolean;
  flash: number;
  tint: number;
  /** P4 挤压拉伸弹簧（振幅 + 已经过时间）与扑咬残影节拍 */
  squashAmp: number;
  squashT: number;
  ghostT: number;
  phase: number;
  swimPhase: number;
  summonCd: number;
  charge: boolean;
  dead: boolean;
}

export function fishScale(f: Fish) {
  return f.len / TEX_LEN[f.texKey];
}

/**
 * 侧视鱼贴图不整体旋转（转 180° 会肚皮朝天），改成「水平镜像 + 俯仰」：
 * 朝左时镜像，只把头部朝上/朝下压一个俯仰角，鱼永远正立。
 */
export function faceAngle(spr: Phaser.GameObjects.Image, angle: number) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const pitch = Phaser.Math.Clamp(Math.atan2(dy, Math.abs(dx)), -0.62, 0.62);
  spr.setFlipX(dx < 0);
  spr.setFlipY(false);
  spr.setRotation(dx < 0 ? -pitch : pitch);
}

export function makeFish(
  scene: Phaser.Scene,
  kind: FishKind,
  x: number,
  y: number,
  len: number,
  element: ElementId,
  depth = 10,
  texOverride?: string,
  worldLayer?: Phaser.GameObjects.Layer,
): Fish {
  const spec = SPECS[kind];
  const texKey = texOverride ?? spec.tex;
  const spr = scene.add.image(x, y, texKey);
  spr.setDepth(depth);
  spr.setScale(len / TEX_LEN[texKey]);
  spr.setAlpha(0);
  scene.tweens.add({ targets: spr, alpha: 1, duration: 280, ease: 'Sine.easeOut' });

  const ringSpr = scene.add.image(x, y, 'devour-ring').setDepth(depth + 0.4).setVisible(false);
  const elemSpr = scene.add.image(x, y, ELEMENT_META[element].tex).setDepth(depth + 0.6);
  const affixSpr = scene.add.image(x, y, 'affix-swift').setDepth(depth + 0.65).setVisible(false);
  const barBgSpr = scene.add.image(x, y, 'enemy-bar-bg').setDepth(15.2).setTint(0x0a222e).setAlpha(0.86).setVisible(false);
  const barFillSpr = scene.add.image(x, y, 'enemy-bar-fill').setDepth(15.3).setOrigin(0, 0.5).setVisible(false);
  const teleConeSpr = scene.add.image(x, y, 'telegraph-cone').setDepth(depth - 0.3).setOrigin(0, 0.5).setVisible(false);
  const teleRingSpr = scene.add.image(x, y, 'telegraph-ring').setDepth(depth - 0.25).setVisible(false);
  const alertSpr = scene.add.image(x, y, 'alert-icon').setDepth(15.5).setScale(0.7).setVisible(false);
  const eliteRingSpr = scene.add.image(x, y, 'elite-ring').setDepth(depth + 0.3).setVisible(false);
  const beamSpr = kind !== 'prey'
    ? scene.add.image(x, y, 'beam-warn').setDepth(depth - 0.15).setOrigin(0, 0.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false)
    : null;
  const beamSpr2 = kind === 'boss'
    ? scene.add.image(x, y, 'beam-warn').setDepth(depth - 0.15).setOrigin(0, 0.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false)
    : null;
  const bossShellSpr = kind === 'boss'
    ? scene.add.image(x, y, 'boss-invuln-dome').setDepth(depth + 0.48).setBlendMode(Phaser.BlendModes.ADD).setVisible(false)
    : null;
  const bossCrownSpr = kind === 'boss'
    ? scene.add.image(x, y, 'boss-evo-crown').setDepth(depth + 0.72).setVisible(false)
    : null;
  const bossFeastMarkSpr = kind === 'boss'
    ? scene.add.image(x, y, 'boss-feast-mark').setDepth(15.6).setVisible(false)
    : null;
  const bossSiphonSprs: Phaser.GameObjects.Image[] = [];
  if (kind === 'boss') {
    for (let k = 0; k < 3; k++) {
      bossSiphonSprs.push(
        scene.add.image(x, y, 'siphon-beam').setDepth(depth + 0.55).setOrigin(0, 0.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
      );
    }
  }

  const layerItems: Phaser.GameObjects.GameObject[] = [
    spr, ringSpr, elemSpr, affixSpr, barBgSpr, barFillSpr, teleConeSpr, teleRingSpr, alertSpr, eliteRingSpr,
  ];
  if (beamSpr) layerItems.push(beamSpr);
  if (beamSpr2) layerItems.push(beamSpr2);
  if (bossShellSpr) layerItems.push(bossShellSpr);
  if (bossCrownSpr) layerItems.push(bossCrownSpr);
  if (bossFeastMarkSpr) layerItems.push(bossFeastMarkSpr);
  if (bossSiphonSprs.length > 0) layerItems.push(...bossSiphonSprs);
  worldLayer?.add(layerItems);

  const initAngle = Math.random() * Math.PI * 2;
  return {
    kind,
    texKey,
    spr,
    ringSpr,
    elemSpr,
    affixSpr,
    barBgSpr,
    barFillSpr,
    teleConeSpr,
    teleRingSpr,
    alertSpr,
    eliteRingSpr,
    beamSpr,
    beamSpr2,
    bossShellSpr,
    bossCrownSpr,
    bossFeastMarkSpr,
    bossSiphonSprs,
    element,
    len,
    spawnLen: len,
    radius: len * 0.4,
    vx: Math.cos(initAngle) * spec.speed * 0.4,
    vy: Math.sin(initAngle) * spec.speed * 0.4,
    speed: spec.speed,
    facing: initAngle,
    state: kind === 'boss' ? 'recover' : 'wander',
    timer: 0,
    telegraphTotal: 1,
    attackCd: Phaser.Math.FloatBetween(0.6, 2.2),
    contactCd: 0,
    ramCd: 0,
    interruptCd: 0,
    homeX: x,
    homeY: y,
    aggro: kind === 'boss',
    aggroLostT: 0,
    lastSeenX: x,
    lastSeenY: y,
    alertT: 0,
    preyTarget: null,
    wallStallT: 0,
    wallEscapeT: 0,
    wallEscapeX: 0,
    wallEscapeY: 0,
    routeReef: null,
    routeSide: 1,
    flankSign: Math.random() < 0.5 ? 1 : -1,
    zigzagT: Phaser.Math.FloatBetween(0.5, 1.1),
    lungeCombo: 0,
    bossAction: 'lunge',
    phase2Triggered: false,
    exposedT: 0,
    bossHp: kind === 'boss' ? 3800 : 0,
    bossMaxHp: kind === 'boss' ? 3800 : 0,
    bossHitChain: 0,
    bossHitWinT: 0,
    superArmorT: kind === 'boss' ? 4.5 : 0,
    superArmorPopCd: 0,
    lowHpEnrageTriggered: false,
    barrageLeft: 0,
    barrageTickT: 0,
    novaEchoT: 0,
    chargeTrailT: 0,
    comboFollowup: null,
    isSplitClone: false,
    hasSplit: false,
    bossTag: '',
    loneKingEnraged: false,
    isMirage: false,
    mirageLife: 0,
    bossInvulnT: kind === 'boss' ? 2.0 : 0,
    burstDmgAccum: 0,
    burstWinT: 0,
    burstGateCd: 0,
    thornReflectT: 0,
    thornCd: 8.5,
    thornRetaliateCd: 0,
    elemBarrierT: 0,
    elemBarrierCd: 11.0,
    elemBarrierHits: 0,
    statusPurgeCd: 11.0,
    overloadInvulnCd: 14.0,
    bossEvoLevel: 0,
    bossEvoExp: 0,
    feastCd: 7.5,
    feastTarget: null,
    bossFrenzyT: 0,
    packRoarCd: 9.0,
    blinkCd: 6.5,
    blinkComboLeft: 0,
    sacrificeCd: 12.0,
    sacrificeTargets: [],
    cageCd: 13.0,
    scrambleCd: 11.0,
    mirageCd: 12.0,
    empoweredT: 0,
    ccCount: 0,
    ccWinT: 0,
    ccUnstoppableT: 0,
    secondAffix: null,
    affixCd: Phaser.Math.FloatBetween(1.4, 2.8),
    trailCd: 0.4,
    blinkX: x,
    blinkY: y,
    mobbing: false,
    reflectCd: 0,
    affix: null,
    splitterTriggered: false,
    beamAngle: 0,
    beamSweepDir: 1,
    spiralAngle: 0,
    spiralTickT: 0,
    isShrineGuard: false,
    acidT: 0,
    acidRate: 0,
    acidFxT: 0,
    slowT: 0,
    slowMul: 1,
    puffed: false,
    everPuffed: false,
    puffHits: 0,
    despawnT: kind === 'koi' ? 20 : 0,
    broodCd: Phaser.Math.FloatBetween(3.2, 4.8),
    broodParent: null,
    broodAge: 0,
    wanderAngle: initAngle,
    lockAngle: initAngle,
    devourable: false,
    flash: 0,
    tint: 0xffffff,
    squashAmp: 0,
    squashT: 9,
    ghostT: 0,
    swimPhase: Math.random() * Math.PI * 2,
    phase: Math.random() * 6.28,
    summonCd: 7,
    charge: false,
    dead: false,
  };
}

export function destroyFishSprites(f: Fish) {
  f.spr.destroy();
  f.ringSpr.destroy();
  f.elemSpr.destroy();
  f.affixSpr.destroy();
  f.barBgSpr.destroy();
  f.barFillSpr.destroy();
  f.teleConeSpr.destroy();
  f.teleRingSpr.destroy();
  f.alertSpr.destroy();
  f.eliteRingSpr.destroy();
  f.beamSpr?.destroy();
  f.beamSpr2?.destroy();
  f.bossShellSpr?.destroy();
  f.bossCrownSpr?.destroy();
  f.bossFeastMarkSpr?.destroy();
  for (const s of f.bossSiphonSprs) s.destroy();
}
