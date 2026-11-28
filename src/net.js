/* ==========================================================================
   Mühle — Online Multiplayer Transport Layer
   Supports:
     1) PeerJS WebRTC P2P (works anywhere on the internet, including GitHub Pages)
     2) Built-in HTTP + SSE Room Relay fallback (when served via server.js)
   ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MuhleNet = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PEER_PREFIX = 'muhle-nmm-v1-';
  const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // No 0/O, 1/I/L

  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' }
    ]
  };

  function generateRoomCode(length = 6) {
    let out = '';
    const cryptoObj = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : null;
    if (cryptoObj) {
      const bytes = new Uint8Array(length);
      cryptoObj.getRandomValues(bytes);
      for (let i = 0; i < length; i++) {
        out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
      }
    } else {
      for (let i = 0; i < length; i++) {
        out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
    }
    return out;
  }

  function normalizeRoomCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
  }

  function formatRoomCode(code) {
    const clean = normalizeRoomCode(code);
    if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
    return clean;
  }

  async function isRelayAvailable() {
    if (typeof window === 'undefined' || window.location.protocol === 'file:') return false;
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data && data.relay);
    } catch {
      return false;
    }
  }

  function forceRelayMode() {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('relay') === '1' || params.get('transport') === 'relay';
  }

  class OnlineSession {
    constructor(handlers = {}) {
      this.handlers = handlers; // onStatus, onConnect, onMessage, onDisconnect, onError
      this.role = null; // 'host' | 'guest'
      this.code = null;
      this.transport = null; // 'p2p' | 'relay'
      this.connected = false;
      this.closed = false;

      // PeerJS state
      this.peer = null;
      this.conn = null;
      this.heartbeatTimer = null;

      // Relay state
      this.clientId = null;
      this.eventSource = null;
    }

    emit(name, ...args) {
      if (typeof this.handlers[name] === 'function') {
        this.handlers[name](...args);
      }
    }

    async createRoom(requestedCode) {
      this.close();
      this.closed = false;
      this.role = 'host';
      this.code = normalizeRoomCode(requestedCode) || generateRoomCode(6);

      const useRelayOnly = forceRelayMode() || typeof window.Peer !== 'function';
      if (!useRelayOnly) {
        try {
          await this._createP2P(this.code);
          return { code: this.code, transport: 'p2p' };
        } catch (err) {
          const relayOk = await isRelayAvailable();
          if (!relayOk) {
            this.close();
            throw err;
          }
          // Fall through cleanly to local server relay
        }
      }

      const relayOk = await isRelayAvailable();
      if (!relayOk) {
        const err = new Error('Online service unavailable. Please check your internet connection.');
        err.code = 'no-transport';
        throw err;
      }

      await this._createRelay(this.code);
      return { code: this.code, transport: 'relay' };
    }

    async joinRoom(rawCode) {
      this.close();
      this.closed = false;
      this.role = 'guest';
      const code = normalizeRoomCode(rawCode);
      if (code.length < 4) {
        const err = new Error('Please enter a valid room code.');
        err.code = 'invalid-code';
        throw err;
      }
      this.code = code;

      const useRelayOnly = forceRelayMode() || typeof window.Peer !== 'function';
      if (!useRelayOnly) {
        try {
          await this._joinP2P(code);
          return { code, transport: 'p2p' };
        } catch (err) {
          const relayOk = await isRelayAvailable();
          if (!relayOk) {
            this.close();
            throw err;
          }
          // Fall back to server relay (e.g. if host is using server relay)
        }
      }

      const relayOk = await isRelayAvailable();
      if (!relayOk) {
        const err = new Error('Could not find room. Check the code and try again.');
        err.code = 'room-not-found';
        throw err;
      }

      await this._joinRelay(code);
      return { code, transport: 'relay' };
    }

    /* ---------- PeerJS WebRTC P2P Implementation ---------- */
    _createP2P(code) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const peerId = PEER_PREFIX + code;

        const peer = new window.Peer(peerId, {
          debug: 0,
          config: ICE_CONFIG
        });
        this.peer = peer;
        this.transport = 'p2p';

        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            try { peer.destroy(); } catch {}
            reject(new Error('Signaling server timed out.'));
          }
        }, 8000);

        peer.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          this.emit('onStatus', 'waiting', { code, transport: 'p2p' });
          resolve();
        });

        peer.on('connection', (conn) => {
          if (this.closed) {
            conn.close();
            return;
          }
          if (this.conn && this.connected) {
            // Already have an active opponent; reject extra joins
            conn.on('open', () => {
              conn.send({ type: 'room-full' });
              setTimeout(() => conn.close(), 150);
            });
            return;
          }
          this._attachP2PConn(conn);
        });

        peer.on('error', (err) => {
          clearTimeout(timeout);
          if (!settled) {
            settled = true;
            reject(err);
          } else if (!this.closed) {
            this.emit('onError', err);
          }
        });
      });
    }

    _joinP2P(code) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const hostId = PEER_PREFIX + code;

        const peer = new window.Peer(undefined, {
          debug: 0,
          config: ICE_CONFIG
        });
        this.peer = peer;
        this.transport = 'p2p';

        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            try { peer.destroy(); } catch {}
            reject(new Error('Connection timed out. Check the room code.'));
          }
        }, 9000);

        peer.on('open', () => {
          if (this.closed) return;
          const conn = peer.connect(hostId, { reliable: true });
          this._attachP2PConn(conn, () => {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              resolve();
            }
          });
        });

        peer.on('error', (err) => {
          clearTimeout(timeout);
          if (!settled) {
            settled = true;
            reject(err);
          } else if (!this.closed) {
            this.emit('onError', err);
          }
        });
      });
    }

    _attachP2PConn(conn, onOpenCb) {
      this.conn = conn;

      conn.on('open', () => {
        if (this.closed) {
          conn.close();
          return;
        }
        this.connected = true;
        this._startHeartbeat();
        this.emit('onConnect', { role: this.role, code: this.code, transport: 'p2p' });
        if (onOpenCb) onOpenCb();
      });

      conn.on('data', (msg) => {
        if (this.closed || !msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          this.send({ type: 'pong' });
          return;
        }
        if (msg.type === 'pong') return;
        if (msg.type === 'room-full') {
          this.emit('onError', new Error('Room is already full.'));
          this.close();
          return;
        }
        this.emit('onMessage', msg);
      });

      conn.on('close', () => {
        const wasConnected = this.connected;
        this.connected = false;
        this._stopHeartbeat();
        if (!this.closed && wasConnected) {
          this.emit('onDisconnect');
        }
      });

      conn.on('error', (err) => {
        if (!this.closed) {
          this.emit('onError', err);
        }
      });
    }

    _startHeartbeat() {
      this._stopHeartbeat();
      this.heartbeatTimer = setInterval(() => {
        if (this.connected && this.transport === 'p2p') {
          this.send({ type: 'ping' });
        }
      }, 12000);
    }

    _stopHeartbeat() {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
    }

    /* ---------- Built-in Server HTTP + SSE Relay Implementation ---------- */
    async _createRelay(code) {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create room.');
      }
      this.code = data.code;
      this.clientId = data.clientId;
      this.transport = 'relay';
      this._openRelayStream();
      this.emit('onStatus', 'waiting', { code: this.code, transport: 'relay' });
    }

    async _joinRelay(code) {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Room not found.');
      }
      this.code = data.code;
      this.clientId = data.clientId;
      this.transport = 'relay';
      this._openRelayStream();
    }

    _openRelayStream() {
      const url = `/api/rooms/${encodeURIComponent(this.code)}/events?clientId=${encodeURIComponent(this.clientId)}`;
      const es = new EventSource(url);
      this.eventSource = es;

      es.addEventListener('peer-joined', () => {
        if (this.closed) return;
        this.connected = true;
        this.emit('onConnect', { role: this.role, code: this.code, transport: 'relay' });
      });

      es.addEventListener('message', (evt) => {
        if (this.closed) return;
        try {
          const msg = JSON.parse(evt.data);
          this.emit('onMessage', msg);
        } catch {}
      });

      es.addEventListener('peer-left', () => {
        const wasConnected = this.connected;
        this.connected = false;
        if (!this.closed && wasConnected) {
          this.emit('onDisconnect');
        }
      });

      es.onerror = () => {
        if (this.closed) return;
        // EventSource will auto-retry transient blips; only report if closed permanently
        if (es.readyState === EventSource.CLOSED && this.connected) {
          this.connected = false;
          this.emit('onDisconnect');
        }
      };
    }

    send(payload) {
      if (this.closed) return false;
      if (this.transport === 'p2p') {
        if (this.conn && this.connected) {
          try {
            this.conn.send(payload);
            return true;
          } catch {
            return false;
          }
        }
        return false;
      }

      if (this.transport === 'relay' && this.code && this.clientId) {
        fetch(`/api/rooms/${encodeURIComponent(this.code)}/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId: this.clientId, payload })
        }).catch(() => {});
        return true;
      }
      return false;
    }

    close() {
      this.closed = true;
      this.connected = false;
      this._stopHeartbeat();

      if (this.conn) {
        try { this.conn.close(); } catch {}
        this.conn = null;
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch {}
        this.peer = null;
      }
      if (this.eventSource) {
        try { this.eventSource.close(); } catch {}
        this.eventSource = null;
      }
      if (this.transport === 'relay' && this.code && this.clientId && typeof fetch === 'function') {
        fetch(`/api/rooms/${encodeURIComponent(this.code)}/leave`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId: this.clientId })
        }).catch(() => {});
      }
      this.clientId = null;
      this.transport = null;
    }
  }

  return {
    PEER_PREFIX,
    generateRoomCode,
    normalizeRoomCode,
    formatRoomCode,
    OnlineSession
  };
});
