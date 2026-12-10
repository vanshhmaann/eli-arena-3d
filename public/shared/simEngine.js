import {
  ARENA_RADIUS,
  DEFAULT_ROUNDS_TO_WIN,
  DT,
  FIGHTERS,
  GIRL_ORDER,
  GIRLS,
  GRAVITY,
  ROUND_TIME_SECONDS
} from './constants.js';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function distXZ(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.hypot(dx, dz);
}

const SPAWN_POSITIONS_2 = [
  { x: -5.2, z: 1.0, yaw: Math.PI / 2 },
  { x: 5.2, z: 1.0, yaw: -Math.PI / 2 }
];

const SPAWN_POSITIONS_3 = [
  { x: -5.5, z: 2.8, yaw: Math.PI * 0.65 },
  { x: 5.5, z: 2.8, yaw: -Math.PI * 0.65 },
  { x: 0.0, z: -5.6, yaw: 0 }
];

export class ArenaSimulation {
  constructor(options = {}) {
    this.roundsToWin = options.roundsToWin || DEFAULT_ROUNDS_TO_WIN;
    this.targetGirl = options.targetGirl || 'all'; // 'moon' | 'suzu' | 'biryani' | 'oreo' | 'all'
    this.roundNumber = 1;
    this.roundTimer = ROUND_TIME_SECONDS;
    this.phase = 'countdown'; // 'countdown' | 'fighting' | 'roundOver' | 'matchOver'
    this.phaseTimer = 2.4;
    this.roundWinnerSlot = null;
    this.matchWinnerSlot = null;
    this.tickCount = 0;
    this.orbs = [];
    this.nextOrbId = 1;
    this.orbSpawnTimer = 8.5;
    this.events = [];
    this.fighters = [];
    this.inputs = new Map();
    this.prevInputs = new Map();

    if (options.fighters && options.fighters.length > 0) {
      this.setupFighters(options.fighters);
    }
  }

  setupFighters(roster) {
    const spawns = roster.length >= 3 ? SPAWN_POSITIONS_3 : SPAWN_POSITIONS_2;
    this.fighters = roster.map((entry, idx) => {
      const cfg = FIGHTERS[entry.fighterId] || FIGHTERS.eliminator;
      const sp = spawns[idx % spawns.length];
      return {
        slot: idx,
        id: entry.id || `slot-${idx}`,
        playerName: entry.playerName || cfg.name,
        fighterId: cfg.id,
        isBot: Boolean(entry.isBot),
        x: sp.x,
        y: 0,
        z: sp.z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: sp.yaw,
        hp: cfg.maxHp,
        maxHp: cfg.maxHp,
        special: 20,
        roundsWon: 0,
        state: 'idle',
        stateTimer: 0,
        attackCooldown: 0,
        dashCooldown: 0,
        comboStep: 0,
        comboCount: 0,
        comboResetTimer: 0,
        chillTimer: 0,
        hitFlashTimer: 0,
        alive: true,
        attackHitTargets: new Set(),
        attackHasActivated: false
      };
    });
    this.resetRoundPositions();
  }

  resetRoundPositions() {
    const spawns = this.fighters.length >= 3 ? SPAWN_POSITIONS_3 : SPAWN_POSITIONS_2;
    this.fighters.forEach((f, idx) => {
      const sp = spawns[idx % spawns.length];
      const cfg = FIGHTERS[f.fighterId];
      f.x = sp.x;
      f.y = 0;
      f.z = sp.z;
      f.vx = 0;
      f.vy = 0;
      f.vz = 0;
      f.yaw = sp.yaw;
      f.hp = cfg.maxHp;
      f.maxHp = cfg.maxHp;
      f.special = Math.max(20, Math.min(45, f.special));
      f.state = 'idle';
      f.stateTimer = 0;
      f.attackCooldown = 0;
      f.dashCooldown = 0;
      f.comboStep = 0;
      f.comboCount = 0;
      f.comboResetTimer = 0;
      f.chillTimer = 0;
      f.hitFlashTimer = 0;
      f.alive = true;
      f.attackHitTargets.clear();
      f.attackHasActivated = false;
    });
    this.orbs = [];
    this.orbSpawnTimer = 7.5;
    this.roundTimer = ROUND_TIME_SECONDS;
    this.phase = 'countdown';
    this.phaseTimer = 2.4;
    this.roundWinnerSlot = null;
  }

  setInput(fighterId, input) {
    this.inputs.set(fighterId, {
      moveX: clamp(Number(input?.moveX) || 0, -1, 1),
      moveZ: clamp(Number(input?.moveZ) || 0, -1, 1),
      jump: Boolean(input?.jump),
      light: Boolean(input?.light),
      heavy: Boolean(input?.heavy),
      block: Boolean(input?.block),
      dash: Boolean(input?.dash),
      special: Boolean(input?.special)
    });
  }

  getActiveSpotlightGirl() {
    if (this.targetGirl !== 'all' && GIRLS[this.targetGirl]) {
      return this.targetGirl;
    }
    return GIRL_ORDER[(this.roundNumber - 1) % GIRL_ORDER.length];
  }

  step(dt = DT) {
    this.tickCount += 1;
    const emitted = [];
    this.events = emitted;

    if (this.phase === 'countdown') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.phaseTimer = 0;
        emitted.push({
          type: 'roundStart',
          round: this.roundNumber,
          girlId: this.getActiveSpotlightGirl()
        });
      }
      this.fighters.forEach((f) => this.updateVisualTimers(f, dt));
      return emitted;
    }

    if (this.phase === 'roundOver') {
      this.phaseTimer -= dt;
      this.fighters.forEach((f) => {
        this.applyPhysics(f, dt);
        this.updateVisualTimers(f, dt);
      });
      if (this.phaseTimer <= 0) {
        if (this.matchWinnerSlot !== null) {
          this.phase = 'matchOver';
          const winner = this.fighters[this.matchWinnerSlot];
          if (winner) winner.state = 'victory';
          emitted.push({
            type: 'matchEnd',
            winnerSlot: this.matchWinnerSlot,
            targetGirl: this.targetGirl
          });
        } else {
          this.roundNumber += 1;
          this.resetRoundPositions();
          emitted.push({
            type: 'nextRound',
            round: this.roundNumber,
            girlId: this.getActiveSpotlightGirl()
          });
        }
      }
      return emitted;
    }

    if (this.phase === 'matchOver') {
      this.fighters.forEach((f) => {
        this.updateVisualTimers(f, dt);
      });
      return emitted;
    }

    // Active fighting phase
    this.roundTimer = Math.max(0, this.roundTimer - dt);

    // Spawn Queen Heart Orbs periodically
    this.orbSpawnTimer -= dt;
    if (this.orbSpawnTimer <= 0 && this.orbs.length < 2) {
      this.orbSpawnTimer = 10.5;
      const girlId =
        this.targetGirl !== 'all' && Math.random() < 0.65
          ? this.targetGirl
          : GIRL_ORDER[Math.floor(Math.random() * GIRL_ORDER.length)];
      const angle = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 5.8;
      const orb = {
        id: this.nextOrbId++,
        girlId,
        x: Math.cos(angle) * r,
        y: 0.7,
        z: Math.sin(angle) * r,
        life: 14
      };
      this.orbs.push(orb);
      emitted.push({ type: 'orbSpawn', girlId, x: orb.x, z: orb.z });
    }

    // Age orbs
    this.orbs = this.orbs.filter((o) => {
      o.life -= dt;
      return o.life > 0;
    });

    // Update all fighters
    for (const fighter of this.fighters) {
      this.updateVisualTimers(fighter, dt);
      if (!fighter.alive) {
        this.applyPhysics(fighter, dt);
        continue;
      }

      const input = fighter.isBot
        ? this.computeBotInput(fighter)
        : this.inputs.get(fighter.id) || {
            moveX: 0,
            moveZ: 0,
            jump: false,
            light: false,
            heavy: false,
            block: false,
            dash: false,
            special: false
          };

      const prev = this.prevInputs.get(fighter.id) || {};
      const justPressed = {
        jump: input.jump && !prev.jump,
        light: input.light && !prev.light,
        heavy: input.heavy && !prev.heavy,
        dash: input.dash && !prev.dash,
        special: input.special && !prev.special
      };
      this.prevInputs.set(fighter.id, { ...input });

      this.processFighterActions(fighter, input, justPressed);
      this.applyPhysics(fighter, dt);
      this.resolveCombatHits(fighter);
      this.checkOrbPickups(fighter);
    }

    // Soft fighter-to-fighter body push separation
    for (let i = 0; i < this.fighters.length; i++) {
      for (let j = i + 1; j < this.fighters.length; j++) {
        const a = this.fighters[i];
        const b = this.fighters[j];
        if (!a.alive || !b.alive) continue;
        if (Math.abs(a.y - b.y) > 1.6) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const minDist = 1.18;
        if (d > 0.0001 && d < minDist) {
          const push = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
        } else if (d <= 0.0001) {
          a.x -= 0.4;
          b.x += 0.4;
        }
      }
    }

    // Check round end conditions
    const aliveFighters = this.fighters.filter((f) => f.alive);
    if (aliveFighters.length <= 1 || this.roundTimer <= 0) {
      this.finishRound(aliveFighters);
    }

    return emitted;
  }

  updateVisualTimers(f, dt) {
    if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
    if (f.chillTimer > 0) f.chillTimer = Math.max(0, f.chillTimer - dt);
    if (f.attackCooldown > 0) f.attackCooldown = Math.max(0, f.attackCooldown - dt);
    if (f.dashCooldown > 0) f.dashCooldown = Math.max(0, f.dashCooldown - dt);
    if (f.comboResetTimer > 0) {
      f.comboResetTimer = Math.max(0, f.comboResetTimer - dt);
      if (f.comboResetTimer === 0) f.comboCount = 0;
    }
  }

  findNearestTarget(fighter) {
    let best = null;
    let bestDist = Infinity;
    for (const other of this.fighters) {
      if (other.slot === fighter.slot || !other.alive) continue;
      const d = distXZ(fighter, other);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return { target: best, distance: bestDist };
  }

  faceTarget(fighter, target) {
    if (!target) return;
    const dx = target.x - fighter.x;
    const dz = target.z - fighter.z;
    if (Math.hypot(dx, dz) > 0.05) {
      fighter.yaw = Math.atan2(dx, dz);
    }
  }

  processFighterActions(f, input, justPressed) {
    const cfg = FIGHTERS[f.fighterId];
    const speedFactor = f.chillTimer > 0 ? 0.62 : 1.0;

    if (f.stateTimer > 0) {
      f.stateTimer = Math.max(0, f.stateTimer - DT);
      if (f.stateTimer === 0 && f.alive) {
        f.state = f.y > 0.05 ? 'jump' : 'idle';
        f.attackHasActivated = false;
      }
    }

    // Cannot act during hitstun, ko, or active attack/dash animations
    const lockedStates = ['hitstun', 'ko', 'light', 'heavy', 'special', 'dash', 'victory'];
    if (lockedStates.includes(f.state)) {
      return;
    }

    // Special Move
    if (justPressed.special && f.special >= 100) {
      f.special = 0;
      f.state = 'special';
      f.stateTimer = 0.56;
      f.attackCooldown = 0.72;
      f.attackHitTargets.clear();
      f.attackHasActivated = false;
      const { target } = this.findNearestTarget(f);
      this.faceTarget(f, target);
      if (f.fighterId === 'arnav') {
        f.vx = Math.sin(f.yaw) * 18;
        f.vz = Math.cos(f.yaw) * 18;
      } else if (f.fighterId === 'eliminator') {
        f.vy = Math.max(f.vy, 6.5);
        f.vx = Math.sin(f.yaw) * 6;
        f.vz = Math.cos(f.yaw) * 6;
      } else {
        f.vx *= 0.3;
        f.vz *= 0.3;
      }
      this.events.push({
        type: 'special',
        slot: f.slot,
        fighterId: f.fighterId,
        x: f.x,
        y: f.y,
        z: f.z,
        yaw: f.yaw
      });
      return;
    }

    // Dash
    if (justPressed.dash && f.dashCooldown <= 0) {
      f.state = 'dash';
      f.stateTimer = 0.2;
      f.dashCooldown = 0.85;
      let dx = input.moveX;
      let dz = input.moveZ;
      const mag = Math.hypot(dx, dz);
      if (mag > 0.1) {
        dx /= mag;
        dz /= mag;
        f.yaw = Math.atan2(dx, dz);
      } else {
        dx = Math.sin(f.yaw);
        dz = Math.cos(f.yaw);
      }
      f.vx = dx * cfg.dashSpeed * speedFactor;
      f.vz = dz * cfg.dashSpeed * speedFactor;
      this.events.push({ type: 'dash', slot: f.slot, x: f.x, z: f.z });
      return;
    }

    // Heavy Attack
    if (justPressed.heavy && f.attackCooldown <= 0) {
      f.state = 'heavy';
      f.stateTimer = 0.42;
      f.attackCooldown = cfg.heavyCooldown;
      f.attackHitTargets.clear();
      f.attackHasActivated = false;
      const { target, distance } = this.findNearestTarget(f);
      if (target && distance < 5.5) this.faceTarget(f, target);
      f.vx = Math.sin(f.yaw) * 4.2;
      f.vz = Math.cos(f.yaw) * 4.2;
      this.events.push({ type: 'swing', slot: f.slot, kind: 'heavy' });
      return;
    }

    // Light Attack
    if (justPressed.light && f.attackCooldown <= 0) {
      f.state = 'light';
      f.stateTimer = 0.25;
      f.attackCooldown = cfg.lightCooldown;
      f.comboStep = (f.comboStep + 1) % 3;
      f.attackHitTargets.clear();
      f.attackHasActivated = false;
      const { target, distance } = this.findNearestTarget(f);
      if (target && distance < 4.5) this.faceTarget(f, target);
      f.vx = Math.sin(f.yaw) * 3.0;
      f.vz = Math.cos(f.yaw) * 3.0;
      this.events.push({ type: 'swing', slot: f.slot, kind: 'light', comboStep: f.comboStep });
      return;
    }

    // Block
    if (input.block && f.y <= 0.08) {
      f.state = 'block';
      f.vx *= 0.72;
      f.vz *= 0.72;
      const { target } = this.findNearestTarget(f);
      this.faceTarget(f, target);
      return;
    }

    // Jump
    if (justPressed.jump && f.y <= 0.05) {
      f.vy = cfg.jumpVel;
      f.state = 'jump';
      this.events.push({ type: 'jump', slot: f.slot, x: f.x, z: f.z });
    }

    // Movement
    const mag = Math.hypot(input.moveX, input.moveZ);
    if (mag > 0.08) {
      const nx = input.moveX / Math.max(1, mag);
      const nz = input.moveZ / Math.max(1, mag);
      const targetSpeed = cfg.moveSpeed * speedFactor;
      f.vx = nx * targetSpeed;
      f.vz = nz * targetSpeed;
      f.yaw = Math.atan2(nx, nz);
      if (f.y <= 0.05) f.state = 'move';
    } else {
      f.vx *= 0.75;
      f.vz *= 0.75;
      if (f.y <= 0.05) f.state = 'idle';
    }
  }

  applyPhysics(f, dt) {
    f.x += f.vx * dt;
    f.z += f.vz * dt;

    if (f.y > 0 || f.vy !== 0) {
      f.vy += GRAVITY * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        if (f.state === 'jump') f.state = 'idle';
      }
    }

    // Friction on ground during non-moving states
    if (['hitstun', 'ko', 'light', 'heavy', 'special'].includes(f.state)) {
      const damping = f.state === 'special' && f.fighterId === 'arnav' ? 0.94 : 0.87;
      f.vx *= damping;
      f.vz *= damping;
    }

    // Keep inside circular arena barrier
    const r = Math.hypot(f.x, f.z);
    if (r > ARENA_RADIUS) {
      const nx = f.x / r;
      const nz = f.z / r;
      f.x = nx * ARENA_RADIUS;
      f.z = nz * ARENA_RADIUS;
      // Slight inward bounce if knocked against energy wall
      const outwardVel = f.vx * nx + f.vz * nz;
      if (outwardVel > 0) {
        f.vx -= outwardVel * nx * 1.35;
        f.vz -= outwardVel * nz * 1.35;
      }
    }
  }

  resolveCombatHits(attacker) {
    if (!['light', 'heavy', 'special'].includes(attacker.state)) return;

    const cfg = FIGHTERS[attacker.fighterId];
    // Hit window: active during the middle of the attack animation
    let activeNow = false;
    if (attacker.state === 'light' && attacker.stateTimer <= 0.19 && attacker.stateTimer >= 0.05) {
      activeNow = true;
    } else if (attacker.state === 'heavy' && attacker.stateTimer <= 0.28 && attacker.stateTimer >= 0.08) {
      activeNow = true;
    } else if (attacker.state === 'special' && attacker.stateTimer <= 0.45 && attacker.stateTimer >= 0.08) {
      activeNow = true;
    }
    if (!activeNow) return;

    const range =
      attacker.state === 'special'
        ? cfg.specialRadius
        : attacker.state === 'heavy'
          ? cfg.heavyRange
          : cfg.attackRange;

    const baseDamage =
      attacker.state === 'special'
        ? cfg.specialDmg
        : attacker.state === 'heavy'
          ? cfg.heavyDmg
          : cfg.lightDmg;

    const forwardX = Math.sin(attacker.yaw);
    const forwardZ = Math.cos(attacker.yaw);

    for (const target of this.fighters) {
      if (target.slot === attacker.slot || !target.alive) continue;
      if (attacker.attackHitTargets.has(target.slot)) continue;
      if (target.state === 'dash') continue; // Dash i-frames!

      const dx = target.x - attacker.x;
      const dz = target.z - attacker.z;
      const dist = Math.hypot(dx, dz);
      const dy = Math.abs(target.y - attacker.y);

      if (dist > range || dy > 2.3) continue;

      // Directional cone check for light/heavy; radial AoE for Eliminator/Frostyy specials
      const isRadial =
        attacker.state === 'special' &&
        (attacker.fighterId === 'eliminator' || attacker.fighterId === 'frostyy');

      if (!isRadial && dist > 0.4) {
        const dot = (dx / dist) * forwardX + (dz / dist) * forwardZ;
        if (dot < 0.25) continue;
      }

      attacker.attackHitTargets.add(target.slot);

      const blocked = target.state === 'block' && attacker.state !== 'special';
      const damage = blocked ? Math.max(1, Math.round(baseDamage * 0.22)) : Math.round(baseDamage);

      target.hp = Math.max(0, target.hp - damage);
      target.hitFlashTimer = 0.16;

      // Charge special meters
      attacker.special = Math.min(100, attacker.special + (blocked ? 6 : attacker.state === 'special' ? 0 : 14));
      target.special = Math.min(100, target.special + (blocked ? 10 : 12));

      // Knockback direction
      const kx = dist > 0.01 ? dx / dist : forwardX;
      const kz = dist > 0.01 ? dz / dist : forwardZ;
      const kbForce =
        (attacker.state === 'special' ? 14.5 : attacker.state === 'heavy' ? 10.5 : 5.2) *
        cfg.knockbackScale *
        (blocked ? 0.35 : 1.0);

      target.vx = kx * kbForce;
      target.vz = kz * kbForce;

      if (!blocked) {
        attacker.comboCount += 1;
        attacker.comboResetTimer = 2.0;

        if (attacker.state === 'heavy' || attacker.state === 'special') {
          target.vy = Math.max(target.vy, attacker.state === 'special' ? 8.2 : 5.2);
        }
        if (cfg.appliesChill && (attacker.state === 'special' || attacker.state === 'heavy')) {
          target.chillTimer = attacker.state === 'special' ? 2.8 : 1.3;
        }
        if (target.hp <= 0) {
          target.alive = false;
          target.state = 'ko';
          target.stateTimer = 999;
          target.vy = 7.5;
          this.events.push({
            type: 'ko',
            attackerSlot: attacker.slot,
            targetSlot: target.slot,
            x: target.x,
            y: target.y + 1.0,
            z: target.z
          });
        } else {
          target.state = 'hitstun';
          target.stateTimer = attacker.state === 'special' ? 0.42 : attacker.state === 'heavy' ? 0.3 : 0.18;
        }
      }

      this.events.push({
        type: 'hit',
        attackerSlot: attacker.slot,
        targetSlot: target.slot,
        kind: attacker.state,
        damage,
        blocked,
        combo: attacker.comboCount,
        x: (attacker.x + target.x) * 0.5,
        y: target.y + 1.25,
        z: (attacker.z + target.z) * 0.5
      });
    }
  }

  checkOrbPickups(fighter) {
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      const d = Math.hypot(fighter.x - orb.x, fighter.z - orb.z);
      if (d < 1.45 && fighter.y < 1.8) {
        this.orbs.splice(i, 1);
        fighter.hp = Math.min(fighter.maxHp, fighter.hp + 16);
        fighter.special = Math.min(100, fighter.special + 32);
        this.events.push({
          type: 'orbPickup',
          slot: fighter.slot,
          girlId: orb.girlId,
          x: orb.x,
          z: orb.z
        });
      }
    }
  }

  finishRound(aliveFighters) {
    let winner = null;
    if (aliveFighters.length === 1) {
      winner = aliveFighters[0];
    } else {
      // Highest HP percentage wins on timeout
      let bestPct = -1;
      for (const f of this.fighters) {
        const pct = f.hp / f.maxHp;
        if (pct > bestPct) {
          bestPct = pct;
          winner = f;
        }
      }
    }

    this.phase = 'roundOver';
    this.phaseTimer = 2.8;
    if (winner) {
      winner.roundsWon += 1;
      this.roundWinnerSlot = winner.slot;
      if (winner.roundsWon >= this.roundsToWin) {
        this.matchWinnerSlot = winner.slot;
      }
      this.events.push({
        type: 'roundEnd',
        round: this.roundNumber,
        winnerSlot: winner.slot,
        roundsWon: winner.roundsWon,
        girlId: this.getActiveSpotlightGirl()
      });
    }
  }

  computeBotInput(bot) {
    const out = {
      moveX: 0,
      moveZ: 0,
      jump: false,
      light: false,
      heavy: false,
      block: false,
      dash: false,
      special: false
    };

    const { target, distance } = this.findNearestTarget(bot);
    if (!target) return out;

    // Seek orb if nearby or low HP
    let goalX = target.x;
    let goalZ = target.z;
    let chasingOrb = false;
    if (this.orbs.length > 0 && (bot.hp < bot.maxHp * 0.65 || bot.special < 80)) {
      const orb = this.orbs[0];
      const orbDist = Math.hypot(orb.x - bot.x, orb.z - bot.z);
      if (orbDist < distance + 1.5) {
        goalX = orb.x;
        goalZ = orb.z;
        chasingOrb = true;
      }
    }

    const dx = goalX - bot.x;
    const dz = goalZ - bot.z;
    const d = Math.hypot(dx, dz) || 1;

    if (chasingOrb || distance > 2.05) {
      out.moveX = dx / d;
      out.moveZ = dz / d;
    }

    // Defensive reaction
    if (
      distance < 3.0 &&
      ['heavy', 'special'].includes(target.state) &&
      Math.random() < 0.22
    ) {
      out.block = true;
      return out;
    }

    // Dash in occasionally
    if (distance > 4.5 && distance < 7.5 && bot.dashCooldown <= 0 && Math.random() < 0.03) {
      out.dash = true;
    }

    // Special attack
    if (bot.special >= 100 && distance < 4.2 && Math.random() < 0.14) {
      out.special = true;
      return out;
    }

    // Melee attacks
    if (distance < 2.45 && bot.attackCooldown <= 0) {
      if (Math.random() < 0.34) {
        out.heavy = true;
      } else {
        out.light = true;
      }
    }

    if (Math.random() < 0.008 && bot.y <= 0.05) {
      out.jump = true;
    }

    return out;
  }

  getSnapshot() {
    return {
      phase: this.phase,
      phaseTimer: Number(this.phaseTimer.toFixed(2)),
      roundNumber: this.roundNumber,
      roundsToWin: this.roundsToWin,
      roundTimer: Number(this.roundTimer.toFixed(1)),
      targetGirl: this.targetGirl,
      spotlightGirl: this.getActiveSpotlightGirl(),
      roundWinnerSlot: this.roundWinnerSlot,
      matchWinnerSlot: this.matchWinnerSlot,
      orbs: this.orbs.map((o) => ({
        id: o.id,
        girlId: o.girlId,
        x: Number(o.x.toFixed(2)),
        y: Number(o.y.toFixed(2)),
        z: Number(o.z.toFixed(2))
      })),
      fighters: this.fighters.map((f) => ({
        slot: f.slot,
        id: f.id,
        playerName: f.playerName,
        fighterId: f.fighterId,
        isBot: f.isBot,
        x: Number(f.x.toFixed(3)),
        y: Number(f.y.toFixed(3)),
        z: Number(f.z.toFixed(3)),
        yaw: Number(f.yaw.toFixed(3)),
        hp: f.hp,
        maxHp: f.maxHp,
        special: Math.round(f.special),
        roundsWon: f.roundsWon,
        state: f.state,
        comboStep: f.comboStep,
        comboCount: f.comboCount,
        chillTimer: Number(f.chillTimer.toFixed(2)),
        hitFlash: f.hitFlashTimer > 0,
        alive: f.alive
      }))
    };
  }
}
