import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  RemoteCommand,
  RemoteDeckState,
  RemotePadSnapshot,
  RemotePageKey,
  RemoteTrackSnapshot,
} from './src/remoteTypes.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 500;
const MAX_PHONES_PER_ROOM = 8;
const ROOM_IDLE_MS = 6 * 60 * 60 * 1000;

type AuthedSocket = WebSocket & {
  isAlive?: boolean;
  clientId?: string;
};

type RemoteRoom = {
  roomId: string;
  hostToken: string;
  phoneToken: string;
  hostSocket: AuthedSocket | null;
  phoneSockets: Set<AuthedSocket>;
  state: RemoteDeckState | null;
  pendingCommands: Array<{ command: RemoteCommand; queuedAt: number }>;
  createdAt: number;
  lastActivityAt: number;
};

const rooms = new Map<string, RemoteRoom>();

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function tokensEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getLanOrigins(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const origins: string[] = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        origins.push(`http://${info.address}:${port}`);
      }
    }
  }
  return origins;
}

function sweepIdleRooms(): void {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    const active = Boolean(room.hostSocket) || room.phoneSockets.size > 0;
    if (!active && now - room.lastActivityAt > ROOM_IDLE_MS) {
      rooms.delete(id);
    }
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isPageKey(value: unknown): value is RemotePageKey {
  return value === 'A' || value === 'B' || value === 'C';
}

function sanitizePads(input: unknown): RemotePadSnapshot[] {
  if (!Array.isArray(input)) return [];
  const pads: RemotePadSnapshot[] = [];
  for (let i = 0; i < Math.min(15, input.length); i++) {
    const item = input[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const id = clampInt(item.id, 1, 15, i + 1);
    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 48)
        : 'Empty pad';
    const mode =
      item.mode === 'loop' || item.mode === 'toggle' ? item.mode : 'one-shot';
    const hotkey =
      typeof item.hotkey === 'string' && item.hotkey.trim()
        ? item.hotkey.trim().slice(0, 12)
        : undefined;
    pads.push({
      id,
      name,
      hasAudio: Boolean(item.hasAudio),
      mode,
      volume: clampInt(item.volume, 0, 100, 80),
      hotkey,
    });
  }
  return pads;
}

function sanitizeTracks(input: unknown): RemoteTrackSnapshot[] {
  if (!Array.isArray(input)) return [];
  const tracks: RemoteTrackSnapshot[] = [];
  for (let i = 0; i < Math.min(200, input.length); i++) {
    const item = input[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    if (typeof item.id !== 'string' || !item.id || item.id.length > 128) continue;
    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 80)
        : 'Untitled track';
    const kind =
      item.kind === 'youtube' || item.kind === 'url' ? item.kind : 'local';
    tracks.push({
      id: item.id,
      name,
      kind,
      isPlaylist: Boolean(item.isPlaylist),
    });
  }
  return tracks;
}

function sanitizeDeckState(input: unknown): RemoteDeckState | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const rawPages =
    raw.pages && typeof raw.pages === 'object'
      ? (raw.pages as Record<string, unknown>)
      : {};
  const activePadIds = Array.isArray(raw.activePadIds)
    ? raw.activePadIds
        .filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 15)
        .slice(0, 15)
    : [];
  return {
    projectName:
      typeof raw.projectName === 'string' && raw.projectName.trim()
        ? raw.projectName.trim().slice(0, 64)
        : 'Untitled session',
    theme: raw.theme === 'terracotta' ? 'terracotta' : 'charcoal',
    activePage: isPageKey(raw.activePage) ? raw.activePage : 'A',
    pages: {
      A: sanitizePads(rawPages.A),
      B: sanitizePads(rawPages.B),
      C: sanitizePads(rawPages.C),
    },
    activePadIds,
    masterVolume: clampInt(raw.masterVolume, 0, 100, 82),
    bgmVolume: clampInt(raw.bgmVolume, 0, 100, 45),
    bgmPlaying: Boolean(raw.bgmPlaying),
    bgmAssetId:
      typeof raw.bgmAssetId === 'string' && raw.bgmAssetId.length > 0 && raw.bgmAssetId.length <= 128
        ? raw.bgmAssetId
        : null,
    bgmIsPlaylist: Boolean(raw.bgmIsPlaylist),
    bgmTrackTitle:
      typeof raw.bgmTrackTitle === 'string' && raw.bgmTrackTitle.trim()
        ? raw.bgmTrackTitle.trim().slice(0, 100)
        : undefined,
    tracks: sanitizeTracks(raw.tracks),
    audioReady: Boolean(raw.audioReady),
    updatedAt: Date.now(),
  };
}

function sanitizeCommand(input: unknown): RemoteCommand | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  switch (raw.type) {
    case 'pad:trigger': {
      if (typeof raw.padId !== 'number' || !Number.isInteger(raw.padId) || raw.padId < 1 || raw.padId > 15) {
        return null;
      }
      if (raw.page !== undefined && !isPageKey(raw.page)) return null;
      return {
        type: 'pad:trigger',
        padId: raw.padId,
        page: raw.page,
      };
    }
    case 'pad:stop': {
      if (typeof raw.padId !== 'number' || !Number.isInteger(raw.padId) || raw.padId < 1 || raw.padId > 15) {
        return null;
      }
      return { type: 'pad:stop', padId: raw.padId };
    }
    case 'transport:stopAll':
      return { type: 'transport:stopAll' };
    case 'page:set':
      if (!isPageKey(raw.page)) return null;
      return { type: 'page:set', page: raw.page };
    case 'volume:master':
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      return { type: 'volume:master', value: clampInt(raw.value, 0, 100, 82) };
    case 'volume:bgm':
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      return { type: 'volume:bgm', value: clampInt(raw.value, 0, 100, 45) };
    case 'bgm:toggle':
      return { type: 'bgm:toggle' };
    case 'bgm:stop':
      return { type: 'bgm:stop' };
    case 'bgm:next':
      return { type: 'bgm:next' };
    case 'bgm:prev':
      return { type: 'bgm:prev' };
    case 'bgm:select':
      if (raw.assetId === null) return { type: 'bgm:select', assetId: null };
      if (typeof raw.assetId === 'string' && raw.assetId.length > 0 && raw.assetId.length <= 128) {
        return { type: 'bgm:select', assetId: raw.assetId };
      }
      return null;
    default:
      return null;
  }
}

function sendJson(socket: WebSocket | null, payload: unknown): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(payload));
}

function broadcastPresence(room: RemoteRoom): void {
  const presence = {
    type: 'presence',
    presence: {
      hostOnline: Boolean(room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN),
      connectedPhones: room.phoneSockets.size,
    },
  };
  sendJson(room.hostSocket, presence);
  for (const phone of room.phoneSockets) {
    sendJson(phone, presence);
  }
}

function broadcastStateToPhones(room: RemoteRoom): void {
  if (!room.state) return;
  const payload = { type: 'state:sync', state: room.state };
  for (const phone of room.phoneSockets) {
    sendJson(phone, payload);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    const reqPath = req.path.toLowerCase();
    const isSensitiveDotFile =
      reqPath.startsWith('/.env') ||
      reqPath.startsWith('/.git') ||
      reqPath.startsWith('/.npm') ||
      (IS_PROD &&
        !reqPath.startsWith('/.well-known/') &&
        reqPath.split('/').some(seg => seg.startsWith('.')));
    const isSourceMap = IS_PROD && reqPath.endsWith('.map');
    const isSensitiveRootFile =
      reqPath === '/server.ts' ||
      reqPath === '/package.json' ||
      reqPath === '/package-lock.json' ||
      reqPath === '/tsconfig.json' ||
      reqPath === '/vite.config.ts' ||
      (IS_PROD && reqPath.startsWith('/src/'));
    if (isSensitiveDotFile || isSourceMap || isSensitiveRootFile) {
      res.status(404).end();
      return;
    }
    next();
  });
  // CORS for a frontend hosted elsewhere (e.g. Vercel). Set ALLOWED_ORIGINS to a
  // comma-separated list, e.g. https://axdeck.vercel.app
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/bgm/resolve', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 512) {
      res.status(400).json({ error: 'Invalid URL' });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    const isYouTube =
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be';
    if (!isYouTube || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
      res.status(400).json({ error: 'Only YouTube URLs can be resolved' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        parsed.toString()
      )}&format=json`;
      const upstream = await fetch(oembedUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (!upstream.ok) {
        res.json({ title: null, author: null });
        return;
      }
      const data = (await upstream.json()) as {
        title?: string;
        author_name?: string;
      };
      res.json({
        title: typeof data.title === 'string' ? data.title.trim().slice(0, 120) : null,
        author:
          typeof data.author_name === 'string'
            ? data.author_name.trim().slice(0, 80)
            : null,
      });
    } catch {
      res.json({ title: null, author: null });
    }
  });

  app.post('/api/remote/session', (req, res) => {
    sweepIdleRooms();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestedRoomId =
      typeof body.roomId === 'string' ? body.roomId.trim().toUpperCase() : '';
    const requestedHostToken =
      typeof body.hostToken === 'string' ? body.hostToken.trim() : '';
    const requestedPhoneToken =
      typeof body.phoneToken === 'string' ? body.phoneToken.trim() : '';

    const validRoomId = /^[A-Z0-9]{6}$/.test(requestedRoomId);
    const validHostToken = /^[a-f0-9]{32,128}$/i.test(requestedHostToken);
    const validPhoneToken = /^[a-f0-9]{16,128}$/i.test(requestedPhoneToken);

    if (validRoomId && validHostToken) {
      const existing = rooms.get(requestedRoomId);
      if (existing && tokensEqual(existing.hostToken, requestedHostToken)) {
        existing.lastActivityAt = Date.now();
        res.json({
          roomId: existing.roomId,
          hostToken: existing.hostToken,
          phoneToken: existing.phoneToken,
          lanOrigins: getLanOrigins(PORT),
        });
        return;
      }

      if (!existing && validPhoneToken) {
        if (rooms.size >= MAX_ROOMS) {
          const oldestKey = rooms.keys().next().value;
          if (oldestKey) rooms.delete(oldestKey);
        }
        const now = Date.now();
        rooms.set(requestedRoomId, {
          roomId: requestedRoomId,
          hostToken: requestedHostToken,
          phoneToken: requestedPhoneToken,
          hostSocket: null,
          phoneSockets: new Set(),
          state: null,
          pendingCommands: [],
          createdAt: now,
          lastActivityAt: now,
        });
        res.json({
          roomId: requestedRoomId,
          hostToken: requestedHostToken,
          phoneToken: requestedPhoneToken,
          lanOrigins: getLanOrigins(PORT),
        });
        return;
      }
    }

    if (rooms.size >= MAX_ROOMS) {
      const oldestKey = rooms.keys().next().value;
      if (oldestKey) rooms.delete(oldestKey);
    }

    const roomId = generateRoomCode();
    const hostToken = crypto.randomBytes(24).toString('hex');
    const phoneToken = crypto.randomBytes(16).toString('hex');
    const now = Date.now();

    rooms.set(roomId, {
      roomId,
      hostToken,
      phoneToken,
      hostSocket: null,
      phoneSockets: new Set(),
      state: null,
      pendingCommands: [],
      createdAt: now,
      lastActivityAt: now,
    });

    res.json({
      roomId,
      hostToken,
      phoneToken,
      lanOrigins: getLanOrigins(PORT),
    });
  });

  app.post('/api/remote/rotate', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const roomId =
      typeof body.roomId === 'string' ? body.roomId.trim().toUpperCase() : '';
    const hostToken =
      typeof body.hostToken === 'string' ? body.hostToken.trim() : '';
    const room = rooms.get(roomId);
    if (!room || !tokensEqual(room.hostToken, hostToken)) {
      res.status(401).json({ error: 'Unauthorized remote session' });
      return;
    }
    room.phoneToken = crypto.randomBytes(16).toString('hex');
    room.lastActivityAt = Date.now();
    for (const phone of room.phoneSockets) {
      phone.close(4003, 'Pairing reset by host');
    }
    room.phoneSockets.clear();
    broadcastPresence(room);
    res.json({ phoneToken: room.phoneToken });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.type('text/plain').send('AXDECK remote server is running.');
      });
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws/remote') {
      return;
    }

    const role = url.searchParams.get('role');
    const roomId = (url.searchParams.get('room') ?? '').trim().toUpperCase();
    const token = (url.searchParams.get('token') ?? '').trim();
    const clientId = (url.searchParams.get('cid') ?? '').trim().slice(0, 64);
    const room = rooms.get(roomId);

    if (!room || (role !== 'host' && role !== 'phone')) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    const expectedToken = role === 'host' ? room.hostToken : room.phoneToken;
    if (!tokensEqual(token, expectedToken)) {
      wss.handleUpgrade(request, socket, head, ws => {
        ws.close(4003, 'Pairing code was reset by the PC host');
      });
      return;
    }

    if (role === 'phone' && !clientId && room.phoneSockets.size >= MAX_PHONES_PER_ROOM) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, ws => {
      wss.emit('connection', ws, { role, room, clientId });
    });
  });

  wss.on(
    'connection',
    (
      ws: AuthedSocket,
      context: { role: 'host' | 'phone'; room: RemoteRoom; clientId?: string }
    ) => {
      const { role, room, clientId } = context;
      ws.isAlive = true;
      ws.clientId = clientId || undefined;
      room.lastActivityAt = Date.now();

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      if (role === 'host') {
        if (room.hostSocket && room.hostSocket !== ws) {
          room.hostSocket.close(4001, 'Replaced by newer host connection');
        }
        room.hostSocket = ws;
        broadcastPresence(room);

        if (room.pendingCommands.length > 0) {
          const now = Date.now();
          const fresh = room.pendingCommands.filter(
            item => now - item.queuedAt <= 2200
          );
          room.pendingCommands = [];
          for (const item of fresh) {
            sendJson(ws, { type: 'remote:command', command: item.command });
          }
        }

        ws.on('message', raw => {
          room.lastActivityAt = Date.now();
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(raw.toString()) as Record<string, unknown>;
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'state:sync') {
            const sanitized = sanitizeDeckState(msg.state);
            if (!sanitized) return;
            room.state = sanitized;
            broadcastStateToPhones(room);
          } else if (msg.type === 'host:notice' && typeof msg.message === 'string') {
            const text = msg.message.trim().slice(0, 140);
            if (!text) return;
            for (const phone of room.phoneSockets) {
              sendJson(phone, { type: 'host:notice', message: text });
            }
          }
        });

        ws.on('close', () => {
          if (room.hostSocket === ws) {
            room.hostSocket = null;
            broadcastPresence(room);
          }
        });
      } else {
        if (clientId) {
          for (const existingPhone of Array.from(room.phoneSockets)) {
            if (existingPhone !== ws && existingPhone.clientId === clientId) {
              room.phoneSockets.delete(existingPhone);
              existingPhone.close(4001, 'Replaced by refreshed phone connection');
            }
          }
        }
        if (room.phoneSockets.size >= MAX_PHONES_PER_ROOM) {
          ws.close(4008, 'Too many phones connected');
          return;
        }
        room.phoneSockets.add(ws);
        if (room.state) {
          sendJson(ws, { type: 'state:sync', state: room.state });
        }
        broadcastPresence(room);

        ws.on('message', raw => {
          room.lastActivityAt = Date.now();
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(raw.toString()) as Record<string, unknown>;
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;
          const command = sanitizeCommand(msg);
          if (!command) return;

          if (!room.hostSocket || room.hostSocket.readyState !== WebSocket.OPEN) {
            const now = Date.now();
            room.pendingCommands = [
              ...room.pendingCommands.filter(item => now - item.queuedAt <= 2200),
              { command, queuedAt: now },
            ].slice(-6);
            sendJson(ws, {
              type: 'host:notice',
              message: 'PC console reconnecting… Keep AXDECK open on the PC.',
            });
            return;
          }

          sendJson(room.hostSocket, { type: 'remote:command', command });
        });

        ws.on('close', () => {
          room.phoneSockets.delete(ws);
          broadcastPresence(room);
        });
      }
    }
  );

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const authed = client as AuthedSocket;
      if (authed.isAlive === false) {
        authed.terminate();
        continue;
      }
      authed.isAlive = false;
      authed.ping();
    }
  }, 15_000);

  httpServer.on('close', () => {
    clearInterval(heartbeat);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AXDECK server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
