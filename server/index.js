import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  DEFAULT_ROUNDS_TO_WIN,
  DT,
  FIGHTERS,
  FIGHTER_ORDER,
  GIRLS,
  TICK_RATE
} from '../public/shared/constants.js';
import { ArenaSimulation } from '../public/shared/simEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(ROOT_DIR, 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sanitizeFighter(id) {
  return FIGHTERS[id] ? id : FIGHTER_ORDER[0];
}

function sanitizeGirl(id) {
  return id === 'all' || GIRLS[id] ? id : 'all';
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    maxPlayers: room.maxPlayers,
    targetGirl: room.targetGirl,
    roundsToWin: room.roundsToWin,
    status: room.status,
    players: room.players.map((p) => ({
      id: p.id,
      playerName: p.playerName,
      fighterId: p.fighterId,
      ready: p.ready
    }))
  };
}

function broadcastRoomList() {
  const openRooms = [];
  for (const room of rooms.values()) {
    if (room.status === 'lobby' && room.players.length < room.maxPlayers) {
      openRooms.push({
        code: room.code,
        hostName: room.players[0]?.playerName || 'Host',
        playerCount: room.players.length,
        maxPlayers: room.maxPlayers,
        targetGirl: room.targetGirl
      });
    }
  }
  io.emit('lobby:rooms', openRooms);
}

function stopRoomSimulation(room) {
  if (room.simInterval) {
    clearInterval(room.simInterval);
    room.simInterval = null;
  }
  room.sim = null;
}

function startRoomSimulation(room, fillWithBots = false) {
  stopRoomSimulation(room);
  room.status = 'playing';

  const roster = room.players.map((p) => ({
    id: p.id,
    playerName: p.playerName,
    fighterId: p.fighterId,
    isBot: false
  }));

  if (fillWithBots || roster.length < room.maxPlayers) {
    const usedFighters = new Set(roster.map((r) => r.fighterId));
    const remainingFighters = FIGHTER_ORDER.filter((id) => !usedFighters.has(id));
    let botNum = 1;
    while (roster.length < room.maxPlayers) {
      const fId =
        remainingFighters.shift() ||
        FIGHTER_ORDER[(roster.length + botNum) % FIGHTER_ORDER.length];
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
  io.to(room.code).emit('game:started', {
    room: serializeRoom(room),
    snapshot: sim.getSnapshot()
  });
  broadcastRoomList();

  let tickCounter = 0;
  room.simInterval = setInterval(() => {
    if (!room.sim) return;
    const events = room.sim.step(DT);
    tickCounter += 1;

    // Broadcast snapshots at 30 Hz (every 2 ticks) or immediately on key combat events
    if (tickCounter % 2 === 0 || events.length > 0) {
      io.to(room.code).emit('game:state', room.sim.getSnapshot());
    }

    if (events.length > 0) {
      io.to(room.code).emit('game:events', events);
    }
  }, Math.round(1000 / TICK_RATE));
}

function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  if (!room) return;

  const idx = room.players.findIndex((p) => p.id === socket.id);
  if (idx !== -1) {
    room.players.splice(idx, 1);
  }

  if (room.players.length === 0) {
    stopRoomSimulation(room);
    rooms.delete(code);
    broadcastRoomList();
    return;
  }

  if (room.hostId === socket.id) {
    room.hostId = room.players[0].id;
  }

  if (room.status === 'playing' && room.sim) {
    const simFighter = room.sim.fighters.find((f) => f.id === socket.id);
    if (simFighter) {
      simFighter.isBot = true;
      simFighter.playerName = `${FIGHTERS[simFighter.fighterId].name} (CPU)`;
      io.to(room.code).emit('room:notice', `${socket.data.playerName || 'A player'} left — CPU took over!`);
    }
  }

  io.to(room.code).emit('room:update', serializeRoom(room));
  broadcastRoomList();
}

io.on('connection', (socket) => {
  socket.on('lobby:list', () => {
    const openRooms = [];
    for (const room of rooms.values()) {
      if (room.status === 'lobby' && room.players.length < room.maxPlayers) {
        openRooms.push({
          code: room.code,
          hostName: room.players[0]?.playerName || 'Host',
          playerCount: room.players.length,
          maxPlayers: room.maxPlayers,
          targetGirl: room.targetGirl
        });
      }
    }
    socket.emit('lobby:rooms', openRooms);
  });

  socket.on('lobby:create', (payload = {}) => {
    leaveCurrentRoom(socket);
    const code = generateRoomCode();
    const playerName = String(payload.playerName || 'Player 1').trim().slice(0, 18) || 'Player 1';
    const fighterId = sanitizeFighter(payload.fighterId);
    const maxPlayers = payload.maxPlayers === 3 ? 3 : 2;
    const targetGirl = sanitizeGirl(payload.targetGirl);

    socket.data.playerName = playerName;
    socket.data.roomCode = code;

    const room = {
      code,
      hostId: socket.id,
      maxPlayers,
      targetGirl,
      roundsToWin: DEFAULT_ROUNDS_TO_WIN,
      status: 'lobby',
      players: [
        {
          id: socket.id,
          playerName,
          fighterId,
          ready: true
        }
      ],
      sim: null,
      simInterval: null
    };

    rooms.set(code, room);
    socket.join(code);
    socket.emit('room:joined', serializeRoom(room));
    broadcastRoomList();
  });

  socket.on('lobby:join', (payload = {}) => {
    const code = String(payload.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      socket.emit('room:error', `Room "${code}" not found.`);
      return;
    }
    if (room.status !== 'lobby') {
      socket.emit('room:error', 'That match is already in progress.');
      return;
    }
    if (room.players.length >= room.maxPlayers) {
      socket.emit('room:error', 'That room is already full.');
      return;
    }

    leaveCurrentRoom(socket);
    const playerName = String(payload.playerName || `Player ${room.players.length + 1}`).trim().slice(0, 18) || 'Challenger';
    const used = new Set(room.players.map((p) => p.fighterId));
    const fallbackFighter = FIGHTER_ORDER.find((f) => !used.has(f)) || FIGHTER_ORDER[0];
    const fighterId = payload.fighterId ? sanitizeFighter(payload.fighterId) : fallbackFighter;

    socket.data.playerName = playerName;
    socket.data.roomCode = code;

    room.players.push({
      id: socket.id,
      playerName,
      fighterId,
      ready: false
    });

    socket.join(code);
    socket.emit('room:joined', serializeRoom(room));
    io.to(code).emit('room:update', serializeRoom(room));
    broadcastRoomList();
  });

  socket.on('lobby:quickJoin', (payload = {}) => {
    for (const room of rooms.values()) {
      if (room.status === 'lobby' && room.players.length < room.maxPlayers) {
        socket.emit('lobby:autoJoinCode', room.code);
        return;
      }
    }
    socket.emit('lobby:autoJoinCode', null);
  });

  socket.on('lobby:leave', () => {
    leaveCurrentRoom(socket);
    socket.emit('room:left');
  });

  socket.on('lobby:selectFighter', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.status !== 'lobby') return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    player.fighterId = sanitizeFighter(payload.fighterId);
    io.to(room.code).emit('room:update', serializeRoom(room));
  });

  socket.on('lobby:config', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.status !== 'lobby' || room.hostId !== socket.id) return;
    if (payload.targetGirl) room.targetGirl = sanitizeGirl(payload.targetGirl);
    if (payload.maxPlayers === 2 || payload.maxPlayers === 3) {
      if (room.players.length <= payload.maxPlayers) {
        room.maxPlayers = payload.maxPlayers;
      }
    }
    io.to(room.code).emit('room:update', serializeRoom(room));
    broadcastRoomList();
  });

  socket.on('lobby:ready', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.status !== 'lobby') return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    player.ready = Boolean(payload.ready);
    io.to(room.code).emit('room:update', serializeRoom(room));
  });

  socket.on('lobby:start', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.status !== 'lobby' || room.hostId !== socket.id) return;
    const fillBots = Boolean(payload.fillBots);
    if (room.players.length < 2 && !fillBots) {
      socket.emit('room:error', 'Need at least 2 players, or click "Start with CPU Bot"!');
      return;
    }
    startRoomSimulation(room, fillBots);
  });

  socket.on('game:input', (input) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.status !== 'playing' || !room.sim) return;
    room.sim.setInput(socket.id, input);
  });

  socket.on('game:returnLobby', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.hostId !== socket.id) return;
    stopRoomSimulation(room);
    room.status = 'lobby';
    room.players.forEach((p, i) => {
      p.ready = i === 0;
    });
    io.to(room.code).emit('room:returnedLobby', serializeRoom(room));
    broadcastRoomList();
  });

  socket.on('game:rematch', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.hostId !== socket.id) return;
    const hadBots = room.sim ? room.sim.fighters.some((f) => f.isBot) : false;
    startRoomSimulation(room, hadBots);
  });

  socket.on('disconnect', () => {
    leaveCurrentRoom(socket);
  });
});

const PORT = Number(process.env.PORT) || 3077;
server.listen(PORT, () => {
  console.log(`Heartbreaker Arena 3D server listening on http://localhost:${PORT}`);
});
