/** 全部音效用 WebAudio 现场合成，不依赖任何音频素材。 */
class SfxEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  /** 连击音高倍率：只在单次调用期间生效（Pitch Escalation） */
  private pm = 1;
  /** 并发声部上限与高频音效节流，防止多发水泡/电弧风暴撑爆 WebAudio 造成卡顿 */
  private activeVoices = 0;
  private readonly maxVoices = 22;
  private lastPlayed: Record<string, number> = {};
  enabled = true;

  constructor() {
    try { this.enabled = localStorage.getItem('devour.sound') !== 'off'; }
    catch { /* Private browsing may disable local storage. */ }
  }

  private allow(key: string, minGapMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayed[key] ?? 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.42 : 0;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setEnabled(v: boolean) {
    this.enabled = v;
    try { localStorage.setItem('devour.sound', v ? 'on' : 'off'); } catch { /* session only */ }
    if (this.master) this.master.gain.value = v ? 0.42 : 0;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    slideTo = 0,
    delay = 0,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled || this.activeVoices >= this.maxVoices) return;
    this.activeVoices++;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    freq *= this.pm;
    if (slideTo) slideTo *= this.pm;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(28, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(this.master);
    o.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      o.disconnect();
      g.disconnect();
    };
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, vol: number, cutoff: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled || this.activeVoices >= this.maxVoices) return;
    this.activeVoices++;
    if (!this.noiseBuf) {
      const len = Math.floor(ctx.sampleRate * 0.6);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(cutoff, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.35), t0 + dur);
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      f.disconnect();
      g.disconnect();
    };
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  private pitched(mul: number, fn: () => void) {
    this.pm = Math.max(0.5, Math.min(2.2, mul));
    try { fn(); } finally { this.pm = 1; }
  }

  shoot() {
    if (!this.allow('shoot', 55)) return;
    this.tone(720, 0.07, 'sine', 0.05, 480);
  }

  hit(countered = false, pitch = 1) {
    if (!this.allow('hit', 50)) return;
    this.pitched(pitch, () => {
      if (countered) {
        this.tone(420, 0.07, 'triangle', 0.06, 620);
      } else {
        this.tone(240, 0.06, 'square', 0.035, 170);
      }
    });
  }

  /** 暴击 / 弱点命中：高频瞬态 + 脆响 */
  crit(pitch = 1) {
    if (!this.allow('crit', 70)) return;
    this.pitched(pitch, () => {
      this.tone(1500, 0.05, 'triangle', 0.07, 2300);
      this.tone(760, 0.08, 'square', 0.035, 1180, 0.01);
    });
    this.noise(0.06, 0.06, 4200);
  }

  /** 连击递增音：五度音阶逐级上扬 */
  comboTick(level: number) {
    const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const semi = steps[Math.min(steps.length - 1, Math.max(0, level - 1))];
    const f = 660 * Math.pow(2, semi / 12);
    this.tone(f, 0.09, 'sine', 0.07, f * 1.02);
    this.tone(f * 2, 0.06, 'triangle', 0.025, f * 2.04, 0.015);
  }

  /** 连击狂热阶段突破 */
  comboFrenzy(tier: number) {
    const base = 523 * Math.pow(2, Math.min(3, tier - 1) * 2 / 12);
    [1, 1.26, 1.5, 2].forEach((m, i) => this.tone(base * m, 0.14, 'triangle', 0.09, base * m * 1.03, i * 0.045));
    this.noise(0.18, 0.05, 3200, 0.05);
  }

  comboBreak() {
    this.tone(420, 0.16, 'triangle', 0.06, 210);
  }

  armorClink() {
    if (!this.allow('clink', 70)) return;
    this.tone(1120, 0.06, 'square', 0.04, 780);
  }

  armorBreak() {
    this.tone(210, 0.15, 'sawtooth', 0.14, 90);
    this.tone(540, 0.12, 'triangle', 0.1, 880, 0.03);
    this.noise(0.16, 0.09, 1800);
  }

  interrupt(pitch = 1) {
    this.pitched(pitch, () => {
      this.tone(680, 0.09, 'triangle', 0.1, 340);
      this.tone(980, 0.1, 'sine', 0.08, 1280, 0.04);
    });
  }

  elemShift() {
    this.tone(520, 0.1, 'sine', 0.09, 840);
    this.tone(840, 0.14, 'triangle', 0.07, 1180, 0.05);
  }

  buffPick() {
    const notes = [440, 554, 659, 880];
    notes.forEach((n, i) => this.tone(n, 0.16, 'triangle', 0.09, n * 1.04, i * 0.055));
  }

  tinyEat() {
    this.tone(320, 0.07, 'sine', 0.1, 560);
  }

  eat(big = false, pitch = 1) {
    this.pitched(pitch, () => {
      this.tone(big ? 220 : 300, 0.1, 'sine', 0.16, big ? 760 : 720);
      this.tone(big ? 720 : 900, 0.16, 'sine', 0.09, big ? 1500 : 1300, 0.06);
    });
    this.noise(0.16, 0.05, 1600);
  }

  hurt() {
    this.tone(150, 0.22, 'sawtooth', 0.11, 62);
    this.noise(0.18, 0.08, 900);
  }

  dash() {
    this.noise(0.22, 0.1, 2100);
    this.tone(180, 0.12, 'sine', 0.06, 420);
  }

  warn() {
    if (!this.allow('warn', 140)) return;
    this.tone(560, 0.1, 'triangle', 0.05, 520);
    this.tone(560, 0.1, 'triangle', 0.05, 520, 0.14);
  }

  nova() {
    this.tone(140, 0.35, 'sawtooth', 0.14, 52);
    this.noise(0.32, 0.12, 1200);
  }

  boss() {
    this.tone(84, 0.9, 'sawtooth', 0.16, 44);
    this.noise(0.7, 0.1, 500);
  }

  victory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.12, n, i * 0.12));
    this.tone(1568, 0.5, 'sine', 0.07, 1568, 0.5);
  }

  defeat() {
    const notes = [392, 330, 262, 196];
    notes.forEach((n, i) => this.tone(n, 0.34, 'triangle', 0.12, n * 0.9, i * 0.16));
  }

  uiClick() {
    this.tone(660, 0.06, 'triangle', 0.07, 880);
  }

  chestCrack() {
    this.tone(520, 0.08, 'triangle', 0.09, 780);
    this.noise(0.08, 0.05, 1900);
  }

  chestOpen() {
    const notes = [587, 740, 880, 1174];
    notes.forEach((n, i) => this.tone(n, 0.22, 'triangle', 0.11, n * 1.03, i * 0.06));
  }

  pickup() {
    this.tone(540, 0.09, 'sine', 0.1, 920);
    this.tone(920, 0.12, 'triangle', 0.08, 1240, 0.05);
  }

  shrineActivate() {
    this.tone(196, 0.5, 'sawtooth', 0.11, 294);
    this.tone(392, 0.45, 'triangle', 0.1, 587, 0.12);
    this.noise(0.35, 0.07, 1100);
  }

  tailSlam() {
    this.tone(110, 0.28, 'sawtooth', 0.14, 46);
    this.noise(0.24, 0.12, 850);
  }

  alert() {
    this.tone(760, 0.06, 'triangle', 0.05, 960);
  }

  dart() {
    this.tone(1180, 0.06, 'triangle', 0.065, 620);
  }

  reflect() {
    this.tone(1340, 0.08, 'square', 0.055, 1860);
    this.tone(860, 0.07, 'triangle', 0.05, 1280, 0.02);
  }

  vortex() {
    this.tone(240, 0.28, 'sine', 0.08, 120);
    this.noise(0.24, 0.06, 700);
  }

  beamFire() {
    this.tone(180, 0.45, 'sawtooth', 0.13, 96);
    this.tone(540, 0.38, 'triangle', 0.08, 380, 0.04);
    this.noise(0.42, 0.09, 2200);
  }

  packCall() {
    this.tone(620, 0.12, 'triangle', 0.065, 960);
    this.tone(920, 0.12, 'sine', 0.05, 1180, 0.06);
  }

  poison() {
    if (!this.allow('poison', 140)) return;
    this.tone(240, 0.14, 'sawtooth', 0.06, 160);
    this.tone(360, 0.12, 'triangle', 0.05, 220, 0.05);
  }

  stun() {
    this.tone(920, 0.08, 'square', 0.075, 420);
    this.tone(680, 0.12, 'sawtooth', 0.07, 260, 0.05);
    this.noise(0.14, 0.08, 2800);
  }

  atrophy() {
    this.tone(310, 0.24, 'sine', 0.085, 130);
    this.tone(220, 0.22, 'triangle', 0.065, 98, 0.06);
  }

  wallSlam() {
    this.tone(96, 0.24, 'sawtooth', 0.15, 38);
    this.noise(0.22, 0.13, 680);
  }

  cleanse() {
    this.tone(587, 0.1, 'sine', 0.08, 880);
    this.tone(880, 0.14, 'triangle', 0.07, 1318, 0.05);
  }

  specialEat() {
    this.tone(523, 0.12, 'triangle', 0.09, 784);
    this.tone(784, 0.18, 'sine', 0.08, 1174, 0.06);
  }

  pufferInflate() {
    this.tone(180, 0.16, 'triangle', 0.09, 440);
    this.noise(0.12, 0.06, 1400);
  }

  pearlPickup(pitch = 1) {
    if (!this.allow('pearl', 45)) return;
    const p = Math.min(2.0, Math.max(0.85, pitch));
    this.tone(740 * p, 0.075, 'sine', 0.065, 1120 * p);
    this.tone(1120 * p, 0.09, 'triangle', 0.045, 1480 * p, 0.035);
  }

  frenzyStart() {
    this.tone(440, 0.12, 'triangle', 0.11, 660);
    this.tone(660, 0.14, 'triangle', 0.11, 880, 0.07);
    this.tone(880, 0.24, 'sine', 0.12, 1320, 0.14);
    this.noise(0.14, 0.05, 2200);
  }

  buyItem() {
    this.tone(523, 0.08, 'triangle', 0.09, 784);
    this.tone(784, 0.12, 'sine', 0.09, 1046, 0.055);
    this.tone(1046, 0.16, 'sine', 0.08, 1568, 0.11);
  }

  milestoneUnlock() {
    this.tone(587, 0.11, 'triangle', 0.1, 880);
    this.tone(880, 0.14, 'sine', 0.1, 1175, 0.08);
    this.tone(1175, 0.24, 'sine', 0.11, 1760, 0.16);
  }
}

export const sfx = new SfxEngine();
