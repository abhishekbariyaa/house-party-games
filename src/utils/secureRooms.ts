import { supabaseClient } from './network';
import type { GameType, Player, RoomState } from '../types/game';

type Snapshot = { room: RoomState; playerId: string; version: number };
type Update = (snapshot: Snapshot) => void;
type Status = (error: string | null) => void;

let signingIn: Promise<string> | null = null;
async function token() {
  if (!supabaseClient) throw new Error('Multiplayer is not configured.');
  if (!signingIn) {
    signingIn = (async () => {
      const { data, error } = await supabaseClient!.auth.getSession();
      if (error) throw error;
      if (data.session) return data.session.access_token;
      const result = await supabaseClient!.auth.signInAnonymously();
      if (result.error || !result.data.session) throw new Error('Could not sign in to multiplayer. Try again.');
      return result.data.session.access_token;
    })().finally(() => { signingIn = null; });
  }
  return signingIn;
}

async function request(body: Record<string, unknown>): Promise<Snapshot> {
  const access = await token();
  const { data, error } = await supabaseClient!.functions.invoke('multiplayer', {
    body, headers: { Authorization: `Bearer ${access}` },
  });
  if (error) {
    let message = 'Could not connect to multiplayer. Try again.';
    if ('context' in error && error.context instanceof Response) {
      try { message = (await error.context.json()).error || message; } catch { /* Keep the connection message. */ }
    }
    throw new Error(message);
  }
  if (!data?.room || !data?.playerId) throw new Error('Invalid multiplayer response.');
  return data as Snapshot;
}

class SecureRooms {
  readonly enabled = Boolean(supabaseClient);
  private code: string | null = null;
  private version = -1;
  private update: Update | null = null;
  private status: Status | null = null;
  private channel: ReturnType<NonNullable<typeof supabaseClient>['channel']> | null = null;
  private timer: number | null = null;
  private debounce: number | null = null;
  private polling = false;
  private queue: Promise<void> = Promise.resolve();

  async create(game: GameType, profile: Pick<Player, 'name' | 'avatar' | 'color'>) {
    return request({ action: 'create', game, profile });
  }
  async join(code: string, profile: Pick<Player, 'name' | 'avatar' | 'color'>) {
    return request({ action: 'join', code, profile });
  }

  attach(snapshot: Snapshot, update: Update, status: Status) {
    this.detach();
    this.code = snapshot.room.roomCode;
    this.version = snapshot.version;
    this.update = update;
    this.status = status;
    this.accept(snapshot);
    const code = this.code;
    // Realtime carries a notification only. The authenticated endpoint returns the player view.
    this.channel = supabaseClient!.channel(`houseparty:${code}`, { config: { private: true } })
      .on('broadcast', { event: 'room_changed' }, () => {
        if (this.debounce !== null) window.clearTimeout(this.debounce);
        this.debounce = window.setTimeout(() => { void this.poll(); }, 200);
      }).subscribe();
    this.timer = window.setInterval(() => { void this.poll(); }, 3000);
  }

  private accept(snapshot: Snapshot) {
    if (snapshot.room.roomCode !== this.code || snapshot.version < this.version) return;
    this.version = snapshot.version;
    this.update?.(snapshot);
    this.status?.(null);
  }

  private async poll() {
    const code = this.code;
    if (!code || this.polling) return;
    this.polling = true;
    try {
      const snapshot = await request({ action: 'poll', code });
      if (this.code === code) this.accept(snapshot);
    } catch (error) {
      if (this.code === code) this.status?.(error instanceof Error ? error.message : 'Connection lost.');
    } finally { this.polling = false; }
  }

  send(action: string, data: Record<string, unknown> = {}) {
    const code = this.code;
    if (!code) return;
    // Preserve the order of rapid player actions.
    this.queue = this.queue.then(async () => {
      if (this.code !== code) return;
      try {
        const snapshot = await request({ ...data, action, code });
        if (this.code === code) this.accept(snapshot);
      } catch (error) {
        if (this.code === code) this.status?.(error instanceof Error ? error.message : 'Action failed.');
      }
    });
  }

  detach() {
    this.code = null;
    this.update = null;
    this.status = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    if (this.debounce !== null) window.clearTimeout(this.debounce);
    this.timer = this.debounce = null;
    if (this.channel) void supabaseClient?.removeChannel(this.channel);
    this.channel = null;
    this.version = -1;
  }

  leave() {
    const code = this.code;
    this.detach();
    if (code) void request({ action: 'leave', code }).catch(() => {});
  }

  async restore(code: string) {
    return request({ action: 'poll', code });
  }
}

export const secureRooms = new SecureRooms();
export type { Snapshot };
