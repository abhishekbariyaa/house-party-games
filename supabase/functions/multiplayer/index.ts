import { createClient } from 'npm:@supabase/supabase-js@2';
import { newDocument, processRequest, playerView } from '../_shared/multiplayer.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function roomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, n => alphabet[n & 31]).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  try {
    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply({ error: 'Sign in to play.' }, 401);
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return reply({ error: 'Server configuration unavailable.' }, 503);
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user) return reply({ error: 'Your session expired. Please sign in again.' }, 401);
    const raw = await req.text();
    if (raw.length > 4096) return reply({ error: 'Request too large.' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return reply({ error: 'Invalid request.' }, 400); }
    const cost = body.action === 'create' || body.action === 'join' ? 30 : 1;
    const { data: allowed, error: rateError } = await admin.rpc('hp_rate_limit', { actor_id: auth.user.id, cost });
    if (rateError) throw rateError;
    if (!allowed) return reply({ error: 'Too many requests. Please wait a minute.' }, 429);

    if (body.action === 'create') {
      for (let attempt = 0; attempt < 10; attempt++) {
        const code = roomCode();
        const document = newDocument(auth.user.id, code, body.profile, body.game);
        const { data: written, error } = await admin.rpc('hp_write_room', {
          room_code: code, expected_version: -1, new_document: document,
        });
        if (error) throw error;
        if (written) return reply({ room: playerView(document.room, auth.user.id), playerId: auth.user.id, version: 0 });
      }
      return reply({ error: 'Could not allocate a room. Try again.' }, 503);
    }
    const code = typeof body.code === 'string' ? body.code.toUpperCase().trim() : '';
    if (!/^[A-Z2-9]{4}$/.test(code)) return reply({ error: 'Enter a valid room code.' }, 400);
    for (let attempt = 0; attempt < 8; attempt++) {
      const { data: record, error: readError } = await admin.rpc('hp_read_room', { room_code: code });
      if (readError) throw readError;
      if (!record) return reply({ error: 'Room not found. Check the code.' }, 404);
      const document = processRequest(record.document, auth.user.id, body);
      if (JSON.stringify(document) === JSON.stringify(record.document)) {
        return reply({ room: playerView(document.room, auth.user.id), playerId: auth.user.id, version: record.version });
      }
      const { data: written, error: writeError } = await admin.rpc('hp_write_room', {
        room_code: code, expected_version: record.version, new_document: document,
      });
      if (writeError) throw writeError;
      if (written) return reply({ room: playerView(document.room, auth.user.id), playerId: auth.user.id, version: record.version + 1 });
    }
    return reply({ error: 'Room is busy. Please try again.' }, 409);
  } catch (error) {
    const e = error as { status?: number; message?: string };
    if (e.status && e.status >= 400 && e.status < 500) return reply({ error: e.message }, e.status);
    console.error('Multiplayer request failed', e.message || 'Unknown error');
    return reply({ error: 'Multiplayer is temporarily unavailable.' }, 503);
  }
});
