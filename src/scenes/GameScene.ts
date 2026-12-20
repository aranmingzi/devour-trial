import { swimFrame } from '../fishArt';
import Phaser from 'phaser';
import {
  ARENA, ARENA_CY, ARENA_CX, BUBBLE, CAPS, FONT, GROWTH, H, MAX_ACTIVE_SPECIAL_FISH, PLAYER, SPECIAL_FISH_KINDS, SPECS, UNLOCK, W, WORLD_H, WORLD_W,
  FishKind, SpecialFishKind, isSpecialFish,
} from '../config';
import { TEX_LEN } from '../art';
import { Backdrop } from '../backdrop';
import { Fx } from '../fx';
import { sfx } from '../sfx';
import { Fish, destroyFishSprites, faceAngle, fishScale, makeFish } from '../fish';
import { BUFF_MAP, BuildManager } from '../buffs';
import { CombatHost, PlayerStats } from '../stats';
import { DomOverlay, DraftChoice, MarketItemId, MarketOffer } from '../overlay';
import { ELEMENT_META, ELEMENTS, ElementId, counterOf, doesCounter, randomElement } from '../elements';
import {
  BiomeId,
  PORTAL_BONUSES,
  PortalBonusId,
  StageConfig,
  getStageConfig,
  rollRouteOptions,
} from '../stages';
import { MilestoneDef, SpeciesDef, meta } from '../meta';
import { SeaWorld } from '../world';
import { SonarMinimap } from '../minimap';
import { PearlChest, PropManager, WorldPickup } from '../props';
import {
  DifficultyConfig,
  ELITE_AFFIXES,
  EliteAffix,
  THREAT_TIERS,
  ThreatTierInfo,
  getDifficulty,
  getStageAffixPool,
} from '../difficulty';
import {
  AiHost,
  HazardKind,
  applySteeringForces,
  buildAffixHitFx,
  canCallPack,
  canPursuePlayer,
  getBossEvoMetrics,
  getBossRageMetrics,
  hasAffix,
  isBossInvulnerable,
  isBossSuperArmor,
  isEnemyCcUnstoppable,
  isTelegraphState,
  markPlayerTarget,
  updateBossAI,
  updateNormalFishAI,
} from '../ai';
import { canSwim, constrainFishToArena, steerAroundReefs } from '../fishMotion';
import { HitEffects, PlayerStatusManager } from '../status';
import { SPECIAL_FISH_META, applySpecialFishEffect } from '../specialFish';

interface PlayerState {
  x: number; y: number;
  len: number; targetLen: number;
  vx: number; vy: number;
  facing: number;
  hp: number; maxHp: number;
  dashT: number; dashCd: number; dashDir: number;
  stun: number; invuln: number; bubbleCd: number;
  element: ElementId;
  elemFlashT: number;
  speedBoostT: number;
  speedBoostMul: number;
  /** M5 探索道具与状态效果 */
  currentBuffT: number;
  surgeBuffT: number;
  slowT: number;
}

interface Bubble {
  img: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
  lifeTotal: number;
  radius: number;
  knockback: number;
  shrinkMul: number;
  pierceLeft: number;
  hitIds: Set<Fish>;
  boomerangDone: boolean;
  omniCounter: boolean;
  isMega: boolean;
  active: boolean;
}

interface HazardOrb {
  img: Phaser.GameObjects.Image;
  kind: HazardKind;
  vx: number;
  vy: number;
  life: number;
  radius: number;
  dmg: number;
  fxExtra?: HitEffects;
  active: boolean;
}

interface BossStrikeZone {
  ring: Phaser.GameObjects.Image;
  core: Phaser.GameObjects.Image;
  x: number;
  y: number;
  radius: number;
  fuse: number;
  fuseTotal: number;
  dmg: number;
  active: boolean;
}

interface PendingDraft {
  kicker: string;
  title: string;
  subtitle: string;
}

interface PearlOrb {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  life: number;
  phase: number;
  active: boolean;
}

type BountyKind = 'special_fish' | 'chests' | 'combo8' | 'elites' | 'shrine';

interface StageBounty {
  kind: BountyKind;
  label: string;
  target: number;
  progress: number;
  done: boolean;
  rewardPearls: number;
}

const DEPTH = { fish: 10, boss: 11, hazard: 12.5, bubble: 13, player: 14, overlay: 15 };
/** 连击窗口（秒）：窗口内继续吞噬 / 打断 / 弱点命中 / 破甲即可续连 */
const COMBO_WINDOW = 3.5;
/** 顿帧期间世界时间流速 */
const HITSTOP_TIMESCALE = 0.06;

export class GameScene extends Phaser.Scene implements CombatHost, AiHost {
  // 双摄像机 + 双图层架构：worldCam 平滑跟随与体型缩放，uiCam 永远锁定 1280×720 不缩放不抖动
  private worldCam!: Phaser.Cameras.Scene2D.Camera;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private worldLayer!: Phaser.GameObjects.Layer;
  private uiLayer!: Phaser.GameObjects.Layer;

  private bg!: Backdrop;
  fx!: Fx;
  world!: SeaWorld;
  props!: PropManager;
  minimap!: SonarMinimap;
  overlay!: DomOverlay;
  build = new BuildManager();

  private playerSpr!: Phaser.GameObjects.Image;
  playerElemSpr!: Phaser.GameObjects.Image;
  private playerLight!: Phaser.GameObjects.Image;
  private playerMarker!: Phaser.GameObjects.Triangle;
  private playerRangeSpr!: Phaser.GameObjects.Image;
  private frenzyRingSpr!: Phaser.GameObjects.Image;
  private stunHaloSpr!: Phaser.GameObjects.Image;
  private shieldRingSpr!: Phaser.GameObjects.Image;
  private inkVigSpr!: Phaser.GameObjects.Image;
  private reticleSpr!: Phaser.GameObjects.Image;

  private lowHp!: Phaser.GameObjects.Rectangle;
  private dmgFlash!: Phaser.GameObjects.Rectangle;

  private hpBarFill!: Phaser.GameObjects.Image;
  private sizeBarFill!: Phaser.GameObjects.Image;
  private dashBarFill!: Phaser.GameObjects.Image;
  private frenzyBarFill!: Phaser.GameObjects.Image;
  private frenzyTxt!: Phaser.GameObjects.Text;
  private pearlTxt!: Phaser.GameObjects.Text;
  private bountyBg!: Phaser.GameObjects.Rectangle;
  private bountyTxt!: Phaser.GameObjects.Text;
  private bossHudContainer!: Phaser.GameObjects.Container;
  private bossBarBg1!: Phaser.GameObjects.Rectangle;
  private bossBarFill!: Phaser.GameObjects.Image;
  private bossBarBg2!: Phaser.GameObjects.Rectangle;
  private bossBarFill2!: Phaser.GameObjects.Image;
  private bossLabel2!: Phaser.GameObjects.Text;
  private elemHudIcon!: Phaser.GameObjects.Image;
  private elemHudLabel!: Phaser.GameObjects.Text;
  private elemHudCounter!: Phaser.GameObjects.Text;
  private stageBadgeT!: Phaser.GameObjects.Text;
  private pressureBadgeT!: Phaser.GameObjects.Text;
  private statusBuffT!: Phaser.GameObjects.Text;
  private statusDebuffT!: Phaser.GameObjects.Text;
  private mapBuffBox!: Phaser.GameObjects.Container;
  private mapBuffTxt!: Phaser.GameObjects.Text;
  private mapBuffBg!: Phaser.GameObjects.Rectangle;
  private threatTxt!: Phaser.GameObjects.Text;

  difficulty: DifficultyConfig = getDifficulty();
  status = new PlayerStatusManager();
  threatTimer = 0;
  threatTier = 0;
  bloodScentT = 0;
  private poisonFxT = 0;
  /** S4 生态地图地貌互动状态 */
  private poisonZoneExposure = 0;
  private sunHealFxT = 0;
  private starveTimer = 0;
  private inIceZone = false;
  private pressureActive = false;

  p!: PlayerState;
  fish: Fish[] = [];
  bubbles: Bubble[] = [];
  private freeBubbles: Bubble[] = [];
  hazards: HazardOrb[] = [];
  private freeHazards: HazardOrb[] = [];
  bossStrikes: BossStrikeZone[] = [];
  private freeBossStrikes: BossStrikeZone[] = [];
  pearls: PearlOrb[] = [];
  private freePearls: PearlOrb[] = [];
  /** 多霸主列表（支持 50% 双生分裂，保留 boss 兼容访问器） */
  bosses: Fish[] = [];
  get boss(): Fish | null { return this.bosses[0] ?? null; }
  set boss(v: Fish | null) { this.bosses = v ? [v] : []; }

  species: SpeciesDef = meta.getSelectedSpecies();
  stageNum = 1;
  stageCfg: StageConfig = getStageConfig(1);
  visitedBiomes: BiomeId[] = [];
  activePortalBonus: PortalBonusId | null = null;
  moltStage = 0;
  endlessMode = false;
  private victorySettled = false;
  milestoneIdx = 0;
  private pendingDrafts: PendingDraft[] = [];

  /** Game Loop 经济、狂食暴走与动态海域悬赏 */
  runPearls = 0;
  totalRunPearls = 0;
  elitesEaten = 0;
  bossesDevoured = 0;
  frenzyCharge = 0;
  frenzyT = 0;
  frenzyMaxT = 5.5;
  private frenzyExtUsed = 0;
  private frenzyTriggers = 0;
  private frenzyIdleT = 0;
  private pearlPitchT = 0;
  private pearlChain = 0;
  private elemShiftHasteT = 0;
  stageBounty!: StageBounty;
  private goldenSchoolTriggered = false;
  private nextStageBonusShield = 0;
  private nextStageFrenzyBoost = false;

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private wasRight = false;
  private hasPointer = false;
  private dashBuf = 0;

  private elapsed = 0;
  score = 0;
  eaten = 0;
  private hitstop = 0;
  private spawnT = 0.5;
  private hintCd = 0;
  private armorHintCd = 0;
  private dashTrailT = 0;
  /** R1 冲刺连续疲劳（1.6s 内连冲无敌帧逐次递减，防空格永动无敌） */
  dashInvulnT = 0;
  dashChainCount = 0;
  dashChainWinT = 0;
  /** R4-R5 66卡池运行时状态 */
  private shotCount = 0;
  private sinceFireT = 0;
  private sinceDamagedT = 99;
  eliteBountyStacks = 0;
  private frostAcidNovaCd = 0;
  private predatorFrenzyT = 0;
  private predatorFrenzyBonus = 0;
  private coralShieldCd = 0;
  private outOfCombatT = 0;
  private crisisRescueUsed = false;

  // P4 打击手感：连击狂热 / 挤压拉伸 / 真白闪 / 暴击微顿帧节流
  combo = 0;
  comboBest = 0;
  private comboT = 0;
  private comboTier = 0;
  private comboHitCd = 0;
  private critFxCd = 0;
  private critPopCd = 0;
  private pSquashAmp = 0;
  private pSquashT = 9;
  private pGulpAmp = 0;
  private pGulpT = 9;
  pFlashT = 0;
  private comboTxt!: Phaser.GameObjects.Text;
  private comboSubTxt!: Phaser.GameObjects.Text;
  private comboBarFill!: Phaser.GameObjects.Image;
  over = false;
  won = false;
  paused = false;
  bossActive = false;
  bossDefeated = false;

  private hpT!: Phaser.GameObjects.Text;
  private sizeT!: Phaser.GameObjects.Text;
  private scoreT!: Phaser.GameObjects.Text;
  private eatenT!: Phaser.GameObjects.Text;
  private timeT!: Phaser.GameObjects.Text;
  private dashTxt!: Phaser.GameObjects.Text;
  private bossLabel!: Phaser.GameObjects.Text;
  private bossStatus!: Phaser.GameObjects.Text;
  private bannerT!: Phaser.GameObjects.Text;

  private lastHp = '';
  private lastSize = '';
  private lastScore = '';
  private lastEaten = '';
  private lastPearlStr = '';
  private lastFrenzyStr = '';
  private lastBountyStr = '';
  private lastTime = '';
  private lastDash = '';
  private lastStatus = '';
  private lastDebuffStatus = '';
  private lastThreat = '';
  private lastBossLine1 = '';
  private lastBossLine2 = '';
  private lastBossStatusStr = '';
  private lastBossStatusColor = '';
  private bossLabelRefreshT = 0;
  private lastTwinMode = -1;
  private lastElem: ElementId | null = null;

  private finPhase = 0;
  private resultBox: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Game');
  }

  // ---------------------------------------------------------------- CombatHost & AiHost 接口

  get stats(): PlayerStats { return this.build.stats; }
  get threat(): ThreatTierInfo { return THREAT_TIERS[this.threatTier]; }
  get maxAttackTokens(): number {
    return this.difficulty.baseTokenCap + this.threat.bonusTokens + this.stageCfg.extraAttackTokens;
  }
  get isPlayerDashInvuln(): boolean { return this.dashInvulnT > 0; }
  get tauntActive(): boolean { return this.status.tauntT > 0; }
  get playerX() { return this.p.x; }
  get playerY() { return this.p.y; }
  get playerFacing() { return this.p.facing; }
  get playerElement() { return this.p.element; }

  get perf() {
    return {
      fps: Math.round(this.game.loop.actualFps),
      graphicsClearsPerFrame: 0,
      worldSize: `${ARENA.x1 - ARENA.x0}x${ARENA.y1 - ARENA.y0}`,
      camZoom: +this.worldCam.zoom.toFixed(3),
      activeBubbles: this.bubbles.length,
      pooledBubbles: this.freeBubbles.length,
      activeHazards: this.hazards.length,
      pooledHazards: this.freeHazards.length,
      activeParticles: this.fx.activeParticles,
      pooledParticles: this.fx.pooledParticles,
      activeRings: this.fx.activeRings,
      pooledRings: this.fx.pooledRings,
      activeGhosts: this.fx.activeGhosts,
      pooledGhosts: this.fx.pooledGhosts,
      fishCount: this.fish.length,
      rocksCount: this.world.rocks.length,
      currentsCount: this.world.currents.length,
      chestsOpen: this.props.chests.filter((c) => c.opened).length,
      chestsTotal: this.props.chests.length,
      pickupsAlive: this.props.pickups.filter((pk) => !pk.collected).length,
      shrineState: this.props.shrine?.state ?? 'none',
      stageNum: this.stageNum,
      biomeId: this.stageCfg.biomeId,
      mapBuffName: this.stageCfg.mapBuff.buffName,
      zonesCount: this.world.zones.length,
      buffCount: this.build.getActiveList().reduce((sum, e) => sum + e.stacks, 0),
    };
  }

  shakeCamera(ms: number, intensity: number) {
    this.worldCam.shake(ms, intensity);
  }

  /**
   * 方向性镜头推力（Vlambeer 式 Camera Kick）：直接把镜头沿冲击矢量推开，
   * 下一帧起由跟随 lerp（0.12/帧）自动弹性回归，形成“猛推 → 缓回”的冲撑感。
   */
  kickCamera(angle: number, power: number) {
    this.worldCam.scrollX += Math.cos(angle) * power;
    this.worldCam.scrollY += Math.sin(angle) * power;
  }

  addHitstop(sec: number) {
    this.hitstop = Math.max(this.hitstop, sec);
  }

  /** P2 巨兽漩涡吸力拉扯玩家（尊重礁石与海域边界） */
  pullPlayer(dx: number, dy: number) {
    const p = this.p;
    const hit = this.world.resolveCircleVsRocks(p.x + dx, p.y + dy, p.len * PLAYER.radiusFactor * 1.15);
    const r = p.len * PLAYER.radiusFactor * 1.45;
    p.x = Phaser.Math.Clamp(hit.x, ARENA.x0 + r, ARENA.x1 - r);
    p.y = Phaser.Math.Clamp(hit.y, ARENA.y0 + r, ARENA.y1 - r);
  }

  /**只唤醒事件附近能支援的鱼；响应者不会把呼援继续广播到全图。 */
  alertPack(src: Fish, radius: number) {
    const r2 = radius * radius;
    let called = 0;
    for (const o of this.fish) {
      if (o === src || o.dead || o.aggro || (!canCallPack(o) && o.kind !== 'silver') || !canPursuePlayer(o)) continue;
      const dx = o.spr.x - src.spr.x, dy = o.spr.y - src.spr.y;
      const reach = SPECS[o.kind].leashRange + 170;
      const px = o.spr.x - this.p.x, py = o.spr.y - this.p.y;
      if (dx * dx + dy * dy <= r2 && px * px + py * py <= reach * reach) {
        markPlayerTarget(this, o);
        called++;
      }
    }
    if (called > 0) {
      this.fx.ring(src.spr.x, src.spr.y, src.radius * 0.7, radius * 0.55, 0xff9f45, 340);
      sfx.packCall();
    }
  }

  /** 受击挤压拉伸：叠加到当前尚未衰减完的弹簧振幅上 */
  squashFish(f: Fish, amp: number) {
    const cur = f.squashAmp * Math.exp(-f.squashT * 13);
    f.squashAmp = Math.min(1.3, Math.max(amp, cur + amp * 0.35));
    f.squashT = 0;
  }

  private squashPlayer(amp: number) {
    const cur = this.pSquashAmp * Math.exp(-this.pSquashT * 12);
    this.pSquashAmp = Math.min(1.2, Math.max(amp, cur));
    this.pSquashT = 0;
  }

  /** 连击音高：每 +1 连击升半音，12 连封顶（高八度） */
  get comboPitch() {
    return Math.pow(2, Math.min(Math.max(0, this.combo - 1), 12) / 12);
  }

  /** 连击得分倍率：每连 +5%，连击狂热 Lv.2 额外 +30% */
  get comboScoreMul() {
    const base = 1 + Math.min(Math.max(0, this.combo - 1), 15) * 0.05;
    return this.combo >= 2 ? base * (1 + this.stats.comboScoreBonus) : base;
  }

  private isCrisisActive(): boolean {
    return this.stats.crisisThreshold > 0 && this.p && this.p.hp / Math.max(1, this.p.maxHp) < this.stats.crisisThreshold;
  }

  bumpCombo(label: string) {
    this.combo++;
    this.comboT = COMBO_WINDOW + this.stats.comboWindowBonus;
    this.comboBest = Math.max(this.comboBest, this.combo);
    sfx.comboTick(this.combo);

    const tier = this.combo >= 20 ? 4 : this.combo >= 15 ? 3 : this.combo >= 10 ? 2 : this.combo >= 5 ? 1 : 0;
    const color = ['#7ef2ff', '#ffe066', '#ffab4d', '#ff6f91', '#ff5df2'][tier];
    if (tier > this.comboTier) {
      this.comboTier = tier;
      sfx.comboFrenzy(tier);
      const p = this.p;
      const tierName = ['', '狂热', '怒涛', '噩潮', '深渊狂宴'][tier];
      this.fx.pop(p.x, p.y - p.len * 0.7 - 20, `${tierName} ×${this.combo}！`, color, 26);
      this.fx.ring(p.x, p.y, p.len * 0.4, p.len * 1.8, Phaser.Display.Color.HexStringToColor(color).color, 460);
    }

    if (this.combo >= 12) {
      this.notifyMilestone(meta.unlockMilestone('combo_12'));
    }
    if (this.stageBounty && !this.stageBounty.done && this.stageBounty.kind === 'combo8') {
      this.advanceBounty(this.combo, true);
    }

    if (this.combo >= 2) {
      this.comboTxt.setText(`×${this.combo} 连击`).setColor(color).setAlpha(1);
      this.comboSubTxt.setText(`${label} · 得分 ×${this.comboScoreMul.toFixed(2)}`).setAlpha(0.9);
      this.comboBarFill.setTint(Phaser.Display.Color.HexStringToColor(color).color).setAlpha(0.95);
      this.tweens.killTweensOf([this.comboTxt, this.comboSubTxt, this.comboBarFill]);
      this.comboTxt.setScale(1.5);
      this.tweens.add({ targets: this.comboTxt, scale: 1, duration: 240, ease: 'Back.easeOut' });
    }
  }

  private endCombo(broken: boolean) {
    if (broken && this.combo >= 3) {
      sfx.comboBreak();
      this.fx.pop(this.p.x, this.p.y - this.p.len * 0.7 - 34, `连击中断 ×${this.combo}`, '#ff9fb4', 17);
    }
    this.combo = 0;
    this.comboT = 0;
    this.comboTier = 0;
    if (this.comboTxt) {
      this.tweens.killTweensOf([this.comboTxt, this.comboSubTxt, this.comboBarFill]);
      this.tweens.add({ targets: [this.comboTxt, this.comboSubTxt, this.comboBarFill], alpha: 0, duration: 260 });
    }
  }

  private updateCombo(dt: number) {
    this.comboHitCd = Math.max(0, this.comboHitCd - dt);
    this.critFxCd = Math.max(0, this.critFxCd - dt);
    this.critPopCd = Math.max(0, this.critPopCd - dt);
    if (this.comboT <= 0) return;
    this.comboT -= dt;
    if (this.comboT <= 0) {
      this.endCombo(false);
      return;
    }
    const maxWin = COMBO_WINDOW + this.stats.comboWindowBonus;
    const ratio = Phaser.Math.Clamp(this.comboT / maxWin, 0, 1);
    this.comboBarFill.setCrop(0, 0, Math.max(2, Math.round(190 * ratio)), 12);
  }

  spawnExtraBubble(opts: {
    x: number;
    y: number;
    angle: number;
    speed?: number;
    life?: number;
    scale?: number;
    knockback?: number;
    shrinkMul?: number;
    tint?: number;
  }) {
    const b = this.freeBubbles.pop();
    if (!b) return;
    const speed = (opts.speed ?? BUBBLE.speed) * this.stats.bubbleSpeedMul;
    const scale = (opts.scale ?? 0.42) * this.stats.bubbleSizeMul;
    b.active = true;
    b.vx = Math.cos(opts.angle) * speed;
    b.vy = Math.sin(opts.angle) * speed;
    b.life = opts.life ?? BUBBLE.life * this.stats.bubbleLifeMul;
    b.lifeTotal = b.life;
    b.radius = BUBBLE.radius * (scale / 0.42);
    b.knockback = opts.knockback ?? 0;
    b.shrinkMul = opts.shrinkMul ?? 1;
    b.pierceLeft = this.stats.bubblePierce;
    b.boomerangDone = false;
    b.omniCounter = false;
    b.isMega = false;
    b.hitIds.clear();
    b.img.setPosition(opts.x, opts.y);
    b.img.setScale(scale);
    b.img.setTint(opts.tint ?? ELEMENT_META[this.p.element].tint);
    b.img.setAlpha(0.95);
    b.img.setVisible(true);
    this.bubbles.push(b);
  }

  spawnRadialBubbles(x: number, y: number, count: number, opts: {
    speed?: number;
    life?: number;
    scale?: number;
    knockback?: number;
    shrinkMul?: number;
    tint?: number;
  } = {}) {
    const step = (Math.PI * 2) / Math.max(1, count);
    const offset = Math.random() * step;
    for (let i = 0; i < count; i++) {
      this.spawnExtraBubble({
        x, y,
        angle: offset + i * step,
        speed: opts.speed ?? 620,
        life: opts.life ?? 0.72,
        scale: opts.scale ?? 0.38,
        knockback: opts.knockback ?? 80,
        shrinkMul: opts.shrinkMul ?? 1,
        tint: opts.tint,
      });
    }
  }

  refundDashCd(ratio: number) {
    const full = this.getEffectiveDashCd();
    this.p.dashCd = Math.max(0, this.p.dashCd - full * ratio);
  }

  grantSpeedBoost(mul: number, duration: number) {
    this.p.speedBoostMul = Math.max(this.p.speedBoostMul, mul);
    this.p.speedBoostT = Math.max(this.p.speedBoostT, duration);
  }

  applyAcid(fish: Fish, duration: number, shrinkPerSec: number) {
    fish.acidT = Math.max(fish.acidT, duration);
    fish.acidRate = Math.max(fish.acidRate, shrinkPerSec);
  }

  applyFishSlow(fish: Fish, duration: number, slowMul: number) {
    if (isBossSuperArmor(fish)) {
      if (fish.superArmorPopCd <= 0) {
        fish.superArmorPopCd = 0.85;
        this.fx.pop(fish.spr.x, fish.spr.y - fish.radius - 26, '⛨ 霸体免减速', '#ffd86b', 16);
      }
      return;
    }
    fish.slowT = Math.max(fish.slowT, duration);
    fish.slowMul = Math.min(fish.slowMul, slowMul);
  }

  pullPreyToPlayer(radius: number, weakenBig: boolean) {
    const p = this.p;
    this.fx.ring(p.x, p.y, radius * 0.92, p.len * 0.45, 0x5be6ff, 340);
    for (const f of this.fish) {
      if (f.dead) continue;
      const dx = p.x - f.spr.x;
      const dy = p.y - f.spr.y;
      const d = Math.hypot(dx, dy);
      if (d <= 12 || d > radius) continue;
      if (this.isDevourable(f)) {
        const pull = Math.min(d * 0.55, 130);
        f.spr.x += (dx / d) * pull;
        f.spr.y += (dy / d) * pull;
      } else {
        this.applyFishSlow(f, 1.5, 0.74);
        if (weakenBig) {
          this.shrinkFish(f, p.x, p.y, 0.85, doesCounter(p.element, f.element));
        }
      }
    }
  }

  grantPredatorFrenzy(duration: number, shrinkBonus: number) {
    this.predatorFrenzyT = Math.max(this.predatorFrenzyT, duration);
    this.predatorFrenzyBonus = Math.max(this.predatorFrenzyBonus, shrinkBonus);
    this.fx.pop(this.p.x, this.p.y - this.p.len * 0.65 - 26, '🦈 猎手本能爆发!', '#78ffb5', 16);
  }

  /** R1 统一受上限约束的护盾入口（受无盾狂战诅咒与 45% maxHp 封顶限制） */
  grantShield(amount: number, cap: number) {
    if (this.stats.noShieldCurse || amount <= 0) return;
    const hardCap = Math.min(cap, Math.round(this.p.maxHp * 0.45));
    if (hardCap <= 0) return;
    this.status.grantShield(amount, hardCap);
  }

  /** R3 霸主二阶段/濒死破盾咆哮 */
  shatterPlayerShield(ratio: number, antiHealSec: number) {
    const lost = this.status.shatterShield(ratio);
    if (antiHealSec > 0) this.status.applyAntiHeal(antiHealSec, this.stats.debuffDurMul);
    if (lost > 0.5) {
      this.fx.ring(this.p.x, this.p.y, this.p.len * 0.4, this.p.len * 2.2, 0x42f5ff, 420);
      this.fx.pop(this.p.x, this.p.y - this.p.len * 0.7 - 36, `⚡ 破盾 -${Math.round(lost)} · 禁疗!`, '#6cf4ff', 19);
    } else if (antiHealSec > 0) {
      this.fx.pop(this.p.x, this.p.y - this.p.len * 0.7 - 36, '✖ 霸主咆哮 · 禁疗!', '#8aff8f', 18);
    }
  }

  arcLightning(from: Fish, targets: number, dmgMul: number) {
    let remaining = targets;
    for (const f of this.fish) {
      if (remaining <= 0) break;
      if (f.dead || f === from || this.isDevourable(f)) continue;
      if (Math.hypot(f.spr.x - from.spr.x, f.spr.y - from.spr.y) <= 230) {
        remaining--;
        this.shrinkFish(f, from.spr.x, from.spr.y, dmgMul, doesCounter(this.p.element, f.element));
        this.fx.ring(f.spr.x, f.spr.y, 12, f.radius * 1.5, 0x56e8ff, 260);
      }
    }
  }

  clearNearbyHazards(x: number, y: number, radius: number): number {
    let cleared = 0;
    const r2 = radius * radius;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (h.kind === 'sniper_dart') continue;
      const dx = h.img.x - x;
      const dy = h.img.y - y;
      if (dx * dx + dy * dy <= r2) {
        this.fx.burst(h.img.x, h.img.y, 4, 0x9cf2ff, { speed: 120, life: 0.22, size: 0.18 });
        this.releaseHazardAt(i);
        cleared++;
      }
    }
    if (cleared > 0) {
      this.fx.ring(x, y, 22, radius, 0x9cf2ff, 300);
    }
    return cleared;
  }

  smiteNearestEnemies(count: number) {
    const cands = this.fish
      .filter((f) => !f.dead && !this.isDevourable(f))
      .sort((a, b) => Math.hypot(a.spr.x - this.p.x, a.spr.y - this.p.y) - Math.hypot(b.spr.x - this.p.x, b.spr.y - this.p.y))
      .slice(0, count);
    for (const f of cands) {
      this.shrinkFish(f, this.p.x, this.p.y, 1.35, true);
      this.fx.ring(f.spr.x, f.spr.y, 16, f.radius * 2.1, 0xffe57a, 340);
      this.fx.streaks(f.spr.x, f.spr.y, 6, 0xffe57a, { speed: 420, life: 0.25, size: 0.36 });
    }
  }

  triggerFrostAcidNova(fish: Fish) {
    if (this.frostAcidNovaCd > 0) return;
    this.frostAcidNovaCd = 1.1;
    this.fx.ring(fish.spr.x, fish.spr.y, 20, 195, 0x90f7ff, 380);
    this.fx.burst(fish.spr.x, fish.spr.y, 14, 0xc87aff, { speed: 240, life: 0.42, size: 0.26, blend: true });
    for (const f of this.fish) {
      if (f.dead || this.isDevourable(f)) continue;
      if (Math.hypot(f.spr.x - fish.spr.x, f.spr.y - fish.spr.y) <= 195) {
        this.shrinkFish(f, fish.spr.x, fish.spr.y, 0.9, doesCounter(this.p.element, f.element));
        this.applyFishSlow(f, 1.8, 0.68);
        this.applyAcid(f, 2.0, 0.06);
      }
    }
  }

  private registerEnemyCc(fish: Fish) {
    if (fish.kind === 'prey' || fish.kind === 'boss') return;
    fish.ccCount = Math.min(4, fish.ccCount + 1);
    fish.ccWinT = 3.5;
    if (fish.ccCount >= 3 && fish.ccUnstoppableT <= 0) {
      fish.ccUnstoppableT = 4.0;
      this.fx.ring(fish.spr.x, fish.spr.y, fish.radius * 0.5, fish.radius * 1.9, 0xffb84d, 360);
      this.fx.pop(fish.spr.x, fish.spr.y - fish.radius - 26, '⛨ 狂暴霸体反扑!', '#ffbe6b', 16);
    }
  }

  interruptFish(fish: Fish, staggerSec: number, withHitstop = false): boolean {
    if (!isTelegraphState(fish.state)) return false;
    if (isEnemyCcUnstoppable(fish)) {
      if (fish.superArmorPopCd <= 0) {
        fish.superArmorPopCd = 0.75;
        this.fx.ring(fish.spr.x, fish.spr.y, fish.radius * 0.65, fish.radius * 1.6, 0xffc84d, 260);
        this.fx.pop(fish.spr.x, fish.spr.y - fish.radius - 28, '⛨ 霸体免控!', '#ffd86b', 18);
      }
      return false;
    }
    if (fish.kind === 'boss' && fish.interruptCd > 0) return false;
    const drScale = fish.kind === 'boss' ? 1 : ([1.0, 0.55, 0.25, 0.12][Math.min(3, fish.ccCount)] ?? 0.12);
    fish.state = 'stagger';
    fish.timer = fish.kind === 'boss' ? Math.min(0.65, staggerSec) : Math.max(0.14, staggerSec * drScale);
    fish.attackCd = Math.max(fish.attackCd, 1.5);
    fish.lungeCombo = 0;
    if (fish.kind === 'boss') fish.interruptCd = 4.8;
    this.registerEnemyCc(fish);
    fish.flash = 0.07;
    this.squashFish(fish, 1.0);
    if (withHitstop) this.addHitstop(0.045);
    this.kickCamera(Math.atan2(fish.spr.y - this.p.y, fish.spr.x - this.p.x), 6);
    this.fx.streaks(fish.spr.x, fish.spr.y, 8, 0xfff2a8, { speed: 460, life: 0.3, size: 0.45 });
    sfx.interrupt(this.comboPitch);
    this.bumpCombo('打断');
    return true;
  }

  knockbackFish(fish: Fish, angle: number, force: number) {
    if (isBossSuperArmor(fish)) return;
    let resist = fish.kind === 'boss'
      ? 0.25
      : hasAffix(fish, 'iron')
        ? 0.42
        : fish.kind === 'giant' || fish.kind === 'armored'
          ? 0.55
          : 1.0;
    if (fish.kind !== 'prey' && fish.kind !== 'boss') {
      const dr = fish.ccUnstoppableT > 0 ? 0.12 : [1.0, 0.55, 0.25, 0.12][Math.min(fish.ccCount, 3)];
      resist *= dr;
      if (force >= 120) this.registerEnemyCc(fish);
    }
    fish.vx += Math.cos(angle) * force * resist;
    fish.vy += Math.sin(angle) * force * resist;
  }

  popText(x: number, y: number, text: string, color = '#9dffb0', size = 20) {
    this.fx.pop(x, y, text, color, size);
  }

  ringFx(x: number, y: number, fromR: number, toR: number, tint: number, dur = 360) {
    this.fx.ring(x, y, fromR, toR, tint, dur);
  }

  // ---------------------------------------------------------------- 生命周期

  create() {
    this.species = meta.getSelectedSpecies();
    this.build.reset();
    this.status.reset();
    this.difficulty = getDifficulty();
    this.stageNum = 1;
    this.stageCfg = getStageConfig(1);
    this.visitedBiomes = [this.stageCfg.biomeId];
    this.activePortalBonus = null;
    this.moltStage = 0;
    this.endlessMode = false;
    this.victorySettled = false;
    this.milestoneIdx = 0;
    this.pendingDrafts = [];
    this.runPearls = 0;
    this.totalRunPearls = 0;
    this.elitesEaten = 0;
    this.bossesDevoured = 0;
    this.frenzyCharge = 0;
    this.frenzyT = 0;
    this.frenzyMaxT = meta.getFrenzyDurationSec();
    this.frenzyExtUsed = 0;
    this.frenzyTriggers = 0;
    this.frenzyIdleT = 0;
    this.pearlPitchT = 0;
    this.pearlChain = 0;
    this.elemShiftHasteT = 0;
    this.goldenSchoolTriggered = false;
    this.nextStageBonusShield = 0;
    this.nextStageFrenzyBoost = false;
    this.threatTimer = 0;
    this.threatTier = 0;
    this.bloodScentT = 0;
    this.poisonFxT = 0;
    this.poisonZoneExposure = 0;
    this.sunHealFxT = 0;
    this.starveTimer = 0;
    this.inIceZone = false;
    this.pressureActive = false;

    this.fish = [];
    this.bubbles = [];
    this.freeBubbles = [];
    this.hazards = [];
    this.freeHazards = [];
    this.bossStrikes = [];
    this.freeBossStrikes = [];
    this.pearls = [];
    this.freePearls = [];
    this.boss = null;

    this.elapsed = 0;
    this.score = 0;
    this.eaten = 0;
    this.hitstop = 0;
    this.spawnT = 0.5;
    this.hintCd = 0;
    this.armorHintCd = 0;
    this.dashTrailT = 0;
    this.dashInvulnT = 0;
    this.dashChainCount = 0;
    this.dashChainWinT = 0;
    this.shotCount = 0;
    this.sinceFireT = 0;
    this.sinceDamagedT = 99;
    this.eliteBountyStacks = 0;
    this.frostAcidNovaCd = 0;
    this.predatorFrenzyT = 0;
    this.predatorFrenzyBonus = 0;
    this.coralShieldCd = 0;
    this.outOfCombatT = 0;
    this.crisisRescueUsed = false;
    this.combo = 0;
    this.comboBest = 0;
    this.comboT = 0;
    this.comboTier = 0;
    this.comboHitCd = 0;
    this.critFxCd = 0;
    this.critPopCd = 0;
    this.pSquashAmp = 0;
    this.pSquashT = 9;
    this.pGulpAmp = 0;
    this.pGulpT = 9;
    this.pFlashT = 0;
    this.wasRight = false;
    this.hasPointer = false;
    this.dashBuf = 0;
    this.over = false;
    this.won = false;
    this.paused = false;
    this.bossActive = false;
    this.bossDefeated = false;
    this.finPhase = 0;
    this.time.paused = false;
    this.tweens.resumeAll();
    this.resultBox = null;
    this.lastHp = this.lastSize = this.lastScore = this.lastEaten = this.lastPearlStr = this.lastFrenzyStr = this.lastBountyStr = this.lastTime = this.lastDash = this.lastStatus = this.lastDebuffStatus = this.lastThreat = this.lastBossLine1 = this.lastBossLine2 = this.lastBossStatusStr = this.lastBossStatusColor = '';
    this.bossLabelRefreshT = 0;
    this.lastTwinMode = -1;
    this.lastElem = null;

    // 1) 初始化双图层 + 双摄像机
    this.worldLayer = this.add.layer();
    this.uiLayer = this.add.layer();
    this.worldCam = this.cameras.main;
    this.worldCam.setBounds(0, 0, WORLD_W, WORLD_H);
    this.worldCam.setZoom(1);
    this.worldCam.ignore(this.uiLayer);

    this.uiCam = this.cameras.add(0, 0, W, H);
    this.uiCam.ignore(this.worldLayer);

    const initMaxHp = Math.max(60, Math.round((PLAYER.hpBase + this.stats.maxHpFlat) * this.stats.maxHpMul));
    this.p = {
      x: ARENA_CX, y: ARENA_CY,
      len: PLAYER.startLen, targetLen: PLAYER.startLen,
      vx: 0, vy: 0, facing: 0,
      hp: initMaxHp, maxHp: initMaxHp,
      dashT: 0, dashCd: 0, dashDir: 0,
      stun: 0, invuln: 0, bubbleCd: 0,
      element: this.species.startElement,
      elemFlashT: 0,
      speedBoostT: 0,
      speedBoostMul: 1,
      currentBuffT: 0,
      surgeBuffT: 0,
      slowT: 0,
    };
    const startShield = meta.getStartShield();
    if (startShield > 0) this.grantShield(startShield, Math.round(initMaxHp * 0.45));

    // 2) 世界背景、地形、道具、特效与浮层
    this.bg = new Backdrop(this, true, this.stageCfg.theme, true, this.worldLayer);
    this.world = new SeaWorld(this, this.worldLayer);
    this.world.buildForStage(this.stageNum, this.stageCfg.theme, this.stageCfg.biomeId, this.stageCfg.mapBuff.currentForceMul);

    this.props = new PropManager(this, this.worldLayer);
    this.props.spawnForStage(this.world);

    this.fx = new Fx(this, this.worldLayer);
    this.overlay = new DomOverlay();
    this.overlay.enablePause(() => this.pauseRun());
    const onBlur = () => this.pauseRun();
    window.addEventListener('blur',onBlur);
    this.events.once('shutdown', () => {
      window.removeEventListener('blur',onBlur);
      this.overlay.destroy();
    });

    // 3) 水泡与敌方弹幕对象池（全部归入 worldLayer）
    for (let i = 0; i < 140; i++) {
      const img = this.add.image(0, 0, 'bubble').setDepth(DEPTH.bubble).setVisible(false);
      this.worldLayer.add(img);
      this.freeBubbles.push({
        img, vx: 0, vy: 0, life: 0, lifeTotal: 1, radius: BUBBLE.radius,
        knockback: 0, shrinkMul: 1, pierceLeft: 0, hitIds: new Set(),
        boomerangDone: false, omniCounter: false, isMega: false, active: false,
      });
    }

    for (let i = 0; i < 120; i++) {
      const img = this.add.image(0, 0, 'hazard-orb').setDepth(DEPTH.hazard).setVisible(false);
      this.worldLayer.add(img);
      this.freeHazards.push({
        img, kind: 'magma', vx: 0, vy: 0, life: 0, radius: 14, dmg: 14, active: false,
      });
    }

    // 霸主裂地涌泉阵池化预警圆（纯白高对比 fx-ring 外圈 + 暖红 zone-vent 蓄力内盘，零 Graphics.clear）
    for (let i = 0; i < 12; i++) {
      const ring = this.add.image(0, 0, 'fx-ring').setDepth(9.25).setVisible(false);
      const core = this.add.image(0, 0, 'zone-vent').setDepth(9.15).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      this.worldLayer.add(core);
      this.worldLayer.add(ring);
      this.freeBossStrikes.push({
        ring, core, x: 0, y: 0, radius: 108, fuse: 0, fuseTotal: 1, dmg: 36, active: false,
      });
    }

    // 深海珍珠货币对象池（磁吸拾取，零 Graphics.clear）
    for (let i = 0; i < 64; i++) {
      const img = this.add.image(0, 0, 'prop-pearl').setDepth(DEPTH.bubble - 0.3).setScale(0.76).setVisible(false);
      this.worldLayer.add(img);
      this.freePearls.push({
        img, x: 0, y: 0, vx: 0, vy: 0, value: 1, life: 0, phase: 0, active: false,
      });
    }

    // 4) 玩家与跟随镜头
    this.playerLight = this.add.image(this.p.x,this.p.y,'glow')
      .setTint(0xffc96c).setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH.player - 0.45).setAlpha(0.34);
    this.playerMarker = this.add.triangle(this.p.x,this.p.y,0,0,15,0,7.5,9,0xffde75)
      .setStrokeStyle(2,0x472328).setDepth(DEPTH.player + 0.55);
    this.worldLayer.add([this.playerLight,this.playerMarker]);
    this.playerRangeSpr = this.add.image(this.p.x, this.p.y, 'range-ring')
      .setDepth(DEPTH.player - 0.5)
      .setAlpha(0.16);
    this.frenzyRingSpr = this.add.image(this.p.x, this.p.y, 'frenzy-ring')
      .setDepth(DEPTH.player - 0.3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
    this.shieldRingSpr = this.add.image(this.p.x, this.p.y, 'shield-ring')
      .setDepth(DEPTH.player + 0.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
    const pTex = this.species.tex;
    this.playerSpr = this.add.image(this.p.x, this.p.y, pTex)
      .setDepth(DEPTH.player)
      .setScale(this.p.len / (TEX_LEN[pTex] || TEX_LEN['fish-player']));
    this.playerElemSpr = this.add.image(this.p.x, this.p.y - 36, ELEMENT_META[this.p.element].tex)
      .setDepth(DEPTH.player + 0.5)
      .setScale(0.42);
    this.stunHaloSpr = this.add.image(this.p.x, this.p.y - 46, 'stun-halo')
      .setDepth(DEPTH.player + 0.7)
      .setVisible(false);
    this.worldLayer.add([this.playerRangeSpr, this.frenzyRingSpr, this.shieldRingSpr, this.playerSpr, this.playerElemSpr, this.stunHaloSpr]);

    this.worldCam.startFollow(this.playerSpr, true, 0.12, 0.12);
    this.worldCam.centerOn(this.p.x, this.p.y);

    // 5) 屏幕空间 UI 图层（暗角、墨雾视野、受击闪烁、准星、HUD、声呐小地图）
    const vig = this.add.image(W / 2, H / 2, 'vignette').setDepth(90);
    this.inkVigSpr = this.add.image(W / 2, H / 2, 'ink-vignette').setDepth(92).setScale(2).setAlpha(0);
    this.lowHp = this.add.rectangle(W / 2, H / 2, W, H, 0xff2d55, 0).setDepth(95);
    this.dmgFlash = this.add.rectangle(W / 2, H / 2, W, H, 0xff2d55, 0).setDepth(96);
    this.reticleSpr = this.add.image(W / 2, H / 2, 'reticle').setDepth(115);
    this.uiLayer.add([vig, this.inkVigSpr, this.lowHp, this.dmgFlash, this.reticleSpr]);

    this.buildHud();
    this.minimap = new SonarMinimap(this, this.uiLayer);
    this.minimap.setRocks(this.world.rocks);

    // 6) 输入绑定
    this.keys = this.input.keyboard!.addKeys(
      'W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,ESC,ENTER,M',
    ) as Record<string, Phaser.Input.Keyboard.Key>;

    this.input.keyboard!.on('keydown-SPACE', () => {
      if (!this.paused && !this.over && !this.overlay.isOpen) this.dashBuf = 0.18;
    });
    this.input.on('pointermove', () => { this.hasPointer = true; });
    this.input.on('pointerdown', (pt: Phaser.Input.Pointer) => {
      this.hasPointer = true;
      if (pt.rightButtonDown() && !this.paused && !this.over && !this.overlay.isOpen) this.dashBuf = 0.18;
    });

    this.stageBounty = this.rollStageBounty(1);
    this.spawnInitialStageFish();
    this.showBanner(meta.state.stats.runs === 0
      ? '左键削弱大鱼，冲刺吞噬绿圈猎物'
      : `${this.stageCfg.subtitle} · ${this.species.name}深潜启航`, '#e6fcff', 1650, 189);
    if (meta.hasOpeningFreeDraft()) {
      this.time.delayedCall(260, () => {
        if (!this.over) {
          this.queueDraft(
            '幸运基因 Lv.2+ · 开局礼遇',
            '初始基因进化三选一',
            '先发制人，选择你的核心开局构筑！',
          );
        }
      });
    }

    (window as unknown as { __gs: GameScene }).__gs = this;
  }

  private spawnInitialStageFish() {
    // 中心安全浅滩刷 2 群幼鱼 + 周边刷银鳍与外围大鱼
    for (let i = 0; i < 14; i++) {
      const pos = this.findSpawnPointInRing(240, 1150);
      this.spawnAt('prey', pos, ELEMENTS[i % 3]);
    }
    for (let i = 0; i < 5; i++) {
      const pos = this.findSpawnPointInRing(340, 1100);
      this.spawnAt('silver', pos, ELEMENTS[i % 3]);
    }
    // 外围提前生成巡游猎手（因有视野警戒圈，不会开局直扑玩家）
    for (let i = 0; i < 3; i++) {
      const pos = this.findSpawnPointInRing(640, 1220);
      this.spawnAt('hunter', pos, ELEMENTS[i % 3]);
    }
    if (this.stageCfg.hasArmored) {
      for (let i = 0; i < 2; i++) {
        this.spawnAt('armored', this.findSpawnPointInRing(720, 1240));
      }
    }
    if (this.stageCfg.hasBrood) {
      this.spawnAt('brood', this.findSpawnPointInRing(760, 1240));
    }
    // 初始刷新 2 条特殊生态鱼，让玩家开局就能探索并决策
    for (let i = 0; i < 2; i++) {
      const sk = this.pickStageSpecialFish();
      this.spawnAt(sk, this.findSpawnPointInRing(420, 1180), ELEMENTS[i % 3], false);
    }
  }

  private pickStageSpecialFish(): SpecialFishKind {
    const existing = new Set(this.fish.filter((f) => !f.dead && isSpecialFish(f.kind)).map((f) => f.kind));
    const featured = this.stageCfg.mapBuff.featuredSpecials.filter((k) => !existing.has(k));
    if (featured.length > 0 && Math.random() < 0.72) {
      return featured[Math.floor(Math.random() * featured.length)];
    }
    const pool = SPECIAL_FISH_KINDS.filter((k) => !existing.has(k));
    const list = pool.length > 0 ? pool : SPECIAL_FISH_KINDS;
    return list[Math.floor(Math.random() * list.length)];
  }

  // ---------------------------------------------------------------- HUD（全预烘焙 Sprite，归入 uiLayer）

  private buildHud() {
    const addUi = <T extends Phaser.GameObjects.GameObject>(obj: T): T => {
      this.uiLayer.add(obj);
      return obj;
    };

    const g = addUi(this.add.graphics().setDepth(100));
    g.fillStyle(0x031933, 0.92);
    g.fillRoundedRect(24, 18, 348, 114, 18);
    g.fillRoundedRect(908, 18, 348, 114, 18);
    g.lineStyle(1.5, 0x8fcfff, 0.38);
    g.strokeRoundedRect(24, 18, 348, 114, 18);
    g.strokeRoundedRect(908, 18, 348, 114, 18);

    g.fillStyle(0x123653, 1);
    g.fillRoundedRect(44, 56, 298, 16, 8);
    g.fillRoundedRect(44, 104, 298, 10, 5);

    // Tick marks show actual draft thresholds on the same scale as the growth bar.
    const ticks = addUi(this.add.graphics().setDepth(102.5));
    for (const length of PLAYER.draftMilestones) {
      const x = Math.round(44 + 298 * (length-PLAYER.startLen)/(PLAYER.apexLen-PLAYER.startLen));
      ticks.fillStyle(0x021632,0.84).fillRect(x-1,104,3,10);
      ticks.fillStyle(0xdffaff,0.86).fillRect(x,103,1,12);
    }

    this.hpBarFill = addUi(this.add.image(44, 56, 'hud-bar-hp').setOrigin(0, 0).setDepth(102));
    this.sizeBarFill = addUi(this.add.image(44, 104, 'hud-bar-size').setOrigin(0, 0).setDepth(102));

    const mk = (x: number, y: number, size: number, color: string, bold = false) =>
      addUi(
        this.add.text(x, y, '', {
          fontFamily: FONT, fontSize: `${size}px`, color,
          fontStyle: bold ? 'bold' : 'normal',
        }).setDepth(103).setResolution(2),
      );

    const hint = (x: number, y: number, text: string, color: string, size = 13, origin = 0) =>
      addUi(
        this.add.text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, color })
          .setOrigin(origin, 0.5).setDepth(103).setResolution(2).setAlpha(0.93),
      );

    this.stageBadgeT = mk(44, 34, 13, '#8fe4ff', true).setOrigin(0, 0.5);
    this.stageBadgeT.setText(`${this.stageCfg.subtitle} · ${this.difficulty.name}`);
    this.hpT = mk(342, 34, 13, '#ffffff', true).setOrigin(1, 0.5).setStroke('#041c26', 4);
    hint(44, 86, '体型', '#8fe4ff');
    this.sizeT = mk(86, 86, 16, '#ffffff', true).setOrigin(0, 0.5);
    this.pressureBadgeT = mk(342, 86, 11.5, '#ffbe6b', true).setOrigin(1, 0.5).setStroke('#241204', 3);
    this.pressureBadgeT.setText(this.stageCfg.pressureLabel || '');

    // 阶段海域悬赏小胶囊 + 限时增益/异常双轨指示
    this.bountyBg = addUi(this.add.rectangle(24, 138, 348, 22, 0x071e39, 0.93).setOrigin(0, 0).setDepth(101));
    this.bountyBg.setStrokeStyle(1, 0xffd86b, 0.42);
    this.bountyTxt = mk(34, 149, 12, '#ffe482', true).setOrigin(0, 0.5).setStroke('#041520', 3);

    this.statusBuffT = mk(30, 174, 13, '#7ef2ff', true).setOrigin(0, 0.5).setStroke('#041822', 4);
    this.statusDebuffT = mk(30, 194, 13, '#ff9fb4', true).setOrigin(0, 0.5).setStroke('#240610', 4);

    hint(924, 34, '得分', '#8fe4ff');
    this.scoreT = mk(924, 48, 26, '#ffe07a', true);
    hint(1046, 34, '吞噬', '#8fe4ff');
    this.eatenT = mk(1046, 48, 24, '#9dffb0', true);
    hint(1118, 34, '珍珠', '#ffe066');
    this.pearlTxt = mk(1118, 48, 24, '#ffe47a', true);
    this.threatTxt = mk(924, 96, 13, '#8fe4ff', true).setOrigin(0, 0);
    this.timeT = mk(1236, 96, 15, '#bfe9f5').setOrigin(1, 0);

    // 顶部居中常驻地图生态 Buff 铭牌（霸主登场时自动紧贴霸主血条下方，紧凑不压视野）
    this.mapBuffBg = this.add.rectangle(0, 0, 484, 26, 0x031933, 0.91);
    this.mapBuffBg.setStrokeStyle(1.5, this.stageCfg.mapBuff.tint, 0.52);
    this.mapBuffTxt = this.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '12px', color: this.stageCfg.mapBuff.accent, fontStyle: 'bold',
    }).setOrigin(0.5);
    this.mapBuffBox = addUi(
      this.add.container(W / 2, 32, [this.mapBuffBg, this.mapBuffTxt]).setDepth(103),
    );
    this.refreshMapBuffHud();

    // 霸主进度条（支持单霸主大血条 & 双生分裂双轨紧凑血条，固定 484×96 零增量占高）
    const bossBg = this.add.graphics();
    bossBg.fillStyle(0x120a1e, 0.9);
    bossBg.fillRoundedRect(398, 20, 484, 96, 18);
    bossBg.lineStyle(2, 0xff7b9c, 0.32);
    bossBg.strokeRoundedRect(398, 20, 484, 96, 18);

    this.bossBarBg1 = this.add.rectangle(420, 60, 440, 16, 0x2a0f1e, 1).setOrigin(0, 0);
    this.bossBarFill = this.add.image(420, 60, 'hud-bar-boss').setOrigin(0, 0);
    this.bossLabel = this.add.text(640, 38, '深海霸主 · 削弱进度', {
      fontFamily: FONT, fontSize: '15px', color: '#ffb3c6', fontStyle: 'bold',
    }).setOrigin(0.5, 0.5);
    this.bossStatus = this.add.text(640, 94, '', {
      fontFamily: FONT, fontSize: '13px', color: '#ffd7e0',
    }).setOrigin(0.5, 0.5);

    this.bossBarBg2 = this.add.rectangle(420, 88, 440, 12, 0x240f2a, 1).setOrigin(0, 0).setVisible(false);
    this.bossBarFill2 = this.add.image(420, 88, 'hud-bar-boss').setOrigin(0, 0).setScale(1, 0.75).setVisible(false);
    this.bossLabel2 = this.add.text(640, 74, '', {
      fontFamily: FONT, fontSize: '12px', color: '#e5b8ff', fontStyle: 'bold',
    }).setOrigin(0.5, 0.5).setVisible(false);

    this.bossHudContainer = addUi(
      this.add.container(0, 0, [
        bossBg,
        this.bossBarBg1,
        this.bossBarFill,
        this.bossLabel,
        this.bossStatus,
        this.bossBarBg2,
        this.bossBarFill2,
        this.bossLabel2,
      ])
        .setDepth(102)
        .setVisible(false),
    );

    // 底部操作条（冲刺条 + 狂食暴走能量条 + 元素克制 + 简明按键提示）
    const strip = addUi(this.add.graphics().setDepth(101));
    strip.fillStyle(0x041831, 0.93);
    strip.fillRoundedRect(24, 662, 1232, 44, 12);
    strip.lineStyle(1.5, 0x8fe4ff, 0.34);
    strip.strokeRoundedRect(24, 662, 1232, 44, 12);
    strip.fillStyle(0x06202b, 0.95);
    strip.fillRoundedRect(88, 678, 150, 12, 6);
    strip.fillRoundedRect(356, 678, 168, 12, 6);

    this.dashBarFill = addUi(this.add.image(88, 678, 'hud-bar-dash').setOrigin(0, 0).setScale(150 / 190, 1).setDepth(102));
    this.frenzyBarFill = addUi(this.add.image(356, 678, 'hud-bar-dash').setOrigin(0, 0).setScale(168 / 190, 1).setDepth(102));

    hint(44, 684, '冲刺', '#8fe4ff');
    this.dashTxt = mk(246, 684, 12.5, '#bfefff').setOrigin(0, 0.5).setAlpha(0.92);

    hint(314, 684, '狂食', '#ffe066');
    this.frenzyTxt = mk(532, 684, 12.5, '#ffe066', true).setOrigin(0, 0.5);

    this.elemHudIcon = addUi(this.add.image(664, 684, ELEMENT_META[this.p.element].tex).setDepth(103).setScale(0.45));
    this.elemHudLabel = mk(686, 684, 14, '#38e8ff', true).setOrigin(0, 0.5);
    this.elemHudCounter = mk(742, 684, 12, '#cfeeff').setOrigin(0, 0.5).setAlpha(0.88);

    addUi(
      this.add.text(1240, 684, '左键发射水泡　空格 / 右键冲刺　Esc 暂停', {
        fontFamily: FONT, fontSize: '11.5px', color: '#cfeeff',
      }).setOrigin(1, 0.5).setDepth(103).setResolution(2).setAlpha(0.9),
    );

    this.bannerT = addUi(
      this.add.text(640, 224, '', {
        fontFamily: FONT, fontSize: '27px', color: '#eafcff', fontStyle: 'bold',
      }).setOrigin(0.5, 0.5).setDepth(109).setAlpha(0),
    );
    this.bannerT.setStroke('#062533', 8);
    this.bannerT.setShadow(0, 6, '#000000', 12, true, true);

    // 连击狂热计数器（右侧得分面板下方）
    this.comboTxt = addUi(
      this.add.text(1236, 172, '', {
        fontFamily: FONT, fontSize: '38px', color: '#7ef2ff', fontStyle: 'bold',
      }).setOrigin(1, 0.5).setDepth(104).setAlpha(0),
    );
    this.comboTxt.setStroke('#041822', 7);
    this.comboTxt.setShadow(0, 4, '#000000', 8, true, true);
    this.comboSubTxt = addUi(
      this.add.text(1236, 204, '', { fontFamily: FONT, fontSize: '13px', color: '#cfeeff', fontStyle: 'bold' })
        .setOrigin(1, 0.5).setDepth(104).setAlpha(0),
    );
    this.comboSubTxt.setStroke('#041822', 4);
    this.comboBarFill = addUi(
      this.add.image(1236 - 160, 218, 'hud-bar-dash').setOrigin(0, 0).setScale(160 / 190, 0.5).setDepth(104).setAlpha(0),
    );
  }

  private refreshMapBuffHud() {
    const mb = this.stageCfg.mapBuff;
    this.mapBuffTxt.setResolution(2).setText(`${mb.buffName}　${mb.positiveDesc}`).setColor(mb.accent);
    const w = Phaser.Math.Clamp(Math.ceil(this.mapBuffTxt.width) + 34, 460, 520);
    this.mapBuffBg.setSize(w, 30);
    this.mapBuffBg.setStrokeStyle(1.5, mb.tint, 0.58);
  }

  private isNearAnyReef(radius = 155): boolean {
    for (const r of this.world.rocks) {
      if (Math.hypot(this.p.x - r.x, this.p.y - r.y) <= r.radius + radius) return true;
    }
    return false;
  }

  private countActivePositiveBuffs(): number {
    let n = 0;
    if (this.status.thornsT > 0) n++;
    if (this.status.overclockT > 0) n++;
    if (this.status.siphonT > 0) n++;
    if (this.status.goldFrenzyT > 0) n++;
    if (this.status.frostArmorT > 0) n++;
    if (this.status.inkSurgeT > 0) n++;
    if (this.status.boilSurgeT > 0) n++;
    if (this.p.currentBuffT > 0) n++;
    if (this.p.surgeBuffT > 0) n++;
    if (this.predatorFrenzyT > 0) n++;
    return n;
  }

  private getEffectiveDashCd(): number {
    const crisisMul = this.isCrisisActive() ? (this.stats.crisisLevel >= 2 ? 0.62 : 0.72) : 1;
    const base =
      PLAYER.dashCd *
      this.stats.dashCdMul *
      this.stageCfg.mapBuff.dashCdMul *
      this.stageCfg.abyssalDashCdMul *
      this.status.getDashCdMul() *
      crisisMul;
    return Math.max(0.18, this.p.currentBuffT > 0 ? base * 0.55 : base);
  }

  private updateHud() {
    const p = this.p;
    const s = this.stats;

    const hpRatio = Phaser.Math.Clamp(p.hp / p.maxHp, 0, 1);
    const hpCol = this.status.poisonStacks > 0
      ? 0x76ff7a
      : hpRatio > 0.5
        ? 0x5ef2a3
        : hpRatio > 0.25
          ? 0xffd166
          : 0xff5d73;
    this.hpBarFill.setTint(hpCol);
    this.hpBarFill.setCrop(0, 0, Math.max(4, Math.round(298 * hpRatio)), 16);

    const gr = Phaser.Math.Clamp((p.len - PLAYER.startLen) / (PLAYER.apexLen - PLAYER.startLen), 0, 1);
    this.sizeBarFill.setTint(
      this.status.atrophyT > 0
        ? (Math.sin(this.elapsed * 16) > 0 ? 0xff7b42 : 0xff4d6d)
        : gr >= 1
          ? 0xffd166
          : 0x7fe3ff,
    );
    this.sizeBarFill.setCrop(0, 0, Math.max(4, Math.round(298 * gr)), 10);

    const dashCdFull = this.getEffectiveDashCd();
    const dr = 1 - Phaser.Math.Clamp(p.dashCd / dashCdFull, 0, 1);
    this.dashBarFill.setTint(this.dashChainCount >= 3 ? 0xffbe6b : dr >= 0.999 ? 0x9dffb0 : 0x5fb6d4);
    this.dashBarFill.setCrop(0, 0, Math.max(3, Math.round(190 * dr)), 12);

    const frenzyActive = this.frenzyT > 0;
    const fr = frenzyActive ? Phaser.Math.Clamp(this.frenzyT / Math.max(1, this.frenzyMaxT), 0, 1) : Phaser.Math.Clamp(this.frenzyCharge / 100, 0, 1);
    this.frenzyBarFill.setVisible(fr > 0.005);
    this.frenzyBarFill.setTint(frenzyActive ? (Math.sin(this.elapsed * 18) > 0 ? 0xffe066 : 0x9dffb0) : 0xffb84d);
    this.frenzyBarFill.setCrop(0, 0, Math.max(2, Math.round(190 * fr)), 12);
    const frStr = frenzyActive ? `🔥 暴走 ${this.frenzyT.toFixed(1)}s!` : `${Math.floor(this.frenzyCharge)}%`;
    if (frStr !== this.lastFrenzyStr) {
      this.frenzyTxt.setText(frStr).setColor(frenzyActive ? '#9dffb0' : '#ffe066');
      this.lastFrenzyStr = frStr;
    }

    if (p.element !== this.lastElem) {
      this.lastElem = p.element;
      const em = ELEMENT_META[p.element];
      const targetMeta = ELEMENT_META[em.counters];
      this.playerElemSpr.setTexture(em.tex);
      this.elemHudIcon.setTexture(em.tex);
      this.elemHudLabel.setText(`${em.name}${em.symbol}`).setColor(em.color);
      this.elemHudCounter.setText(
        `克 ${targetMeta.name}${targetMeta.symbol} (+50% · ${Math.round((s.devourRatio + s.counterDevourBonus) * 100)}%强吞)`,
      );
    }

    // 阶段海域悬赏状态更新
    if (this.stageBounty) {
      const b = this.stageBounty;
      const bStr = b.done
        ? `✓ 悬赏达成：${b.label}（+${b.rewardPearls}◉）`
        : `★ 悬赏：${b.label} (${b.progress}/${b.target}) · 奖 ${b.rewardPearls}◉`;
      if (bStr !== this.lastBountyStr) {
        this.bountyTxt.setText(bStr).setColor(b.done ? '#9dffb0' : '#ffe482');
        this.bountyBg.setStrokeStyle(1, b.done ? 0x9dffb0 : 0xffd86b, b.done ? 0.65 : 0.42);
        this.lastBountyStr = bStr;
      }
    }

    // 限时增益与负面异常双轨分层展示
    const rows = this.status.getHudRows(
      p.currentBuffT,
      p.surgeBuffT,
      this.bloodScentT,
      this.props.shrine?.state === 'active' ? this.props.shrine.guardsRemaining : 0,
    );
    const buffLine = this.frenzyT > 0
      ? (rows.buffs ? `🔥 狂食暴走 ${Math.ceil(this.frenzyT)}s   ${rows.buffs}` : `🔥 狂食暴走 ${Math.ceil(this.frenzyT)}s（磁吸/越级/双倍珍珠）`)
      : rows.buffs;
    if (buffLine !== this.lastStatus) {
      this.statusBuffT.setText(buffLine);
      this.lastStatus = buffLine;
    }
    const debuffStr = this.pressureActive
      ? (rows.debuffs ? `⚠ 深渊高压掉体重   ${rows.debuffs}` : '⚠ 深渊高压掉体重 · 快吃鱼!')
      : rows.debuffs;
    if (debuffStr !== this.lastDebuffStatus) {
      this.statusDebuffT.setText(debuffStr);
      this.lastDebuffStatus = debuffStr;
    }
    this.statusDebuffT.setY(buffLine ? 194 : 174);

    this.mapBuffBox.setY(this.bossActive && this.boss ? 133 : 32);

    const th = this.threat;
    const thStr = `海域威胁 · ${th.name}`;
    if (thStr !== this.lastThreat) {
      this.threatTxt.setText(thStr).setColor(th.color);
      this.lastThreat = thStr;
    }

    const liveBosses = this.bosses.filter((b) => !b.dead && !b.isMirage);
    if (this.bossActive && liveBosses.length > 0) {
      const formatBossLine = (b: Fish, defaultName: string) => {
        const bElem = ELEMENT_META[b.element];
        const hpDisplay = `${Math.max(0, Math.ceil(b.bossHp))} / ${Math.round(b.bossMaxHp)}`;
        const evoTag = b.bossEvoLevel > 0 ? ` Lv.${b.bossEvoLevel}` : '';
        const stateTag = b.devourable
          ? ' · 虚弱可吞'
          : isBossInvulnerable(b)
            ? ' · ⛨无敌'
            : b.thornReflectT > 0
              ? ' · ⚠反伤壳'
              : b.elemBarrierT > 0
                ? ' · ◈逆免疫'
                : b.loneKingEnraged
                  ? ' · 孤王狂暴'
                  : isBossSuperArmor(b)
                    ? ' · 霸体'
                    : '';
        const rage = getBossRageMetrics(b);
        const rageTag = !b.devourable && !isBossInvulnerable(b) && rage.ragePct >= 15 ? ` +${rage.ragePct}%` : '';
        const nm = b.bossTag ? `${defaultName}·${b.bossTag}` : defaultName;
        return `${nm}${evoTag} [${bElem.name}${bElem.symbol}]${stateTag}${rageTag} · ${hpDisplay}`;
      };
      const tintOf = (b: Fish, isSecond: boolean) =>
        b.devourable
          ? 0x9dffb0
          : isBossInvulnerable(b)
            ? 0xffe888
            : b.thornReflectT > 0
              ? 0xff3b68
              : b.elemBarrierT > 0
                ? ELEMENT_META[b.element].tint
                : isSecond
                  ? 0xc864ff
                  : b.phase2Triggered
                    ? 0xff8a3d
                    : 0xff4d6d;

      this.bossHudContainer.setVisible(true);
      const b1 = liveBosses[0];
      const frac1 = b1.bossMaxHp > 0 ? Phaser.Math.Clamp(b1.bossHp / b1.bossMaxHp, 0, 1) : 0;
      const nowRefreshLabel = this.elapsed >= this.bossLabelRefreshT || this.lastTwinMode !== (liveBosses.length >= 2 ? 2 : 1);
      if (nowRefreshLabel) this.bossLabelRefreshT = this.elapsed + 0.14;

      if (liveBosses.length >= 2) {
        // 双生分裂模式：紧凑上下双轨血条（脏检查 + 节流，彻底消灭每帧中文纹理重绘）
        const b2 = liveBosses[1];
        const frac2 = b2.bossMaxHp > 0 ? Phaser.Math.Clamp(b2.bossHp / b2.bossMaxHp, 0, 1) : 0;
        if (this.lastTwinMode !== 2) {
          this.lastTwinMode = 2;
          this.bossLabel.setPosition(640, 34).setFontSize(12);
          this.bossBarBg1.setPosition(420, 46).setSize(440, 12);
          this.bossBarFill.setPosition(420, 46).setScale(1, 0.75);
          this.bossStatus.setVisible(false);
          this.bossLabel2.setVisible(true).setPosition(640, 74);
          this.bossBarBg2.setVisible(true).setPosition(420, 86).setSize(440, 12);
          this.bossBarFill2.setVisible(true).setPosition(420, 86).setScale(1, 0.75);
        }
        if (nowRefreshLabel) {
          const line1 = formatBossLine(b1, this.stageCfg.bossName);
          if (line1 !== this.lastBossLine1) {
            this.bossLabel.setText(line1);
            this.lastBossLine1 = line1;
          }
          const line2 = formatBossLine(b2, this.stageCfg.bossName);
          if (line2 !== this.lastBossLine2) {
            this.bossLabel2.setText(line2);
            this.lastBossLine2 = line2;
          }
        }
        this.bossBarFill
          .setTint(tintOf(b1, false))
          .setCrop(0, 0, b1.devourable ? 440 : Math.max(8, Math.round(440 * frac1)), 16);
        this.bossBarFill2
          .setTint(tintOf(b2, true))
          .setCrop(0, 0, b2.devourable ? 440 : Math.max(8, Math.round(440 * frac2)), 16);
      } else {
        // 单霸主标准血条（脏检查 + 节流，杜绝 setColor/setText 每帧触发 GPU 上传）
        const weakHp = this.getBossWeakHpThreshold(b1);
        const countered = doesCounter(p.element, b1.element);
        if (this.lastTwinMode !== 1) {
          this.lastTwinMode = 1;
          this.bossLabel.setPosition(640, 38).setFontSize(14);
          this.bossBarBg1.setPosition(420, 60).setSize(440, 16);
          this.bossBarFill.setPosition(420, 60).setScale(1, 1);
          this.bossBarBg2.setVisible(false);
          this.bossBarFill2.setVisible(false);
          this.bossLabel2.setVisible(false);
          this.bossStatus.setVisible(true);
        }
        if (nowRefreshLabel) {
          const line1 = formatBossLine(b1, this.stageCfg.bossName);
          if (line1 !== this.lastBossLine1) {
            this.bossLabel.setText(line1);
            this.lastBossLine1 = line1;
          }
        }
        this.bossBarFill
          .setTint(tintOf(b1, false))
          .setCrop(0, 0, b1.devourable ? 440 : Math.max(8, Math.round(440 * frac1)), 16);

        const weakPct = Math.round((weakHp / Math.max(1, b1.bossMaxHp)) * 100);
        const stText = b1.devourable
          ? '霸主虚弱 · 立刻冲刺吞掉它！'
          : isBossInvulnerable(b1)
            ? '⛨ 霸主短暂绝对无敌中 · 专注闪避与清理周围鱼群'
            : b1.thornReflectT > 0
              ? '⚠ 荆棘反伤壳生效 · 暂缓开火或冲撞破甲震碎护壳！'
              : b1.elemBarrierT > 0
                ? `◈ 逆属性免疫壁垒 · 切换 ${ELEMENT_META[counterOf(b1.element)].name}${ELEMENT_META[counterOf(b1.element)].symbol} 连击破壁！`
                : countered
                  ? `属性克制生效：伤害 +50%${weakPct > 0 ? ` · ${weakPct}% 血线虚弱` : ''}`
                  : `可吃 ${ELEMENT_META[counterOf(b1.element)].name}${ELEMENT_META[counterOf(b1.element)].symbol} 小鱼或棱镜切属性克制`;
        const stColor = b1.devourable
          ? '#9dffb0'
          : isBossInvulnerable(b1)
            ? '#ffe888'
            : b1.thornReflectT > 0
              ? '#ff8ea6'
              : countered
                ? '#7ef2ff'
                : '#ffd7e0';
        if (stColor !== this.lastBossStatusColor) {
          this.bossStatus.style.color = stColor;
          this.lastBossStatusColor = stColor;
          if (stText === this.lastBossStatusStr) this.bossStatus.updateText();
        }
        if (stText !== this.lastBossStatusStr) {
          this.bossStatus.setText(stText);
          this.lastBossStatusStr = stText;
        }
      }
    } else if (this.bossHudContainer.visible) {
      this.bossHudContainer.setVisible(false);
      this.lastTwinMode = -1;
      this.lastBossLine1 = '';
      this.lastBossLine2 = '';
      this.lastBossStatusStr = '';
      this.lastBossStatusColor = '';
    }

    const hpMax = Math.round(p.maxHp);
    const hpStr = `${Math.min(Math.max(0, Math.ceil(p.hp)), hpMax)} / ${hpMax}`;
    if (hpStr !== this.lastHp) { this.hpT.setText(hpStr); this.lastHp = hpStr; }

    const nextMs = PLAYER.draftMilestones[this.milestoneIdx];
    const sizeStr = nextMs
      ? `${Math.round(p.len)}  (下个词条 ${nextMs})`
      : `${Math.round(p.len)}  (${this.bossActive ? '决战霸主' : `霸主 ${PLAYER.apexLen}`})`;
    if (sizeStr !== this.lastSize) { this.sizeT.setText(sizeStr); this.lastSize = sizeStr; }

    const scStr = this.score.toLocaleString('en-US');
    if (scStr !== this.lastScore) { this.scoreT.setText(scStr); this.lastScore = scStr; }

    const eaStr = `${this.eaten}`;
    if (eaStr !== this.lastEaten) { this.eatenT.setText(eaStr); this.lastEaten = eaStr; }

    const pStr = `${this.runPearls}`;
    if (pStr !== this.lastPearlStr) { this.pearlTxt.setText(pStr); this.lastPearlStr = pStr; }

    const total = Math.floor(this.elapsed);
    const tStr = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    if (tStr !== this.lastTime) { this.timeT.setText(tStr); this.lastTime = tStr; }

    const dStr = dr >= 0.999 ? '就绪' : `${(Math.ceil(p.dashCd*10)/10).toFixed(1)}s`;
    if (dStr !== this.lastDash) {
      this.dashTxt.setText(dStr);
      this.dashTxt.setColor(dr >= 0.999 ? '#9dffb0' : '#7fcfe8');
      this.lastDash = dStr;
    }

    const low = hpRatio < 0.3 && !this.over
      ? (0.1 + 0.06 * Math.sin(this.elapsed * 6)) * (0.3 - hpRatio) / 0.3
      : 0;
    this.lowHp.setAlpha(low);
  }

  showBanner(text: string, color: string, ms: number, y = 224) {
    this.bannerT.setText(text);
    const fit = Math.min(1, (W - 100) / this.bannerT.width);
    this.bannerT.setColor(color);
    this.bannerT.setY(y);
    this.bannerT.setAlpha(0);
    this.bannerT.setScale(0.88 * fit);
    this.tweens.killTweensOf(this.bannerT);
    this.tweens.add({
      targets: this.bannerT,
      alpha: 1,
      scale: fit,
      duration: 240,
      ease: 'Back.easeOut',
      hold: ms,
      onComplete: () => {
        this.tweens.add({ targets: this.bannerT, alpha: 0, duration: 400 });
      },
    });
  }

  // ---------------------------------------------------------------- 主循环

  update(_time: number, delta: number) {
    const dtRaw = Math.min(delta, 50) / 1000;

    if (Phaser.Input.Keyboard.JustDown(this.keys.ESC) && !this.over && !this.overlay.isOpen) {
      this.pauseRun();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.M)) sfx.setEnabled(!sfx.enabled);

    if (this.paused) return;
    this.bg.update(dtRaw, this.worldCam);
    this.world.update(dtRaw);

    if (this.paused || this.overlay.isOpen) {
      this.reticleSpr.setVisible(false);
      return;
    }

    if (this.over) {
      if (this.pFlashT > 0) {
        this.pFlashT = Math.max(0, this.pFlashT - dtRaw);
        if (this.pFlashT <= 0) this.playerSpr.setTint(0xffffff);
      }
      this.fx.update(dtRaw);
      this.updateHud();
      this.reticleSpr.setVisible(false);
      return;
    }

    let dt = dtRaw;
    if (this.hitstop > 0) {
      this.hitstop -= dtRaw;
      dt = dtRaw * HITSTOP_TIMESCALE;
    }
    this.elapsed += dtRaw;
    if (this.hintCd > 0) this.hintCd -= dtRaw;
    if (this.armorHintCd > 0) this.armorHintCd -= dtRaw;
    if (this.bloodScentT > 0) this.bloodScentT = Math.max(0, this.bloodScentT - dtRaw);
    this.updateThreatClock(dtRaw);

    this.updatePlayer(dt);
    this.updateFrenzy(dt);
    this.updatePearls(dt);
    this.updateBiomeZones(dt);
    this.updateCameraZoom(dtRaw);
    this.updateBubbles(dt);
    this.updateHazards(dt);
    this.updateBossStrikes(dt);
    this.updateFish(dt);
    this.props.update(dt, this.world, this.p.x, this.p.y);
    this.resolveCollisions();
    this.spawnTick(dtRaw);
    this.checkGoldenSchool();
    this.checkMilestones();
    this.pumpDraftQueue();
    this.checkApex();

    this.fx.update(dtRaw);
    this.updateReticleAndRange();
    this.updateHud();
    this.updateCombo(dtRaw);
    this.minimap.update(
      this.elapsed,
      this.worldCam,
      this.p.x,
      this.p.y,
      this.fish,
      (f) => this.isDevourable(f),
      this.bosses,
      this.props.chests,
      this.props.pickups,
      this.props.shrine,
      this.paused || this.over || this.overlay.isOpen,
    );
  }

  private updateThreatClock(dt: number) {
    this.threatTimer += dt;
    const nextTier = Math.min(
      THREAT_TIERS.length - 1,
      Math.floor(this.threatTimer / this.difficulty.threatStepSec),
    );
    if (nextTier > this.threatTier) {
      this.threatTier = nextTier;
      const th = this.threat;
      sfx.warn();
      this.showBanner(`猎杀时钟升级 · ${th.name}（并发压迫提升）`, th.color, 1800, 180);
    }
  }

  private updateCameraZoom(dt: number) {
    const norm = Phaser.Math.Clamp((this.p.len - PLAYER.startLen) / (PLAYER.apexLen - PLAYER.startLen), 0, 1);
    const targetZoom = 1.0 - 0.22 * norm;
    const nextZoom = Phaser.Math.Linear(this.worldCam.zoom, targetZoom, Math.min(1, dt * 3.5));
    this.worldCam.setZoom(nextZoom);
  }

  // ---------------------------------------------------------------- 玩家

  private updatePlayer(dt: number) {
    const p = this.p;
    const s = this.stats;
    const k = this.keys;
    const ptr = this.input.activePointer;

    // 缩放世界坐标精准瞄准
    const worldPt = this.worldCam.getWorldPoint(ptr.x, ptr.y);
    const aim = Math.atan2(worldPt.y - p.y, worldPt.x - p.x);
    if (p.stun <= 0 && this.hasPointer) p.facing = aim;

    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.stun = Math.max(0, p.stun - dt);
    p.bubbleCd = Math.max(0, p.bubbleCd - dt);
    p.elemFlashT = Math.max(0, p.elemFlashT - dt);
    p.currentBuffT = Math.max(0, p.currentBuffT - dt);
    p.surgeBuffT = Math.max(0, p.surgeBuffT - dt);

    // 推进统一异常状态与临时 Buff/Debuff
    const mb = this.stageCfg.mapBuff;
    const stTick = this.status.update(dt, p.targetLen, p.hp, s.debuffDurMul);
    p.slowT = this.status.slowT;
    p.stun = Math.max(p.stun, this.status.stunT);

    // 磁暴海沟深渊高压：长时间未吞噬鱼时触发温和高压掉体重（绝不跌破开局体长 96）
    if (mb.pressureStarveSec > 0 && !this.bossDefeated) {
      this.starveTimer += dt;
      this.pressureActive = this.starveTimer >= mb.pressureStarveSec;
      if (this.pressureActive && p.targetLen > PLAYER.startLen) {
        p.targetLen = Math.max(PLAYER.startLen, p.targetLen - 1.8 * dt);
      }
    } else {
      this.pressureActive = false;
    }

    if (stTick.poisonDmg > 0) {
      const ab = this.status.absorbWithShield(stTick.poisonDmg);
      if (ab.remaining > 0 && p.hp > 1) {
        p.hp = Math.max(1, p.hp - ab.remaining);
      }
      this.fx.burst(p.x, p.y - 6, 3, 0x76ff7a, { speed: 64, life: 0.36, size: 0.2, angle: -Math.PI / 2, spread: 1.0 });
      this.poisonFxT -= 0.5;
      if (this.poisonFxT <= 0) {
        this.poisonFxT = 1.0;
        this.fx.pop(p.x, p.y - p.len * 0.58 - 18, `☠ -${Math.max(1, Math.round(stTick.poisonDmg * 2))}`, '#8aff8f', 15);
      }
    }

    if (stTick.atrophyLoss > 0) {
      p.targetLen = Math.max(PLAYER.startLen, p.targetLen - stTick.atrophyLoss);
      if (this.status.atrophyFxT <= 0) {
        this.status.atrophyFxT = 0.22;
        this.fx.burst(p.x, p.y, 2, 0xff8b42, { speed: 55, life: 0.34, size: 0.18, angle: Math.PI / 2, spread: 0.8 });
      }
    }
    if (stTick.siphonBackfired) {
      sfx.atrophy();
      this.fx.pop(p.x, p.y - p.len * 0.65 - 24, '消化透支 · 掉体重!', '#ff9b55', 17);
    }

    if (p.speedBoostT > 0) {
      p.speedBoostT = Math.max(0, p.speedBoostT - dt);
      if (p.speedBoostT <= 0) p.speedBoostMul = 1;
    }
    if (this.predatorFrenzyT > 0) {
      this.predatorFrenzyT = Math.max(0, this.predatorFrenzyT - dt);
      if (this.predatorFrenzyT <= 0) this.predatorFrenzyBonus = 0;
    }
    this.sinceFireT += dt;
    this.sinceDamagedT += dt;
    if (this.frostAcidNovaCd > 0) this.frostAcidNovaCd = Math.max(0, this.frostAcidNovaCd - dt);
    if (this.dashInvulnT > 0) this.dashInvulnT = Math.max(0, this.dashInvulnT - dt);
    if (this.dashChainWinT > 0) {
      this.dashChainWinT = Math.max(0, this.dashChainWinT - dt);
      if (this.dashChainWinT <= 0) this.dashChainCount = 0;
    }

    // R1 护盾硬封顶（≤45% 最大生命，无盾诅咒清零）与脱战衰减
    if (s.noShieldCurse) {
      this.status.shieldHp = 0;
    } else if (this.status.shieldHp > 0) {
      const shieldCap = Math.round(p.maxHp * 0.45);
      if (this.status.shieldHp > shieldCap) this.status.shieldHp = shieldCap;
      if (this.outOfCombatT > 4.0) this.status.decayShield(dt, 3.5);
    }

    // 禁忌诅咒负面持续效果：嗜血契约断食流血 + 双刃毒腺常驻微毒
    if (s.starveBleedSec > 0 && this.starveTimer >= s.starveBleedSec && p.hp > 1) {
      p.hp = Math.max(1, p.hp - 4.0 * dt);
    }
    if (s.perpetualPoison) {
      if (this.status.poisonStacks < 1) this.status.applyPoison(1, 3.0, 1);
      else this.status.poisonT = Math.max(this.status.poisonT, 2.0);
    }

    this.outOfCombatT += dt;
    if (s.regenHpPerSec > 0 && this.outOfCombatT >= 3.5 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + s.regenHpPerSec * this.status.getHealMul() * this.stageCfg.abyssalHealMul * dt);
    }
    if (s.regenShieldPeriod > 0 && !s.noShieldCurse) {
      this.coralShieldCd -= dt;
      if (this.coralShieldCd <= 0) {
        this.coralShieldCd = s.regenShieldPeriod;
        if (this.status.shieldHp < s.regenShieldAmt) {
          this.grantShield(s.regenShieldAmt - this.status.shieldHp, Math.max(s.regenShieldAmt, s.overhealShieldCap));
          this.fx.ring(p.x, p.y, p.len * 0.35, p.len * 1.1, 0x88ffbe, 320);
        }
      }
    }
    const wasDashing = p.dashT > 0;
    if (p.dashT > 0) p.dashT = Math.max(0, p.dashT - dt);
    if (wasDashing && p.dashT <= 0 && s.dashEndInvuln > 0 && this.dashChainCount <= 1) {
      p.invuln = Math.max(p.invuln, s.dashEndInvuln);
    }

    const rightDown = ptr.rightButtonDown();
    const rightPressed = rightDown && !this.wasRight;
    this.wasRight = rightDown;
    if (rightPressed || Phaser.Input.Keyboard.JustDown(k.SPACE)) this.dashBuf = 0.18;
    this.dashBuf = Math.max(0, this.dashBuf - dt);

    if (this.dashBuf > 0 && p.dashCd <= 0 && p.stun <= 0) {
      this.dashBuf = 0;
      this.dashChainCount++;
      this.dashChainWinT = 1.45;
      p.dashT = PLAYER.dashTime * s.dashTimeMul;
      // 柔和的连冲节奏：吞噬任意鱼即清零疲劳；盲目原地连冲保持温和减幅而非剥夺无敌
      this.dashInvulnT = this.dashChainCount === 1 ? p.dashT : this.dashChainCount === 2 ? p.dashT * 0.8 : p.dashT * 0.45;
      p.dashCd = this.getEffectiveDashCd();
      p.dashDir = p.facing;
      if (s.currentMastery && this.world.getCurrentForceAt(p.x, p.y).inCurrent) {
        this.refundDashCd(0.75);
        this.grantSpeedBoost(1.24, 2.4);
      }
      sfx.dash();
      this.fx.cone(
        p.x - Math.cos(p.dashDir) * 26, p.y - Math.sin(p.dashDir) * 26,
        p.dashDir + Math.PI, 7, ELEMENT_META[p.element].tint,
        { speed: 170, life: 0.34, size: 0.24, spread: Math.PI * 0.5 },
      );
      this.build.emitDashStart({ host: this, x: p.x, y: p.y, dir: p.dashDir });
    }

    let mx = 0, my = 0;
    if (k.A.isDown || k.LEFT.isDown) mx -= 1;
    if (k.D.isDown || k.RIGHT.isDown) mx += 1;
    if (k.W.isDown || k.UP.isDown) my -= 1;
    if (k.S.isDown || k.DOWN.isDown) my += 1;
    const mag = Math.hypot(mx, my);
    if (mag > 0) { mx /= mag; my /= mag; }

    const sizeNorm = Phaser.Math.Clamp((p.len - PLAYER.startLen) / (PLAYER.maxLen - PLAYER.startLen), 0, 1);
    const orbMul = p.currentBuffT > 0 ? 1.35 : 1.0;
    const statusMoveMul = this.status.getMoveSpeedMul();
    const comboStacks = Math.min(10, this.combo);
    const comboMoveMul = 1 + comboStacks * s.comboMovePerStack;
    const crisisMoveMul = this.isCrisisActive() ? (s.crisisLevel >= 2 ? 1.24 : 1.18) : 1.0;
    const mapMoveMul = mb.globalMoveMul * (this.inIceZone ? 1.16 : 1.0);
    const frenzyMoveMul = this.frenzyT > 0 ? 1.22 : 1.0;
    const shiftHasteMoveMul = this.elemShiftHasteT > 0 ? 1.1 : 1.0;
    const rawMaxSpeed =
      PLAYER.baseSpeed *
      (1 - PLAYER.speedLoss * sizeNorm) *
      s.moveSpeedMul *
      p.speedBoostMul *
      orbMul *
      statusMoveMul *
      mapMoveMul *
      comboMoveMul *
      crisisMoveMul *
      frenzyMoveMul *
      shiftHasteMoveMul;
    // 温和移速上限：狂食暴走态允许短暂突破常规速度天花板
    const softCap = this.frenzyT > 0 ? 560 : 500;
    const hardCap = this.frenzyT > 0 ? 640 : 580;
    const maxSpeed = rawMaxSpeed <= softCap ? rawMaxSpeed : Math.min(hardCap, softCap + (rawMaxSpeed - softCap) * 0.38);

    if (p.dashT > 0) {
      const ds = PLAYER.dashSpeed * s.dashSpeedMul * mb.dashSpeedMul * (p.currentBuffT > 0 ? 1.12 : 1.0) * this.status.getDashSpeedMul();
      p.vx = Math.cos(p.dashDir) * ds;
      p.vy = Math.sin(p.dashDir) * ds;
      this.dashTrailT -= dt;
      if (this.dashTrailT <= 0) {
        // 冲刺残影：每 30ms 留下一层元素色发光剪影（对象池）
        this.dashTrailT = 0.03;
        const ps = this.playerSpr;
        const tint = this.frenzyT > 0 ? 0xffe066 : ELEMENT_META[p.element].tint;
        this.fx.ghost(this.species.tex, p.x, p.y, ps.scaleX, ps.scaleY, ps.rotation, ps.flipX, tint, 0.66, 0.28, DEPTH.player - 0.6);
        this.fx.burst(p.x, p.y, 1, tint, { speed: 40, life: 0.3, size: 0.24 });
        // 极寒冰渊：冲刺尾流冰雾减速贴近追兵
        if (this.stageCfg.biomeId === 'glacial') {
          for (const ef of this.fish) {
            if (!ef.dead && Math.hypot(ef.spr.x - p.x, ef.spr.y - p.y) < 135) {
              ef.slowT = Math.max(ef.slowT, 1.6);
              ef.slowMul = Math.min(ef.slowMul, 0.68);
            }
          }
        }
      }
    } else if (p.stun > 0) {
      p.vx *= Math.max(0, 1 - 3 * dt);
      p.vy *= Math.max(0, 1 - 3 * dt);
    } else {
      const blendRate = this.inIceZone ? 4.4 : 11;
      const blend = 1 - Math.exp(-blendRate * dt);
      p.vx += (mx * maxSpeed - p.vx) * blend;
      p.vy += (my * maxSpeed - p.vy) * blend;
    }

    // 单向洋流加速带推力
    const cur = this.world.getCurrentForceAt(p.x, p.y);
    if (cur.inCurrent && p.dashT <= 0) {
      p.vx += cur.fx * dt * 2.2;
      p.vy += cur.fy * dt * 2.2;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // 礁石平滑滑移碰撞（重击退期间撞石触发「撞石震荡」！）
    const rockHit = this.world.resolveCircleVsRocks(p.x, p.y, p.len * PLAYER.radiusFactor * 1.15);
    p.x = rockHit.x;
    p.y = rockHit.y;
    if (rockHit.hitRock && this.status.heavyKnockbackT > 0 && p.dashT <= 0) {
      this.status.heavyKnockbackT = 0;
      const ab = this.status.absorbWithShield(14);
      if (ab.remaining > 0) p.hp = Math.max(1, p.hp - ab.remaining);
      const stRes = this.status.applyStun(0.38);
      if (stRes.applied) p.stun = Math.max(p.stun, stRes.duration);
      p.vx = rockHit.nx * 190;
      p.vy = rockHit.ny * 190;
      sfx.wallSlam();
      this.shakeCamera(200, 0.009);
      this.fx.ring(p.x, p.y, 18, 120, 0xffd166, 320);
      this.fx.burst(p.x, p.y, 12, 0xc8d6e5, { speed: 220, life: 0.4, size: 0.24 });
      this.fx.pop(p.x, p.y - p.len * 0.65 - 24, '撞石震荡！', '#ffd86b', 19);
    } else if (rockHit.hitRock && p.dashT > 0) {
      // 冲刺撞石平滑切向偏转，不卡死
      const dot = p.vx * rockHit.nx + p.vy * rockHit.ny;
      if (dot < 0) {
        p.vx -= rockHit.nx * dot * 1.2;
        p.vy -= rockHit.ny * dot * 1.2;
      }
    }

    // 世界边界
    const r = p.len * PLAYER.radiusFactor * 1.45;
    if (p.x < ARENA.x0 + r) { p.x = ARENA.x0 + r; p.vx = Math.abs(p.vx) * 0.3; }
    if (p.x > ARENA.x1 - r) { p.x = ARENA.x1 - r; p.vx = -Math.abs(p.vx) * 0.3; }
    if (p.y < ARENA.y0 + r) { p.y = ARENA.y0 + r; p.vy = Math.abs(p.vy) * 0.3; }
    if (p.y > ARENA.y1 - r) { p.y = ARENA.y1 - r; p.vy = -Math.abs(p.vy) * 0.3; }

    // 生长
    if (Math.abs(p.targetLen - p.len) > 0.05) {
      p.len += (p.targetLen - p.len) * Math.min(1, dt * 10);
    } else {
      p.len = p.targetLen;
    }
    const bountyHp = s.eliteBountyActive ? this.eliteBountyStacks * 6 : 0;
    const moltHp = this.moltStage * 12;
    p.maxHp = Math.max(
      60,
      (PLAYER.hpBase + (p.targetLen - PLAYER.startLen) * PLAYER.hpPerLen + s.maxHpFlat + bountyHp + moltHp) * s.maxHpMul,
    );
    p.hp = Math.min(p.hp, p.maxHp);

    // 射击
    if (ptr.leftButtonDown() && p.bubbleCd <= 0 && p.stun <= 0) this.fireBubble();

    // 玩家外观
    const spr = this.playerSpr;
    spr.setPosition(p.x, p.y);
    const viewFacing = p.dashT > 0 ? p.dashDir : p.facing;
    faceAngle(spr, viewFacing + Math.sin(this.elapsed * 9) * 0.02);
    const base = p.len / (TEX_LEN[this.species.tex] || TEX_LEN['fish-player']);
    const dashBoost = p.dashT > 0 ? 1.1 : 1;
    // 挤压拉伸弹簧（受击/开火后坐）+ 吞噬张口膨胀弹跳 + 游动微幅摆尾
    this.pSquashT += dt;
    this.pGulpT += dt;
    const sq = this.pSquashAmp * Math.exp(-this.pSquashT * 12) * Math.cos(this.pSquashT * 34);
    const gulp = this.pGulpAmp * Math.exp(-this.pGulpT * 9) * Math.cos(this.pGulpT * 26);
    const effort = Math.min(1, Math.hypot(p.vx, p.vy) / 250);
    this.finPhase += dt * (4 + 9 * effort + (p.dashT > 0 ? 8 : 0));
    swimFrame(spr, this.finPhase);
    const swim = Math.sin(this.finPhase) * 0.009 * effort;
    spr.setScale(
      base * dashBoost * (1 - 0.2 * sq) * (1 + 0.17 * gulp) * (1 + swim),
      base * (2 - dashBoost) * (1 + 0.16 * sq) * (1 + 0.17 * gulp) * (1 - swim),
    );
    spr.setAlpha(p.invuln > 0 && Math.sin(this.elapsed * 44) > 0 ? 0.86 : 1);
    this.pFlashT = Math.max(0, this.pFlashT - dt);
    if (this.pFlashT > 0) {
      // 真·纯白受击闪：setTintFill 实色填充
      spr.setTintFill(0xffffff);
    } else {
      spr.setTint(
        p.elemFlashT > 0
          ? ELEMENT_META[p.element].tint
          : this.status.poisonStacks > 0
            ? 0xa6ff9e
            : this.status.atrophyT > 0
              ? 0xffb88c
              : this.status.slowT > 0
                ? 0xe0c8ff
                : this.status.goldFrenzyT > 0
                  ? 0xfff0a6
                  : 0xffffff,
      );
    }

    const badgeScale = Phaser.Math.Clamp(p.len / 240, 0.34, 0.62);
    const badgeY = p.y - p.len * 0.39 - 8;
    this.playerElemSpr.setPosition(p.x, badgeY);
    this.playerLight.setPosition(p.x,p.y).setScale((p.len * 1.55 + 22)/256);
    this.playerMarker.setPosition(p.x,badgeY - badgeScale * 28 - 9)
      .setVisible(this.status.stunT <= 0);
    this.playerElemSpr.setScale(badgeScale);

    // 眩晕星环 / 寒霜护膜 / 墨雾暗角（全预烘焙 Sprite，零 Graphics.clear）
    if (this.status.stunT > 0) {
      this.stunHaloSpr
        .setVisible(true)
        .setPosition(p.x, p.y - p.len * 0.44 - 16)
        .setScale(Phaser.Math.Clamp(p.len / 130, 0.72, 1.35))
        .setRotation(Math.sin(this.elapsed * 18) * 0.24);
    } else {
      this.stunHaloSpr.setVisible(false);
    }

    if (this.status.shieldHp > 0) {
      this.shieldRingSpr
        .setVisible(true)
        .setPosition(p.x, p.y)
        .setScale((p.len * 0.58 + 12) / 88)
        .setRotation(this.elapsed * 1.4)
        .setAlpha(0.58 + 0.2 * Math.sin(this.elapsed * 7));
    } else {
      this.shieldRingSpr.setVisible(false);
    }

    const targetInkAlpha = this.status.inkBlindT > 0 ? Math.min(0.86, 0.45 + this.status.inkBlindT * 0.25) : 0;
    this.inkVigSpr.setAlpha(Phaser.Math.Linear(this.inkVigSpr.alpha, targetInkAlpha, Math.min(1, dt * 6)));
  }

  private notifyMilestone(def: MilestoneDef | null) {
    if (!def) return;
    sfx.milestoneUnlock();
    this.showBanner(`🏆 成就达成：${def.name}（永久珍珠 +${def.reward}◉）`, '#ffe47a', 2600, 196);
    this.fx.ring(this.p.x, this.p.y, this.p.len * 0.4, this.p.len * 2.6, 0xffe066, 520);
  }

  private rollStageBounty(stageNum: number): StageBounty {
    const pool: StageBounty[] = [
      { kind: 'special_fish', label: '吞噬 1 条特殊生态鱼', target: 1, progress: 0, done: false, rewardPearls: 22 + stageNum * 4 },
      { kind: 'chests', label: '破开 2 个珍珠宝箱', target: 2, progress: 0, done: false, rewardPearls: 24 + stageNum * 4 },
      { kind: 'combo8', label: '达成 ×8 连续吞噬', target: 8, progress: 0, done: false, rewardPearls: 22 + stageNum * 4 },
      { kind: 'elites', label: '吞噬 2 条精英词缀鱼', target: 2, progress: 0, done: false, rewardPearls: 26 + stageNum * 5 },
      { kind: 'shrine', label: '通关深海挑战祭坛', target: 1, progress: 0, done: false, rewardPearls: 30 + stageNum * 5 },
    ];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private advanceBounty(delta = 1, absolute = false) {
    const b = this.stageBounty;
    if (!b || b.done) return;
    b.progress = absolute ? Math.min(b.target, Math.max(b.progress, delta)) : Math.min(b.target, b.progress + delta);
    if (b.progress >= b.target) {
      b.done = true;
      const reward = Math.round(b.rewardPearls * meta.getPearlGainMul());
      this.spawnPearls(this.p.x, this.p.y, reward, 8);
      this.build.addUtilCharges(1, 0);
      this.p.hp = Math.min(this.p.maxHp, this.p.hp + this.p.maxHp * 0.16);
      this.addFrenzyCharge(35);
      sfx.milestoneUnlock();
      this.showBanner(`★ 悬赏达成：${b.label}（+${reward}◉ · 重抽+1）`, '#9dffb0', 2200, 214);
    }
  }

  private checkGoldenSchool() {
    if (this.goldenSchoolTriggered || this.bossActive || this.over) return;
    if (this.p.len < 185) return;
    this.goldenSchoolTriggered = true;
    const ang = Math.random() * Math.PI * 2;
    const cx = Phaser.Math.Clamp(this.p.x + Math.cos(ang) * 440, ARENA.x0 + 180, ARENA.x1 - 180);
    const cy = Phaser.Math.Clamp(this.p.y + Math.sin(ang) * 320, ARENA.y0 + 180, ARENA.y1 - 180);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const sx = Phaser.Math.Clamp(cx + Math.cos(a) * 85, ARENA.x0 + 90, ARENA.x1 - 90);
      const sy = Phaser.Math.Clamp(cy + Math.sin(a) * 85, ARENA.y0 + 90, ARENA.y1 - 90);
      this.spawnAt('prey', { x: sx, y: sy }, ELEMENTS[i % 3], false);
    }
    this.spawnAt('koi', { x: cx, y: cy }, randomElement(), false);
    sfx.specialEat();
    this.fx.ring(cx, cy, 30, 260, 0xffe066, 560);
    this.showBanner('★ 黄金鱼潮涌现 · 追踪锦鲤与鱼群触发狂食暴走！', '#ffe47a', 2100, 224);
  }

  private addFrenzyCharge(amount: number) {
    if (amount <= 0) return;
    this.frenzyIdleT = 0;
    const scaled = amount * meta.getFrenzyGainMul();
    if (this.frenzyT > 0) {
      // 暴走期间吃大鱼延长暴走时间（每次暴走最多延 3.0s）
      if (amount >= 26 && this.frenzyExtUsed < 3.0) {
        const ext = Math.min(0.8, 3.0 - this.frenzyExtUsed);
        this.frenzyT = Math.min(this.frenzyMaxT + 1.5, this.frenzyT + ext);
        this.frenzyExtUsed += ext;
        this.fx.pop(this.p.x, this.p.y - this.p.len * 0.72 - 36, `🔥 暴走续时 +${ext.toFixed(1)}s`, '#ffe47a', 16);
      }
      return;
    }
    this.frenzyCharge = Math.min(100, this.frenzyCharge + scaled);
    if (this.frenzyCharge >= 100) {
      this.activateFrenzy();
    }
  }

  private activateFrenzy() {
    this.frenzyCharge = 0;
    this.frenzyMaxT = meta.getFrenzyDurationSec();
    this.frenzyT = this.frenzyMaxT;
    this.frenzyExtUsed = 0;
    this.frenzyTriggers++;
    this.p.dashCd = 0;
    this.dashChainCount = 0;
    sfx.frenzyStart();
    this.shakeCamera(240, 0.008);
    this.fx.ring(this.p.x, this.p.y, this.p.len * 0.35, this.p.len * 2.8, 0xffe066, 520);
    this.fx.burst(this.p.x, this.p.y, 20, 0xffe47a, { speed: 290, life: 0.55, size: 0.32, blend: true });
    this.showBanner('🔥 狂食暴走！越级吞噬 +15% · 磁吸猎物 · 双倍珍珠！', '#ffe47a', 1900, 210);
    if (this.frenzyTriggers >= 2) {
      this.notifyMilestone(meta.unlockMilestone('frenzy_master'));
    }
  }

  private updateFrenzy(dt: number) {
    if (this.elemShiftHasteT > 0) this.elemShiftHasteT = Math.max(0, this.elemShiftHasteT - dt);
    if (this.pearlPitchT > 0) {
      this.pearlPitchT = Math.max(0, this.pearlPitchT - dt);
      if (this.pearlPitchT <= 0) this.pearlChain = 0;
    }

    if (this.frenzyT > 0) {
      this.frenzyT = Math.max(0, this.frenzyT - dt);
      const p = this.p;
      // 狂食暴走金环光晕 + 磁吸可吞噬猎物
      this.frenzyRingSpr
        .setVisible(true)
        .setPosition(p.x, p.y)
        .setScale((p.len * 1.05 + 34) / 110)
        .setRotation(this.elapsed * 2.4)
        .setAlpha(0.55 + 0.22 * Math.sin(this.elapsed * 12));

      const pullR = 240 * meta.getFrenzyPullMul();
      const pullR2 = pullR * pullR;
      for (const f of this.fish) {
        if (f.dead || f.kind === 'boss' || !this.isDevourable(f)) continue;
        const dx = p.x - f.spr.x;
        const dy = p.y - f.spr.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 25 && d2 <= pullR2) {
          const d = Math.sqrt(d2);
          const pull = 360 * (1 - d / pullR) + 140;
          f.spr.x += (dx / d) * pull * dt;
          f.spr.y += (dy / d) * pull * dt;
        }
      }
    } else {
      this.frenzyRingSpr.setVisible(false);
      if (this.frenzyCharge > 0) {
        this.frenzyIdleT += dt;
        if (this.frenzyIdleT > 4.5) {
          this.frenzyCharge = Math.max(0, this.frenzyCharge - 7.5 * dt);
        }
      }
    }
  }

  private spawnPearls(x: number, y: number, totalValue: number, orbCount?: number) {
    if (totalValue <= 0) return;
    const portalMul = this.activePortalBonus === 'double_pearls' ? 1.65 : 1.0;
    const frenzyMul = this.frenzyT > 0 ? 1.8 : 1.0;
    const finalTotal = Math.max(1, Math.round(totalValue * meta.getPearlGainMul() * portalMul * frenzyMul));
    const count = Math.min(12, Math.max(1, orbCount ?? Math.min(8, Math.ceil(finalTotal / 4))));
    const perOrb = Math.max(1, Math.floor(finalTotal / count));
    let remainder = finalTotal - perOrb * count;

    for (let i = 0; i < count; i++) {
      const orb = this.freePearls.pop();
      if (!orb) {
        // 池满直接入账，绝不丢失玩家收益
        const rest = perOrb + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder--;
        this.runPearls += rest;
        this.totalRunPearls += rest;
        continue;
      }
      const val = perOrb + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      const ang = Math.random() * Math.PI * 2;
      const spd = Phaser.Math.FloatBetween(110, 250);
      orb.active = true;
      orb.x = x;
      orb.y = y;
      orb.vx = Math.cos(ang) * spd;
      orb.vy = Math.sin(ang) * spd;
      orb.value = val;
      orb.life = 22;
      orb.phase = Math.random() * 6.28;
      const sc = val >= 6 ? 0.96 : val >= 3 ? 0.82 : 0.68;
      orb.img.setPosition(x, y).setScale(sc).setAlpha(1).setVisible(true);
      this.pearls.push(orb);
    }
  }

  private clearPearls() {
    for (let i = this.pearls.length - 1; i >= 0; i--) {
      const o = this.pearls[i];
      o.active = false;
      o.img.setVisible(false);
      this.freePearls.push(o);
    }
    this.pearls.length = 0;
  }

  private updatePearls(dt: number) {
    const p = this.p;
    const magnetR =
      (195 + (this.frenzyT > 0 ? 140 : 0) + (p.dashT > 0 ? 95 : 0)) * meta.getPearlMagnetMul();
    const magnetR2 = magnetR * magnetR;
    const pickR = p.len * PLAYER.radiusFactor + 26;
    const pickR2 = pickR * pickR;

    for (let i = this.pearls.length - 1; i >= 0; i--) {
      const o = this.pearls[i];
      o.life -= dt;
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const d2 = dx * dx + dy * dy;

      if (d2 <= pickR2) {
        this.runPearls += o.value;
        this.totalRunPearls += o.value;
        this.pearlChain = Math.min(10, this.pearlChain + 1);
        this.pearlPitchT = 0.7;
        sfx.pearlPickup(1 + this.pearlChain * 0.06);
        this.fx.burst(o.x, o.y, 3, 0xffe47a, { speed: 110, life: 0.24, size: 0.16, blend: true });
        if (o.value >= 5) {
          this.fx.pop(o.x, o.y - 16, `+${o.value} ◉`, '#ffe47a', 15);
        }
        o.active = false;
        o.img.setVisible(false);
        this.freePearls.push(o);
        const last = this.pearls.length - 1;
        if (i !== last) this.pearls[i] = this.pearls[last];
        this.pearls.pop();
        continue;
      }

      if (o.life <= 0) {
        o.active = false;
        o.img.setVisible(false);
        this.freePearls.push(o);
        const last = this.pearls.length - 1;
        if (i !== last) this.pearls[i] = this.pearls[last];
        this.pearls.pop();
        continue;
      }

      if (d2 <= magnetR2) {
        const d = Math.sqrt(d2) || 1;
        const pullSpd = 640 + (1 - d / magnetR) * 420;
        o.vx += ((dx / d) * pullSpd - o.vx) * Math.min(1, dt * 11);
        o.vy += ((dy / d) * pullSpd - o.vy) * Math.min(1, dt * 11);
      } else {
        o.vx *= Math.max(0, 1 - 3.6 * dt);
        o.vy *= Math.max(0, 1 - 3.6 * dt);
      }
      o.x = Phaser.Math.Clamp(o.x + o.vx * dt, ARENA.x0 + 36, ARENA.x1 - 36);
      o.y = Phaser.Math.Clamp(o.y + o.vy * dt, ARENA.y0 + 36, ARENA.y1 - 36);
      const bob = Math.sin(this.elapsed * 5 + o.phase) * 3.5;
      o.img.setPosition(o.x, o.y + bob);
      o.img.setAlpha(o.life < 3 ? 0.35 + 0.55 * Math.abs(Math.sin(this.elapsed * 12)) : 1);
    }
  }

  private updateBiomeZones(dt: number) {
    const p = this.p;
    let insidePoison = false;
    let insideIce = false;

    for (const z of this.world.zones) {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      const hit = d <= z.radius + p.len * 0.28;
      if (!hit) continue;

      if (z.kind === 'sun') {
        if (p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 2.5 * dt);
          this.sunHealFxT -= dt;
          if (this.sunHealFxT <= 0) {
            this.sunHealFxT = 0.7;
            this.fx.burst(p.x, p.y, 3, 0xffe888, { speed: 55, life: 0.35, size: 0.18, angle: -Math.PI / 2, spread: 0.9 });
          }
        }
      } else if (z.kind === 'vent') {
        if (z.state === 'calm') {
          const wasOff = this.status.boilSurgeT <= 0.1;
          this.status.boilSurgeT = Math.max(this.status.boilSurgeT, 3.0);
          if (wasOff) {
            this.fx.pop(p.x, p.y - p.len * 0.65 - 16, '▲ 沸腾激流 3s！', '#ffae57', 16);
          }
        } else if (z.state === 'erupt' && p.invuln <= 0 && !this.isPlayerDashInvuln && z.cooldown <= 0) {
          z.cooldown = 1.4;
          this.fx.ring(z.x, z.y, 30, z.radius * 1.4, 0xff7b42, 360);
          this.hurtPlayer(22, null, false, z.x, z.y, {
            knockback: 420,
            poisonStacks: 1,
            label: '热泉喷发！',
          });
        }
      } else if (z.kind === 'poison') {
        insidePoison = true;
        this.poisonZoneExposure += dt;
        if (this.poisonZoneExposure >= 0.8) {
          this.poisonZoneExposure = 0;
          this.status.applyPoison(1, 3.6, this.stats.debuffDurMul);
          this.status.applySlow(1.5, 0.3, this.stageCfg.mapBuff.slowDurMul, this.stats.debuffDurMul);
          sfx.poison();
          this.fx.pop(p.x, p.y - p.len * 0.65 - 18, '☠ 瘴气毒云！', '#8eff7a', 16);
        }
      } else if (z.kind === 'ice') {
        insideIce = true;
      } else if (z.kind === 'pylon') {
        if (z.cooldown <= 0) {
          z.cooldown = 4.5;
          p.dashCd = 0;
          sfx.pickup();
          this.fx.ring(z.x, z.y, 20, 150, 0x5cf0ff, 380);
          this.fx.pop(p.x, p.y - p.len * 0.65 - 18, '⚡ 晶柱充能 · 冲刺刷新！', '#7ef2ff', 17);
        }
      } else if (z.kind === 'storm') {
        if (z.state === 'erupt' && p.invuln <= 0 && !this.isPlayerDashInvuln && z.cooldown <= 0) {
          z.cooldown = 1.4;
          this.fx.ring(z.x, z.y, 24, z.radius * 1.4, 0x7ef2ff, 340);
          this.hurtPlayer(26, null, true, z.x, z.y, {
            knockback: 450,
            stunSec: 0.6,
            label: '⚡ 磁暴落雷！',
          });
        }
      }
    }

    if (!insidePoison) this.poisonZoneExposure = Math.max(0, this.poisonZoneExposure - dt * 1.4);
    this.inIceZone = insideIce;
  }

  fireBubble() {
    const p = this.p;
    const s = this.stats;
    const mb = this.stageCfg.mapBuff;
    const surgeActive = p.surgeBuffT > 0;
    const venomActive = s.venomPower > 0 && this.status.hasAnyHostileDebuff();
    const venomCdMul = venomActive ? (s.venomPower >= 2 ? 0.7 : 0.8) : 1;
    const venomShrinkMul = venomActive ? (s.venomPower >= 2 ? 1.5 : 1.3) : 1;
    const comboFireMul = 1 / (1 + Math.min(10, this.combo) * s.comboFirePerStack);
    const crisisActive = this.isCrisisActive();
    const crisisCdMul = crisisActive ? (s.crisisLevel >= 2 ? 0.62 : 0.68) : 1;
    const crisisShrinkMul = crisisActive ? (s.crisisLevel >= 2 ? 1.4 : 1.3) : 1;
    const predatorMul = this.predatorFrenzyT > 0 ? 1 + this.predatorFrenzyBonus : 1;
    const reefFireMul = s.reefAmbushLevel > 0 && this.isNearAnyReef(155) ? (s.reefAmbushLevel >= 2 ? 0.74 : 0.82) : 1;
    const dualSpecialActive = s.dualSpecialBonus > 0 && this.countActivePositiveBuffs() >= 2;
    const dualCdMul = dualSpecialActive ? 1 / (1 + s.dualSpecialBonus) : 1;
    const dualShrinkMul = dualSpecialActive ? 1 + s.dualSpecialBonus : 1;
    const bountyShrinkMul = s.eliteBountyActive ? 1 + this.eliteBountyStacks * 0.03 : 1;
    const frenzyCdMul = this.frenzyT > 0 ? 0.78 : 1;
    const shiftCdMul = this.elemShiftHasteT > 0 ? 0.84 : 1;
    const doomActive = s.duoDoomBeam && (crisisActive || this.status.hasAnyHostileDebuff());

    const isMegaCharge = s.chargeShotSec > 0 && this.sinceFireT >= s.chargeShotSec;
    this.sinceFireT = 0;
    this.shotCount++;
    const isOmniShot = s.omniCounterEvery > 0 && this.shotCount % s.omniCounterEvery === 0;
    // 禁忌「血肉燃料」：每开火 8 次自损 3 HP（绝不致死）
    if (s.bloodFuelCost > 0 && this.shotCount % 8 === 0 && p.hp > 1) {
      p.hp = Math.max(1, p.hp - s.bloodFuelCost);
    }

    p.bubbleCd = Math.max(
      0.06,
      BUBBLE.cd *
        s.bubbleCdMul *
        mb.globalCdMul *
        (surgeActive ? 0.5 : 1) *
        this.status.getBubbleCdMul() *
        venomCdMul *
        comboFireMul *
        crisisCdMul *
        reefFireMul *
        dualCdMul *
        frenzyCdMul *
        shiftCdMul,
    );

    const count = Math.max(1, s.bubbleCount + (surgeActive ? 2 : 0) + this.status.getExtraBubbleCount());
    const spread = count > 1 ? Math.max(0.24, s.bubbleSpreadRad, surgeActive || this.status.inkSurgeT > 0 ? 0.3 : 0) : 0;
    const nose = p.len * 0.5 + 8;
    const statusShrinkMul =
      this.status.getBubbleShrinkMul() *
      venomShrinkMul *
      crisisShrinkMul *
      predatorMul *
      dualShrinkMul *
      bountyShrinkMul *
      (isMegaCharge ? (s.chargeShotSec <= 0.9 ? 2.6 : 2.1) : 1) *
      (doomActive ? 1.3 : 1);

    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
      const angle = p.facing + frac * spread * 2;
      const bx = p.x + Math.cos(angle) * nose;
      const by = p.y + Math.sin(angle) * nose;
      const b = this.freeBubbles.pop();
      if (!b) break;

      const sizeBoost = (isMegaCharge ? 1.85 : 1) * (doomActive ? 1.35 : 1);
      const scale = 0.42 * s.bubbleSizeMul * sizeBoost;
      const spd = BUBBLE.speed * s.bubbleSpeedMul;
      b.active = true;
      b.vx = Math.cos(angle) * spd + p.vx * 0.22;
      b.vy = Math.sin(angle) * spd + p.vy * 0.22;
      b.life = BUBBLE.life * s.bubbleLifeMul;
      b.lifeTotal = b.life;
      b.radius = BUBBLE.radius * s.bubbleSizeMul * sizeBoost;
      b.knockback = isMegaCharge ? 180 : 0;
      b.shrinkMul = statusShrinkMul;
      b.pierceLeft = s.bubblePierce + (isMegaCharge ? 2 : 0);
      b.boomerangDone = false;
      b.omniCounter = isOmniShot || (isMegaCharge && s.chargeShotSec <= 0.9);
      b.isMega = isMegaCharge;
      b.hitIds.clear();
      b.img.setPosition(bx, by);
      b.img.setScale(scale);
      b.img.setTint(
        b.omniCounter ? 0xffe57a : this.status.frostArmorT > 0 ? 0xa6f2ff : ELEMENT_META[p.element].tint,
      );
      b.img.setAlpha(0.95);
      b.img.setVisible(true);
      this.bubbles.push(b);
    }

    // 双卡超进化「蜂群追踪阵」：额外发射 2 发微型高速追踪子泡
    if (s.duoSwarmHoming) {
      for (const off of [-0.55, 0.55]) {
        this.spawnExtraBubble({
          x: p.x + Math.cos(p.facing + off) * nose,
          y: p.y + Math.sin(p.facing + off) * nose,
          angle: p.facing + off,
          speed: BUBBLE.speed * 1.12,
          life: BUBBLE.life * 1.25,
          scale: 0.3,
          shrinkMul: 0.72,
          tint: 0xffe57a,
        });
      }
    }

    sfx.shoot();
    const mx = p.x + Math.cos(p.facing) * nose;
    const my = p.y + Math.sin(p.facing) * nose;
    this.fx.burst(mx, my, 2, ELEMENT_META[p.element].tint, { speed: 70, life: 0.2, size: 0.16, angle: p.facing });
    // 开火后坐力：轻微反推 + 嘴部微缩 + 镜头反向轻推
    if (p.dashT <= 0) {
      p.vx -= Math.cos(p.facing) * 16;
      p.vy -= Math.sin(p.facing) * 16;
    }
    this.squashPlayer(0.22);
    this.kickCamera(p.facing + Math.PI, 1.4);
  }

  releaseBubbleAt(index: number) {
    if (index < 0 || index >= this.bubbles.length) return;
    const b = this.bubbles[index];
    if (!b) return;
    b.active = false;
    b.img.setVisible(false);
    b.hitIds.clear();
    this.freeBubbles.push(b);
    const last = this.bubbles.length - 1;
    if (index !== last) this.bubbles[index] = this.bubbles[last];
    this.bubbles.pop();
  }

  private releaseBubble(b: Bubble) {
    if (!b.active) return;
    const idx = this.bubbles.indexOf(b);
    if (idx >= 0) this.releaseBubbleAt(idx);
  }

  private updateBubbles(dt: number) {
    const homingRate = this.stats.bubbleHomingRate;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life -= dt;
      // 回旋折返泡：剩余 38% 弹程时向玩家折返并清空命中表二次切割
      if (this.stats.bubbleBoomerang && !b.boomerangDone && b.life <= b.lifeTotal * 0.38) {
        b.boomerangDone = true;
        b.hitIds.clear();
        const backAng = Math.atan2(this.p.y - b.img.y, this.p.x - b.img.x);
        const spd = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(backAng) * spd;
        b.vy = Math.sin(backAng) * spd;
      }
      if (homingRate > 0) {
        let best: Fish | null = null;
        let bestD2 = 340 * 340;
        for (const f of this.fish) {
          if (f.dead || b.hitIds.has(f) || (f.kind === 'prey' && this.isDevourable(f))) continue;
          const d2 = (f.spr.x - b.img.x) ** 2 + (f.spr.y - b.img.y) ** 2;
          if (d2 < bestD2) { bestD2 = d2; best = f; }
        }
        if (best) {
          const curA = Math.atan2(b.vy, b.vx);
          const wantA = Math.atan2(best.spr.y - b.img.y, best.spr.x - b.img.x);
          const diff = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(wantA - curA), -homingRate * dt, homingRate * dt);
          const spd = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(curA + diff) * spd;
          b.vy = Math.sin(curA + diff) * spd;
        }
      }
      b.img.x += b.vx * dt;
      b.img.y += b.vy * dt;
      b.img.rotation += dt * 2.4;

      const out =
        b.img.x < ARENA.x0 - 20 || b.img.x > ARENA.x1 + 20 ||
        b.img.y < ARENA.y0 - 20 || b.img.y > ARENA.y1 + 20;
      if (b.life <= 0 || out) {
        this.releaseBubbleAt(i);
        continue;
      }

      // 礁石阻挡水泡（重压爆裂泡撞石同样引爆溅射）
      if (this.world.hitsAnyRock(b.img.x, b.img.y, b.radius)) {
        if (this.stats.bubbleExplodeRadius > 0) {
          this.explodeBubble(b.img.x, b.img.y, b.shrinkMul);
        } else {
          this.fx.burst(b.img.x, b.img.y, 3, 0xbfefff, { speed: 80, life: 0.18, size: 0.14 });
        }
        this.releaseBubbleAt(i);
      }
    }
  }

  private explodeBubble(x: number, y: number, shrinkMul: number, exclude?: Fish) {
    const r = this.stats.bubbleExplodeRadius;
    if (r <= 0) return;
    this.fx.ring(x, y, 14, r, 0xff9d5c, 260);
    this.fx.burst(x, y, 7, 0xffb86b, { speed: 170, life: 0.28, size: 0.22 });
    const r2 = r * r;
    for (const f of this.fish) {
      if (f.dead || f === exclude || this.isDevourable(f)) continue;
      const dx = f.spr.x - x;
      const dy = f.spr.y - y;
      if (dx * dx + dy * dy <= r2) {
        this.shrinkFish(f, x, y, shrinkMul * 0.55, doesCounter(this.p.element, f.element));
      }
    }
  }

  spawnHazardOrb(
    x: number,
    y: number,
    angle: number,
    speed: number,
    dmg: number,
    kind: HazardKind = 'magma',
    fxExtra?: HitEffects,
  ) {
    const h = this.freeHazards.pop();
    if (!h) return;
    h.active = true;
    h.kind = kind;
    h.vx = Math.cos(angle) * speed;
    h.vy = Math.sin(angle) * speed;
    h.life =
      kind === 'spore' ? 3.5
        : kind === 'dart' || kind === 'venom_dart' ? 2.8
          : kind === 'sniper_dart' ? 1.8
            : kind === 'thorn_needle' ? 2.0
              : kind === 'scramble_orb' ? 3.2
                : kind === 'cage_mine' ? 6.5
                  : kind === 'homing_mine' ? 3.6
                    : kind === 'blazing_trail' ? 2.6
                      : kind === 'reflect' ? 2.2
                        : kind === 'ink' ? 2.9
                          : kind === 'leech_orb' ? 3.6
                            : 4.0;
    h.radius =
      kind === 'dart' || kind === 'venom_dart' ? 8
        : kind === 'sniper_dart' || kind === 'thorn_needle' ? 9
          : kind === 'reflect' ? 12
            : kind === 'blazing_trail' ? 13
              : kind === 'cage_mine' ? 17
                : kind === 'spore' || kind === 'ink' || kind === 'leech_orb' || kind === 'scramble_orb' ? 14
                  : 15;
    h.dmg = dmg;
    h.fxExtra = fxExtra;
    const texMap: Record<HazardKind, string> = {
      magma: 'hazard-orb',
      spore: 'spore-orb',
      dart: 'dart-orb',
      venom_dart: 'venom-dart',
      reflect: 'reflect-orb',
      leech_orb: 'leech-orb',
      ink: 'ink-orb',
      homing_mine: 'homing-mine',
      sniper_dart: 'sniper-dart',
      blazing_trail: 'hazard-orb',
      thorn_needle: 'thorn-needle',
      scramble_orb: 'scramble-orb',
      cage_mine: 'cage-mine',
    };
    const scaleMap: Record<HazardKind, number> = {
      magma: 0.78,
      spore: 0.85,
      dart: 1.05,
      venom_dart: 1.08,
      reflect: 0.78,
      leech_orb: 0.88,
      ink: 0.94,
      homing_mine: 0.98,
      sniper_dart: 1.12,
      blazing_trail: 0.65,
      thorn_needle: 1.1,
      scramble_orb: 0.96,
      cage_mine: 1.05,
    };
    h.img.setTexture(texMap[kind]);
    h.img.setTint(kind === 'blazing_trail' ? 0xff7733 : 0xffffff);
    h.img.setPosition(x, y);
    h.img.setRotation(kind === 'dart' || kind === 'venom_dart' || kind === 'sniper_dart' || kind === 'thorn_needle' ? angle : 0);
    h.img.setScale(scaleMap[kind]);
    h.img.setVisible(true);
    this.hazards.push(h);
  }

  private releaseHazardAt(index: number) {
    if (index < 0 || index >= this.hazards.length) return;
    const h = this.hazards[index];
    if (!h) return;
    h.active = false;
    h.fxExtra = undefined;
    h.img.setVisible(false);
    this.freeHazards.push(h);
    const last = this.hazards.length - 1;
    if (index !== last) this.hazards[index] = this.hazards[last];
    this.hazards.pop();
  }

  private updateHazards(dt: number) {
    const p = this.p;
    const pr = p.len * PLAYER.radiusFactor * 0.82 * this.stats.hitboxScale;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.life -= dt;
      if (h.kind === 'homing_mine') {
        const tx = p.x + p.vx * 0.25;
        const ty = p.y + p.vy * 0.25;
        const curA = Math.atan2(h.vy, h.vx);
        const wantA = Math.atan2(ty - h.img.y, tx - h.img.x);
        const diff = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(wantA - curA), -3.3 * dt, 3.3 * dt);
        const spd = Math.min(450, Math.hypot(h.vx, h.vy) + 145 * dt);
        h.vx = Math.cos(curA + diff) * spd;
        h.vy = Math.sin(curA + diff) * spd;
      }
      h.img.x += h.vx * dt;
      h.img.y += h.vy * dt;
      if (h.kind !== 'dart' && h.kind !== 'venom_dart' && h.kind !== 'sniper_dart' && h.kind !== 'thorn_needle') {
        h.img.rotation += dt * 4.2;
      }

      const out =
        h.img.x < ARENA.x0 - 10 || h.img.x > ARENA.x1 + 10 ||
        h.img.y < ARENA.y0 - 10 || h.img.y > ARENA.y1 + 10;
      const ignoreRock = h.kind === 'blazing_trail' || h.kind === 'cage_mine';
      if (h.life <= 0 || out || (!ignoreRock && this.world.hitsAnyRock(h.img.x, h.img.y, h.radius * 0.7))) {
        this.releaseHazardAt(i);
        continue;
      }

      const dx = h.img.x - p.x;
      const dy = h.img.y - p.y;
      const rr = pr + h.radius;
      if (dx * dx + dy * dy < rr * rr) {
        const col =
          h.kind === 'spore' ? 0xe8489c
            : h.kind === 'venom_dart' ? 0x76ff7a
              : h.kind === 'dart' ? 0x8fe4ff
                : h.kind === 'sniper_dart' || h.kind === 'thorn_needle' ? 0xff4769
                  : h.kind === 'homing_mine' || h.kind === 'cage_mine' ? 0xd975ff
                    : h.kind === 'scramble_orb' ? 0xffe47a
                      : h.kind === 'blazing_trail' ? 0xff7b38
                        : h.kind === 'reflect' ? 0xffd86b
                          : h.kind === 'leech_orb' ? 0xff7b42
                            : h.kind === 'ink' ? 0x8a4fff
                              : 0xff6b55;
        this.fx.burst(h.img.x, h.img.y, 7, col, { speed: 180, life: 0.35, size: 0.24 });
        if (p.invuln <= 0 && !this.isPlayerDashInvuln) {
          const fxOpts: HitEffects = {};
          if (h.kind === 'spore') {
            fxOpts.slowSec = 2.6;
            fxOpts.slowStrength = 0.44;
          } else if (h.kind === 'venom_dart') {
            fxOpts.poisonStacks = 1;
            fxOpts.knockback = 240;
          } else if (h.kind === 'magma') {
            fxOpts.poisonStacks = 1;
            fxOpts.knockback = 320;
          } else if (h.kind === 'reflect') {
            fxOpts.slowSec = 1.8;
            fxOpts.slowStrength = 0.34;
          } else if (h.kind === 'leech_orb') {
            fxOpts.atrophySec = 4.2;
            fxOpts.atrophyRate = 3.4;
          } else if (h.kind === 'ink') {
            fxOpts.slowSec = 2.0;
            fxOpts.slowStrength = 0.35;
            fxOpts.inkBlindSec = 3.4;
          } else if (h.kind === 'homing_mine' || h.kind === 'cage_mine') {
            fxOpts.knockback = 400;
            fxOpts.slowSec = 1.8;
            fxOpts.slowStrength = 0.35;
          } else if (h.kind === 'sniper_dart') {
            fxOpts.knockback = 340;
            fxOpts.shieldBreakMul = 1.5;
          } else if (h.kind === 'thorn_needle') {
            fxOpts.knockback = 280;
            fxOpts.label = '⚠ 荆棘反伤针！';
          } else if (h.kind === 'blazing_trail') {
            fxOpts.poisonStacks = 1;
            fxOpts.atrophySec = 2.2;
            fxOpts.atrophyRate = 2.2;
          } else if (h.kind === 'scramble_orb') {
            fxOpts.knockback = 260;
            this.scramblePlayerElement(this.boss?.element ?? 'volt');
          }
          if (h.fxExtra) Object.assign(fxOpts, h.fxExtra);
          this.hurtPlayer(h.dmg, this.boss, false, h.img.x, h.img.y, fxOpts);
        }
        this.releaseHazardAt(i);
      }
    }
  }

  /** 霸主裂地涌泉阵：在目标水域投下池化预警圈，倒计时结束引爆高伤震荡柱 */
  spawnBossStrike(x: number, y: number, radius: number, fuseSec: number, dmg: number) {
    const z = this.freeBossStrikes.pop();
    if (!z) return;
    z.active = true;
    z.x = x;
    z.y = y;
    z.radius = radius;
    z.fuse = fuseSec;
    z.fuseTotal = Math.max(0.2, fuseSec);
    z.dmg = dmg;
    z.ring.setPosition(x, y).setTint(0xff5238).setScale(radius / 124).setAlpha(0.72).setVisible(true);
    z.core.setPosition(x, y).setTint(0xff7755).setScale((radius * 0.2) / 104).setAlpha(0.36).setVisible(true);
    this.bossStrikes.push(z);
  }

  private releaseBossStrikeAt(index: number) {
    const z = this.bossStrikes[index];
    z.active = false;
    z.ring.setVisible(false);
    z.core.setVisible(false);
    this.freeBossStrikes.push(z);
    const last = this.bossStrikes.length - 1;
    if (index !== last) this.bossStrikes[index] = this.bossStrikes[last];
    this.bossStrikes.pop();
  }

  private clearBossStrikes() {
    for (let i = this.bossStrikes.length - 1; i >= 0; i--) this.releaseBossStrikeAt(i);
  }

  private updateBossStrikes(dt: number) {
    const p = this.p;
    for (let i = this.bossStrikes.length - 1; i >= 0; i--) {
      const z = this.bossStrikes[i];
      z.fuse -= dt;
      const prog = 1 - Phaser.Math.Clamp(z.fuse / z.fuseTotal, 0, 1);
      const pulse = 0.65 + 0.35 * Math.sin(this.elapsed * 26);
      z.ring.setAlpha(0.65 + 0.35 * prog);
      z.core.setScale((z.radius * (0.2 + 0.8 * prog)) / 104).setAlpha(0.32 + 0.56 * prog * pulse);
      if (z.fuse <= 0) {
        sfx.nova();
        this.shakeCamera(160, 0.006);
        this.fx.ring(z.x, z.y, 18, z.radius * 1.32, 0xff6b42, 420);
        this.fx.burst(z.x, z.y, 18, 0xffa04d, { speed: 290, life: 0.48, size: 0.32, blend: true });
        this.fx.streaks(z.x, z.y, 7, 0xffe07a, { speed: 460, life: 0.28, size: 0.42, spread: Math.PI * 2 });
        const d = Math.hypot(p.x - z.x, p.y - z.y);
        if (d <= z.radius + p.len * 0.28 && p.invuln <= 0 && !this.isPlayerDashInvuln) {
          this.hurtPlayer(z.dmg, this.boss, true, z.x, z.y, {
            knockback: 480,
            stunSec: 0.55,
            poisonStacks: 2,
          });
        }
        this.releaseBossStrikeAt(i);
      }
    }
  }

  // ---------------------------------------------------------------- 敌鱼更新

  updateFish(dt: number) {
    const p = this.p;
    const toRemove: Fish[] = [];

    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      if (f.dead) continue;
      const dx = p.x - f.spr.x;
      const dy = p.y - f.spr.y;
      const dist = Math.hypot(dx, dy) || 0.001;

      f.flash = Math.max(0, f.flash - dt);
      f.contactCd = Math.max(0, f.contactCd - dt);
      f.attackCd = Math.max(0, f.attackCd - dt);
      f.ramCd = Math.max(0, f.ramCd - dt);
      f.reflectCd = Math.max(0, f.reflectCd - dt);
      f.interruptCd = Math.max(0, f.interruptCd - dt);
      f.alertT = Math.max(0, f.alertT - dt);
      f.exposedT = Math.max(0, f.exposedT - dt);
      f.empoweredT = Math.max(0, f.empoweredT - dt);
      f.superArmorPopCd = Math.max(0, f.superArmorPopCd - dt);
      f.ccUnstoppableT = Math.max(0, f.ccUnstoppableT - dt);
      if (f.ccWinT > 0) {
        f.ccWinT = Math.max(0, f.ccWinT - dt);
        if (f.ccWinT <= 0) f.ccCount = 0;
      }
      if (f.bossHitWinT > 0) {
        f.bossHitWinT = Math.max(0, f.bossHitWinT - dt);
        if (f.bossHitWinT <= 0) f.bossHitChain = 0;
      }
      if (f.slowT > 0) {
        f.slowT = Math.max(0, f.slowT - dt);
        if (f.slowT <= 0) f.slowMul = 1;
      }

      // 酸蚀持续缩水（严守水泡绝不致死；霸主无敌/逆免疫壁垒免疫酸蚀，二阶段/进化Lv.2+酸蚀减免60%）
      if (f.acidT > 0) {
        f.acidT = Math.max(0, f.acidT - dt);
        if (f.kind === 'boss') {
          if (!isBossInvulnerable(f) && f.elemBarrierT <= 0) {
            const acidResist = f.phase2Triggered || f.bossEvoLevel >= 2 ? 0.4 : 1.0;
            this.damageBossHp(f, f.bossMaxHp * f.acidRate * 0.2 * acidResist * dt, false, true);
          }
        } else {
          const barrier = Math.max(22, this.getDevourThreshold(f) - 0.5);
          if (f.len > barrier) {
            const stageAcidScale = Math.pow(this.stageCfg.enemyShrinkScale, 0.65);
            f.len = Math.max(barrier, f.len * (1 - f.acidRate * stageAcidScale * dt));
          }
        }
        f.acidFxT -= dt;
        if (f.acidFxT <= 0) {
          f.acidFxT = 0.16;
          this.fx.burst(
            f.spr.x + Phaser.Math.FloatBetween(-f.radius * 0.6, f.radius * 0.6),
            f.spr.y + Phaser.Math.FloatBetween(-f.radius * 0.4, f.radius * 0.4),
            2, 0xd88cff, { speed: 48, life: 0.32, size: 0.18, angle: -Math.PI / 2, spread: 0.8 },
          );
        }
      }

      // 黄金锦鲤限时遁走
      if (f.despawnT > 0) {
        f.despawnT -= dt;
        if (f.despawnT <= 0) {
          this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 2.4, 0xffe066, 420);
          this.fx.pop(f.spr.x, f.spr.y - f.radius - 18, '黄金锦鲤遁走了!', '#ffe066', 16);
          toRemove.push(f);
          continue;
        }
      }

      // 动态更新可吞噬状态（切元素或河豚鼓胀后即时重算）
      const shouldDev = this.isDevourable(f);
      if (!f.devourable && shouldDev) {
        this.onDevourable(f);
      } else if (f.devourable && !shouldDev) {
        f.devourable = false;
        if (f.state === 'weak') f.state = 'wander';
      }

      // 到龄时母鱼满体型就脱离护卫；受伤时绕开礁石返回，保留母鱼回血机制。
      let returningToBrood = false;
      if (f.broodParent) {
        const mother = f.broodParent;
        f.broodAge += dt;
        if (mother.dead || mother.devourable || (f.broodAge >= 3.2 && (mother.len >= mother.spawnLen - 1 || f.broodAge >= 8))) {
          f.broodParent = null;
          f.aggro = f.mobbing = false;
          f.aggroLostT = 0;
          f.alertT = 0;
        } else if (f.broodAge >= 3.2 && canSwim(f)) {
          const md = Math.hypot(mother.spr.x - f.spr.x, mother.spr.y - f.spr.y);
          if (md < mother.radius + 22) {
            mother.len = Math.min(mother.spawnLen, mother.len * 1.075);
            this.fx.ring(mother.spr.x, mother.spr.y, mother.radius * 0.7, mother.radius * 1.9, 0xff9ed2, 380);
            this.fx.pop(mother.spr.x, mother.spr.y - mother.radius - 20, '吸收回体!', '#ffb3df', 16);
            toRemove.push(f);
            continue;
          }
          f.state = 'chase';
          f.aggro = f.mobbing = false;
          f.aggroLostT = 0;
          f.alertT = 0;
          steerAroundReefs(this.world, f, mother.spr.x, mother.spr.y, f.speed * 1.45, dt, 1.15);
          returningToBrood = true;
        }
      }

      const fromX = f.spr.x, fromY = f.spr.y;
      const aiDt = dt * this.stats.cursedEnemyBoost;
      if (f.kind === 'boss') updateBossAI(this, f, aiDt, dist, dx, dy);
      else if (!returningToBrood) updateNormalFishAI(this, f, aiDt, dist, dx, dy);

      applySteeringForces(this, f, dt);

      f.spr.x += f.vx * dt;
      f.spr.y += f.vy * dt;

      // 敌鱼与海底礁石碰撞（甲壳鱼冲锋撞石触发晕眩破绽！）
      const rHit = this.world.resolveCircleVsRocks(f.spr.x, f.spr.y, f.radius * 0.82);
      f.spr.x = rHit.x;
      f.spr.y = rHit.y;
      if (rHit.hitRock) {
        if (f.kind === 'armored' && f.state === 'lunge') {
          f.state = 'stagger';
          f.timer = 1.65;
          f.exposedT = 1.65;
          f.vx = rHit.nx * 160;
          f.vy = rHit.ny * 160;
          sfx.armorBreak();
          this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.0, 0x7ef2ff, 360);
          this.fx.pop(f.spr.x, f.spr.y - f.radius - 22, '撞石晕眩! 绕后打', '#7ef2ff', 17);
        } else {
          const dot = f.vx * rHit.nx + f.vy * rHit.ny;
          if (dot < 0) {
            f.vx -= rHit.nx * dot * 1.3;
            f.vy -= rHit.ny * dot * 1.3;
          }
        }
      }

      constrainFishToArena(f, fromX, fromY, dt);

      this.applyAppearance(f, dt);
      //生态捕食可能移走较早更新的鱼：让索引跟随当前鱼，避免漏掉下一条。
      if (this.fish[i] !== f) i = this.fish.indexOf(f);
    }

    for (const dead of toRemove) this.removeFish(dead);
  }

  private applyAppearance(f: Fish, dt = 1 / 60) {
    const s = fishScale(f);
    // 受击挤压拉伸（阻尼弹簧）+ 游动微幅摆尾呼吸 + 扑咬拉长
    f.squashT += dt;
    let sq = 0;
    if (f.squashAmp > 0) {
      sq = f.squashAmp * Math.exp(-f.squashT * 13) * Math.cos(f.squashT * 36);
      if (f.squashT > 0.6) f.squashAmp = 0;
    }
    const spd = Math.hypot(f.vx, f.vy);
    f.swimPhase += dt * ((f.kind === 'boss' ? 2.5 : 4) + Math.min(spd, 400) * 0.033);
    swimFrame(f.spr, f.swimPhase);
    const swim = Math.sin(f.swimPhase) * 0.012;
    const lungeStretch = f.state === 'lunge' ? 1.12 : 1;
    const puffScale = f.kind === 'puffer' && f.puffed ? 1.26 : 1;
    f.spr.setScale(
      s * puffScale * lungeStretch * (1 - 0.24 * sq) * (1 + swim),
      s * puffScale * (2 - lungeStretch) * (1 + 0.18 * sq) * (1 - swim),
    );
    f.radius = f.len * (f.kind === 'puffer' && f.puffed ? 0.52 : 0.4);

    if (
      spd > 8 &&
      !isTelegraphState(f.state) &&
      f.state !== 'weak' &&
      f.state !== 'beam_sweep' &&
      f.state !== 'cross_beam_sweep'
    ) {
      // 渲染只读游动方向，别把碰撞/分离力算出来的速度写回转向状态。
      faceAngle(f.spr, f.facing + Math.sin(this.elapsed * 7 + f.phase) * 0.04);
    }

    if (f.flash > 0) {
      // 真·纯白受击闪（实色白填充）
      if (f.tint !== -1) { f.spr.setTintFill(0xffffff); f.tint = -1; }
    } else {
      let tint = 0xffffff;
      if (isTelegraphState(f.state) || (f.kind === 'prey' && f.mobbing)) tint = 0xff98a4;
      else if (f.exposedT > 0) tint = 0xbef6ff;
      else if (f.slowT > 0) tint = 0x99ecff;
      else if (f.acidT > 0) tint = 0xe8ccff;
      if (tint !== f.tint) { f.spr.setTint(tint); f.tint = tint; }
    }

    // 扑咬 / 冲锋残影（红色发光剪影）
    if (f.state === 'lunge' && f.kind !== 'prey') {
      f.ghostT -= dt;
      if (f.ghostT <= 0) {
        f.ghostT = 0.045;
        this.fx.ghost(
          f.texKey, f.spr.x, f.spr.y, f.spr.scaleX, f.spr.scaleY, f.spr.rotation, f.spr.flipX,
          0xff5d73, 0.54, 0.24, f.spr.depth - 0.2,
        );
      }
    } else {
      f.ghostT = 0;
    }

    if (f.state === 'weak') {
      f.spr.setAlpha(0.72 + 0.22 * Math.sin(this.elapsed * 8 + f.phase));
    }

    if (
      f.beamSpr &&
      f.state !== 'beam_telegraph' &&
      f.state !== 'beam_sweep' &&
      f.state !== 'cross_beam_telegraph' &&
      f.state !== 'cross_beam_sweep' &&
      f.state !== 'sniper_telegraph'
    ) {
      f.beamSpr.setVisible(false);
    }
    if (f.beamSpr2 && f.state !== 'cross_beam_telegraph' && f.state !== 'cross_beam_sweep') {
      f.beamSpr2.setVisible(false);
    }

    const x = f.spr.x;
    const y = f.spr.y;
    const t = this.elapsed;
    const dev = this.isDevourable(f);

    // 1) 元素背标 & P5 精英词缀徽记（按河豚鼓胀/冰水母伞盖动态上抬，绝不压脸压眼）
    const elemScale = Phaser.Math.Clamp(f.len / 235, 0.24, 0.62);
    const hasAffix = !!f.affix && !dev;
    const topFactor =
      f.kind === 'puffer' && f.puffed ? 0.68
        : f.kind === 'puffer' || f.kind === 'jelly' ? 0.44
          : f.kind === 'boss' ? 0.41 : 0.33;
    const badgeY = y - f.len * topFactor - 8;
    f.elemSpr
      .setPosition(hasAffix ? x + elemScale * 26 : x, badgeY)
      .setScale(elemScale)
      .setAlpha(f.spr.alpha);
    if (hasAffix && f.affix) {
      f.affixSpr
        .setVisible(true)
        .setPosition(x - elemScale * 26, badgeY)
        .setScale(elemScale * 0.94)
        .setAlpha(f.spr.alpha);
    } else {
      f.affixSpr.setVisible(false);
    }

    // 2) 发现玩家感叹号 `!`
    if (f.alertT > 0) {
      f.alertSpr.setVisible(true).setPosition(x, y - f.radius - 38).setAlpha(Math.min(1, f.alertT * 2.5));
    } else {
      f.alertSpr.setVisible(false);
    }

    // 3) 霸主霸体光环 / 祭坛守卫光环 / 特殊生态鱼光环 / P5 精英词缀光环
    if (f.isMirage) {
      f.spr.setAlpha(0.62);
      f.spr.setTint(0x9eeeff);
    }

    // 霸主无敌护穹 / 荆棘反伤壳 / 逆属性免疫晶壁 & 进化冠冕可视化（零重绘 + 贴图脏检查）
    if (f.bossShellSpr) {
      if (isBossInvulnerable(f)) {
        if (f.bossShellSpr.texture.key !== 'boss-invuln-dome') f.bossShellSpr.setTexture('boss-invuln-dome');
        f.bossShellSpr
          .setVisible(true)
          .setPosition(x, y)
          .setTint(0xffffff)
          .setScale((f.len * 0.6 + 26) / 110)
          .setRotation(t * 0.9)
          .setAlpha(0.76 + 0.18 * Math.sin(t * 14));
      } else if (f.thornReflectT > 0) {
        if (f.bossShellSpr.texture.key !== 'boss-thorn-shell') f.bossShellSpr.setTexture('boss-thorn-shell');
        f.bossShellSpr
          .setVisible(true)
          .setPosition(x, y)
          .setTint(0xffffff)
          .setScale((f.len * 0.6 + 24) / 110)
          .setRotation(t * 2.5)
          .setAlpha(0.84 + 0.14 * Math.sin(t * 18));
      } else if (f.elemBarrierT > 0) {
        if (f.bossShellSpr.texture.key !== 'boss-elem-shield') f.bossShellSpr.setTexture('boss-elem-shield');
        f.bossShellSpr
          .setVisible(true)
          .setPosition(x, y)
          .setTint(ELEMENT_META[f.element].tint)
          .setScale((f.len * 0.6 + 22) / 110)
          .setRotation(-t * 1.3)
          .setAlpha(0.78 + 0.16 * Math.sin(t * 12));
      } else {
        f.bossShellSpr.setVisible(false);
      }
    }
    if (f.bossCrownSpr) {
      if (f.bossEvoLevel >= 1 && !f.isMirage) {
        f.bossCrownSpr
          .setVisible(true)
          .setPosition(x, y - f.len * 0.26 - 38)
          .setScale(0.62 + f.bossEvoLevel * 0.08)
          .setTint(f.bossEvoLevel >= 5 ? 0xff7042 : 0xffe066)
          .setAlpha(f.spr.alpha);
      } else {
        f.bossCrownSpr.setVisible(false);
      }
    }

    if (f.kind === 'boss' && isBossSuperArmor(f)) {
      const rage = getBossRageMetrics(f);
      f.eliteRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setTint(f.isSplitClone ? 0xd975ff : rage.missingRatio >= 0.65 ? 0xff5a36 : 0xffc84d)
        .setScale((f.len * 0.58 + 10) / 88)
        .setAlpha(0.55 + 0.3 * Math.sin(t * (9 + rage.missingRatio * 8) + f.phase));
    } else if (f.empoweredT > 0) {
      f.eliteRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setTint(0xffbe3d)
        .setScale((f.len * (dev ? 0.66 : 0.58) + (dev ? 12 : 8)) / 88)
        .setAlpha(0.7 + 0.25 * Math.sin(t * 13 + f.phase));
    } else if (f.isShrineGuard && !dev) {
      f.eliteRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setTint(0xffd86b)
        .setScale((f.len * 0.56 + 6) / 88)
        .setAlpha(0.5 + 0.25 * Math.sin(t * 7 + f.phase));
    } else if (isSpecialFish(f.kind)) {
      f.eliteRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setTint(SPECIAL_FISH_META[f.kind].tint)
        .setScale((f.radius * 1.42 + 8) / 88)
        .setAlpha(0.58 + 0.28 * Math.sin(t * 8 + f.phase));
    } else if (isEnemyCcUnstoppable(f) && !dev) {
      f.eliteRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setTint(0xff9e3d)
        .setScale((f.len * 0.58 + 8) / 88)
        .setAlpha(0.62 + 0.3 * Math.sin(t * 14 + f.phase));
    } else if (hasAffix && f.affix) {
      f.eliteRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setTint(ELITE_AFFIXES[f.affix].tint)
        .setScale((f.len * 0.56 + 6) / 88)
        .setAlpha(0.66 + 0.24 * Math.sin(t * 7 + f.phase));
    } else {
      f.eliteRingSpr.setVisible(false);
    }

    // 4) 可吞噬绿色脉冲圈
    if (dev) {
      f.ringSpr
        .setVisible(true)
        .setPosition(x, y)
        .setScale((f.len * 0.58 + 6) / 88)
        .setAlpha(0.45 + 0.3 * Math.sin(t * 9 + f.phase));
    } else {
      f.ringSpr.setVisible(false);
    }

    // 5) 头顶削弱进度条
    if (!dev && f.kind !== 'prey' && !f.isMirage && f.spawnLen - f.len > 1.5) {
      const bw = Phaser.Math.Clamp(f.radius * 2.4, 56, 120);
      const by = y - f.radius - 26;
      const target = this.getDevourThreshold(f);
      const prog = Phaser.Math.Clamp((f.spawnLen - f.len) / Math.max(1, f.spawnLen - target), 0, 1);
      f.barBgSpr.setVisible(true).setPosition(x, by).setDisplaySize(bw + 4, 10);
      f.barFillSpr.setVisible(true).setPosition(x - bw / 2, by).setScale(bw / 120, 1);
      f.barFillSpr.setCrop(0, 0, Math.max(2, Math.round(120 * prog)), 7);
      f.barFillSpr.setTint(prog > 0.72 ? 0x9dffb0 : doesCounter(this.p.element, f.element) ? 0x7ef2ff : 0xffd166);
    } else {
      f.barBgSpr.setVisible(false);
      f.barFillSpr.setVisible(false);
    }

    // 6) 红色攻击预警
    if (f.state === 'telegraph' || f.state === 'dart_telegraph' || f.state === 'barrage_telegraph') {
      const prog = 1 - Phaser.Math.Clamp(f.timer / Math.max(0.01, f.telegraphTotal), 0, 1);
      const spread = f.state === 'dart_telegraph'
        ? 0.12
        : f.state === 'barrage_telegraph'
          ? 0.58
          : f.kind === 'giant'
            ? 0.52
            : f.kind === 'boss'
              ? 0.44
              : f.kind === 'hunter'
                ? 0.22
                : 0.32;
      const reach = f.state === 'dart_telegraph'
        ? 230
        : f.state === 'barrage_telegraph'
          ? 640
          : f.len * (f.charge ? 3.8 : f.kind === 'hunter' ? 2.8 : 2.3);
      f.teleConeSpr
        .setVisible(true)
        .setPosition(x, y)
        .setRotation(f.lockAngle)
        .setScale(reach / 256, (reach * Math.tan(spread)) / 128)
        .setAlpha(0.28 + 0.55 * prog);
      f.teleRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setScale((f.radius + 8 + prog * 14) / 118)
        .setAlpha(0.32 + 0.45 * prog);
    } else if (f.state === 'tail_telegraph') {
      const prog = 1 - Phaser.Math.Clamp(f.timer / Math.max(0.01, f.telegraphTotal), 0, 1);
      f.teleConeSpr.setVisible(false);
      f.teleRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setScale((70 + prog * 145) / 118)
        .setAlpha(0.3 + 0.6 * prog);
    } else if (f.state === 'vortex_telegraph') {
      const prog = 1 - Phaser.Math.Clamp(f.timer / Math.max(0.01, f.telegraphTotal), 0, 1);
      f.teleConeSpr.setVisible(false);
      const startR = f.kind === 'boss' ? 760 : 360;
      const shrinkR = f.kind === 'boss' ? 320 : 220;
      f.teleRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setScale((startR - prog * shrinkR) / 118)
        .setAlpha(0.34 + 0.52 * prog);
    } else if (
      f.state === 'nova_telegraph' ||
      f.state === 'spore_telegraph' ||
      f.state === 'spiral_telegraph' ||
      f.state === 'beam_telegraph' ||
      f.state === 'cross_beam_telegraph' ||
      f.state === 'mines_telegraph' ||
      f.state === 'blink_telegraph' ||
      f.state === 'boss_split_cast' ||
      f.state === 'boss_blink_telegraph' ||
      f.state === 'pack_roar_telegraph' ||
      f.state === 'thorn_telegraph' ||
      f.state === 'cage_telegraph' ||
      f.state === 'scramble_telegraph' ||
      f.state === 'mirage_telegraph' ||
      f.state === 'quake_telegraph' ||
      f.state === 'puff_telegraph' ||
      f.state === 'shock_telegraph' ||
      f.state === 'frost_telegraph' ||
      f.state === 'ink_telegraph'
    ) {
      const prog = 1 - Phaser.Math.Clamp(f.timer / Math.max(0.01, f.telegraphTotal), 0, 1);
      f.teleConeSpr.setVisible(false);
      const maxR =
        f.state === 'shock_telegraph' ? 195
          : f.state === 'frost_telegraph' ? 215
            : f.state === 'spore_telegraph' || f.state === 'puff_telegraph' || f.state === 'ink_telegraph' || f.state === 'blink_telegraph'
              ? f.radius * 1.85
              : f.radius * 3.0;
      f.teleRingSpr
        .setVisible(true)
        .setPosition(x, y)
        .setScale((f.radius + prog * (maxR - f.radius)) / 118)
        .setAlpha(0.35 + 0.55 * prog);
    } else {
      f.teleConeSpr.setVisible(false);
      f.teleRingSpr.setVisible(false);
    }
  }

  private updateReticleAndRange() {
    const p = this.p;
    const rangeR = (p.len * this.stats.devourRatio) * PLAYER.radiusFactor + 6;
    this.playerRangeSpr.setPosition(p.x, p.y).setScale(rangeR / 88);

    const ptr = this.input.activePointer;
    this.reticleSpr.setVisible(this.hasPointer && !this.paused && !this.over && !this.overlay.isOpen);
    this.reticleSpr.setPosition(ptr.x, ptr.y);
  }

  // ---------------------------------------------------------------- 判定与碰撞

  calcBossMaxHp(): number {
    // 爽快流畅的 1→5 关霸主血量曲线（拒绝第 1 关海绵拉锯，无尽模式平稳递增）
    const baseTable = [1950, 3200, 4800, 6800, 9200];
    const idx = Math.max(0, this.stageNum - 1);
    const base =
      idx < baseTable.length
        ? baseTable[idx]
        : Math.round(9200 + (idx - 4) * 3400 + (idx - 4) * (idx - 4) * 650);
    const diffMul = this.difficulty.id === 'abyss' ? 1.28 : this.difficulty.id === 'normal' ? 0.82 : 1.0;
    return Math.round(base * diffMul);
  }

  /** 霸主虚弱可吞血线（严格封顶 ≤ 12% 最大血量，杜绝满血或词条导致提前虚弱） */
  getBossWeakHpThreshold(f: Fish): number {
    if (f.bossMaxHp <= 0 || f.isMirage) return 0;
    let bonus = 0;
    if (doesCounter(this.p.element, f.element)) bonus += 0.05;
    bonus += Math.max(0, this.stats.devourRatio - PLAYER.devourRatio) * 0.28;
    bonus += this.status.getDevourRatioBonus() * 0.2;
    return f.bossMaxHp * Math.min(0.12, bonus);
  }

  /**
   * 霸主独立血量削减入口（全防护体系）：
   * 1) 绝对无敌拦截  2) 逆属性免疫壁垒（非克制免疫+反弹，克制 8 击碎壁重创）
   * 3) 荆棘反伤壳（反弹尖刺针+少量反伤） 4) 单发上限 + 散射衰减 + 2.5s 爆发熔断无敌
   */
  damageBossHp(f: Fish, rawDmg: number, isBubble: boolean, countered = true, hitX?: number, hitY?: number): number {
    if (f.kind !== 'boss' || f.bossMaxHp <= 0 || rawDmg <= 0 || f.isMirage) return 0;
    const weakHp = this.getBossWeakHpThreshold(f);
    if (f.bossHp <= weakHp + 0.5) {
      if (!f.devourable) this.onDevourable(f);
      return 0;
    }

    // 1) 短暂绝对无敌拦截
    if (isBossInvulnerable(f)) {
      if (f.superArmorPopCd <= 0) {
        f.superArmorPopCd = 0.65;
        this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.7, f.radius * 1.9, 0xffe888, 280);
        this.fx.pop(f.spr.x, f.spr.y - f.radius - 30, '⛨ 绝对无敌！', '#fff0a8', 18);
      }
      return 0;
    }

    // 2) 逆属性结晶免疫壁垒：非克制免疫并 35% 反弹；克制连击 8 次碎壁造成 5% 重创
    if (f.elemBarrierT > 0 && isBubble) {
      if (!countered) {
        if (f.reflectCd <= 0 && Math.random() < 0.35) {
          f.reflectCd = 0.24;
          const refA = Math.atan2(this.p.y - (hitY ?? f.spr.y), this.p.x - (hitX ?? f.spr.x));
          this.spawnHazardOrb(hitX ?? f.spr.x, hitY ?? f.spr.y, refA, 560, 18, 'reflect');
          sfx.reflect();
        }
        if (f.superArmorPopCd <= 0) {
          f.superArmorPopCd = 0.75;
          this.fx.pop(f.spr.x, f.spr.y - f.radius - 30, `🛡 免疫！需${ELEMENT_META[counterOf(f.element)].name}破壁`, '#d8f6ff', 17);
        }
        return 0;
      }
      f.elemBarrierHits++;
      if (f.elemBarrierHits >= 8) {
        f.elemBarrierT = 0;
        f.elemBarrierHits = 0;
        f.exposedT = Math.max(f.exposedT, 2.0);
        const shatterDmg = f.bossMaxHp * 0.05;
        f.bossHp = Math.max(weakHp, f.bossHp - shatterDmg);
        sfx.armorBreak();
        this.shakeCamera(240, 0.009);
        this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.5, f.radius * 3.0, 0x7ef2ff, 480);
        this.fx.pop(f.spr.x, f.spr.y - f.radius - 34, '💥 逆属性破壁重创 -5%！', '#7ef2ff', 21);
        if (f.bossHp <= weakHp + 0.5) {
          this.onDevourable(f);
          return shatterDmg;
        }
      }
    }

    // 3) 荆棘反伤壳：普通水泡命中会反弹尖刺针并反噬玩家少量血量
    if (f.thornReflectT > 0 && isBubble && f.thornRetaliateCd <= 0) {
      f.thornRetaliateCd = 0.28;
      const retA = Math.atan2(this.p.y - f.spr.y, this.p.x - f.spr.x);
      this.spawnHazardOrb(f.spr.x, f.spr.y, retA, 690, 18, 'thorn_needle');
      if (this.p.hp > 18 && this.p.invuln <= 0) {
        this.p.hp = Math.max(12, this.p.hp - 5);
        this.fx.pop(this.p.x, this.p.y - this.p.len * 0.65 - 24, '⚠ 反伤 -5', '#ff6e90', 15);
      }
    }

    let dmg = rawDmg;
    if (f.exposedT > 0) dmg *= 1.35;
    if (isBubble) {
      // 温和散射系数与更宽松单发上限，让成型肉鸽构筑真正体验到高伤爽感
      const chainScale = [1.0, 0.78, 0.62, 0.5, 0.42][Math.min(f.bossHitChain, 4)];
      dmg *= chainScale;
      f.bossHitChain = Math.min(8, f.bossHitChain + 1);
      f.bossHitWinT = 0.075;
      const hitCapFrac = Math.max(0.02, 0.026 - (this.stageNum - 1) * 0.0012);
      dmg = Math.min(dmg, f.bossMaxHp * hitCapFrac);
    }
    const prev = f.bossHp;
    f.bossHp = Math.max(weakHp, f.bossHp - dmg);
    const dealt = prev - f.bossHp;

    const hpFrac = Phaser.Math.Clamp((f.bossHp - weakHp) / Math.max(1, f.bossMaxHp - weakHp), 0, 1);
    f.len = Math.round(f.spawnLen * (0.68 + 0.32 * hpFrac));
    if (f.bossHp <= weakHp + 0.5) this.onDevourable(f);
    return dealt;
  }

  getEffectiveDevourRatio(f: Fish): number {
    const frenzyBonus = this.frenzyT > 0 ? 0.15 : 0;
    const base = this.stats.devourRatio + this.status.getDevourRatioBonus() + frenzyBonus;
    return doesCounter(this.p.element, f.element)
      ? base + this.stats.counterDevourBonus
      : base;
  }

  getDevourThreshold(f: Fish): number {
    if (f.kind === 'boss') {
      return Math.min(this.p.len * this.getEffectiveDevourRatio(f), f.spawnLen * 0.72);
    }
    return this.p.len * this.getEffectiveDevourRatio(f);
  }

  isDevourable(f: Fish): boolean {
    if (f.kind === 'puffer' && f.puffed) return false;
    if (f.kind === 'boss') {
      if (f.bossMaxHp <= 0) return false;
      return f.bossHp <= this.getBossWeakHpThreshold(f) + 0.5;
    }
    return f.len <= this.getDevourThreshold(f) + 0.5;
  }

  resolveCollisions() {
    const p = this.p;
    const s = this.stats;

    // 1) 水泡 → 珍珠宝箱 & 敌鱼（重入安全：防止霸主爆发熔断脉冲清泡时索引越界报错）
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      if (i >= this.bubbles.length) continue;
      const b = this.bubbles[i];
      if (!b || !b.active) continue;
      let consumed = false;
      const bAngle = Math.atan2(b.vy, b.vx);

      // 先检测珍珠宝箱
      for (const c of this.props.chests) {
        if (c.opened) continue;
        const dx = c.x - b.img.x;
        const dy = c.y - b.img.y;
        const rr = c.radius + b.radius;
        if (dx * dx + dy * dy < rr * rr) {
          this.fx.burst(b.img.x, b.img.y, 6, 0xffd86b, { speed: 140, life: 0.28, size: 0.22 });
          if (this.props.damageChest(c, 1)) {
            this.onChestOpened(c);
          } else {
            sfx.chestCrack();
          }
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.releaseBubble(b);
        continue;
      }

      for (const f of this.fish) {
        if (!b.active) break;
        if (f.dead || b.hitIds.has(f)) continue;
        const mobPrey = f.kind === 'prey' && (f.mobbing || f.state === 'telegraph' || f.state === 'lunge');
        if (this.isDevourable(f) && !mobPrey) continue;

        const dx = f.spr.x - b.img.x;
        const dy = f.spr.y - b.img.y;
        const rr = f.radius * 0.88 + b.radius;
        if (dx * dx + dy * dy < rr * rr) {
          b.hitIds.add(f);
          const wasTelegraph = isTelegraphState(f.state);
          const countered = b.omniCounter || doesCounter(p.element, f.element);
          if (f.isMirage) {
            this.fx.burst(f.spr.x, f.spr.y, 12, 0x9ef0ff, { speed: 220, life: 0.35, size: 0.24 });
            this.fx.pop(f.spr.x, f.spr.y - f.radius - 16, '击碎幻象！', '#9ef0ff', 16);
            this.removeFish(f);
            sfx.hit(true, this.comboPitch);
          } else if (mobPrey) {
            f.state = 'stagger';
            f.timer = 1.0;
            f.mobbing = false;
            f.flash = 0.06;
            this.squashFish(f, 0.7);
            this.knockbackFish(f, bAngle, Math.max(240, b.knockback));
            sfx.hit(countered, this.comboPitch);
            this.fx.burst(b.img.x, b.img.y, 4, 0x9dffb0, { speed: 120, life: 0.24, size: 0.18 });
          } else if (f.kind === 'puffer' && f.puffed) {
            f.puffHits++;
            f.flash = 0.07;
            this.squashFish(f, 0.75);
            this.knockbackFish(f, bAngle, Math.max(180, b.knockback));
            sfx.hit(countered, this.comboPitch);
            this.fx.burst(b.img.x, b.img.y, 6, 0xc8ff57, { speed: 160, life: 0.28, size: 0.2 });
            if (f.puffHits >= 2) {
              f.puffed = false;
              f.puffHits = 0;
              f.spr.setTexture('fish-puffer');
              f.state = 'stagger';
              f.timer = 1.25;
              sfx.interrupt(this.comboPitch);
              this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.0, 0xc8ff57, 360);
              this.fx.pop(f.spr.x, f.spr.y - f.radius - 22, '毒刺泄气！趁现在吃', '#d8ff7a', 17);
            }
          } else {
            // 蓄力巨泡可直接震碎霸主荆棘反伤壳！
            if (f.kind === 'boss' && b.isMega && f.thornReflectT > 0) {
              f.thornReflectT = 0;
              f.exposedT = Math.max(f.exposedT, 1.8);
              this.damageBossHp(f, f.bossMaxHp * 0.035, false, true);
              sfx.armorBreak();
              this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.6, 0xffe07a, 420);
              this.fx.pop(f.spr.x, f.spr.y - f.radius - 32, '💥 巨泡震碎反伤壳！', '#ffe07a', 20);
            }
            this.shrinkFish(f, b.img.x, b.img.y, b.shrinkMul, countered);
            if (b.knockback > 0) this.knockbackFish(f, bAngle, b.knockback);
            const mb = this.stageCfg.mapBuff;
            if (mb.innateAcidRate > 0 || this.species.innateAcid) {
              this.applyAcid(f, 2.0, Math.max(mb.innateAcidRate, this.species.innateAcid ? 0.028 : 0));
            }
            if (countered && mb.counterSlowSec > 0) {
              this.applyFishSlow(f, mb.counterSlowSec, 0.7);
            }
            if (this.status.frostArmorT > 0) {
              this.applyFishSlow(f, 2.2, 0.65);
            }
            if (this.status.overclockT > 0 && wasTelegraph) {
              this.interruptFish(f, 0.55);
            }
            this.build.emitBubbleHit({
              host: this,
              fish: f,
              hitX: b.img.x,
              hitY: b.img.y,
              bulletAngle: bAngle,
              countered,
              wasTelegraph,
            });
            if (s.bubbleExplodeRadius > 0) {
              this.explodeBubble(b.img.x, b.img.y, b.shrinkMul, f);
            }
          }

          if (!b.active) break;
          if (b.pierceLeft > 0) {
            b.pierceLeft--;
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) this.releaseBubble(b);
    }

    const pr = p.len * PLAYER.radiusFactor;

    // 2) 玩家 → 珍珠宝箱
    for (const c of this.props.chests) {
      if (c.opened) continue;
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const maxD = pr + c.radius;
      if (dx * dx + dy * dy > maxD * maxD) continue;
      if (p.dashT > 0) {
        if (this.props.damageChest(c, 99)) this.onChestOpened(c);
      } else {
        const d = Math.hypot(dx, dy) || 1;
        const push = (maxD - d) * 0.6;
        p.x -= (dx / d) * push;
        p.y -= (dy / d) * push;
        if (this.hintCd <= 0) {
          this.hintCd = 1.6;
          this.fx.pop(c.x, c.y - 44, '冲刺或水泡打破秘宝！', '#ffe27a', 16);
        }
      }
    }

    // 3) 玩家 → 4 种即时战术道具
    for (const pk of this.props.pickups) {
      if (pk.collected) continue;
      const dx = pk.x - p.x;
      const dy = pk.y - p.y;
      const rr = pr + pk.radius + 6;
      if (dx * dx + dy * dy <= rr * rr) {
        this.onPickupCollected(pk);
      }
    }

    // 4) 玩家 → 深海挑战祭坛
    const sh = this.props.shrine;
    if (sh && sh.state === 'idle' && p.dashT > 0) {
      const dx = sh.x - p.x;
      const dy = sh.y - p.y;
      const rr = pr + sh.radius + 14;
      if (dx * dx + dy * dy <= rr * rr) {
        this.activateShrine();
      }
    }

    // 5) 玩家 → 敌鱼
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i];
      if (f.dead) continue;
      const dx = f.spr.x - p.x;
      const dy = f.spr.y - p.y;
      const maxD = pr + f.radius * 0.88;
      if (dx * dx + dy * dy > maxD * maxD) continue;
      const d = Math.hypot(dx, dy) || 0.001;

      const dev = this.isDevourable(f);
      const piranhaBitePriority =
        f.kind === 'prey' &&
        (f.state === 'lunge' || (f.mobbing && f.state === 'telegraph')) &&
        p.dashT <= 0 &&
        p.len < f.len * 2.8;

      if (dev && !piranhaBitePriority && (p.dashT > 0 || f.len <= p.len * s.autoEatRatio)) {
        this.devour(f);
        continue;
      }
      if (dev && !piranhaBitePriority) {
        if (this.hintCd <= 0 && f.kind !== 'prey') {
          this.hintCd = 1.6;
          this.fx.pop(p.x, p.y - p.len * 0.5 - 16, '冲刺吞噬！', '#c6ffd8', 18);
        }
        const push = (maxD - d) * 0.5;
        p.x -= (dx / d) * push * 0.6;
        p.y -= (dy / d) * push * 0.6;
        f.spr.x += (dx / d) * push * 0.4;
        f.spr.y += (dy / d) * push * 0.4;
        continue;
      }

      // 冲撞破甲（含河豚「棘刺狂怒」临时 20% 破甲）
      const armorBreakAmt = Math.max(s.dashArmorBreak, this.status.getDashArmorBreakBonus());
      if (p.dashT > 0 && armorBreakAmt > 0) {
        if (f.ramCd <= 0) {
          f.ramCd = f.kind === 'boss' ? 0.75 : 0.45;
          p.invuln = Math.max(p.invuln, 0.28);
          p.dashT = s.dashRamExtend > 0 ? Math.min(0.42, p.dashT + s.dashRamExtend) : 0;

          const stageArmScale = Math.pow(this.stageCfg.enemyShrinkScale, 0.65);
          const effectiveBreak = f.kind === 'boss' ? armorBreakAmt * 0.24 : armorBreakAmt * stageArmScale;
          if (f.kind === 'boss') {
            if (f.thornReflectT > 0) {
              f.thornReflectT = 0;
              f.exposedT = Math.max(f.exposedT, 1.8);
              this.fx.pop(f.spr.x, f.spr.y - f.radius - 42, '💥 破甲震碎反伤壳！', '#ffe07a', 20);
            }
            this.damageBossHp(f, f.bossMaxHp * effectiveBreak, false, true);
          } else {
            const barrier = Math.max(22, this.getDevourThreshold(f) - 0.5);
            f.len = Math.max(barrier, f.len * (1 - effectiveBreak));
            if (f.len <= barrier + 0.5) this.onDevourable(f);
          }
          f.flash = 0.08;
          if (canPursuePlayer(f)) markPlayerTarget(this, f);

          const ang = Math.atan2(dy, dx);
          this.knockbackFish(f, ang, f.kind === 'boss' ? 380 : 560);
          p.vx = -Math.cos(ang) * 260;
          p.vy = -Math.sin(ang) * 260;
          this.squashFish(f, 1.15);
          this.squashPlayer(0.7);
          this.kickCamera(ang, 11);
          this.fx.streaks((p.x + f.spr.x) * 0.5, (p.y + f.spr.y) * 0.5, 9, 0xffe08a, {
            speed: 520, life: 0.3, size: 0.48, angle: ang, spread: 1.6,
          });
          this.bumpCombo('破甲');

          if (isTelegraphState(f.state)) this.interruptFish(f, 0.9, true);

          sfx.armorBreak();
          this.hitstop = 0.055;
          this.shakeCamera(150, 0.007);
          this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.7, f.radius * 2.2, 0xffbe4d, 380);
          this.fx.burst(
            (p.x + f.spr.x) * 0.5, (p.y + f.spr.y) * 0.5, 12, 0xffd166,
            { speed: 260, life: 0.42, size: 0.28 },
          );
          const pct = Math.max(1, Math.round(effectiveBreak * 100));
          this.fx.pop(f.spr.x, f.spr.y - f.radius - 22, `破甲 -${pct}%`, '#ffd84d', 20);
        }
        continue;
      }

      const dmgMaxD = pr * s.hitboxScale + f.radius * 0.88;
      if (d <= dmgMaxD && p.invuln <= 0 && f.contactCd <= 0) {
        const biting = f.state === 'lunge' || f.state === 'feast_lunge';
        let dmg = f.isMirage
          ? 24
          : biting
            ? (f.kind === 'boss' && f.charge ? 72 : SPECS[f.kind].biteDmg)
            : SPECS[f.kind].contactDmg;
        if (f.kind === 'boss' && !f.isMirage) dmg = Math.round(dmg * getBossEvoMetrics(f).dmgMul);
        if (hasAffix(f, 'frenzied')) dmg = Math.round(dmg * 1.35);
        if (f.empoweredT > 0) dmg = Math.round(dmg * 1.3);
        if (p.dashT > 0) dmg = Math.round(dmg * 1.35);
        if (dmg > 0) {
          const meleeFx: HitEffects = { ...buildAffixHitFx(f) };
          if (f.kind === 'prey') {
            meleeFx.knockback = 180;
            if (f.broodParent) {
              meleeFx.atrophySec = 2.8;
              meleeFx.atrophyRate = 2.6;
            }
          } else if (f.kind === 'hunter' && biting) {
            meleeFx.knockback = 360;
            meleeFx.atrophySec = 3.2;
            meleeFx.atrophyRate = 3.0;
          } else if (f.kind === 'armored' && biting) {
            meleeFx.knockback = 580;
          } else if (f.kind === 'giant' && biting) {
            meleeFx.knockback = 620;
          } else if (f.kind === 'boss' && biting) {
            meleeFx.knockback = f.charge ? 820 : 580;
            if (f.charge) meleeFx.stunSec = 0.45;
          } else if (f.kind === 'leech') {
            meleeFx.knockback = 240;
            meleeFx.atrophySec = 4.5;
            meleeFx.atrophyRate = 3.6;
          } else if (f.kind === 'puffer' && f.puffed) {
            meleeFx.knockback = 680;
            meleeFx.poisonStacks = 1;
            meleeFx.label = '河豚毒刺反弹！';
          }
          this.hurtPlayer(dmg, f, biting, undefined, undefined, meleeFx);
          f.contactCd = Math.max(0.58, 0.72 - (this.stageNum - 1) * 0.04);
          if (f.isMirage) {
            this.removeFish(f);
            continue;
          }
        }
      }
      const push = Math.max(0, maxD - d) * 0.6;
      p.x -= (dx / d) * push;
      p.y -= (dy / d) * push;
      f.spr.x += (dx / d) * push * 0.35;
      f.spr.y += (dy / d) * push * 0.35;
    }
  }

  // ---------------------------------------------------------------- 探索宝箱 / 道具 / 祭坛结算

  private onChestOpened(c: PearlChest) {
    sfx.chestOpen();
    this.score += 600;
    this.spawnPearls(c.x, c.y, 10 + this.stageNum * 2, 5);
    if (this.stageBounty?.kind === 'chests') this.advanceBounty(1);
    this.shakeCamera(180, 0.007);
    this.fx.ring(c.x, c.y, 24, 210, 0xffd84d, 480);
    this.fx.burst(c.x, c.y, 22, 0xffe27a, { speed: 260, life: 0.65, size: 0.3, blend: true });
    this.fx.pop(c.x, c.y - 24, '珍珠秘宝！额外三选一', '#ffe27a', 22);

    if (this.build.rollChoices(3, { stageNum: this.stageNum }).length > 0) {
      this.queueDraft(
        `探索秘宝 · ${this.stageCfg.subtitle}`,
        '珍珠宝箱 · 额外进化三选一',
        '先点击卡牌或按 1 / 2 / 3 选中，再点「确定选择」或按 Enter 继续（支持 R 重抽 / B 屏蔽）',
      );
    } else {
      this.p.hp = this.p.maxHp;
      this.score += 1200;
      this.fx.pop(c.x, c.y - 50, '词条已满级 · 满血 +1200分', '#9dffb0', 18);
    }
  }

  private onPickupCollected(pk: WorldPickup) {
    this.props.collectPickup(pk);
    sfx.pickup();
    const p = this.p;

    switch (pk.kind) {
      case 'speed': {
        p.currentBuffT = Math.max(p.currentBuffT, 8.0);
        this.fx.ring(pk.x, pk.y, 18, 130, 0x5cf0ff, 340);
        this.fx.burst(pk.x, pk.y, 10, 0x7ef2ff, { speed: 180, life: 0.4, size: 0.24 });
        this.fx.pop(pk.x, pk.y - 20, '涡流加速 8s！', '#7ef2ff', 20);
        break;
      }
      case 'surge': {
        p.surgeBuffT = Math.max(p.surgeBuffT, 8.0);
        this.fx.ring(pk.x, pk.y, 18, 130, 0x70b8ff, 340);
        this.fx.burst(pk.x, pk.y, 10, 0x99d0ff, { speed: 180, life: 0.4, size: 0.24 });
        this.fx.pop(pk.x, pk.y - 20, '狂涌气泡 8s！', '#99d0ff', 20);
        break;
      }
      case 'heal': {
        const amt = Math.round(p.maxHp * 0.35);
        p.hp = Math.min(p.maxHp, p.hp + amt);
        this.status.cleanseAllDebuffs();
        p.slowT = 0;
        p.stun = 0;
        sfx.cleanse();
        this.fx.ring(pk.x, pk.y, 18, 130, 0x6ef7a8, 340);
        this.fx.burst(pk.x, pk.y, 12, 0x9dffb0, { speed: 170, life: 0.42, size: 0.24 });
        this.fx.pop(pk.x, pk.y - 20, `生命珊瑚 +${amt} HP · 净化异常`, '#9dffb0', 19);
        break;
      }
      case 'prism': {
        const el = pk.element ?? 'volt';
        const em = ELEMENT_META[el];
        p.element = el;
        p.elemFlashT = 0.28;
        this.lastElem = null;
        sfx.elemShift();
        this.fx.ring(pk.x, pk.y, 24, 380, em.tint, 520);
        this.fx.burst(pk.x, pk.y, 18, em.tint, { speed: 240, life: 0.52, size: 0.28, blend: true });
        this.fx.pop(pk.x, pk.y - 24, `棱镜切换：${em.name}${em.symbol} 冲击波！`, em.color, 20);
        // 棱镜冲击波：削弱周围 420px 内所有被该属性克制的敌鱼 12%（霸主折算为 6% 血量，绝不致死）
        for (const f of this.fish) {
          if (f.dead || !doesCounter(el, f.element)) continue;
          if (Math.hypot(f.spr.x - pk.x, f.spr.y - pk.y) <= 420) {
            if (f.kind === 'boss') {
              if (!f.devourable) {
                this.damageBossHp(f, f.bossMaxHp * 0.06, false);
                f.flash = 0.08;
                this.squashFish(f, 0.8);
              }
            } else {
              const barrier = Math.max(22, this.getDevourThreshold(f) - 0.5);
              if (f.len > barrier) {
                f.len = Math.max(barrier, f.len * 0.88);
                f.flash = 0.08;
                this.squashFish(f, 0.8);
                if (f.len <= barrier + 0.5) this.onDevourable(f);
              }
            }
          }
        }
        break;
      }
    }
  }

  activateShrine() {
    const sh = this.props.shrine;
    if (!sh || sh.state !== 'idle') return;
    sh.state = 'active';
    sh.guardsRemaining = 2;
    sh.hintTxt.setVisible(false);

    sfx.shrineActivate();
    this.shakeCamera(340, 0.009);
    this.fx.ring(sh.x, sh.y, 30, 340, 0xd49eff, 620);
    this.fx.burst(sh.x, sh.y, 24, 0xffd86b, { speed: 280, life: 0.65, size: 0.3, blend: true });
    this.showBanner('深海祭坛已激活 · 吞噬 2 条精英守卫！', '#f3d9ff', 2200, 210);

    const guardKinds: FishKind[] = this.stageNum >= 2 ? ['armored', 'giant'] : ['hunter', 'hunter'];
    guardKinds.forEach((kind, i) => {
      const ang = i * Math.PI + 0.4;
      const gx = Phaser.Math.Clamp(sh.x + Math.cos(ang) * 190, ARENA.x0 + 100, ARENA.x1 - 100);
      const gy = Phaser.Math.Clamp(sh.y + Math.sin(ang) * 190, ARENA.y0 + 100, ARENA.y1 - 100);
      const g = this.spawnAt(kind, { x: gx, y: gy }, ELEMENTS[(i + 1) % 3], false);
      g.isShrineGuard = true;
      markPlayerTarget(this, g, 8);
      g.len = Math.min(SPECS[kind].lenMax, Math.max(g.len, Math.round(this.p.len * 1.15)));
      g.spawnLen = g.len;
    });
  }

  private onShrineCleared() {
    const sh = this.props.shrine;
    if (!sh) return;
    sh.state = 'cleared';
    sfx.chestOpen();
    this.score += 1200;
    this.spawnPearls(this.p.x, this.p.y, 18 + this.stageNum * 4, 7);
    this.addFrenzyCharge(55);
    if (this.stageBounty?.kind === 'shrine') this.advanceBounty(1);
    this.notifyMilestone(meta.unlockMilestone('shrine_clear'));
    this.p.hp = this.p.maxHp;
    this.shakeCamera(360, 0.01);
    this.fx.ring(this.p.x, this.p.y, 24, 380, 0xffd86b, 680);
    this.fx.burst(this.p.x, this.p.y, 32, 0xd49eff, { speed: 340, life: 0.8, size: 0.34, blend: true });
    this.showBanner('祭坛试炼通关 · 双倍进化奖励！', '#ffe27a', 2000, 210);

    this.queueDraft(
      '深海祭坛奖励 1 / 2',
      '祭坛秘仪 · 双倍进化（第一项）',
      '击败精英守卫赢得双倍词条强化！',
    );
    this.queueDraft(
      '深海祭坛奖励 2 / 2',
      '祭坛秘仪 · 双倍进化（第二项）',
      '继续选择第二项词条，打造终极构筑！',
    );
  }

  // ---------------------------------------------------------------- 削弱 / 吞噬 / 受伤

  shrinkFish(f: Fish, hx: number, hy: number, extraMul: number, countered: boolean) {
    const frostBonus = f.slowT > 0 && this.stats.slowTargetBonus > 0 ? 1 + this.stats.slowTargetBonus : 1;
    const luckyCrit = !countered && this.stats.bubbleCritChance > 0 && Math.random() < this.stats.bubbleCritChance;
    const critMul = luckyCrit ? 1.35 : 1;
    const effCounterVisual = countered || luckyCrit;
    const attacking =
      isTelegraphState(f.state) ||
      f.state === 'lunge' ||
      f.state === 'beam_sweep' ||
      f.state === 'cross_beam_sweep';
    const teleBonus = attacking && this.stats.telegraphHunterBonus > 0 ? 1 + this.stats.telegraphHunterBonus : 1;
    const bountyBonus = 1 + this.eliteBountyStacks * 0.03;

    if (f.kind === 'boss') {
      if (this.isDevourable(f)) return;
      const doomBossBonus =
        this.stats.duoDoomBeam && (this.isCrisisActive() || this.status.hasAnyHostileDebuff()) ? 1.3 : 1;
      let mul =
        this.stats.bubbleShrinkMul *
        extraMul *
        this.stageCfg.bossShrinkScale *
        frostBonus *
        critMul *
        teleBonus *
        bountyBonus *
        doomBossBonus;
      if (countered) mul *= 1 + this.stats.counterShrinkBonus;
      if (hasAffix(f, 'iron')) mul *= 0.68;
      this.damageBossHp(f, 26 * mul, true, countered, hx, hy);
      f.flash = 0.075;
      const hitAng = Math.atan2(f.spr.y - hy, f.spr.x - hx);
      this.squashFish(f, effCounterVisual ? 0.62 : 0.36);
      const sparkCol = effCounterVisual ? 0xffe46b : 0xbef6ff;
      this.fx.burst(hx, hy, effCounterVisual ? 8 : 4, sparkCol, {
        speed: effCounterVisual ? 260 : 170,
        life: 0.32,
        size: effCounterVisual ? 0.24 : 0.16,
        angle: hitAng,
        spread: 1.3,
      });
      if (effCounterVisual) {
        this.fx.streaks(hx, hy, 4, sparkCol, { speed: 380, life: 0.22, size: 0.36, angle: hitAng, spread: 0.9 });
        if (this.critFxCd <= 0) {
          this.critFxCd = 0.16;
          this.kickCamera(hitAng, 1.8);
        }
      }
      return;
    }

    const barrier = Math.max(22, this.getDevourThreshold(f) - 0.5);
    if (f.len <= barrier) return;

    //受击也会确认玩家最近位置，但守势/逃生鱼种不被强制改成进攻。
    if (canPursuePlayer(f) && markPlayerTarget(this, f, 4.6) && canCallPack(f)) this.alertPack(f, 520);

    let baseLoss = (1 - SPECS[f.kind].shrink) * this.stageCfg.enemyShrinkScale;

    let mul = this.stats.bubbleShrinkMul * extraMul * frostBonus * critMul * teleBonus * bountyBonus;
    if (countered) mul *= 1 + this.stats.counterShrinkBonus;
    if (hasAffix(f, 'iron')) mul *= 0.68;

    let blockedByArmor = false;
    if (f.kind === 'armored') {
      const hitAngle = Math.atan2(hy - f.spr.y, hx - f.spr.x);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(hitAngle - f.facing));
      if (diff < 1.15) {
        mul *= f.state === 'lunge' ? 0.12 : 0.3;
        blockedByArmor = true;
      } else {
        mul *= f.exposedT > 0 ? 1.35 : 1.15;
      }
    }

    const stageCap = Math.max(0.055, 0.16 / (1 + (this.stageNum - 1) * 0.32));
    const effectiveLoss = Math.min(stageCap, baseLoss * mul);
    f.len = Math.max(f.len * (1 - effectiveLoss), barrier);
    f.flash = 0.075;
    const hitAng = Math.atan2(f.spr.y - hy, f.spr.x - hx);

    // P5 分裂精英词缀：血量削至约一半时吐出 2 条狂暴护卫小鱼
    if (hasAffix(f, 'splitter') && !f.splitterTriggered && f.len > barrier + 2) {
      const prog = (f.spawnLen - f.len) / Math.max(1, f.spawnLen - barrier);
      if (prog >= 0.45) {
        f.splitterTriggered = true;
        for (let k = 0; k < 2; k++) {
          const ang = hitAng + (k === 0 ? 0.7 : -0.7);
          const sx = Phaser.Math.Clamp(f.spr.x + Math.cos(ang) * (f.radius + 26), ARENA.x0 + 60, ARENA.x1 - 60);
          const sy = Phaser.Math.Clamp(f.spr.y + Math.sin(ang) * (f.radius + 26), ARENA.y0 + 60, ARENA.y1 - 60);
          const fry = this.spawnAt('prey', { x: sx, y: sy }, counterOf(this.p.element), false);
          fry.broodParent = f;
          fry.broodAge = 0;
          fry.mobbing = true;
        }
        this.fx.ring(f.spr.x, f.spr.y, f.radius * 0.6, f.radius * 2.1, 0xdf85ff, 380);
        this.fx.pop(f.spr.x, f.spr.y - f.radius - 28, '分裂护卫!', '#f3d2ff', 17);
      }
    }

    if (blockedByArmor) {
      this.squashFish(f, 0.22);
      sfx.armorClink();
      this.fx.burst(hx, hy, 5, 0xc8d6e5, { speed: 150, life: 0.24, size: 0.18, angle: Math.atan2(hy - f.spr.y, hx - f.spr.x) });
      // P2 甲壳鱼前摇/冲锋期间正面反弹玩家水泡成敌方危险弹
      if ((f.state === 'telegraph' || f.state === 'lunge') && f.reflectCd <= 0) {
        f.reflectCd = 0.22;
        const refAng = Math.atan2(this.p.y - hy, this.p.x - hx);
        this.spawnHazardOrb(hx, hy, refAng, 500 * this.difficulty.projSpeedMul, 15, 'reflect');
        sfx.reflect();
        this.fx.pop(f.spr.x, f.spr.y - f.radius - 20, '护甲反弹!', '#ffd87a', 15);
      } else if (this.armorHintCd <= 0) {
        this.armorHintCd = 1.4;
        this.fx.pop(f.spr.x, f.spr.y - f.radius - 20, '正面重甲! 绕后削弱', '#d4e6f5', 15);
      }
    } else if (f.kind === 'armored') {
      this.squashFish(f, 0.85);
      sfx.crit(this.comboPitch);
      this.fx.streaks(hx, hy, 6, 0xbef6ff, { speed: 430, life: 0.26, size: 0.42, angle: hitAng, spread: 1.1 });
      if (this.critFxCd <= 0) {
        this.critFxCd = 0.18;
        this.kickCamera(hitAng, 3.2);
      }
      if (this.critPopCd <= 0) {
        this.critPopCd = 0.7;
        this.fx.pop(f.spr.x, f.spr.y - f.radius - 20, f.exposedT > 0 ? '弱点暴击!!' : '弱点!', '#bef6ff', f.exposedT > 0 ? 20 : 17);
      }
      if (this.comboHitCd <= 0) {
        this.comboHitCd = 0.45;
        this.bumpCombo('弱点');
      }
    } else {
      this.squashFish(f, countered ? 0.75 : 0.5);
      sfx.hit(countered, this.comboPitch);
      const sparkCol = countered ? ELEMENT_META[this.p.element].tint : 0xe6fbff;
      this.fx.burst(hx, hy, countered ? 6 : 4, sparkCol, {
        speed: countered ? 165 : 130, life: 0.28, size: countered ? 0.24 : 0.2,
        angle: Math.atan2(hy - f.spr.y, hx - f.spr.x),
      });
      if (countered) {
        this.fx.streaks(hx, hy, 4, sparkCol, { speed: 380, life: 0.22, size: 0.36, angle: hitAng, spread: 0.9 });
        if (this.critFxCd <= 0) {
          this.critFxCd = 0.16;
          this.kickCamera(hitAng, 1.8);
        }
      }
    }

    if (f.len <= barrier + 0.5) this.onDevourable(f);
  }

  private onDevourable(f: Fish) {
    if (f.devourable) return;
    f.devourable = true;
    const shrunk = f.len < f.spawnLen - 0.5 || f.kind === 'boss';

    if (f.kind === 'boss') {
      f.bossHp = 0;
      f.state = 'weak';
      f.vx *= 0.3;
      f.vy *= 0.3;
      this.showBanner(`${this.stageCfg.bossName}虚弱 · 冲刺吞噬！`, '#9dffb0', 2400, 566);
      this.fx.ring(f.spr.x, f.spr.y, f.radius, f.radius * 3.2, 0x9dffb0, 700);
      this.fx.burst(f.spr.x, f.spr.y, 26, 0x9dffb0, { speed: 320, life: 0.8, size: 0.34, blend: true });
      sfx.warn();
      return;
    }

    if (!shrunk) return;

    if (f.kind !== 'prey' && f.kind !== 'silver') {
      f.state = 'stagger';
      f.timer = f.kind === 'giant' ? 1.4 : 1.0;
      this.fx.pop(f.spr.x, f.spr.y - f.radius - 24, '可吞噬！', '#9dffb0', 20);
      this.fx.ring(f.spr.x, f.spr.y, f.radius, f.radius * 2.1, 0x9dffb0, 420);
      sfx.tinyEat();
    } else {
      this.fx.pop(f.spr.x, f.spr.y - f.radius - 18, '可吞噬', '#9dffb0', 15);
    }
  }

  devour(f: Fish) {
    const p = this.p;
    const s = this.stats;

    const mb = this.stageCfg.mapBuff;
    this.starveTimer = 0;
    this.pressureActive = false;
    // 吞噬即重置冲刺连续疲劳，奖励主动进攻而非被动逃跑！
    this.dashChainCount = 0;
    this.dashChainWinT = 0;
    if (this.species.dashEatFullRefund && p.dashT > 0) {
      this.refundDashCd(1.0);
    }

    const isElite = Boolean(f.affix || f.secondAffix);
    const wasEmpowered = f.empoweredT > 0;
    const eliteMul = (isElite ? 1.4 : 1.0) * (wasEmpowered ? 1.6 : 1.0);
    if (wasEmpowered) {
      this.refundDashCd(0.4);
      this.fx.pop(p.x, p.y - p.len * 0.7 - 54, '👑 吞噬狂化鱼 · 冲刺 +40%', '#ffe07a', 17);
    }
    const comboMapMul = this.combo >= 3 ? mb.comboBonusMul : 1.0;
    const frenzyGrowthMul = this.frenzyT > 0 ? 1.45 : 1.0;
    const gain = (GROWTH.lin * f.len + GROWTH.quad * f.len * f.len) * s.growthMul * mb.growthMul * comboMapMul * frenzyGrowthMul * this.status.getGrowthMul() * eliteMul;
    p.targetLen = Math.min(PLAYER.maxLen, p.targetLen + gain);
    const baseHeal = f.kind === 'prey' ? 2 + f.len * 0.055 : 3 + f.len * 0.09;
    let heal =
      baseHeal *
      s.healMul *
      this.stageCfg.abyssalHealMul *
      this.status.getHealMul() *
      this.difficulty.healMul *
      (isElite ? 1.5 : 1.0);
    if (this.sinceDamagedT <= 3.0 && s.vengeanceHealMul > 1) {
      heal *= s.vengeanceHealMul;
      this.status.antiHealT = 0;
      this.status.poisonStacks = 0;
      if (s.vengeanceHealMul >= 2.2) this.refundDashCd(0.5);
      this.fx.pop(p.x, p.y - p.len * 0.65 - 56, '✦ 血债复仇回血！', '#ff8aa3', 17);
    }
    const overheal = Math.max(0, p.hp + heal - p.maxHp);
    p.hp = Math.min(p.maxHp, p.hp + heal);
    if (overheal > 0.5 && s.overhealShieldCap > 0) {
      this.grantShield(overheal * 0.85, s.overhealShieldCap);
    }

    const big = f.len > 95;
    if (big) this.bloodScentT = Math.max(this.bloodScentT, 5.0);

    // 吞噬主动解毒 / 缩短或净除掉体重
    const cleansed = this.status.onDevourFish(big);
    if (cleansed.cleansedAtrophy && this.status.atrophyT <= 0) {
      this.fx.pop(p.x, p.y - p.len * 0.65 - 38, '营养恢复 · 解除掉体重', '#9dffb0', 16);
    } else if (cleansed.cleansedPoison && this.status.poisonStacks === 0) {
      this.fx.pop(p.x, p.y - p.len * 0.65 - 38, '吞噬解毒！', '#8aff8f', 16);
    }

    // 猎皇赏金：吞噬精英鱼永久叠加生命上限与削弱层数（跨关保留）
    if (s.eliteBountyActive && isElite && this.eliteBountyStacks < 10) {
      this.eliteBountyStacks++;
      this.fx.pop(p.x, p.y - p.len * 0.72 - 48, `👑 猎皇赏金 ${this.eliteBountyStacks}/10`, '#ffe066', 18);
    }

    // 毒爆传染：吞噬受酸蚀/减速目标（Lv.2 含任意大鱼）炸出 240px 剧毒雾环
    if (s.acidDeathCloud && (f.acidT > 0 || f.slowT > 0 || (this.build.getStacks('venom_contagion') >= 2 && big))) {
      const cloudR = this.build.getStacks('venom_contagion') >= 2 ? 290 : 240;
      const rate = this.build.getStacks('venom_contagion') >= 2 ? 0.085 : 0.06;
      this.fx.ring(f.spr.x, f.spr.y, 20, cloudR, 0xc87aff, 380);
      for (const o of this.fish) {
        if (o.dead || o === f || this.isDevourable(o)) continue;
        if (Math.hypot(o.spr.x - f.spr.x, o.spr.y - f.spr.y) <= cloudR) {
          this.applyAcid(o, 2.4, rate);
          this.applyFishSlow(o, 1.5, 0.78);
        }
      }
    }

    // 连击先结算，让本次吞噬吃到倍率与音高
    this.bumpCombo(isElite ? '斩杀精英' : big ? '巨口吞噬' : '吞噬');
    const pts = Math.round(
      (f.len * 12 + 30) *
        (1 + (this.stageNum - 1) * 0.35) *
        this.comboScoreMul *
        comboMapMul *
        this.difficulty.scoreMul *
        this.status.getScoreMul() *
        s.scoreBonusMul *
        (isElite ? 1.6 : 1.0),
    );
    this.score += pts;
    this.eaten++;
    if (isElite) {
      this.elitesEaten++;
      if (this.stageBounty?.kind === 'elites') this.advanceBounty(1);
    }
    if (this.eaten >= 20) {
      this.notifyMilestone(meta.unlockMilestone('first_feast'));
    }

    // 充能「狂食暴走」+ 爆出可磁吸拾取的深海珍珠
    const isBossEat = f.kind === 'boss' && !f.isMirage;
    const frenzyGain = isBossEat ? 50 : isElite || isSpecialFish(f.kind) || big ? 38 : f.kind === 'silver' ? 24 : 14;
    this.addFrenzyCharge(frenzyGain);
    const pearlBase =
      isBossEat
        ? 30 + this.stageNum * 8
        : f.kind === 'koi'
          ? 14
          : isSpecialFish(f.kind)
            ? 7
            : f.kind === 'giant'
              ? 8
              : big
                ? 5
                : f.kind === 'silver'
                  ? 3
                  : 1;
    this.spawnPearls(f.spr.x, f.spr.y, pearlBase + (isElite ? 5 : 0));

    const switchedElement = f.element !== p.element;
    if (switchedElement) {
      p.element = f.element;
      p.elemFlashT = 0.24;
      if (this.species.elemShiftHasteSec) {
        this.elemShiftHasteT = Math.max(this.elemShiftHasteT, this.species.elemShiftHasteSec);
      }
      const em = ELEMENT_META[p.element];
      this.playerElemSpr.setTexture(em.tex);
      this.fx.ring(p.x, p.y, p.len * 0.35, p.len * 1.35, em.tint, 380);
      this.fx.burst(p.x, p.y, 10, em.tint, { speed: 220, life: 0.45, size: 0.24, blend: true });
      this.fx.pop(p.x, p.y - p.len * 0.65 - 12, `切换：${em.name}${em.symbol}`, em.color, 18);
      sfx.elemShift();
    }

    // 仅吞噬大型鱼/精英/霸主时给顿帧，避免连吃小鱼群时频繁锁死世界帧导致卡顿感
    if (big) this.hitstop = Math.max(this.hitstop, 0.055);
    sfx.eat(big, this.comboPitch);
    this.shakeCamera(big ? 190 : 90, big ? 0.008 : 0.004);
    this.kickCamera(Math.atan2(f.spr.y - p.y, f.spr.x - p.x), big ? 14 : 6);
    this.pGulpAmp = big ? 1 : 0.65;
    this.pGulpT = 0;
    this.fx.burst(f.spr.x, f.spr.y, big ? 18 : 10, 0xffffff, { speed: 280, life: 0.5, size: 0.3 });
    this.fx.burst(f.spr.x, f.spr.y, big ? 12 : 6, 0x9dffb0, { speed: 210, life: 0.65, size: 0.26, blend: true });
    this.fx.ring(f.spr.x, f.spr.y, f.radius, f.radius * 2.6, f.affix ? ELITE_AFFIXES[f.affix].tint : 0x9dffb0, 400);
    this.fx.pop(
      f.spr.x,
      f.spr.y - 28,
      f.affix ? `精英吞噬! +${gain.toFixed(1)}` : `体型 +${gain.toFixed(1)}`,
      f.affix ? ELITE_AFFIXES[f.affix].color : '#d4ffe3',
      big ? 24 : 19,
    );

    if (p.dashT > 0) p.dashT = Math.min(0.45, Math.max(p.dashT, 0.1) + s.dashRamExtend);

    const isBoss = f.kind === 'boss' && !f.isMirage;
    const wasGuard = f.isShrineGuard;

    // S3 特殊生态鱼吞噬结算：短暂正向 Buff + 短暂负面 Debuff（吃地图增益与深海饕餮胃词条）
    if (isSpecialFish(f.kind)) {
      const portalSpMul = this.activePortalBonus === 'special_surge' ? 1.25 : 1.0;
      const spRes = applySpecialFishEffect(f.kind, this.status, {
        wasEverPuffed: f.everPuffed,
        buffDurMul: mb.specialBuffDurMul * s.specialBuffDurMul * portalSpMul,
        debuffDurMul: s.specialDebuffDurMul,
        eelDoubleBonus: mb.eelDoubleBonus,
      });
      this.notifyMilestone(meta.recordSpecialFish(f.kind));
      if (this.stageBounty?.kind === 'special_fish') this.advanceBounty(1);
      const totalHealRatio = spRes.bonusHealRatio + mb.specialBonusHeal;
      if (totalHealRatio > 0) {
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * totalHealRatio * this.stageCfg.abyssalHealMul);
      }
      sfx.specialEat();
      this.fx.ring(p.x, p.y, p.len * 0.4, p.len * 2.2, spRes.tint, 480);
      this.fx.pop(p.x, p.y - p.len * 0.7 - 24, spRes.buffBanner, spRes.color, 18);
      this.fx.pop(p.x, p.y - p.len * 0.7 + 4, spRes.debuffBanner, spRes.stealthBonus ? '#9dffb0' : '#ff9fb4', 15);
      if (spRes.triggerTauntAlert) {
        // 黄金锦鲤「金辉嘲讽」：立刻唤醒周边 760px 内掠食者！
        this.alertPack(f, 760);
      }
    }

    this.removeFish(f);

    this.build.emitDevour({
      host: this,
      fish: f,
      wasBoss: isBoss,
      growthGain: gain,
      switchedElement,
    });

    if (wasGuard && this.props.shrine?.state === 'active') {
      this.props.shrine.guardsRemaining = Math.max(0, this.props.shrine.guardsRemaining - 1);
      if (this.props.shrine.guardsRemaining === 0) {
        this.onShrineCleared();
      }
    }

    if (isBoss) {
      this.bossesDevoured++;
      this.notifyMilestone(meta.recordBossDevoured(this.stageCfg.bossName));
      const survivors = this.bosses.filter((b) => !b.dead && !b.isMirage);
      if (survivors.length === 0) {
        this.onStageBossDevoured();
      } else {
        // 殉爆孤王：吞掉一只双生霸主后，另一只吸收残魂触发 1.1s 蜕变 + 回血 10% + 狂暴
        const sole = survivors[0];
        sole.loneKingEnraged = true;
        sole.bossInvulnT = Math.max(sole.bossInvulnT, 1.1);
        sole.superArmorT = Math.max(sole.superArmorT, 7.0);
        this.healBossHp(sole, sole.bossMaxHp * 0.1);
        this.grantBossEvolutionExp(sole, 1);
        sfx.boss();
        this.shakeCamera(420, 0.012);
        this.fx.ring(sole.spr.x, sole.spr.y, sole.radius * 0.5, sole.radius * 4.2, 0xff5242, 680);
        this.showBanner(`${this.stageCfg.bossName}·殉爆孤王！狂暴进化！`, '#ff8852', 2200, 560);
      }
    }
  }

  hurtPlayer(
    rawDmg: number,
    f: Fish | null,
    biting: boolean,
    srcX?: number,
    srcY?: number,
    fxOpts?: HitEffects,
  ) {
    const p = this.p;
    this.outOfCombatT = 0;
    this.sinceDamagedT = 0;
    const stageDmgMul = this.stageCfg.enemyDmgScale;
    let situationalMul = this.stats.cursedEnemyDmgMul;
    if (this.stats.reefAmbushLevel > 0 && this.isNearAnyReef(155)) {
      situationalMul *= this.stats.reefAmbushLevel >= 2 ? 0.76 : 0.84;
    }
    if (this.stats.counteredReflect > 0 && f && !f.dead && doesCounter(f.element, p.element)) {
      situationalMul *= 0.86;
      if (f.kind === 'boss') {
        this.damageBossHp(f, f.bossMaxHp * this.stats.counteredReflect * 0.25, false);
      } else {
        const barrier = Math.max(22, this.getDevourThreshold(f) - 0.5);
        f.len = Math.max(barrier, f.len * (1 - this.stats.counteredReflect));
        if (f.len <= barrier + 0.5) this.onDevourable(f);
      }
      this.fx.pop(f.spr.x, f.spr.y - f.radius - 20, '△ 逆克制反震！', '#ffd86b', 16);
    }
    const rawScaled = Math.max(
      1,
      Math.round(
        rawDmg *
          stageDmgMul *
          this.difficulty.enemyDmgMul *
          this.stats.dmgTakenMul *
          situationalMul *
          this.status.getDmgTakenMul(),
      ),
    );
    const shielded = this.status.absorbWithShield(rawScaled, fxOpts?.shieldBreakMul ?? 1);
    const dmg = shielded.remaining;
    if (dmg > 0) p.hp -= dmg;
    if (shielded.broke && this.stats.shieldBreakBurst) {
      this.grantSpeedBoost(1.3, 1.2);
      this.clearNearbyHazards(p.x, p.y, 240);
      if (this.stats.duoFortressBreak) {
        this.spawnRadialBubbles(p.x, p.y, 16, { speed: 720, life: 0.72, scale: 0.44, knockback: 220, shrinkMul: 1.25, tint: 0x8cf2ff });
        this.fx.pop(p.x, p.y - p.len * 0.72 - 42, '🛡 堡垒破盾反击！', '#9cf2ff', 20);
      } else if (this.build.getStacks('aegis_shatter') >= 2) {
        this.spawnRadialBubbles(p.x, p.y, 12, { speed: 700, life: 0.65, scale: 0.4, knockback: 180, tint: 0x8cf2ff });
        this.fx.pop(p.x, p.y - p.len * 0.72 - 42, '✧ 逆鳞寒霜反击！', '#9cf2ff', 19);
      } else {
        this.fx.pop(p.x, p.y - p.len * 0.72 - 42, '✧ 破盾疾行清弹！', '#9cf2ff', 18);
      }
    }
    p.invuln = Math.max(0.28, Math.min(0.85, this.difficulty.invulnSec + this.stats.invulnBonusSec - this.stats.invulnPenaltySec));
    // 绝境逆涌 Lv.2：每关首次跌破 30% 血自动爆发 48 点保命护盾与清场震荡波（受 R1 护盾上限约束）
    if (
      this.stats.crisisLevel >= 2 &&
      !this.crisisRescueUsed &&
      p.hp > 0 &&
      p.hp / Math.max(1, p.maxHp) < 0.3
    ) {
      this.crisisRescueUsed = true;
      this.grantShield(48, Math.max(48, this.stats.overhealShieldCap));
      this.spawnRadialBubbles(p.x, p.y, 16, { speed: 720, life: 0.65, scale: 0.44, knockback: 260, tint: 0xff7096 });
      this.fx.ring(p.x, p.y, 24, 260, 0xff7096, 460);
      this.fx.pop(p.x, p.y - p.len * 0.7 - 36, '⚠ 绝境护盾！', '#ff8ec7', 20);
    }
    if (!this.stats.ccImmunePassive) {
      p.stun = Math.max(p.stun, biting ? 0.24 : 0.14);
    }
    p.dashT = 0;
    this.dashInvulnT = 0;

    const ox = srcX ?? f?.spr.x ?? p.x;
    const oy = srcY ?? f?.spr.y ?? p.y;
    const a = Math.atan2(p.y - oy, p.x - ox);
    const rawKb = fxOpts?.knockback ?? (biting ? 430 : 280);
    const kb = this.stats.ccImmunePassive ? 0 : rawKb * this.stats.knockbackResist;
    if (kb > 0) {
      p.vx = Math.cos(a) * kb;
      p.vy = Math.sin(a) * kb;
    }
    if (kb >= 520) {
      this.status.heavyKnockbackT = 0.46;
    }
    if (this.stats.heavyScaleCounter && rawKb >= 520) {
      this.spawnRadialBubbles(p.x, p.y, 10, { speed: 680, life: 0.56, scale: 0.38, knockback: 230, tint: 0x9ef2ff });
    }

    // 多样化异常状态结算（眩晕+DR / 减速 / 中毒 / 持续掉体重 / 墨雾 / 禁疗）
    const mb = this.stageCfg.mapBuff;
    const dMul = this.stats.debuffDurMul;
    if (!this.stats.ccImmunePassive && fxOpts?.stunSec && fxOpts.stunSec > 0) {
      const st = this.status.applyStun(fxOpts.stunSec, this.stats.stunResist);
      if (st.applied) {
        p.stun = Math.max(p.stun, st.duration);
        sfx.stun();
        this.fx.pop(p.x, p.y - p.len * 0.68 - 32, `⚡ 麻痹眩晕 ${st.duration.toFixed(1)}s`, '#6cf4ff', 18);
      } else if (st.reason === 'dr_immune') {
        this.fx.pop(p.x, p.y - p.len * 0.68 - 32, '麻痹抗性！', '#c6f8ff', 16);
      } else if (st.reason === 'shield') {
        this.fx.pop(p.x, p.y - p.len * 0.68 - 32, '寒霜护膜免控！', '#aef6ff', 17);
      }
    }
    if (fxOpts?.slowSec && fxOpts.slowSec > 0) {
      const ok = this.status.applySlow(fxOpts.slowSec, fxOpts.slowStrength ?? 0.38, mb.slowDurMul, dMul);
      p.slowT = this.status.slowT;
      if (ok) {
        this.fx.pop(p.x, p.y - p.len * 0.65 - 16, '💧 缓速！', '#ff9ed2', 17);
      } else {
        this.fx.pop(p.x, p.y - p.len * 0.65 - 16, '护膜抵挡减速！', '#aef6ff', 16);
      }
    }
    if (fxOpts?.poisonStacks && fxOpts.poisonStacks > 0) {
      this.status.applyPoison(fxOpts.poisonStacks, 4.0, dMul);
      sfx.poison();
      this.fx.pop(p.x, p.y - p.len * 0.66 - 24, `☠ 中毒×${this.status.poisonStacks}`, '#8aff8f', 17);
    }
    if (fxOpts?.atrophySec && fxOpts.atrophySec > 0) {
      this.status.applyAtrophy(fxOpts.atrophySec, fxOpts.atrophyRate ?? 3.2, dMul);
      sfx.atrophy();
      this.fx.pop(p.x, p.y - p.len * 0.68 - 34, '▼ 持续掉体重！快吃鱼', '#ff9b55', 18);
    }
    if (fxOpts?.inkBlindSec && fxOpts.inkBlindSec > 0) {
      this.status.applyInkBlind(fxOpts.inkBlindSec, dMul);
      this.fx.pop(p.x, p.y - p.len * 0.65 - 26, '◉ 墨雾遮蔽！', '#cf9cff', 17);
    }
    if (fxOpts?.antiHealSec && fxOpts.antiHealSec > 0) {
      this.status.applyAntiHeal(fxOpts.antiHealSec, dMul);
      this.fx.pop(p.x, p.y - p.len * 0.65 - 40, '✖ 禁疗 -75%！', '#c28fff', 17);
    }
    if (fxOpts?.label) {
      this.fx.pop(p.x, p.y - p.len * 0.62 - 42, fxOpts.label, '#ffe08a', 17);
    }

    // 河豚「棘刺狂怒」受击反震
    if (this.status.thornsT > 0) {
      this.spawnRadialBubbles(p.x, p.y, 8, { speed: 680, life: 0.55, scale: 0.36, knockback: 220, tint: 0xa8ff78 });
    }

    this.dmgFlash.setAlpha(biting ? 0.32 : 0.2);
    this.tweens.killTweensOf(this.dmgFlash);
    this.tweens.add({ targets: this.dmgFlash, alpha: 0, duration: 300, ease: 'Cubic.easeOut' });

    sfx.hurt();
    this.shakeCamera(biting ? 240 : 130, biting ? 0.01 : 0.006);
    // 受击：纯白闪 + 挤压 + 沿击退方向镜头推力 + 短顿帧；受伤打断连击
    this.pFlashT = 0.07;
    this.squashPlayer(0.9);
    this.kickCamera(a, kb >= 520 ? 22 : biting ? 16 : 9);
    this.addHitstop(biting ? 0.06 : 0.035);
    if (this.combo > 0) this.endCombo(true);
    this.fx.burst(p.x, p.y, biting ? 14 : 9, shielded.absorbed > 0 ? 0x99f2ff : 0xff6b8a, { speed: 260, life: 0.5, size: 0.28 });
    const dmgLabel = shielded.absorbed > 0 && dmg === 0 ? `护膜吸收 ${Math.round(shielded.absorbed)}` : `-${dmg}`;
    this.fx.pop(p.x, p.y - p.len * 0.62 - 22, dmgLabel, shielded.absorbed > 0 && dmg === 0 ? '#99f2ff' : '#ff9fb4', 22);

    this.build.emitDamaged({ host: this, attacker: f, damage: dmg, biting });

    if (p.hp <= 0) this.lose();
  }

  removeFish(f: Fish) {
    if (f.dead) return;
    f.dead = true;
    destroyFishSprites(f);
    const i = this.fish.indexOf(f);
    if (i >= 0) this.fish.splice(i, 1);
    const bi = this.bosses.indexOf(f);
    if (bi >= 0) {
      this.bosses.splice(bi, 1);
      if (this.bosses.length === 0) {
        this.bossActive = false;
      }
    }
  }

  // ---------------------------------------------------------------- 肉鸽队列 & 多关卡流转

  private checkMilestones() {
    if (this.over || this.overlay.isOpen) return;
    const nextMs = PLAYER.draftMilestones[this.milestoneIdx];
    if (nextMs === undefined) return;
    if (this.p.len >= nextMs) {
      this.milestoneIdx++;
      this.queueDraft(
        `${this.stageCfg.subtitle} · 构筑节点 ${this.milestoneIdx}/${PLAYER.draftMilestones.length}`,
        `体长突破 ${nextMs} · 进化三选一`,
        '先点击卡牌或按 1 / 2 / 3 选中，再点「确定选择」或按 Enter 继续（支持 R 重抽 / B 屏蔽）',
      );
    }
  }

  private queueDraft(kicker: string, title: string, subtitle: string) {
    this.pendingDrafts.push({ kicker, title, subtitle });
  }

  private applyPickedCardSideEffects(buffId: string, nextLv: number) {
    const def = BUFF_MAP[buffId];
    if (!def) return;
    if (buffId === 'curse_no_shield') {
      this.status.shieldHp = 0;
    }
    if (buffId === 'aegis_shatter' && nextLv >= 2) {
      this.grantShield(28, Math.max(42, this.stats.overhealShieldCap));
    }
    if (def.instantBonusDrafts && def.instantBonusDrafts > 0) {
      for (let i = 0; i < def.instantBonusDrafts; i++) {
        this.queueDraft(
          `禁忌赌局追加 ${i + 1}/${def.instantBonusDrafts}`,
          '深渊赌徒 · 追加进化三选一',
          '精英怪已全面强化，立即抽取额外词条弥补战力！',
        );
      }
    }
  }

  private decorateDraftChoices(raw: { def: import('../cards/types').BuffDef; nextStack: number }[]): DraftChoice[] {
    return raw.map((c) => {
      const hints = this.build.getCardHints(c.def);
      return { ...c, duoHint: hints.duoHint, synergyHint: hints.synergyHint };
    });
  }

  private pumpDraftQueue() {
    if (this.over || this.overlay.isOpen || this.pendingDrafts.length === 0) return;
    const next = this.pendingDrafts.shift()!;
    const choices = this.decorateDraftChoices(this.build.rollChoices(3, { stageNum: this.stageNum }));
    if (choices.length === 0) return;
    this.dashBuf = 0;
    const pearlRerollCost = 12;
    this.overlay.showDraftModal({
      kicker: next.kicker,
      title: next.title,
      subtitle: next.subtitle,
      choices,
      owned: this.build.getActiveList(),
      synergies: this.build.getActiveSynergies(),
      rerollsLeft: this.build.rerollsLeft,
      banishesLeft: this.build.banishesLeft,
      runPearls: this.runPearls,
      pearlRerollCost,
      onReroll: (currentIds, paidWithPearls) => {
        if (paidWithPearls) {
          if (this.runPearls < pearlRerollCost) return null;
          this.runPearls -= pearlRerollCost;
        } else if (!this.build.consumeReroll()) {
          return null;
        }
        const freshRaw = this.build.rollChoices(3, { stageNum: this.stageNum, excludeIds: currentIds });
        const finalRaw = freshRaw.length > 0 ? freshRaw : this.build.rollChoices(3, { stageNum: this.stageNum });
        return {
          choices: this.decorateDraftChoices(finalRaw),
          rerollsLeft: this.build.rerollsLeft,
          runPearls: this.runPearls,
        };
      },
      onBanish: (buffId, currentIds) => {
        if (!this.build.banishCard(buffId)) return null;
        const repRaw = this.build.rollChoices(1, { stageNum: this.stageNum, excludeIds: [...currentIds, buffId] })[0] ?? null;
        return {
          replacement: repRaw ? this.decorateDraftChoices([repRaw])[0] : null,
          banishesLeft: this.build.banishesLeft,
        };
      },
      onPick: (buffId) => {
        const nextLv = this.build.addBuff(buffId);
        this.applyPickedCardSideEffects(buffId, nextLv);
        this.lastElem = null;
        this.overlay.updateBuildTray(this.build.getActiveList(), true);
        const def = BUFF_MAP[buffId];
        if (def) {
          if (def.rarity === 'duo') {
            this.notifyMilestone(meta.recordDuoUnlocked(def.id));
          }
          this.fx.ring(this.p.x, this.p.y, this.p.len * 0.3, this.p.len * 1.9, 0x7ef2ff, 460);
          this.fx.pop(this.p.x, this.p.y - this.p.len * 0.65, `获得：${def.name} Lv.${nextLv}`, def.accent, 22);
        }
      },
    });
  }

  private buildMarketOffers(boughtSet: Set<MarketItemId>): MarketOffer[] {
    const hasCurse = this.build.getOwnedCurses().length > 0;
    const hasUpgradable = this.build.getActiveList().some((e) => e.stacks < e.def.maxStack);
    const offers: MarketOffer[] = [
      {
        id: 'upgrade_card',
        icon: '⬆',
        name: '基因升阶',
        desc: '随机将 1 张已持有词条升 1 级（已全满则赠 1 张新词条）',
        cost: 32,
        bought: boughtSet.has('upgrade_card'),
        disabledReason: !hasUpgradable && this.build.rollChoices(1, { stageNum: this.stageNum + 1 }).length === 0 ? '全部满级' : undefined,
      },
      {
        id: 'shield_heal',
        icon: '🛡',
        name: '深海护膜',
        desc: '下关开局自带 +42 护盾与满生命进入海域',
        cost: 18,
        bought: boughtSet.has('shield_heal'),
      },
      {
        id: 'dice_pack',
        icon: '🎲',
        name: '基因骰组',
        desc: '立刻获得 +2 重抽次数与 +1 屏蔽次数（本屏可用）',
        cost: 16,
        bought: boughtSet.has('dice_pack'),
      },
    ];
    if (hasCurse) {
      offers.push({
        id: 'purge_curse',
        icon: '✨',
        name: '禁忌净化',
        desc: '安全移除 1 张已持有的禁忌诅咒卡',
        cost: 24,
        bought: boughtSet.has('purge_curse'),
      });
    } else {
      offers.push({
        id: 'frenzy_tonic',
        icon: '🔥',
        name: '狂食试剂',
        desc: '下关开局自带 65% 狂食能量 + 8s 涡流加速',
        cost: 22,
        bought: boughtSet.has('frenzy_tonic'),
      });
    }
    return offers;
  }

  private openAbyssalRestModal() {
    if (this.over) return;
    // 休整前先把场上剩余珍珠全部自动吸入，绝不浪费
    for (const o of this.pearls) {
      this.runPearls += o.value;
      this.totalRunPearls += o.value;
    }
    this.clearPearls();

    const nextStageNum = this.stageNum + 1;
    const routes = rollRouteOptions(nextStageNum, this.visitedBiomes, this.stageCfg.biomeId);
    const boughtSet = new Set<MarketItemId>();
    const choices = this.decorateDraftChoices(this.build.rollChoices(3, { stageNum: nextStageNum }));

    this.overlay.showStageRestModal({
      clearedStage: this.stageCfg,
      routes,
      score: this.score,
      eaten: this.eaten,
      timeText: this.timeT.text || '00:00',
      element: this.p.element,
      runPearls: this.runPearls,
      moltStage: this.moltStage + 1,
      choices,
      owned: this.build.getActiveList(),
      synergies: this.build.getActiveSynergies(),
      rerollsLeft: this.build.rerollsLeft,
      banishesLeft: this.build.banishesLeft,
      marketOffers: this.buildMarketOffers(boughtSet),
      onReroll: (currentIds) => {
        if (!this.build.consumeReroll()) return null;
        const freshRaw = this.build.rollChoices(3, { stageNum: nextStageNum, excludeIds: currentIds });
        const finalRaw = freshRaw.length > 0 ? freshRaw : this.build.rollChoices(3, { stageNum: nextStageNum });
        return { choices: this.decorateDraftChoices(finalRaw), rerollsLeft: this.build.rerollsLeft };
      },
      onBanish: (buffId, currentIds) => {
        if (!this.build.banishCard(buffId)) return null;
        const repRaw = this.build.rollChoices(1, { stageNum: nextStageNum, excludeIds: [...currentIds, buffId] })[0] ?? null;
        return {
          replacement: repRaw ? this.decorateDraftChoices([repRaw])[0] : null,
          banishesLeft: this.build.banishesLeft,
        };
      },
      onBuyMarket: (itemId) => {
        const curOffers = this.buildMarketOffers(boughtSet);
        const offer = curOffers.find((x) => x.id === itemId);
        if (!offer || offer.bought || this.runPearls < offer.cost) {
          return {
            ok: false,
            message: '珍珠不足',
            runPearls: this.runPearls,
            rerollsLeft: this.build.rerollsLeft,
            banishesLeft: this.build.banishesLeft,
            owned: this.build.getActiveList(),
            synergies: this.build.getActiveSynergies(),
            marketOffers: curOffers,
          };
        }
        this.runPearls -= offer.cost;
        boughtSet.add(itemId);
        let message = '购买成功';
        if (itemId === 'upgrade_card') {
          const up = this.build.upgradeRandomOwnedCard();
          if (up) {
            message = `【${up.def.name}】升至 Lv.${up.newStack}！`;
          } else {
            const extra = this.build.rollChoices(1, { stageNum: nextStageNum })[0];
            if (extra) {
              this.build.addBuff(extra.def.id);
              message = `获得新词条【${extra.def.name}】！`;
            }
          }
        } else if (itemId === 'shield_heal') {
          this.nextStageBonusShield += 42;
          message = '下关开局 +42 护盾已装配！';
        } else if (itemId === 'dice_pack') {
          this.build.addUtilCharges(2, 1);
          message = '重抽 +2 · 屏蔽 +1 已生效！';
        } else if (itemId === 'purge_curse') {
          const purged = this.build.purgeOneCurse();
          message = purged ? `已净化诅咒【${purged.name}】！` : '无可净化诅咒';
        } else if (itemId === 'frenzy_tonic') {
          this.nextStageFrenzyBoost = true;
          message = '下关开局 65% 狂食能量 + 加速！';
        }
        this.overlay.updateBuildTray(this.build.getActiveList(), true);
        return {
          ok: true,
          message,
          runPearls: this.runPearls,
          rerollsLeft: this.build.rerollsLeft,
          banishesLeft: this.build.banishesLeft,
          owned: this.build.getActiveList(),
          synergies: this.build.getActiveSynergies(),
          marketOffers: this.buildMarketOffers(boughtSet),
        };
      },
      onPickBonusBuff: (buffId) => {
        const nextLv = this.build.addBuff(buffId);
        this.applyPickedCardSideEffects(buffId, nextLv);
        const def = BUFF_MAP[buffId];
        if (def?.rarity === 'duo') this.notifyMilestone(meta.recordDuoUnlocked(def.id));
        this.lastElem = null;
        this.overlay.updateBuildTray(this.build.getActiveList(), true);
      },
      onContinue: (chosenBiome, chosenBonus) => this.advanceToNextStage(chosenBiome, chosenBonus),
      onRestart: () => this.scene.restart(),
    });
  }

  private onStageBossDevoured() {
    if (this.over || this.bossDefeated) return;
    this.bossDefeated = true;
    this.won = true;
    this.pendingDrafts.length = 0;
    this.hideBanner();
    sfx.victory();
    this.shakeCamera(520, 0.012);
    this.fx.burst(this.p.x, this.p.y, 44, 0xffe07a, { speed: 460, life: 1.1, size: 0.42, blend: true });
    this.fx.ring(this.p.x, this.p.y, 20, 460, 0xffe07a, 900);

    for (let i = this.hazards.length - 1; i >= 0; i--) this.releaseHazardAt(i);
    this.clearBossStrikes();

    // 第 5 关通关触发「五大海域远征制霸 Victory」，可凯旋结算或继续潜入无尽深渊！
    if (this.stageNum === 5 && !this.endlessMode) {
      this.notifyMilestone(meta.unlockMilestone('expedition_win'));
      this.time.delayedCall(760, () => {
        if (this.over) return;
        for (const o of this.pearls) {
          this.runPearls += o.value;
          this.totalRunPearls += o.value;
        }
        this.clearPearls();
        this.victorySettled = true;
        const payout = meta.settleRun({
          victory: true,
          stageReached: this.stageNum,
          bossesDevoured: this.bossesDevoured,
          eaten: this.eaten,
          elitesEaten: this.elitesEaten,
          score: this.score,
          maxCombo: this.comboBest,
          runPearlsCollected: this.totalRunPearls,
          difficultyScoreMul: this.difficulty.scoreMul,
        });
        this.overlay.showRunEndModal({
          victory: true,
          canEndless: true,
          stageNum: this.stageNum,
          stageSubtitle: this.stageCfg.subtitle,
          species: this.species,
          score: this.score,
          eaten: this.eaten,
          elitesEaten: this.elitesEaten,
          bossesDevoured: this.bossesDevoured,
          maxCombo: this.comboBest,
          timeText: this.timeT.text || '00:00',
          owned: this.build.getActiveList(),
          synergies: this.build.getActiveSynergies(),
          payout,
          onContinueEndless: () => {
            this.endlessMode = true;
            this.openAbyssalRestModal();
          },
          onRestart: () => this.scene.restart(),
          onOpenLab: () => this.scene.start('Menu', { openLab: true }),
          onMenu: () => this.scene.start('Menu'),
        });
      });
      return;
    }

    this.time.delayedCall(680, () => this.openAbyssalRestModal());
  }

  advanceToNextStage(chosenBiome?: BiomeId, chosenBonus?: PortalBonusId) {
    this.stageNum++;
    this.moltStage++;
    this.activePortalBonus = chosenBonus ?? null;
    this.stageCfg = getStageConfig(this.stageNum, undefined, chosenBiome);
    if (!this.visitedBiomes.includes(this.stageCfg.biomeId)) {
      this.visitedBiomes.push(this.stageCfg.biomeId);
    }
    this.build.refillStageRerolls();
    this.milestoneIdx = 0;
    this.pendingDrafts.length = 0;
    this.bossActive = false;
    this.bossDefeated = false;
    this.boss = null;
    this.won = false;
    this.dashBuf = 0;
    this.goldenSchoolTriggered = false;
    this.stageBounty = this.rollStageBounty(this.stageNum);
    this.lastBountyStr = '';

    for (let i = this.fish.length - 1; i >= 0; i--) this.removeFish(this.fish[i]);
    for (let i = this.bubbles.length - 1; i >= 0; i--) this.releaseBubbleAt(i);
    for (let i = this.hazards.length - 1; i >= 0; i--) this.releaseHazardAt(i);
    this.clearBossStrikes();
    this.clearPearls();
    this.fx.clear();

    const s = this.stats;
    const moltStartLen = Math.min(116, PLAYER.startLen + this.moltStage * 5);
    this.p.x = ARENA_CX;
    this.p.y = ARENA_CY;
    this.p.vx = 0;
    this.p.vy = 0;
    this.p.len = moltStartLen;
    this.p.targetLen = moltStartLen;
    this.p.maxHp = Math.max(
      60,
      (PLAYER.hpBase + (moltStartLen - PLAYER.startLen) * PLAYER.hpPerLen + s.maxHpFlat + this.eliteBountyStacks * 6 + this.moltStage * 12) * s.maxHpMul,
    );
    this.p.hp = this.p.maxHp;
    this.p.dashT = 0;
    this.p.dashCd = 0;
    this.dashInvulnT = 0;
    this.dashChainCount = 0;
    this.dashChainWinT = 0;
    this.sinceFireT = 0;
    this.sinceDamagedT = 99;
    this.frostAcidNovaCd = 0;
    this.p.stun = 0;
    this.p.invuln = 1.3;
    this.p.currentBuffT = this.nextStageFrenzyBoost ? 8.0 : 0;
    this.p.surgeBuffT = 0;
    this.p.slowT = 0;
    this.frenzyT = 0;
    this.frenzyCharge = this.nextStageFrenzyBoost ? 65 : Math.min(35, this.frenzyCharge);
    this.nextStageFrenzyBoost = false;
    this.status.reset();
    const totalStartShield =
      meta.getStartShield() +
      this.nextStageBonusShield +
      (this.build.getStacks('aegis_shatter') >= 2 ? 28 : 0);
    this.nextStageBonusShield = 0;
    if (totalStartShield > 0) {
      this.grantShield(totalStartShield, Math.round(this.p.maxHp * 0.45));
    }
    this.stunHaloSpr.setVisible(false);
    this.frenzyRingSpr.setVisible(false);
    this.shieldRingSpr.setVisible(this.status.shieldHp > 0);
    this.inkVigSpr.setAlpha(0);
    this.pFlashT = 0;
    this.playerSpr.setTint(0xffffff);
    this.pSquashAmp = 0;
    this.pGulpAmp = 0;
    this.hitstop = 0;
    this.threatTimer = 0;
    this.threatTier = 0;
    this.bloodScentT = 0;
    this.poisonFxT = 0;
    this.poisonZoneExposure = 0;
    this.sunHealFxT = 0;
    this.starveTimer = 0;
    this.inIceZone = false;
    this.pressureActive = false;
    this.predatorFrenzyT = 0;
    this.predatorFrenzyBonus = 0;
    this.coralShieldCd = 0;
    this.outOfCombatT = 0;
    this.crisisRescueUsed = false;
    this.endCombo(false);
    this.lastSize = '';
    this.lastHp = '';
    this.lastStatus = '';
    this.lastDebuffStatus = '';
    this.statusBuffT.setText('');
    this.statusDebuffT.setText('').setY(174);
    this.lastThreat = '';
    this.lastBossLine1 = '';
    this.lastBossLine2 = '';
    this.lastBossStatusStr = '';
    this.lastBossStatusColor = '';
    this.bossLabelRefreshT = 0;
    this.lastTwinMode = -1;
    this.lastElem = null;

    this.bg.setTheme(this.stageCfg.theme);
    this.world.buildForStage(this.stageNum, this.stageCfg.theme, this.stageCfg.biomeId, this.stageCfg.mapBuff.currentForceMul);
    this.props.spawnForStage(this.world, this.activePortalBonus === 'rich_chests' ? 2 : 0);
    this.minimap.setRocks(this.world.rocks);
    this.worldCam.setZoom(1);
    this.worldCam.centerOn(this.p.x, this.p.y);

    this.stageBadgeT.setText(`${this.stageCfg.subtitle} · ${this.difficulty.name}`);
    this.pressureBadgeT.setText(this.stageCfg.pressureLabel || '');
    this.refreshMapBuffHud();
    this.overlay.updateBuildTray(this.build.getActiveList(), true);

    this.spawnInitialStageFish();
    const portalNote = this.activePortalBonus ? ` · ${PORTAL_BONUSES[this.activePortalBonus].name}` : '';
    this.showBanner(`${this.stageCfg.subtitle}${portalNote} · 深潜蜕变 Lv.${this.moltStage}`, '#ffd888', 2200);
    this.fx.ring(this.p.x, this.p.y, 24, 320, 0x7ef2ff, 620);
    if (this.activePortalBonus === 'bonus_draft') {
      this.time.delayedCall(260, () => {
        if (!this.over) {
          this.queueDraft(
            '航线奖励 · 基因泉涌',
            '额外进化三选一',
            '你选择的航线触发了基因泉涌，立即强化构筑！',
          );
        }
      });
    }
  }

  // ---------------------------------------------------------------- 大地图分区刷鱼

  private pickBalancedPreyElement(): ElementId {
    const counts: Record<ElementId, number> = { volt: 0, venom: 0, solar: 0 };
    for (const f of this.fish) {
      if (f.kind === 'prey') counts[f.element]++;
    }
    let min = Infinity;
    let candidates: ElementId[] = [];
    for (const e of ELEMENTS) {
      if (counts[e] < min) { min = counts[e]; candidates = [e]; }
      else if (counts[e] === min) candidates.push(e);
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private spawnTick(dt: number) {
    this.spawnT -= dt * this.stageCfg.spawnSpeedMul * this.threat.spawnMul;
    if (this.spawnT > 0) return;
    const p = this.p;

    const maxFishCap = Math.min(48, 38 + (this.stageNum - 1) * 3);
    if (this.fish.length >= maxFishCap) { this.spawnT = 0.7; return; }

    const counts: Record<string, number> = {
      prey: 0, silver: 0, hunter: 0, armored: 0, brood: 0, giant: 0, boss: 0,
      puffer: 0, eel: 0, leech: 0, koi: 0, jelly: 0, squid: 0,
    };
    let activeSpecials = 0;
    for (const f of this.fish) {
      counts[f.kind] = (counts[f.kind] ?? 0) + 1;
      if (isSpecialFish(f.kind)) activeSpecials++;
    }

    if (counts.prey < 10) {
      this.spawnAt('prey', this.findSpawnPointInRing(300, 1200), this.pickBalancedPreyElement());
      this.spawnT = 0.35;
      return;
    }

    if (this.bossActive) {
      if (counts.prey < 14) {
        const el = this.boss && Math.random() < 0.45
          ? counterOf(this.boss.element)
          : this.pickBalancedPreyElement();
        const nearBoss = this.findSpawnAround(p.x, p.y, 320, 620);
        this.spawnAt('prey', nearBoss, el);
      }
      this.spawnT = 1.4;
      return;
    }

    // 定期补充特殊生态鱼（默认最多同时 3 条，受「生态狂潮」与生态词条加成）
    const portalSpecialCap = this.activePortalBonus === 'special_surge' ? 2 : 0;
    const portalSpecialMul = this.activePortalBonus === 'special_surge' ? 2.0 : 1.0;
    const maxSpecials = MAX_ACTIVE_SPECIAL_FISH + this.stats.specialCapBonus + portalSpecialCap;
    if (activeSpecials < maxSpecials && Math.random() < Math.min(0.6, 0.14 * this.stats.specialSpawnMul * portalSpecialMul)) {
      const sk = this.pickStageSpecialFish();
      if ((counts[sk] ?? 0) < CAPS[sk] + this.stats.specialCapBonus + (portalSpecialCap > 0 ? 1 : 0)) {
        this.spawnAt(sk, this.findSpawnPointInRing(420, 1220), randomElement(), false);
        this.spawnT = Phaser.Math.FloatBetween(0.75, 1.25);
        return;
      }
    }

    const shift = this.stageCfg.unlockShift;
    const roll = Math.random();
    let kind: FishKind = 'prey';
    if (p.len >= Math.max(PLAYER.startLen, UNLOCK.giant - shift) && roll < 0.16 && counts.giant < CAPS.giant + (this.stageNum >= 3 ? 1 : 0)) kind = 'giant';
    else if (this.stageCfg.hasBrood && p.len >= Math.max(PLAYER.startLen, UNLOCK.brood - shift) && roll < 0.29 && counts.brood < CAPS.brood) kind = 'brood';
    else if (this.stageCfg.hasArmored && p.len >= Math.max(PLAYER.startLen, UNLOCK.armored - shift) && roll < 0.44 && counts.armored < CAPS.armored + (this.stageNum >= 3 ? 1 : 0)) kind = 'armored';
    else if (p.len >= Math.max(PLAYER.startLen, UNLOCK.hunter - shift) && roll < 0.64 && counts.hunter < CAPS.hunter + (this.stageNum >= 2 ? 1 : 0)) kind = 'hunter';
    else if (p.len >= Math.max(PLAYER.startLen, UNLOCK.silver - shift) && roll < 0.80 && counts.silver < CAPS.silver) kind = 'silver';
    else if (counts.prey >= CAPS.prey) {
      this.spawnT = 0.6;
      return;
    }

    const el = kind === 'prey' ? this.pickBalancedPreyElement() : randomElement();
    const pos =
      kind === 'giant'
        ? this.findSpawnPointInRing(860, 1340)
        : kind === 'hunter' || kind === 'armored' || kind === 'brood'
          ? this.findSpawnPointInRing(540, 1260)
          : this.findSpawnPointInRing(260, 1180);
    this.spawnAt(kind, pos, el);
    this.spawnT = Phaser.Math.FloatBetween(0.7, 1.3);
  }

  spawnAt(
    kind: FishKind,
    at?: { x: number; y: number },
    elem?: ElementId,
    allowElite = true,
    forceAffix?: EliteAffix,
  ) {
    const spec = SPECS[kind];
    let len = Phaser.Math.Between(spec.lenMin, spec.lenMax);
    const pos = at ?? this.findSpawnPointInRing(360, 1150);
    const element = elem ?? randomElement();
    const f = makeFish(
      this, kind, pos.x, pos.y, len, element,
      kind === 'boss' ? DEPTH.boss : DEPTH.fish,
      undefined,
      this.worldLayer,
    );

    // 9 种精英词缀按关卡阶梯解锁（第 4 关起按深海法则可出现双词缀精英）
    const canElite = allowElite && kind !== 'prey' && kind !== 'boss' && !isSpecialFish(kind);
    const eliteProb = Math.min(
      0.92,
      this.difficulty.eliteChance +
        this.threat.bonusEliteChance +
        this.stageCfg.eliteChanceBonus +
        this.stats.cursedEliteBonus,
    );
    if (forceAffix || (canElite && Math.random() < eliteProb)) {
      const pool = getStageAffixPool(this.stageNum);
      const affix = forceAffix ?? pool[Math.floor(Math.random() * pool.length)];
      f.affix = affix;
      f.affixSpr.setTexture(ELITE_AFFIXES[affix].tex);
      if (!forceAffix && this.stageCfg.doubleAffixChance > 0 && Math.random() < this.stageCfg.doubleAffixChance) {
        const others = pool.filter((a) => a !== affix);
        if (others.length > 0) {
          f.secondAffix = others[Math.floor(Math.random() * others.length)];
        }
      }
      if (hasAffix(f, 'iron')) {
        len = Math.round(len * 1.12);
        f.len = len;
        f.spawnLen = len;
        f.radius = len * 0.4;
      }
    }

    this.fish.push(f);
    return f;
  }

  private findSpawnPointInRing(minCenterDist: number, maxCenterDist: number) {
    const p = this.p;
    for (let i = 0; i < 32; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Phaser.Math.FloatBetween(minCenterDist, maxCenterDist);
      const x = Phaser.Math.Clamp(ARENA_CX + Math.cos(ang) * dist, ARENA.x0 + 100, ARENA.x1 - 100);
      const y = Phaser.Math.Clamp(ARENA_CY + Math.sin(ang) * dist * 0.68, ARENA.y0 + 100, ARENA.y1 - 100);
      if (Math.hypot(x - p.x, y - p.y) < 300) continue;
      if (!this.world.isPositionClearOfRocks(x, y, 80)) continue;
      return { x, y };
    }
    return { x: ARENA.x0 + 160, y: ARENA.y0 + 160 };
  }

  private findSpawnAround(cx: number, cy: number, minD: number, maxD: number) {
    for (let i = 0; i < 28; i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = Phaser.Math.FloatBetween(minD, maxD);
      const x = Phaser.Math.Clamp(cx + Math.cos(ang) * d, ARENA.x0 + 110, ARENA.x1 - 110);
      const y = Phaser.Math.Clamp(cy + Math.sin(ang) * d, ARENA.y0 + 110, ARENA.y1 - 110);
      if (!this.world.isPositionClearOfRocks(x, y, 90)) continue;
      return { x, y };
    }
    return { x: Phaser.Math.Clamp(cx + 420, ARENA.x0 + 120, ARENA.x1 - 120), y: cy };
  }

  private spawnBoss() {
    this.bossActive = true;
    const len = Phaser.Math.Clamp(Math.round(this.p.len * 1.52), SPECS.boss.lenMin, SPECS.boss.lenMax);
    const elem = this.p.element === 'volt' ? 'solar' : this.p.element === 'venom' ? 'volt' : 'venom';
    const pos = this.findSpawnAround(this.p.x, this.p.y, 480, 640);
    const f = makeFish(
      this, 'boss', pos.x, pos.y, len, elem, DEPTH.boss, this.stageCfg.bossTex, this.worldLayer,
    );
    f.bossMaxHp = this.calcBossMaxHp();
    f.bossHp = f.bossMaxHp;
    f.bossInvulnT = 2.0;
    f.superArmorT = 4.5;
    f.lowHpEnrageTriggered = false;
    f.devourable = false;
    f.state = 'recover';
    f.timer = 0.95;
    f.attackCd = 0.75;
    f.summonCd = 6.5;
    this.fish.push(f);
    this.bosses = [f];

    this.spawnAt('prey', this.findSpawnAround(this.p.x, this.p.y, 260, 420), counterOf(elem));

    this.showBanner(`${this.stageCfg.bossName} · 降临（2s 威压无敌）`, '#ff9fb4', 2400, 566);
    this.shakeCamera(650, 0.012);
    this.fx.ring(f.spr.x, f.spr.y, 40, 420, 0xffe07a, 700);
    sfx.boss();
  }

  /** 双生分裂（第 3 关起触发）：按剩余血量公平拆分为【本体 36%】+【裂影 32%】，不再满血再生 */
  splitBoss(parent: Fish): Fish | null {
    if (parent.dead || parent.isSplitClone || this.bosses.length >= 2) return null;
    const origMax = parent.bossMaxHp;
    parent.bossTag = '本体';
    parent.bossMaxHp = Math.round(origMax * 0.36);
    parent.bossHp = parent.bossMaxHp;
    parent.spawnLen = Math.round(parent.spawnLen * 0.88);
    parent.len = parent.spawnLen;
    parent.radius = parent.len * 0.4;
    parent.devourable = false;

    const compElems = ELEMENTS.filter((e) => e !== parent.element && !doesCounter(this.p.element, e));
    const cloneElem = compElems[0] ?? ELEMENTS.find((e) => e !== parent.element) ?? 'volt';
    const splitAng = Math.atan2(this.p.y - parent.spr.y, this.p.x - parent.spr.x) + Math.PI * 0.55;
    const cx = Phaser.Math.Clamp(parent.spr.x + Math.cos(splitAng) * 180, ARENA.x0 + 140, ARENA.x1 - 140);
    const cy = Phaser.Math.Clamp(parent.spr.y + Math.sin(splitAng) * 180, ARENA.y0 + 140, ARENA.y1 - 140);

    const cloneLen = Math.round(parent.spawnLen * 0.9);
    const clone = makeFish(
      this, 'boss', cx, cy, cloneLen, cloneElem, DEPTH.boss - 0.05, this.stageCfg.bossTex, this.worldLayer,
    );
    clone.isSplitClone = true;
    clone.hasSplit = true;
    clone.phase2Triggered = true;
    clone.bossTag = '裂影';
    clone.bossMaxHp = Math.round(origMax * 0.32);
    clone.bossHp = clone.bossMaxHp;
    clone.bossEvoLevel = parent.bossEvoLevel;
    clone.bossEvoExp = parent.bossEvoExp;
    clone.bossInvulnT = 1.4;
    clone.superArmorT = 6.0;
    clone.state = 'recover';
    clone.timer = 0.7;
    clone.attackCd = 1.1;
    clone.vx = Math.cos(splitAng) * 260;
    clone.vy = Math.sin(splitAng) * 260;

    this.fish.push(clone);
    this.bosses.push(clone);
    // 为互补属性补充一条克制小鱼确保双属性均有解
    this.spawnAt('prey', this.findSpawnAround(this.p.x, this.p.y, 280, 440), counterOf(cloneElem), false);

    sfx.boss();
    this.shakeCamera(440, 0.012);
    this.fx.ring(parent.spr.x, parent.spr.y, 40, 440, 0xd975ff, 680);
    this.fx.ring(clone.spr.x, clone.spr.y, 30, 360, ELEMENT_META[cloneElem].tint, 620);
    this.showBanner(`${this.stageCfg.bossName}双生分裂！同时击破【本体】与【裂影】`, '#e5a8ff', 2600, 560);
    return clone;
  }

  /** 霸主吞噬周围鱼群升级进化（Lv.1 → Lv.5 封顶；吃特殊鱼触发专属彩蛋强化） */
  bossDevourFish(boss: Fish, prey: Fish) {
    if (boss.dead || prey.dead || prey.kind === 'boss' || prey.isMirage) return;
    const preyKind = prey.kind;
    const isBig = prey.len >= 95 || isSpecialFish(preyKind);
    const expGain = preyKind === 'koi' ? 4 : isBig ? 2 : 1;

    this.fx.burst(prey.spr.x, prey.spr.y, 14, 0xffbe4d, { speed: 240, life: 0.42, size: 0.28, blend: true });
    this.fx.ring(boss.spr.x, boss.spr.y, boss.radius * 0.5, boss.radius * 2.2, 0xffbe4d, 380);
    this.squashFish(boss, 0.9);
    sfx.eat(true);
    this.removeFish(prey);

    // 吃特殊生态鱼彩蛋增益
    if (preyKind === 'eel') {
      boss.bossFrenzyT = Math.max(boss.bossFrenzyT, 4.5);
      this.fx.pop(boss.spr.x, boss.spr.y - boss.radius - 42, '⚡ 霸主吞电鳗 · 极速超频 4.5s!', '#6cf0ff', 19);
    } else if (preyKind === 'puffer') {
      for (let i = 0; i < 10; i++) {
        this.spawnHazardOrb(boss.spr.x, boss.spr.y, (i * Math.PI * 2) / 10, 460, 22, 'venom_dart');
      }
      this.fx.pop(boss.spr.x, boss.spr.y - boss.radius - 42, '☣ 霸主吞河豚 · 毒针爆散!', '#9dff7a', 19);
    } else if (preyKind === 'koi') {
      this.fx.pop(boss.spr.x, boss.spr.y - boss.radius - 42, '👑 霸主吞锦鲤 · 进化暴升 +2 级!', '#ffe066', 20);
    }

    this.grantBossEvolutionExp(boss, expGain);
  }

  private grantBossEvolutionExp(boss: Fish, expGain: number) {
    if (boss.dead || boss.devourable) return;
    if (boss.bossEvoLevel >= 5) {
      // 满级封顶保护：不再无限拉高上限或回满，仅获 3s 激怒提速与 2% 微回血
      boss.bossFrenzyT = Math.max(boss.bossFrenzyT, 3.0);
      this.healBossHp(boss, boss.bossMaxHp * 0.02);
      this.fx.pop(boss.spr.x, boss.spr.y - boss.radius - 26, '👑 完全体嗜血激怒!', '#ff9b52', 17);
      return;
    }
    boss.bossEvoExp += expGain;
    const prevLv = boss.bossEvoLevel;
    const nextLv = Math.min(5, Math.floor(boss.bossEvoExp / 2));
    if (nextLv > prevLv) {
      const gained = nextLv - prevLv;
      boss.bossEvoLevel = nextLv;
      const hpBoostMul = 1 + gained * 0.08;
      boss.bossMaxHp = Math.round(boss.bossMaxHp * hpBoostMul);
      boss.bossHp = Math.min(boss.bossMaxHp, boss.bossHp + Math.round(boss.bossMaxHp * (0.08 * gained)));
      boss.spawnLen = Math.min(640, Math.round(boss.spawnLen * (1 + gained * 0.06)));
      boss.len = Math.min(640, Math.round(boss.len * (1 + gained * 0.06)));
      boss.radius = boss.len * 0.4;
      this.fx.ring(boss.spr.x, boss.spr.y, boss.radius * 0.5, boss.radius * 3.0, 0xffe066, 520);
      if (nextLv >= 5) {
        boss.bossInvulnT = Math.max(boss.bossInvulnT, 1.8);
        this.shakeCamera(380, 0.011);
        this.showBanner(`${boss.bossTag || this.stageCfg.bossName} 进化至 Lv.5 完全体帝王！1.8s 无敌`, '#ff9b42', 2400, 560);
      } else {
        this.fx.pop(boss.spr.x, boss.spr.y - boss.radius - 30, `👑 霸主吞鱼进化 Lv.${nextLv}！`, '#ffe066', 21);
      }
    } else {
      this.healBossHp(boss, boss.bossMaxHp * 0.03);
      this.fx.pop(boss.spr.x, boss.spr.y - boss.radius - 24, '霸主吞鱼充能 +1', '#ffd888', 16);
    }
  }

  healBossHp(boss: Fish, amount: number) {
    if (boss.dead || boss.devourable || boss.bossMaxHp <= 0 || amount <= 0) return;
    boss.bossHp = Math.min(boss.bossMaxHp, boss.bossHp + amount);
  }

  /** 海皇号令：强化范围内全部普通鱼与精英护卫 8s（移速+35% / 伤害+30% / 攻频+30% / 全员仇恨集火） */
  empowerNearbyFish(boss: Fish, radius: number, dur: number): number {
    let count = 0;
    for (const o of this.fish) {
      if (o.dead || o.kind === 'boss' || o.isMirage) continue;
      if (Math.hypot(o.spr.x - boss.spr.x, o.spr.y - boss.spr.y) <= radius) {
        o.empoweredT = Math.max(o.empoweredT, dur);
        o.aggro = true;
        o.aggroLostT = Math.max(o.aggroLostT, dur);
        o.lastSeenX = this.p.x;
        o.lastSeenY = this.p.y;
        o.alertT = 0.8;
        if (o.kind === 'prey') o.mobbing = true;
        count++;
      }
    }
    return count;
  }

  /** 幽影幻象分身（半透明同步扑咬，碰水泡即碎，不计入霸主血池） */
  spawnBossMirage(boss: Fish, angleOffset: number) {
    const a = boss.lockAngle + angleOffset;
    const mx = Phaser.Math.Clamp(boss.spr.x + Math.cos(a) * 165, ARENA.x0 + 110, ARENA.x1 - 110);
    const my = Phaser.Math.Clamp(boss.spr.y + Math.sin(a) * 165, ARENA.y0 + 110, ARENA.y1 - 110);
    const m = makeFish(
      this, 'boss', mx, my, Math.round(boss.len * 0.84), boss.element, DEPTH.boss - 0.1, this.stageCfg.bossTex, this.worldLayer,
    );
    m.isMirage = true;
    m.mirageLife = 2.4;
    m.bossMaxHp = 1;
    m.bossHp = 1;
    m.bossInvulnT = 0;
    m.superArmorT = 0;
    m.lockAngle = Math.atan2(this.p.y - my, this.p.x - mx);
    m.state = 'lunge';
    this.fish.push(m);
  }

  /** 强制属性反转脉冲：命中将玩家当前元素强切为被 Boss 克制的劣势属性 */
  scramblePlayerElement(bossElem: ElementId) {
    // 找出被 bossElem 克制的元素（即 bossElem > weakElem）
    const weakElem = ELEMENTS.find((e) => doesCounter(bossElem, e)) ?? counterOf(counterOf(bossElem));
    if (this.p.element !== weakElem) {
      this.p.element = weakElem;
      this.p.elemFlashT = 0.34;
      this.lastElem = null;
      const em = ELEMENT_META[weakElem];
      this.playerElemSpr.setTexture(em.tex);
      sfx.elemShift();
      this.fx.ring(this.p.x, this.p.y, this.p.len * 0.4, this.p.len * 2.0, em.tint, 440);
      this.fx.pop(this.p.x, this.p.y - this.p.len * 0.72 - 36, `⚠ 属性被强制反转：${em.name}${em.symbol}！`, '#ffe47a', 19);
    }
  }

  // ---------------------------------------------------------------- 流程 / 暂停 / 失败结算

  private hideBanner() {
    this.tweens.killTweensOf(this.bannerT);
    this.bannerT.setAlpha(0);
  }

  checkApex() {
    if (this.over || this.bossActive || this.bossDefeated || this.overlay.isOpen) return;
    if (this.p.len >= PLAYER.apexLen) this.spawnBoss();
  }

  private lose() {
    if (this.over) return;
    this.over = true;
    this.won = false;
    this.hideBanner();
    this.overlay.clearModal();
    this.overlay.updateBuildTray([], false);
    sfx.defeat();
    this.fx.burst(this.p.x, this.p.y, 26, 0xff6b8a, { speed: 320, life: 0.9, size: 0.34 });
    this.shakeCamera(420, 0.012);
    this.time.delayedCall(650, () => this.showResult());
  }

  private pauseRun() {
    if (this.over || this.paused || this.overlay.isOpen) return;
    this.paused = true;
    this.time.paused = true;
    this.tweens.pauseAll();
    this.input.keyboard?.resetKeys();
    this.dashBuf = 0;
    this.reticleSpr.setVisible(false);
    const resume = () => {
      this.input.keyboard?.resetKeys();
      this.time.paused = false;
      this.tweens.resumeAll();
      this.paused = false;
    };
    this.overlay.showPause({
      stage: `${this.stageCfg.subtitle} · ${this.difficulty.name}`,
      species: this.species, score:this.score, eaten:this.eaten,
      time: this.timeT.text || '00:00',
      resume,
      leave: () => { resume(); this.scene.start('Menu'); },
    });
  }

  private showResult() {
    if (this.overlay.isOpen) return;
    const payout = meta.settleRun({
      victory: false,
      stageReached: this.stageNum,
      bossesDevoured: this.victorySettled ? Math.max(0, this.bossesDevoured - 5) : this.bossesDevoured,
      eaten: this.victorySettled ? Math.floor(this.eaten * 0.35) : this.eaten,
      elitesEaten: this.elitesEaten,
      score: this.score,
      maxCombo: this.comboBest,
      runPearlsCollected: this.totalRunPearls,
      difficultyScoreMul: this.difficulty.scoreMul,
    });
    this.overlay.showRunEndModal({
      victory: false,
      canEndless: false,
      stageNum: this.stageNum,
      stageSubtitle: this.stageCfg.subtitle,
      species: this.species,
      score: this.score,
      eaten: this.eaten,
      elitesEaten: this.elitesEaten,
      bossesDevoured: this.bossesDevoured,
      maxCombo: this.comboBest,
      timeText: this.timeT.text || '00:00',
      owned: this.build.getActiveList(),
      synergies: this.build.getActiveSynergies(),
      payout,
      onRestart: () => this.scene.restart(),
      onOpenLab: () => this.scene.start('Menu', { openLab: true }),
      onMenu: () => this.scene.start('Menu'),
    });
  }

}
