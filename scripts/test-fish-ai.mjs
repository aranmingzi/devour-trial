// Run in the Ego Browser SDK while Vite serves the game on port5178.
const existing = (await listTaskSpaces()).find((s) => s.name === '吞噬试炼 AI 回归');
const task = !existing ? await taskSpace('吞噬试炼 AI 回归')
  : existing.ownership === 'user' ? await claimTaskSpace(existing.id)
    : existing.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(existing.id)
      : await taskSpace(existing.id);
const page = (await task.pages())[0] ?? await task.adopt((await task.tabs())[0].page);
console.log({ spaceId: task.spaceId, page: page.label });
await page.goto('http://127.0.0.1:5178/', { timeout: 20000 });
await page.waitForFunction(() => {
  const canvas = document.querySelector('canvas');
  const game = window.__game;
  return !!canvas && (!game || game.scene.isActive('Menu'));
}, undefined, { timeout: 20000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => !!window.__gs?.p, undefined, { timeout: 20000 });

const result = await page.evaluate(async () => {
  const { ARENA, SPECS } = await import('/src/config.ts');
  const g = window.__gs;
  const errors = [];
  window.addEventListener('error', (e) => errors.push(e.message));
  const originalRocks = [...g.world.rocks];
  const originalCurrents = [...g.world.currents];
  const failures = [];
  const checks = {};
  const verify = (name, pass, details) => {
    checks[name] = { pass: !!pass, details };
    if (!pass) failures.push(name);
  };
  const setPlayer = (x, y, extra = {}) => Object.assign(g.p, {
    x, y, vx: 0, vy: 0, len: 96, targetLen: 96, hp: 120, maxHp: 120, invuln: 0, dashT: 0, element: 'volt',
  }, extra);
  const reset = (x = 1420, y = 900) => {
    for (const f of [...g.fish]) g.removeFish(f);
    for (let i = g.hazards.length - 1; i >= 0; i--) g.releaseHazardAt(i);
    g.world.rocks.length = g.world.currents.length = 0;
    g.bloodScentT = 0;
    setPlayer(x, y);
  };
  const spawn = (kind, x, y, len = SPECS[kind].lenMin, extra = {}) => {
    const f = g.spawnAt(kind, { x, y }, 'volt', false);
    return Object.assign(f, {
      len, radius: len * 0.4, spawnLen: len, facing: 0, vx: 0, vy: 0, attackCd: 99,
      wanderAngle: 0, flankSign: 1, broodCd: 99,
    }, extra);
  };
  const step = (seconds, before) => {
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i++) {
      before?.(i);
      g.updateFish(1 / 60);
    }
  };
  const distance = (f) => Math.hypot(f.spr.x - g.p.x, f.spr.y - g.p.y);
  const round = Math.round;
  const rand = Math.random;
  // Reproducible fish sizes, offsets, and cooldowns; Phaser still runs its real update/collision code.
  let seed = 123456;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  try {
    const corners = [];
    for (const [ix, iy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = ix === 1 ? ARENA.x0 : ARENA.x1;
      const y = iy === 1 ? ARENA.y0 : ARENA.y1;
      // Armor hunts juveniles on sight: test it separately so dead fish cannot look like stalled fish.
      for (const kinds of [['prey', 'prey', 'prey', 'silver'], ['armored']]) {
        reset();
        const school = kinds.map((kind, i) => {
          const radius = SPECS[kind].lenMin * 0.4;
          const ox = x + ix * (radius + (i % 3) * 8);
          const oy = y + iy * (radius + (i % 3) * 12);
          const direction = Math.atan2(-iy, -ix) + (i - 1) * 0.2;
          const fish = spawn(kind, ox, oy, undefined, {
            facing: direction, wanderAngle: direction, vx: -ix * 30, vy: -iy * 30,
          });
          return { fish, ox, oy };
        });
        step(1.8);
        corners.push(school.map(({ fish, ox, oy }) => ({
          kind: fish.kind, alive: !fish.dead,
          moved: round(Math.hypot(fish.spr.x - ox, fish.spr.y - oy)),
          awayFromCorner: round(Math.hypot(fish.spr.x - x - ix * fish.radius, fish.spr.y - y - iy * fish.radius)),
        })));
      }
    }
    verify('schoolLeavesAllFourCorners', corners.flat().every((f) => f.alive && f.moved >= 50 && f.awayFromCorner >= 65), corners);

    reset(1440, 900);
    const victim = spawn('prey', 333, 320, 34);
    spawn('armored', 394, 320, 186);
    const nextFish = spawn('silver', 700, 600, 125);
    step(1 / 60);
    verify('ecosystemHuntDoesNotSkipNextFish', victim.dead && nextFish.attackCd < 99,
      { eaten: victim.dead, nextFishUpdated: nextFish.attackCd < 99 });

    reset(1500, 820);
    const parent = spawn('brood', 950, 750);
    const fry = spawn('prey', 900, 680, 40, {
      broodParent: parent, broodAge: 3.25, state: 'wander', facing: Math.PI, wanderAngle: Math.PI,
    });
    step(1.25);
    const fryDisplacement = round(Math.hypot(fry.spr.x - 900, fry.spr.y - 680));
    verify('fryMovesAfterMotherFullyHeals', !fry.broodParent && fryDisplacement > 65, { attached: !!fry.broodParent, fryDisplacement });
    reset();
    const injured = spawn('brood', 700, 800, 210, { len: 175, state: 'stagger', timer: 2 });
    const returning = spawn('prey', 880, 800, 40, { broodParent: injured, broodAge: 3.21, facing: Math.PI });
    step(1.3);
    verify('fryCanStillReturnToHeal', returning.dead && injured.len > 175, { removed: returning.dead, motherLen: injured.len });

    reset(1200, 900);
    const range = g.spawnAt('hunter', { x: 1810, y: 900 }, 'volt', false);
    Object.assign(range, { facing: Math.PI, attackCd: 99 });
    step(1 / 60);
    verify('hunterDetectsAt610', range.aggro, { distance: round(distance(range)), state: range.state });

    reset(900, 900);
    const pursuer = spawn('hunter', 1410, 900, 170, { facing: Math.PI });
    step(1 / 60);
    const startDistance = distance(pursuer);
    const speed = 355;
    step(2, (i) => setPlayer(900 - speed * (i + 1) / 60, 900, { vx: -speed }));
    const gap = round(distance(pursuer));
    verify('hunterKeepsPressureOnMovingPlayer', pursuer.aggro && gap - startDistance < 170, { initialGap: round(startDistance), finalGap: gap });
    setPlayer(2680, 1550);
    step(1 / 60);
    const remembered = pursuer.aggro;
    step(6.5);
    verify('hunterRemembersDashThenGivesUp', remembered && !pursuer.aggro, { remembered, eventuallyDisengaged: !pursuer.aggro, distance: round(distance(pursuer)) });

    reset(1000, 900);
    const caller = spawn('hunter', 1520, 900, 170, { facing: Math.PI });
    const ally = spawn('armored', 2010, 900, 210, { facing: Math.PI });
    const scout = spawn('silver', 1960, 1080, 120, { facing: Math.PI });
    const distant = spawn('giant', 2700, 900, 280, { facing: Math.PI });
    step(1);
    verify('nearbyFishAnswerPackCall', caller.aggro && ally.aggro && scout.aggro && !distant.aggro && ally.spr.x < 1870 && scout.spr.x < 1760,
      { caller: caller.aggro, ally: ally.aggro, scout: scout.aggro, distant: distant.aggro, allyX: round(ally.spr.x), scoutX: round(scout.spr.x) });

    reset(1450, 950);
    const dart = spawn('silver', 2025, 950, 125, { facing: Math.PI, attackCd: 0 });
    const acquiredSilver = () => dart.state === 'dart_telegraph' || g.hazards.some((h) => h.kind.includes('dart'));
    step(0.9);
    verify('silverClosesThenFires', dart.aggro && acquiredSilver(), { state: dart.state, distance: round(distance(dart)), darts: g.hazards.length });

    reset(1450, 940);
    const prey = [1805, 1760, 1720].map((x, i) => spawn('prey', x, 940 + i * 20, 42, { facing: Math.PI }));
    step(1 / 60);
    const grouped = prey.every((f) => f.mobbing);
    setPlayer(1290, 940);
    step(0.45);
    verify('juvenilePackKeepsChasingAfterGroupSpreads', grouped && prey.every((f) => f.mobbing), { grouped, pursuing: prey.map((f) => f.mobbing) });
    setPlayer(1290, 940, { len: 210, targetLen: 210 });
    step(1 / 60);
    verify('juvenilesStillFearLargePlayer', prey.every((f) => !f.mobbing), prey.map((f) => f.mobbing));

    reset(1400, 900);
    g.world.rocks.push({ x: 1650, y: 900, radius: 76 });
    const hidden = spawn('hunter', 1900, 900, 170, { facing: Math.PI, attackCd: 0 });
    step(1 / 60);
    const hiddenInitially = !hidden.aggro;
    setPlayer(1450, 660);
    step(1 / 60);
    const sightAcquired = hidden.aggro;
    setPlayer(1430, 900);
    let markedAttackBehindReef = false;
    let clearSide = false;
    step(2.1, () => {
      const dx = g.p.x - hidden.spr.x;
      const dy = g.p.y - hidden.spr.y;
      const d = Math.hypot(dx, dy);
      if (g.world.raycastRockDistance(hidden.spr.x, hidden.spr.y, Math.atan2(dy, dx), d) < d - 1) {
        if (!clearSide) markedAttackBehindReef ||= hidden.state === 'telegraph';
      } else {
        clearSide = true;
      }
    });
    verify('reefBreaksSightButHunterDetours', hiddenInitially && sightAcquired && clearSide && !markedAttackBehindReef,
      { hiddenInitially, sightAcquired, firstDetourCleared: clearSide, warnedIntoReef: markedAttackBehindReef, x: round(hidden.spr.x), y: round(hidden.spr.y) });

    reset(1450, 900);
    const pack = [0, 1, 2, 3].map((i) => spawn('hunter', 1630, 860 + i * 29, 170, { facing: Math.PI, attackCd: 0 }));
    step(1 / 60);
    verify('attackTelegraphCapStillApplies', pack.filter((f) => f.state === 'telegraph').length === g.maxAttackTokens,
      { cap: g.maxAttackTokens, states: pack.map((f) => f.state) });
  } finally {
    Math.random = rand;
    g.world.rocks.splice(0, g.world.rocks.length, ...originalRocks);
    g.world.currents.splice(0, g.world.currents.length, ...originalCurrents);
  }
  return { checks, failures, errors };
});
console.log(JSON.stringify(result, null, 2));
if (result.failures.length || result.errors.length) throw new Error(`AI regressions: ${[...result.failures, ...result.errors].join(', ')}`);
