'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

/* ==========================================================================
   In-Memory Room Relay (HTTP + SSE) — Zero external dependencies
   ========================================================================== */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 1000 * 60 * 60; // 1 hour idle cleanup
const rooms = new Map();

function randomCode(len = 6) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function randomId() {
  return crypto.randomBytes(10).toString('hex');
}

function normalizeCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 65536) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sseWrite(res, eventName, data) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {}
}

function getOtherClient(room, clientId) {
  for (const [id, client] of room.clients.entries()) {
    if (id !== clientId) return client;
  }
  return null;
}

function notifyPeer(room, senderId, eventName, data) {
  const other = getOtherClient(room, senderId);
  if (!other) return;
  if (other.res && !other.res.writableEnded) {
    sseWrite(other.res, eventName, data);
  } else {
    other.queue.push({ eventName, data });
  }
}

function cleanupRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  for (const client of room.clients.values()) {
    if (client.res && !client.res.writableEnded) {
      try { client.res.end(); } catch {}
    }
  }
  rooms.delete(code);
}

// Periodic cleanup of stale rooms
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > ROOM_TTL_MS) {
      cleanupRoom(code);
    }
  }
}, 60000);
cleanupInterval.unref();

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, relay: true, rooms: rooms.size });
  }

  // POST /api/rooms — Host creates a room
  if (req.method === 'POST' && pathname === '/api/rooms') {
    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body' });
    }

    let code = normalizeCode(body.code);
    if (!code || code.length < 4 || rooms.has(code)) {
      do {
        code = randomCode(6);
      } while (rooms.has(code));
    }

    const clientId = randomId();
    const room = {
      code,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      clients: new Map()
    };
    room.clients.set(clientId, { id: clientId, role: 'host', res: null, queue: [] });
    rooms.set(code, room);

    return sendJson(res, 201, { code, clientId, role: 'host' });
  }

  // Match /api/rooms/:code/:action
  const match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9-]+)\/(join|events|send|leave)$/);
  if (!match) {
    return sendJson(res, 404, { error: 'Not found' });
  }

  const code = normalizeCode(match[1]);
  const action = match[2];
  const room = rooms.get(code);

  if (!room) {
    return sendJson(res, 404, { error: 'Room not found' });
  }

  room.lastActivity = Date.now();

  if (req.method === 'POST' && action === 'join') {
    if (room.clients.size >= 2) {
      return sendJson(res, 409, { error: 'Room is already full' });
    }
    const clientId = randomId();
    room.clients.set(clientId, { id: clientId, role: 'guest', res: null, queue: [] });
    return sendJson(res, 200, { code, clientId, role: 'guest' });
  }

  if (req.method === 'GET' && action === 'events') {
    const clientId = urlObj.searchParams.get('clientId');
    const client = room.clients.get(clientId);
    if (!client) {
      return sendJson(res, 403, { error: 'Unknown client' });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    res.write(': connected\n\n');
    client.res = res;

    // Flush queued events
    while (client.queue.length > 0) {
      const item = client.queue.shift();
      sseWrite(res, item.eventName, item.data);
    }

    // If both players are present, notify both once that peer has joined
    if (room.clients.size === 2 && !room.notifiedJoin) {
      room.notifiedJoin = true;
      const other = getOtherClient(room, clientId);
      if (other && other.res && !other.res.writableEnded) {
        sseWrite(other.res, 'peer-joined', { code });
        sseWrite(res, 'peer-joined', { code });
      } else if (other) {
        other.queue.push({ eventName: 'peer-joined', data: { code } });
        sseWrite(res, 'peer-joined', { code });
      }
    }

    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        try { res.write(': ping\n\n'); } catch {}
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      if (client.res === res) {
        client.res = null;
      }
      if (room.clients.has(clientId)) {
        room.clients.delete(clientId);
        notifyPeer(room, clientId, 'peer-left', { code });
        if (room.clients.size === 0) {
          rooms.delete(code);
        }
      }
    });
    return;
  }

  if (req.method === 'POST' && action === 'send') {
    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON' });
    }
    const { clientId, payload } = body;
    if (!room.clients.has(clientId)) {
      return sendJson(res, 403, { error: 'Unknown client' });
    }
    notifyPeer(room, clientId, 'message', payload);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && action === 'leave') {
    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {}
    const { clientId } = body;
    if (clientId && room.clients.has(clientId)) {
      const client = room.clients.get(clientId);
      if (client.res && !client.res.writableEnded) {
        try { client.res.end(); } catch {}
      }
      room.clients.delete(clientId);
      notifyPeer(room, clientId, 'peer-left', { code });
      if (room.clients.size === 0) {
        rooms.delete(code);
      }
    }
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
}

function createServer() {
  return http.createServer((req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      handleApi(req, res, urlObj).catch(() => {
        if (!res.headersSent) sendJson(res, 500, { error: 'Server error' });
      });
      return;
    }

    const relPath = urlObj.pathname === '/' ? 'index.html' : urlObj.pathname.replace(/^\/+/, '');
    const fullPath = path.resolve(ROOT, relPath);

    if (!fullPath.startsWith(ROOT)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Mühle server running at http://127.0.0.1:${PORT}`);
  });
}

module.exports = { createServer, rooms };
