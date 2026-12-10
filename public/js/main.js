import {
  DT,
  FIGHTERS,
  FIGHTER_ORDER,
  GIRL_ORDER,
  GIRLS
} from '/shared/constants.js';
import { ArenaSimulation } from '/shared/simEngine.js';
import { soundFX } from './audio.js';
import { MultiplayerClient } from './netClient.js';
import { ArenaScene3D } from './scene3d.js';

const net = new MultiplayerClient();
net.init().catch((err) => {
  console.error('Transport init error:', err);
});

const arenaContainer = document.getElementById('arena-container');
const floatingLayer = document.getElementById('floating-text-layer');
const menuOverlay = document.getElementById('menu-overlay');
const hudOverlay = document.getElementById('hud-overlay');
const victoryOverlay = document.getElementById('victory-overlay');
const centerBanner = document.getElementById('center-banner');
const toastEl = document.getElementById('menu-toast');

function spawnFloatingText({ x, y, text, color }) {
  const el = document.createElement('div');
  el.className = 'floating-dmg';
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.color = color || '#ffffff';
  floatingLayer.appendChild(el);
  setTimeout(() => el.remove(), 920);
}

const scene3d = new ArenaScene3D(arenaContainer, spawnFloatingText);

// App state
const state = {
  activePlayMode: null, // null | 'online' | 'solo' | 'local2p'
  onlineFighter: 'eliminator',
  soloFighter: 'arnav',
  localP1Fighter: 'eliminator',
  localP2Fighter: 'frostyy',
  currentRoom: null,
  localSim: null,
  localLoopId: null,
  lastBannerText: '',
  bannerTimer: 0,
  lastPhase: null
};

const keys = new Set();

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    if (state.activePlayMode) e.preventDefault();
  }
  keys.add(e.code);
  soundFX.ensureCtx();
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function showBanner(text, durationMs = 1500) {
  centerBanner.textContent = text;
  centerBanner.classList.remove('hidden');
  clearTimeout(showBanner._timer);
  if (durationMs > 0) {
    showBanner._timer = setTimeout(() => {
      centerBanner.classList.add('hidden');
    }, durationMs);
  }
}

function renderFighterPicker(containerId, selectedId, onSelect) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  FIGHTER_ORDER.forEach((id) => {
    const cfg = FIGHTERS[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `fighter-card ${selectedId === id ? 'selected' : ''}`;
    btn.style.setProperty('--f-color', cfg.primaryColor);
    btn.innerHTML = `
      <div class="fighter-name">${cfg.name}</div>
      <div class="fighter-role">${cfg.title}</div>
      <div class="fighter-stats">HP ${cfg.maxHp} · ${cfg.specialName}</div>
    `;
    btn.addEventListener('click', () => {
      onSelect(id);
      renderFighterPicker(containerId, id, onSelect);
    });
    container.appendChild(btn);
  });
}

function refreshAllPickers() {
  renderFighterPicker('online-fighter-picker', state.onlineFighter, (id) => {
    state.onlineFighter = id;
  });
  renderFighterPicker('solo-fighter-picker', state.soloFighter, (id) => {
    state.soloFighter = id;
  });
  renderFighterPicker('local-p1-picker', state.localP1Fighter, (id) => {
    state.localP1Fighter = id;
  });
  renderFighterPicker('local-p2-picker', state.localP2Fighter, (id) => {
    state.localP2Fighter = id;
  });
}

refreshAllPickers();

// Mode Tabs
document.querySelectorAll('#mode-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mode-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`panel-${btn.dataset.mode}`).classList.add('active');
  });
});

// Input reading helpers
function readSinglePlayerInput(allowArrows = true) {
  let moveX = 0;
  let moveZ = 0;
  if (keys.has('KeyA') || (allowArrows && keys.has('ArrowLeft'))) moveX -= 1;
  if (keys.has('KeyD') || (allowArrows && keys.has('ArrowRight'))) moveX += 1;
  if (keys.has('KeyW') || (allowArrows && keys.has('ArrowUp'))) moveZ -= 1;
  if (keys.has('KeyS') || (allowArrows && keys.has('ArrowDown'))) moveZ += 1;

  return {
    moveX,
    moveZ,
    jump: keys.has('Space'),
    light: keys.has('KeyF'),
    heavy: keys.has('KeyG'),
    block: keys.has('KeyH') || keys.has('ShiftLeft'),
    dash: keys.has('KeyE'),
    special: keys.has('KeyR')
  };
}

function readLocalP2Input() {
  let moveX = 0;
  let moveZ = 0;
  if (keys.has('ArrowLeft')) moveX -= 1;
  if (keys.has('ArrowRight')) moveX += 1;
  if (keys.has('ArrowUp')) moveZ -= 1;
  if (keys.has('ArrowDown')) moveZ += 1;

  return {
    moveX,
    moveZ,
    jump: keys.has('Enter') || keys.has('Numpad0'),
    light: keys.has('KeyJ'),
    heavy: keys.has('KeyK'),
    block: keys.has('KeyL') || keys.has('ShiftRight'),
    dash: keys.has('KeyO'),
    special: keys.has('KeyU')
  };
}

// HUD Updates
function updateHud(snapshot) {
  if (!snapshot) return;

  const fightersContainer = document.getElementById('hud-fighters');
  if (fightersContainer.childElementCount !== snapshot.fighters.length) {
    fightersContainer.innerHTML = '';
    snapshot.fighters.forEach((f) => {
      const cfg = FIGHTERS[f.fighterId];
      const card = document.createElement('div');
      card.className = 'hud-fighter-card';
      card.style.borderColor = cfg.primaryColor;
      card.innerHTML = `
        <div class="hud-fighter-head">
          <span class="hud-fname"></span>
          <span class="hud-stars"></span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="background:${cfg.primaryColor}"></div></div>
        <div class="sp-track"><div class="sp-fill"></div></div>
      `;
      fightersContainer.appendChild(card);
    });
  }

  snapshot.fighters.forEach((f, idx) => {
    const card = fightersContainer.children[idx];
    if (!card) return;
    const cfg = FIGHTERS[f.fighterId];
    card.querySelector('.hud-fname').textContent = `${f.playerName} (${cfg.name}) — ${f.hp}/${f.maxHp}`;
    card.querySelector('.hud-stars').textContent = '★'.repeat(f.roundsWon) + '☆'.repeat(Math.max(0, snapshot.roundsToWin - f.roundsWon));
    card.querySelector('.bar-fill').style.width = `${Math.max(0, (f.hp / f.maxHp) * 100)}%`;
    const spFill = card.querySelector('.sp-fill');
    spFill.style.width = `${f.special}%`;
    spFill.classList.toggle('sp-ready', f.special >= 100);
  });

  document.getElementById('hud-round').textContent = `ROUND ${snapshot.roundNumber}`;
  document.getElementById('hud-timer').textContent = Math.ceil(snapshot.roundTimer);

  const spotlight = GIRLS[snapshot.spotlightGirl];
  document.getElementById('hud-queen-badge').textContent =
    snapshot.targetGirl === 'all'
      ? `👑 ALL 4 QUEENS · Spotlight: ${spotlight.badge} ${spotlight.name.toUpperCase()}`
      : `${spotlight.badge} FIGHTING FOR ${spotlight.name.toUpperCase()}`;

  if (snapshot.phase === 'countdown' && state.lastPhase !== 'countdown') {
    showBanner(`ROUND ${snapshot.roundNumber}`, 1800);
  }
  state.lastPhase = snapshot.phase;
}

function handleCombatEvents(events, snapshot) {
  if (!events || events.length === 0) return;
  scene3d.triggerEvents(events);

  events.forEach((ev) => {
    if (ev.type === 'roundStart') {
      showBanner('FIGHT!', 1000);
    } else if (ev.type === 'swing') {
      soundFX.playSwing(ev.kind === 'heavy');
    } else if (ev.type === 'hit') {
      soundFX.playHit(ev.kind, ev.blocked);
    } else if (ev.type === 'special') {
      soundFX.playSpecial(ev.fighterId);
    } else if (ev.type === 'jump') {
      soundFX.playJump();
    } else if (ev.type === 'dash') {
      soundFX.playDash();
    } else if (ev.type === 'orbPickup') {
      soundFX.playOrbPickup();
    } else if (ev.type === 'ko') {
      soundFX.playKO();
      showBanner('K.O.!', 1400);
    } else if (ev.type === 'roundEnd' && snapshot) {
      const winner = snapshot.fighters[ev.winnerSlot];
      if (winner) {
        showBanner(`${winner.playerName.toUpperCase()} WINS ROUND ${ev.round}!`, 2100);
      }
    } else if (ev.type === 'matchEnd' && snapshot) {
      soundFX.playVictory();
      showVictoryScreen(snapshot);
    }
  });
}

function showVictoryScreen(snapshot) {
  const winner = snapshot.fighters[snapshot.matchWinnerSlot];
  if (!winner) return;
  const cfg = FIGHTERS[winner.fighterId];
  const badgesEl = document.getElementById('victory-queen-badges');
  badgesEl.innerHTML = '';

  const wonGirls = snapshot.targetGirl === 'all' ? GIRL_ORDER : [snapshot.targetGirl];
  wonGirls.forEach((gId) => {
    const g = GIRLS[gId];
    const span = document.createElement('span');
    span.className = `pill ${gId}`;
    span.textContent = `${g.badge} ${g.name}`;
    badgesEl.appendChild(span);
  });

  const girlsLabel =
    snapshot.targetGirl === 'all'
      ? 'Moon, Suzu, Biryani & Oreo'
      : GIRLS[snapshot.targetGirl].name;

  document.getElementById('victory-title').textContent = `${winner.playerName} (${cfg.name}) Wins ${girlsLabel}!`;
  document.getElementById('victory-quote').textContent =
    snapshot.targetGirl === 'all'
      ? 'All four Queens step onto the champion dais to crown the ultimate fighter!'
      : GIRLS[snapshot.targetGirl].victoryLine;

  const isOnlineGuest =
    state.activePlayMode === 'online' &&
    state.currentRoom &&
    state.currentRoom.hostId !== net.id;
  document.getElementById('btn-rematch').classList.toggle('hidden', Boolean(isOnlineGuest));

  victoryOverlay.classList.remove('hidden');
}

function enterMatchView(snapshot, mode) {
  state.activePlayMode = mode;
  state.lastPhase = null;
  menuOverlay.classList.add('hidden');
  victoryOverlay.classList.add('hidden');
  hudOverlay.classList.remove('hidden');

  document.getElementById('hud-controls-tip').textContent =
    mode === 'local2p'
      ? 'P1: WASD + Space/F/G/H/E/R   |   P2: Arrows + Enter/J/K/L/O/U'
      : 'Move: WASD/Arrows · Jump: Space · Light: F · Heavy: G · Block: H · Dash: E · Special (100%): R';

  scene3d.startMatch(snapshot);
  updateHud(snapshot);
}

function exitToMenu() {
  if (state.localLoopId) {
    cancelAnimationFrame(state.localLoopId);
    state.localLoopId = null;
  }
  if (state.activePlayMode === 'online' && state.currentRoom) {
    net.emit('lobby:leave');
    state.currentRoom = null;
    renderOnlineRoomView();
  }
  state.localSim = null;
  state.activePlayMode = null;
  hudOverlay.classList.add('hidden');
  victoryOverlay.classList.add('hidden');
  centerBanner.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  scene3d.enterShowcase();
}

// Local Simulation Runner (Solo vs AI & Local 2P)
function startLocalMatch(mode) {
  if (state.localLoopId) cancelAnimationFrame(state.localLoopId);

  let roster;
  let targetGirl;
  if (mode === 'solo') {
    const count = Number(document.getElementById('solo-format').value);
    targetGirl = document.getElementById('solo-girl').value;
    const others = FIGHTER_ORDER.filter((f) => f !== state.soloFighter);
    roster = [{ id: 'p1', playerName: 'You', fighterId: state.soloFighter, isBot: false }];
    for (let i = 0; i < count - 1; i++) {
      const fId = others[i % others.length];
      roster.push({
        id: `bot-${i}`,
        playerName: `${FIGHTERS[fId].name} (CPU)`,
        fighterId: fId,
        isBot: true
      });
    }
  } else {
    targetGirl = document.getElementById('local-girl').value;
    roster = [
      { id: 'p1', playerName: 'Player 1', fighterId: state.localP1Fighter, isBot: false },
      { id: 'p2', playerName: 'Player 2', fighterId: state.localP2Fighter, isBot: false }
    ];
  }

  const sim = new ArenaSimulation({
    roundsToWin: 2,
    targetGirl,
    fighters: roster
  });
  state.localSim = sim;
  enterMatchView(sim.getSnapshot(), mode);

  let last = performance.now();
  let acc = 0;

  const tick = (now) => {
    if (!state.localSim) return;
    const frameDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += frameDt;

    if (mode === 'solo') {
      sim.setInput('p1', readSinglePlayerInput(true));
    } else {
      sim.setInput('p1', readSinglePlayerInput(false));
      sim.setInput('p2', readLocalP2Input());
    }

    while (acc >= DT) {
      const events = sim.step(DT);
      const snap = sim.getSnapshot();
      if (events.length > 0) handleCombatEvents(events, snap);
      acc -= DT;
    }

    const latestSnap = sim.getSnapshot();
    scene3d.syncSnapshot(latestSnap);
    updateHud(latestSnap);
    state.localLoopId = requestAnimationFrame(tick);
  };

  state.localLoopId = requestAnimationFrame(tick);
}

// Online Input Sender Loop (30 Hz)
setInterval(() => {
  if (state.activePlayMode === 'online') {
    net.emit('game:input', readSinglePlayerInput(true));
  }
}, 33);

// Button Bindings
document.getElementById('btn-start-solo').addEventListener('click', () => startLocalMatch('solo'));
document.getElementById('btn-start-local2p').addEventListener('click', () => startLocalMatch('local2p'));

document.getElementById('btn-mute').addEventListener('click', () => {
  const muted = soundFX.toggleMute();
  document.getElementById('btn-mute').textContent = muted ? '🔇 Muted' : '🔊 Sound';
});

document.getElementById('btn-exit-match').addEventListener('click', exitToMenu);
document.getElementById('btn-victory-menu').addEventListener('click', exitToMenu);

document.getElementById('btn-rematch').addEventListener('click', () => {
  if (state.activePlayMode === 'online') {
    net.emit('game:rematch');
  } else if (state.activePlayMode) {
    startLocalMatch(state.activePlayMode);
  }
});

// Online Lobby UI & Multiplayer Transport Handlers
function renderOnlineRoomView() {
  const entryView = document.getElementById('online-entry-view');
  const roomView = document.getElementById('online-room-view');
  const room = state.currentRoom;

  if (!room) {
    entryView.classList.remove('hidden');
    roomView.classList.add('hidden');
    net.emit('lobby:list');
    return;
  }

  entryView.classList.add('hidden');
  roomView.classList.remove('hidden');

  document.getElementById('room-code-display').textContent = room.code;
  const girlText =
    room.targetGirl === 'all'
      ? '👑 All 4 Queens'
      : `${GIRLS[room.targetGirl].badge} ${GIRLS[room.targetGirl].name}`;
  document.getElementById('room-meta-display').textContent = `${room.players.length}/${room.maxPlayers} Players · ${girlText}`;

  const playersEl = document.getElementById('room-players-list');
  playersEl.innerHTML = '';
  room.players.forEach((p) => {
    const fCfg = FIGHTERS[p.fighterId];
    const row = document.createElement('div');
    row.className = 'player-row';
    row.innerHTML = `
      <span>
        <strong>${p.playerName}</strong>
        ${p.id === room.hostId ? '👑' : ''}
        ${p.id === net.id ? '(You)' : ''}
      </span>
      <span style="color:${fCfg.primaryColor};font-weight:800;">
        ${fCfg.name} · ${p.ready ? '✅ Ready' : '⏳ Waiting'}
      </span>
    `;
    playersEl.appendChild(row);
  });

  const isHost = room.hostId === net.id;
  document.getElementById('room-host-controls').classList.toggle('hidden', !isHost);
  document.getElementById('room-guest-controls').classList.toggle('hidden', isHost);

  document.getElementById('room-config-girl').value = room.targetGirl;
  document.getElementById('room-config-size').value = String(room.maxPlayers);

  const me = room.players.find((p) => p.id === net.id);
  if (me) {
    renderFighterPicker('room-fighter-picker', me.fighterId, (id) => {
      net.emit('lobby:selectFighter', { fighterId: id });
    });
    const readyBtn = document.getElementById('btn-toggle-ready');
    readyBtn.textContent = me.ready ? 'Cancel Ready' : 'Ready Up!';
  }
}

document.getElementById('btn-create-room').addEventListener('click', () => {
  net.emit('lobby:create', {
    playerName: document.getElementById('online-name').value.trim() || 'Warrior',
    fighterId: state.onlineFighter,
    maxPlayers: Number(document.getElementById('online-max-players').value),
    targetGirl: document.getElementById('online-target-girl').value
  });
});

document.getElementById('btn-join-code').addEventListener('click', () => {
  const code = document.getElementById('join-code-input').value.trim().toUpperCase();
  if (!code) {
    showToast('Enter a 4-letter room code first!');
    return;
  }
  net.emit('lobby:join', {
    code,
    playerName: document.getElementById('online-name').value.trim() || 'Challenger',
    fighterId: state.onlineFighter
  });
});

document.getElementById('btn-refresh-rooms').addEventListener('click', () => {
  net.emit('lobby:list');
});

document.getElementById('btn-copy-code').addEventListener('click', () => {
  if (state.currentRoom) {
    navigator.clipboard?.writeText(state.currentRoom.code).catch(() => {});
    showToast(`Copied room code ${state.currentRoom.code}!`);
  }
});

document.getElementById('btn-copy-link').addEventListener('click', () => {
  if (state.currentRoom) {
    const url = `${window.location.origin}${window.location.pathname}?room=${state.currentRoom.code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast(`Copied invite link for room ${state.currentRoom.code}!`);
  }
});

document.getElementById('btn-leave-room').addEventListener('click', () => {
  net.emit('lobby:leave');
  state.currentRoom = null;
  renderOnlineRoomView();
});

document.getElementById('room-config-girl').addEventListener('change', (e) => {
  net.emit('lobby:config', { targetGirl: e.target.value });
});

document.getElementById('room-config-size').addEventListener('change', (e) => {
  net.emit('lobby:config', { maxPlayers: Number(e.target.value) });
});

document.getElementById('btn-toggle-ready').addEventListener('click', () => {
  const me = state.currentRoom?.players.find((p) => p.id === net.id);
  if (me) net.emit('lobby:ready', { ready: !me.ready });
});

document.getElementById('btn-start-online').addEventListener('click', () => {
  net.emit('lobby:start', { fillBots: false });
});

document.getElementById('btn-start-with-bots').addEventListener('click', () => {
  net.emit('lobby:start', { fillBots: true });
});

net.on('transport:ready', ({ mode }) => {
  const badge = document.getElementById('transport-badge');
  if (badge) {
    badge.textContent =
      mode === 'socketio'
        ? '🟢 Connected to Dedicated Arena Server (Socket.IO)'
        : '🌐 Cloud P2P Mode (WebRTC) — Share Room Code or Invite Link to play across devices!';
  }
  const params = new URLSearchParams(window.location.search);
  const inviteRoom = params.get('room');
  if (inviteRoom) {
    const code = inviteRoom.trim().toUpperCase().slice(0, 4);
    document.getElementById('join-code-input').value = code;
    showToast(`Invite code "${code}" loaded — click Join to enter the room!`);
  }
});

net.on('connect', () => {
  net.emit('lobby:list');
});

net.on('lobby:rooms', (openRooms) => {
  const listEl = document.getElementById('open-rooms-list');
  if (!openRooms || openRooms.length === 0) {
    listEl.innerHTML = '<div class="empty-note">No open rooms yet — create one or share your Invite Link!</div>';
    return;
  }
  listEl.innerHTML = '';
  openRooms.forEach((r) => {
    const item = document.createElement('div');
    item.className = 'room-item';
    const girlText = r.targetGirl === 'all' ? 'All 4 Queens' : GIRLS[r.targetGirl]?.name || 'Queens';
    item.innerHTML = `
      <div>
        <strong>${r.code}</strong> · ${r.hostName} (${r.playerCount}/${r.maxPlayers}) · ${girlText}
      </div>
      <button class="btn-secondary small">Join</button>
    `;
    item.querySelector('button').addEventListener('click', () => {
      net.emit('lobby:join', {
        code: r.code,
        playerName: document.getElementById('online-name').value.trim() || 'Challenger',
        fighterId: state.onlineFighter
      });
    });
    listEl.appendChild(item);
  });
});

net.on('room:joined', (room) => {
  state.currentRoom = room;
  renderOnlineRoomView();
});

net.on('room:update', (room) => {
  state.currentRoom = room;
  if (!state.activePlayMode) renderOnlineRoomView();
});

net.on('room:error', (msg) => {
  showToast(msg);
});

net.on('room:notice', (msg) => {
  showBanner(msg, 2200);
});

net.on('game:started', ({ room, snapshot }) => {
  state.currentRoom = room;
  enterMatchView(snapshot, 'online');
});

net.on('game:state', (snapshot) => {
  if (state.activePlayMode !== 'online') return;
  scene3d.syncSnapshot(snapshot);
  updateHud(snapshot);
});

net.on('game:events', (events) => {
  if (state.activePlayMode !== 'online') return;
  handleCombatEvents(events, scene3d.latestSnapshot);
});
