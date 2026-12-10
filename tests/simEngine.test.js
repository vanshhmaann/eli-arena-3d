import assert from 'node:assert/strict';
import test from 'node:test';
import { ARENA_RADIUS, DT, FIGHTERS, GIRLS } from '../public/shared/constants.js';
import { ArenaSimulation } from '../public/shared/simEngine.js';

test('roster and queens definitions match game requirements', () => {
  assert.deepEqual(Object.keys(FIGHTERS), ['eliminator', 'arnav', 'frostyy']);
  assert.deepEqual(Object.keys(GIRLS), ['moon', 'suzu', 'biryani', 'oreo']);
});

test('3-way brawl simulation advances countdown, combat, and respects arena bounds', () => {
  const sim = new ArenaSimulation({
    roundsToWin: 2,
    targetGirl: 'moon',
    fighters: [
      { id: 'p1', playerName: 'Eliminator', fighterId: 'eliminator', isBot: true },
      { id: 'p2', playerName: 'Arnav', fighterId: 'arnav', isBot: true },
      { id: 'p3', playerName: 'Frostyy', fighterId: 'frostyy', isBot: true }
    ]
  });

  assert.equal(sim.phase, 'countdown');

  // Step 3 seconds -> should enter fighting phase
  for (let i = 0; i < 180; i++) {
    sim.step(DT);
  }
  assert.equal(sim.phase, 'fighting');

  // Step 10 seconds of AI combat
  for (let i = 0; i < 600; i++) {
    sim.step(DT);
  }

  const snap = sim.getSnapshot();
  assert.equal(snap.fighters.length, 3);
  for (const f of snap.fighters) {
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z), 'Coordinates must be finite');
    assert.ok(Math.hypot(f.x, f.z) <= ARENA_RADIUS + 0.05, 'Fighters stay within arena radius');
  }
});

test('melee combat, blocking, KO, and Best-of-3 match victory work deterministically', () => {
  const sim = new ArenaSimulation({
    roundsToWin: 2,
    targetGirl: 'oreo',
    fighters: [
      { id: 'p1', playerName: 'P1', fighterId: 'arnav', isBot: false },
      { id: 'p2', playerName: 'P2', fighterId: 'frostyy', isBot: false }
    ]
  });

  // Skip countdown
  for (let i = 0; i < 150; i++) sim.step(DT);
  assert.equal(sim.phase, 'fighting');

  // Move fighters close together and test block vs unblocked heavy hit
  sim.fighters[0].x = -0.8;
  sim.fighters[0].z = 0;
  sim.fighters[1].x = 0.8;
  sim.fighters[1].z = 0;

  // Test blocking
  sim.setInput('p2', { block: true });
  sim.setInput('p1', { heavy: true });
  for (let i = 0; i < 20; i++) sim.step(DT);
  const hpAfterBlocked = sim.fighters[1].hp;
  assert.ok(hpAfterBlocked < sim.fighters[1].maxHp, 'Blocked hit deals chip damage');
  assert.ok(sim.fighters[1].maxHp - hpAfterBlocked <= 5, 'Blocking mitigates most heavy damage');

  // Release block and finish round 1 via KO
  sim.setInput('p2', { block: false });
  sim.fighters[1].hp = 5;
  sim.fighters[1].x = 0.8;
  sim.fighters[0].x = -0.7;

  // Wait cooldown then hit
  for (let i = 0; i < 40; i++) {
    sim.setInput('p1', { light: i === 30 });
    sim.step(DT);
  }

  assert.equal(sim.fighters[1].alive, false);
  assert.equal(sim.phase, 'roundOver');
  assert.equal(sim.fighters[0].roundsWon, 1);

  // Advance roundOver timer to start round 2
  for (let i = 0; i < 180; i++) sim.step(DT);
  assert.equal(sim.roundNumber, 2);

  // Skip round 2 countdown
  for (let i = 0; i < 150; i++) sim.step(DT);
  assert.equal(sim.phase, 'fighting');

  // Win round 2 -> matchOver
  sim.fighters[0].x = -0.7;
  sim.fighters[0].z = 0;
  sim.fighters[1].x = 0.7;
  sim.fighters[1].z = 0;
  sim.fighters[1].hp = 5;

  for (let i = 0; i < 40; i++) {
    sim.setInput('p1', { heavy: i === 20 });
    sim.step(DT);
  }
  assert.equal(sim.fighters[0].roundsWon, 2);
  assert.equal(sim.matchWinnerSlot, 0);

  // Advance roundOver timer -> matchOver
  for (let i = 0; i < 180; i++) sim.step(DT);
  assert.equal(sim.phase, 'matchOver');
  assert.equal(sim.fighters[0].state, 'victory');
});
