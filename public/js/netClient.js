import {
  DEFAULT_ROUNDS_TO_WIN,
  DT,
  FIGHTERS,
  FIGHTER_ORDER,
  GIRLS,
  TICK_RATE
} from '/shared/constants.js';
import { ArenaSimulation } from '/shared/simEngine.js';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function sanitizeFighter(id) {
  return FIGHTERS[id] ? id : FIGHTER_ORDER[0];
}

function sanitizeGirl(id) {
  return id === 'all' || GIRLS[id] ? id : 'all';
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

export class MultiplayerClient {
  constructor() {
    this.mode = 'detecting'; // 'socketio' | 'webrtc'
    this.id = null;
    this.socket = null;
    this.peer = null;
    this.hostConn = null;
    this.hostRoom = null;
    this.handlers = new Map();
    this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('hb3d_rooms') : null;
    this.localAnnouncedRooms = new Map();

    if (this.bc) {
      this.bc.onmessage = (e) => {
        const msg = e.data;
        if (!msg) return;
        if (msg.type === 'room_announce' && msg.room) {
          this.localAnnouncedRooms.set(msg.room.code, { ...msg.room, ts: Date.now() });
          if (this.mode === 'webrtc') this.dispatch('lobby:rooms', this.getLocalRoomsList());
        } else if (msg.type === 'room_close' && msg.code) {
          this.localAnnouncedRooms.delete(msg.code);
          if (this.mode === 'webrtc') this.dispatch('lobby:rooms', this.getLocalRoomsList());
        } else if (msg.type === 'room_query' && this.hostRoom && this.hostRoom.status === 'lobby') {
          this.announceHostRoom();
        }
      };
    }
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, []);
    this.handlers.get(event).push(fn);
  }

  dispatch(event, data) {
    const fns = this.handlers.get(event);
    if (!fns) return;
    fns.forEach((fn) => fn(data));
  }

  getLocalRoomsList() {
    const now = Date.now();
    const list = [];
    for (const [code, r] of this.localAnnouncedRooms.entries()) {
      if (now - r.ts > 60000 || r.playerCount >= r.maxPlayers) {
        this.localAnnouncedRooms.delete(code);
        continue;
      }
      list.push(r);
    }
    return list;
  }

  announceHostRoom() {
    if (!this.bc || !this.hostRoom) return;
    if (this.hostRoom.status !== 'lobby') {
      this.bc.postMessage({ type: 'room_close', code: this.hostRoom.code });
      return;
    }
    const summary = {
      code: this.hostRoom.code,
      hostName: this.hostRoom.players[0]?.playerName || 'Host',
      playerCount: this.hostRoom.players.length,
      maxPlayers: this.hostRoom.maxPlayers,
      targetGirl: this.hostRoom.targetGirl
    };
    this.bc.postMessage({ type: 'room_announce', room: summary });
  }

  async init() {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1400);
      const res = await fetch('/api/health', { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok === true) {
          await loadScript('/socket.io/socket.io.js');
          if (typeof window.io === 'function') {
            this.mode = 'socketio';
            this.setupSocketIO();
            return this.mode;
          }
        }
      }
    } catch {
      // No Node/Socket.IO backend (e.g. Vercel static/serverless) -> use WebRTC P2P
    }

    this.mode = 'webrtc';
    await loadScript('/vendor/peerjs/peerjs.min.js');
    this.dispatch('transport:ready', { mode: 'webrtc' });
    this.dispatch('connect');
    return this.mode;
  }

  setupSocketIO() {
    this.socket = window.io();
    this.socket.on('connect', () => {
      this.id = this.socket.id;
      this.dispatch('transport:ready', { mode: 'socketio' });
      this.dispatch('connect');
    });

    const passthrough = [
      'lobby:rooms',
      'room:joined',
      'room:update',
      'room:error',
      'room:notice',
      'room:left',
      'room:returnedLobby',
      'game:started',
      'game:state',
      'game:events'
    ];
    passthrough.forEach((ev) => {
      this.socket.on(ev, (data) => this.dispatch(ev, data));
    });
  }

  emit(event, payload = {}) {
    if (this.mode === 'socketio' && this.socket) {
      this.socket.emit(event, payload);
      return;
    }
    if (this.mode === 'webrtc') {
      this.handleWebRTCEmit(event, payload);
    }
  }

  // --- WebRTC PeerJS Implementation ---
  cleanupPeer() {
    if (this.hostRoom) {
      if (this.hostRoom.simInterval) clearInterval(this.hostRoom.simInterval);
      if (this.bc) this.bc.postMessage({ type: 'room_close', code: this.hostRoom.code });
      for (const conn of this.hostRoom.connections.values()) {
        try { conn.close(); } catch {}
      }
      this.hostRoom = null;
    }
    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
  }

  serializeHostRoom() {
    const r = this.hostRoom;
    return {
      code: r.code,
      hostId: r.hostId,
      maxPlayers: r.maxPlayers,
      targetGirl: r.targetGirl,
      roundsToWin: r.roundsToWin,
      status: r.status,
      players: r.players.map((p) => ({
        id: p.id,
        playerName: p.playerName,
        fighterId: p.fighterId,
        ready: p.ready
      }))
    };
  }

  broadcastHost(event, data, includeSelf = true) {
    if (!this.hostRoom) return;
    for (const conn of this.hostRoom.connections.values()) {
      if (conn.open) {
        try { conn.send({ event, data }); } catch {}
      }
    }
    if (includeSelf) {
      this.dispatch(event, data);
    }
  }

  createWebRTCRoom(payload, retryCount = 0) {
    this.cleanupPeer();
    const code = generateRoomCode();
    const peerId = `hb3d-room-${code}`;
    const playerName = String(payload.playerName || 'Player 1').trim().slice(0, 18) || 'Player 1';
    const fighterId = sanitizeFighter(payload.fighterId);
    const maxPlayers = payload.maxPlayers === 3 ? 3 : 2;
    const targetGirl = sanitizeGirl(payload.targetGirl);

    const peer = new window.Peer(peerId, { config: ICE_CONFIG });
    this.peer = peer;

    peer.on('open', (id) => {
      this.id = id;
      this.hostRoom = {
        code,
        hostId: id,
        maxPlayers,
        targetGirl,
        roundsToWin: DEFAULT_ROUNDS_TO_WIN,
        status: 'lobby',
        players: [{ id, playerName, fighterId, ready: true }],
        connections: new Map(),
        sim: null,
        simInterval: null
      };
      this.announceHostRoom();
      this.dispatch('room:joined', this.serializeHostRoom());
    });

    peer.on('connection', (conn) => {
      conn.on('data', (msg) => this.handleGuestMessageOnHost(conn, msg));
      conn.on('close', () => this.handleGuestDisconnectOnHost(conn));
    });

    peer.on('error', (err) => {
      if (err?.type === 'unavailable-id' && retryCount < 3) {
        this.createWebRTCRoom(payload, retryCount + 1);
      } else {
        this.dispatch('room:error', `Network error: ${err?.message || err?.type || 'Unable to create room'}`);
      }
    });
  }

  handleGuestMessageOnHost(conn, msg) {
    const room = this.hostRoom;
    if (!room || !msg) return;

    if (msg.type === 'join') {
      if (room.status !== 'lobby') {
        conn.send({ event: 'room:error', data: 'That match is already in progress.' });
        return;
      }
      if (room.players.length >= room.maxPlayers) {
        conn.send({ event: 'room:error', data: 'That room is already full.' });
        return;
      }

      const used = new Set(room.players.map((p) => p.fighterId));
      const fallback = FIGHTER_ORDER.find((f) => !used.has(f)) || FIGHTER_ORDER[0];
      const player = {
        id: conn.peer,
        playerName: String(msg.playerName || `Player ${room.players.length + 1}`).trim().slice(0, 18) || 'Challenger',
        fighterId: msg.fighterId ? sanitizeFighter(msg.fighterId) : fallback,
        ready: false
      };
      room.players.push(player);
      room.connections.set(conn.peer, conn);

      const serialized = this.serializeHostRoom();
      conn.send({ event: 'room:joined', data: serialized });
      this.broadcastHost('room:update', serialized, true);
      this.announceHostRoom();
    } else if (msg.type === 'lobby:selectFighter') {
      const p = room.players.find((pl) => pl.id === conn.peer);
      if (!p || room.status !== 'lobby') return;
      p.fighterId = sanitizeFighter(msg.fighterId);
      this.broadcastHost('room:update', this.serializeHostRoom(), true);
    } else if (msg.type === 'lobby:ready') {
      const p = room.players.find((pl) => pl.id === conn.peer);
      if (!p || room.status !== 'lobby') return;
      p.ready = Boolean(msg.ready);
      this.broadcastHost('room:update', this.serializeHostRoom(), true);
    } else if (msg.type === 'game:input') {
      if (room.sim && room.status === 'playing') {
        room.sim.setInput(conn.peer, msg.input);
      }
    }
  }

  handleGuestDisconnectOnHost(conn) {
    const room = this.hostRoom;
    if (!room) return;
    room.connections.delete(conn.peer);
    const idx = room.players.findIndex((p) => p.id === conn.peer);
    const removed = idx !== -1 ? room.players.splice(idx, 1)[0] : null;

    if (room.status === 'playing' && room.sim && removed) {
      const simF = room.sim.fighters.find((f) => f.id === conn.peer);
      if (simF) {
        simF.isBot = true;
        simF.playerName = `${FIGHTERS[simF.fighterId].name} (CPU)`;
        this.broadcastHost('room:notice', `${removed.playerName} disconnected — CPU took over!`);
      }
    }
    this.broadcastHost('room:update', this.serializeHostRoom(), true);
    this.announceHostRoom();
  }

  joinWebRTCRoom(payload) {
    const code = String(payload.code || '').trim().toUpperCase();
    if (code.length !== 4) {
      this.dispatch('room:error', 'Enter a valid 4-character room code.');
      return;
    }

    this.cleanupPeer();
    const peer = new window.Peer(undefined, { config: ICE_CONFIG });
    this.peer = peer;
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        this.cleanupPeer();
        this.dispatch('room:error', `Room "${code}" not reachable. Make sure the host kept their tab open.`);
      }
    }, 9000);

    peer.on('open', (id) => {
      this.id = id;
      const conn = peer.connect(`hb3d-room-${code}`, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        settled = true;
        clearTimeout(timeout);
        conn.send({
          type: 'join',
          playerName: String(payload.playerName || 'Challenger').trim().slice(0, 18) || 'Challenger',
          fighterId: sanitizeFighter(payload.fighterId)
        });
      });

      conn.on('data', (msg) => {
        if (!msg || !msg.event) return;
        this.dispatch(msg.event, msg.data);
      });

      conn.on('close', () => {
        this.dispatch('room:error', 'Disconnected from host room.');
      });

      conn.on('error', () => {
        if (!settled) {
          clearTimeout(timeout);
          this.dispatch('room:error', `Could not connect to room "${code}".`);
        }
      });
    });

    peer.on('error', (err) => {
      clearTimeout(timeout);
      if (err?.type === 'peer-unavailable') {
        this.dispatch('room:error', `Room "${code}" was not found.`);
      } else {
        this.dispatch('room:error', `Connection error: ${err?.message || err?.type || 'Failed to join'}`);
      }
    });
  }

  startWebRTCMatch(fillBots = false) {
    const room = this.hostRoom;
    if (!room) return;
    if (room.players.length < 2 && !fillBots) {
      this.dispatch('room:error', 'Need at least 2 players, or click "Start + Fill CPU Bots"!');
      return;
    }

    if (room.simInterval) clearInterval(room.simInterval);
    room.status = 'playing';
    this.announceHostRoom();

    const roster = room.players.map((p) => ({
      id: p.id,
      playerName: p.playerName,
      fighterId: p.fighterId,
      isBot: false
    }));

    if (fillBots || roster.length < room.maxPlayers) {
      const used = new Set(roster.map((r) => r.fighterId));
      const remaining = FIGHTER_ORDER.filter((id) => !used.has(id));
      let botNum = 1;
      while (roster.length < room.maxPlayers) {
        const fId = remaining.shift() || FIGHTER_ORDER[(roster.length + botNum) % FIGHTER_ORDER.length];
        roster.push({
          id: `bot-${room.code}-${botNum++}`,
          playerName: `${FIGHTERS[fId].name} (CPU)`,
          fighterId: fId,
          isBot: true
        });
      }
    }

    const sim = new ArenaSimulation({
      roundsToWin: room.roundsToWin,
      targetGirl: room.targetGirl,
      fighters: roster
    });
    room.sim = sim;

    this.broadcastHost('game:started', {
      room: this.serializeHostRoom(),
      snapshot: sim.getSnapshot()
    });

    let tickCounter = 0;
    room.simInterval = setInterval(() => {
      if (!room.sim) return;
      const events = room.sim.step(DT);
      tickCounter += 1;

      if (tickCounter % 2 === 0 || events.length > 0) {
        this.broadcastHost('game:state', room.sim.getSnapshot());
      }
      if (events.length > 0) {
        this.broadcastHost('game:events', events);
      }
    }, Math.round(1000 / TICK_RATE));
  }

  handleWebRTCEmit(event, payload) {
    if (event === 'lobby:list') {
      if (this.bc) this.bc.postMessage({ type: 'room_query' });
      this.dispatch('lobby:rooms', this.getLocalRoomsList());
      return;
    }
    if (event === 'lobby:create') {
      this.createWebRTCRoom(payload);
      return;
    }
    if (event === 'lobby:join') {
      this.joinWebRTCRoom(payload);
      return;
    }
    if (event === 'lobby:leave') {
      this.cleanupPeer();
      this.dispatch('room:left');
      return;
    }

    // Host actions
    if (this.hostRoom) {
      if (event === 'lobby:selectFighter') {
        const me = this.hostRoom.players.find((p) => p.id === this.id);
        if (me) {
          me.fighterId = sanitizeFighter(payload.fighterId);
          this.broadcastHost('room:update', this.serializeHostRoom(), true);
        }
      } else if (event === 'lobby:config') {
        if (payload.targetGirl) this.hostRoom.targetGirl = sanitizeGirl(payload.targetGirl);
        if ((payload.maxPlayers === 2 || payload.maxPlayers === 3) && this.hostRoom.players.length <= payload.maxPlayers) {
          this.hostRoom.maxPlayers = payload.maxPlayers;
        }
        this.broadcastHost('room:update', this.serializeHostRoom(), true);
        this.announceHostRoom();
      } else if (event === 'lobby:start') {
        this.startWebRTCMatch(Boolean(payload.fillBots));
      } else if (event === 'game:input') {
        if (this.hostRoom.sim && this.hostRoom.status === 'playing') {
          this.hostRoom.sim.setInput(this.id, payload);
        }
      } else if (event === 'game:rematch') {
        const hadBots = this.hostRoom.sim ? this.hostRoom.sim.fighters.some((f) => f.isBot) : false;
        this.startWebRTCMatch(hadBots);
      }
      return;
    }

    // Guest actions forwarded to Host
    if (this.hostConn && this.hostConn.open) {
      if (event === 'game:input') {
        this.hostConn.send({ type: 'game:input', input: payload });
      } else {
        this.hostConn.send({ type: event, ...payload });
      }
    }
  }
}
