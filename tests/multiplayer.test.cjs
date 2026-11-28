'use strict';

const assert = require('assert');
const http = require('http');
const { createServer } = require('../scripts/dev-server.js');
const Net = require('../src/net.js');

let passed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function requestJson(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: data
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
          : {}
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: raw ? JSON.parse(raw) : null });
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function openSse(port, urlPath) {
  return new Promise((resolve, reject) => {
    const events = [];
    const waiters = [];
    let buffer = '';

    const req = http.get({ hostname: '127.0.0.1', port, path: urlPath }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`SSE status ${res.statusCode}`));
        return;
      }

      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buffer += chunk;
        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          if (!frame || frame.startsWith(':')) continue;

          let eventName = 'message';
          let dataRaw = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
          }
          const evt = { event: eventName, data: dataRaw ? JSON.parse(dataRaw) : null };
          if (waiters.length > 0) {
            waiters.shift()(evt);
          } else {
            events.push(evt);
          }
        }
      });

      resolve({
        nextEvent(timeoutMs = 3000) {
          if (events.length > 0) return Promise.resolve(events.shift());
          return new Promise((resEvt, rejEvt) => {
            const timer = setTimeout(() => rejEvt(new Error('SSE event timed out')), timeoutMs);
            waiters.push((evt) => {
              clearTimeout(timer);
              resEvt(evt);
            });
          });
        },
        close() {
          req.destroy();
        }
      });
    });

    req.on('error', () => {});
  });
}

(async () => {
  console.log('Running Mühle Online Multiplayer Tests...\n');

  await test('Room code generation, normalization, and formatting', async () => {
    const code = Net.generateRoomCode(6);
    assert.strictEqual(code.length, 6);
    assert.ok(/^[A-Z2-9]{6}$/.test(code), `Unexpected chars in code: ${code}`);
    assert.strictEqual(Net.normalizeRoomCode(' k7m-4q2 '), 'K7M4Q2');
    assert.strictEqual(Net.formatRoomCode('k7m4q2'), 'K7M-4Q2');
  });

  await test('Room relay lifecycle: create, join, peer-joined, bidirectional moves, full-room rejection, leave', async () => {
    const server = createServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;

    try {
      const health = await requestJson(port, 'GET', '/api/health');
      assert.strictEqual(health.status, 200);
      assert.strictEqual(health.json.relay, true);

      // Host creates room
      const created = await requestJson(port, 'POST', '/api/rooms', { code: 'M7K4Q2' });
      assert.strictEqual(created.status, 201);
      assert.strictEqual(created.json.code, 'M7K4Q2');
      const hostId = created.json.clientId;

      const hostSse = await openSse(port, `/api/rooms/M7K4Q2/events?clientId=${hostId}`);

      // Guest joins room
      const joined = await requestJson(port, 'POST', '/api/rooms/M7K4Q2/join');
      assert.strictEqual(joined.status, 200);
      const guestId = joined.json.clientId;

      // 3rd player rejected as room full
      const third = await requestJson(port, 'POST', '/api/rooms/M7K4Q2/join');
      assert.strictEqual(third.status, 409);

      const guestSse = await openSse(port, `/api/rooms/M7K4Q2/events?clientId=${guestId}`);

      // Both receive peer-joined
      const hostJoinEvt = await hostSse.nextEvent();
      const guestJoinEvt = await guestSse.nextEvent();
      assert.strictEqual(hostJoinEvt.event, 'peer-joined');
      assert.strictEqual(guestJoinEvt.event, 'peer-joined');

      // Host sends move -> Guest receives it
      await requestJson(port, 'POST', '/api/rooms/M7K4Q2/send', {
        clientId: hostId,
        payload: { type: 'action', action: { type: 'place', to: 9 } }
      });
      const guestMsg = await guestSse.nextEvent();
      assert.strictEqual(guestMsg.event, 'message');
      assert.strictEqual(guestMsg.data.action.to, 9);

      // Guest sends reply -> Host receives it
      await requestJson(port, 'POST', '/api/rooms/M7K4Q2/send', {
        clientId: guestId,
        payload: { type: 'action', action: { type: 'place', to: 11 } }
      });
      const hostMsg = await hostSse.nextEvent();
      assert.strictEqual(hostMsg.event, 'message');
      assert.strictEqual(hostMsg.data.action.to, 11);

      // Guest leaves -> Host receives peer-left
      await requestJson(port, 'POST', '/api/rooms/M7K4Q2/leave', { clientId: guestId });
      const leftEvt = await hostSse.nextEvent();
      assert.strictEqual(leftEvt.event, 'peer-left');

      hostSse.close();
      guestSse.close();
    } finally {
      server.close();
    }
  });

  console.log(`\nCompleted: ${passed} multiplayer tests passed.`);
})();
