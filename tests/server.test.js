import assert from 'node:assert/strict';
import test from 'node:test';

const BASE_URL = 'http://localhost:3077';

test('server serves game UI, Three.js bundle, shared modules, and health check', async () => {
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);

  for (const p of ['/', '/css/style.css', '/js/main.js', '/js/netClient.js', '/shared/simEngine.js', '/vendor/three/three.module.min.js', '/vendor/peerjs/peerjs.min.js', '/socket.io/socket.io.js']) {
    const res = await fetch(`${BASE_URL}${p}`);
    assert.equal(res.status, 200, `Expected 200 for ${p}`);
  }
});

test('Socket.IO online lobby create and start with CPU bots works', async () => {
  // Engine.IO v4 polling handshake
  const openRes = await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling`);
  assert.equal(openRes.status, 200);
  const openText = await openRes.text();
  assert.ok(openText.startsWith('0{'), 'Expected Engine.IO open packet');
  const { sid } = JSON.parse(openText.slice(1));

  // Connect default Socket.IO namespace
  const connRes = await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling&sid=${sid}`, {
    method: 'POST',
    body: '40'
  });
  assert.equal(connRes.status, 200);

  // Drain namespace ack
  await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling&sid=${sid}`);

  // Create online room
  const createPayload = JSON.stringify([
    'lobby:create',
    { playerName: 'TestHost', fighterId: 'eliminator', maxPlayers: 3, targetGirl: 'moon' }
  ]);
  const createRes = await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling&sid=${sid}`, {
    method: 'POST',
    body: `42${createPayload}`
  });
  assert.equal(createRes.status, 200);

  const joinedPoll = await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling&sid=${sid}`);
  const joinedText = await joinedPoll.text();
  assert.ok(joinedText.includes('room:joined'), `Expected room:joined event, got: ${joinedText}`);
  assert.ok(joinedText.includes('"targetGirl":"moon"'), 'Expected targetGirl moon in room payload');

  // Start match with CPU bots
  const startPayload = JSON.stringify(['lobby:start', { fillBots: true }]);
  await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling&sid=${sid}`, {
    method: 'POST',
    body: `42${startPayload}`
  });

  // Poll until game:started arrives
  let startedText = '';
  for (let i = 0; i < 4; i++) {
    const res = await fetch(`${BASE_URL}/socket.io/?EIO=4&transport=polling&sid=${sid}`);
    startedText += await res.text();
    if (startedText.includes('game:started')) break;
  }
  assert.ok(startedText.includes('game:started'), 'Expected game:started event');
  assert.ok(startedText.includes('eliminator') && startedText.includes('arnav') && startedText.includes('frostyy'), 'Expected all 3 fighters in started match');
});
