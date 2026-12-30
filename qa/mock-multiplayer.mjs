import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { newDocument, processRequest, playerView } from '../supabase/functions/_shared/multiplayer.js';

// This fixture binds to loopback and is only used by the browser test runner.
export async function startMockMultiplayer() {
  const rooms = new Map();
  const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  let version = 0;
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'authorization,apikey,content-type,x-client-info,x-supabase-api-version');
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Content-Type', 'application/json');
    const reply = (value, code = 200) => { res.statusCode = code; res.end(JSON.stringify(value)); };
    if (req.method === 'OPTIONS') return reply({});
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body;
    try { body = JSON.parse(raw || '{}'); } catch { return reply({}, 400); }
    if (req.url?.startsWith('/auth/v1/signup')) {
      const id = randomUUID(), now = Math.floor(Date.now() / 1000), exp = now + 3600;
      const user = { id, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'anonymous' },
        user_metadata: {}, created_at: new Date().toISOString(), is_anonymous: true };
      const access_token = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: id, role: 'authenticated', aud: 'authenticated', iat: now, exp }) + '.test';
      return reply({ access_token, refresh_token: randomUUID(), token_type: 'bearer', expires_in: 3600, expires_at: exp, user });
    }
    if (req.url?.startsWith('/functions/v1/multiplayer')) {
      try {
        const token = req.headers.authorization?.split(' ')[1];
        const id = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
        let code = body.code;
        if (body.action === 'create') {
          code = (++version).toString(36).toUpperCase().padStart(4, 'A');
          rooms.set(code, newDocument(id, code, body.profile, body.game));
        } else {
          const old = rooms.get(code);
          if (!old) return reply({ error: 'Room not found.' }, 404);
          rooms.set(code, processRequest(old, id, body));
        }
        const doc = rooms.get(code);
        return reply({ room: playerView(doc.room, id), playerId: id, version: ++version });
      } catch (error) { return reply({ error: error.message }, error.status || 400); }
    }
    return reply({ error: 'Not found.' }, 404);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    room: code => structuredClone(rooms.get(code)?.room),
    expireTimer(code) {
      const room = rooms.get(code)?.room;
      if (room?.gameState?.countdownEndAt && room.phase === 'ACTION') room.gameState.countdownEndAt = Date.now() - 1;
      else if (room?.timerEndAt) room.timerEndAt = Date.now() - 1;
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}
